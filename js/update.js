// update.js — アプリの版と、新しい版への切り替え
// 公開ページの version.json を見て、いま動いている版より新しければ「新しい版があります」を出す。タップで切り替える。
//   { "version": 公開している版, "must": この版より古ければ必ず更新する版（ふだんは "0.0.0"） }
// must より古いときだけ、アプリを開いたとき・戻ったときに自動で切り替える（触り始めていたら切り替えず、お知らせだけ）。
// 版を上げるときは、下の VERSION・DATE と version.json の version と sw.js の控えの番号を、3つともそろえる。

import { sleep } from './util.js';

export const VERSION = '0.9.12';
export const DATE = '2026-12-23';
export const state = { latest: '', must: false, busy: false };   // latest: 新しい版があるときだけ、その番号

const FORM = /^\d+\.\d+\.\d+$/;
export const isVersion = (v) => typeof v === 'string' && FORM.test(v);
// a が b より古いか（0.9.10 は 0.9.9 より新しい）
export function older(a, b) {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i];
  return false;
}
// version.json の中身 → { latest, must }
export function judge(j, now = VERSION) {
  const v = j?.version;
  if (!isVersion(v) || !older(now, v)) return { latest: '', must: false };
  return { latest: v, must: isVersion(j.must) && older(now, j.must) };
}

const GAP = 60 * 1000;             // 続けて確かめない
const RETRY = 10 * 60 * 1000;      // 自動の切り替えがうまくいかなかったら、しばらくは繰り返さない
let opts = { prefix: '', onChange: () => {}, canAuto: () => true, isSyncing: () => false };
let last = 0;
let touched = 0;
const read = (k) => { try { return JSON.parse(sessionStorage.getItem(opts.prefix + k) || 'null'); } catch { return null; } };
const write = (k, v) => { try { sessionStorage.setItem(opts.prefix + k, JSON.stringify(v)); return true; } catch { return false; } };

// 返す値: 切り替えのあとの最初の起動なら 'done'（新しくなった）か 'same'（まだ古いまま）
export function init(o) {
  opts = { ...opts, ...o };
  for (const t of ['pointerdown', 'keydown']) document.addEventListener(t, () => { touched = Date.now(); }, true);
  const m = read('upd');
  if (!m?.from) return '';
  write('upd', { to: m.to, at: m.at });   // 知らせるのは1度だけ。いつ試したかは残す
  return m.from !== VERSION ? 'done' : 'same';
}

// opened: アプリを開いたとき・戻ったとき（このときだけ、必ず更新する版なら自動で切り替える）
export async function check(opened = false) {
  if (state.busy || !navigator.onLine) return;
  const since = Date.now();
  if (since - last > GAP) {
    last = since;
    try {
      const res = await fetch(`version.json?c=${since}`, { cache: 'no-store' });
      if (!res.ok) return;
      Object.assign(state, judge(await res.json()));
      opts.onChange();
    } catch { return; }   // 電波のせいなど。次の機会にまた見る
  }
  if (!opened || !state.must) return;
  const m = read('upd');
  if (m?.to === state.latest && Date.now() - m.at < RETRY) return;
  await apply(since);
}

// 新しい版の控えを先に端末へ入れておく（切り替えのとき回線が遅くても、古い版と新しい版のファイルが混ざらないように）
async function prepare() {
  const reg = await navigator.serviceWorker?.getRegistration();
  if (!reg) return;
  await reg.update();
  const w = reg.installing || reg.waiting;
  if (!w) return;
  await new Promise((done) => {
    const f = () => { if (w.state === 'activated' || w.state === 'redundant') done(); };
    w.addEventListener('statechange', f);
    f();
  });
}

// 切り替える。since（自動のとき）: このあとで触っていたら、やめてお知らせだけにする
export async function apply(since = 0) {
  if (state.busy) return;
  state.busy = true;
  opts.onChange();
  const stop = () => since && (touched >= since || !opts.canAuto());
  await Promise.race([prepare().catch(() => {}), sleep(20000)]);
  for (let i = 0; i < 40 && opts.isSyncing() && !stop(); i++) await sleep(200);   // 同期の途中なら、終わるのを少し待つ
  if (stop()) { state.busy = false; opts.onChange(); return; }
  await sleep(300);   // 書いたばかりのものを端末に保存し終えるまで
  // 印を残せない環境では、自動の切り替えはしない（何度も読み込み直すおそれがあるため）
  const ok = state.latest ? write('upd', { from: VERSION, to: state.latest, at: Date.now() }) : true;
  if (since && !ok) { state.busy = false; opts.onChange(); return; }
  const demo = new URLSearchParams(location.search).has('demo');
  location.replace(`${location.pathname}?v=${Date.now()}${demo ? '&demo' : ''}`);
}
