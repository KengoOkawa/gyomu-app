// lock.js — パスコード（4桁）
// 開いたとき・別のアプリから戻ったときに求める。ただし最後の操作から30分以内なら求めない。5回間違えると1分待ち。
// パスコードそのものは保存しない。照合用に変換した値（SHA-256）を、OneDriveの common/lock に置く（どの端末でも同じパスコードにするため）。
// 守りは「画面を隠す」まで。端末の中の控えは暗号化しない（DECISIONS.md 2026-12-18）。

import * as store from './store.js';
import { COMMON } from './model.js';
import { $, esc } from './util.js';
import { toast } from './ui.js';

const LIMIT = 30 * 60 * 1000;
let P = 'g7.';
let st = { last: 0, fail: 0, until: 0, locked: false };   // locked: ロック中（読み込み直しても外れないように保存する）
let shown = false;
let mode = 'enter';         // enter（入力）／set1・set2（決める・確かめる）／forgot（忘れたとき）
let buf = '';
let first = '';
let canCancel = false;
// gate(): パスコードを新しく決めてよいか。だめなら { text, signIn } を返す（サインイン前・OneDriveを確かめる前は決めない）
let opts = { gate: () => null, signIn: null, hint: '' };
let timer = 0;
let lastSave = 0;

const verifier = () => store.get(COMMON.lock, 'pin');
// ロック中は後ろの画面を触れない・読み上げないようにする
const cover = (on) => { for (const el of document.querySelectorAll('header.bar, main, nav.tabs, #modal')) el.inert = on; };
const save = () => { try { localStorage.setItem(P + 'lk', JSON.stringify(st)); } catch { /* 保存できない環境 */ } };

export function init(prefix, o) {
  P = prefix;
  opts = { ...opts, ...o };
  try { st = { ...st, ...JSON.parse(localStorage.getItem(P + 'lk') || '{}') }; } catch { /* 壊れていたら初めから */ }
  const activity = () => {
    if (shown) return;
    const now = Date.now();
    st.last = now;
    if (now - lastSave > 10000) { lastSave = now; save(); }
  };
  document.addEventListener('pointerdown', activity, true);
  document.addEventListener('keydown', activity, true);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { save(); return; }
    if (!shown && needed()) show();
  });
  $('#lock').addEventListener('click', onClick);
  document.addEventListener('keydown', (ev) => {
    if (!shown) return;
    if (/^[0-9]$/.test(ev.key)) { ev.preventDefault(); press(ev.key); }
    else if (ev.key === 'Backspace') { ev.preventDefault(); buf = buf.slice(0, -1); render(); }
  });
  // 同期でパスコードが届いた・アビーが再設定した → 画面を切り替える
  store.onChange((fs) => {
    if (!shown || !fs.has(COMMON.lock)) return;
    if (mode === 'enter' && !verifier()) { mode = 'set1'; buf = ''; first = ''; }
    else if ((mode === 'set1' || mode === 'set2') && !canCancel && verifier()) { mode = 'enter'; buf = ''; first = ''; }
    render();
  });
}

export const needed = () => !verifier() || st.locked || !st.last || Date.now() - st.last > LIMIT;
export const isShown = () => shown;

export function show({ change = false } = {}) {
  shown = true;
  buf = '';
  first = '';
  canCancel = change;
  mode = change || !verifier() ? 'set1' : 'enter';
  if (!change) { st.locked = true; save(); }
  render();
  $('#lock').classList.add('on');
  cover(true);
}

export function refresh() { if (shown) render(); }

function hide() {
  shown = false;
  $('#lock').classList.remove('on');
  cover(false);
  st.last = Date.now();
  st.fail = 0;
  st.locked = false;
  save();
  opts.onUnlock?.();
}

async function digest(pin, salt) {
  const buf2 = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${pin}`));
  return [...new Uint8Array(buf2)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function render(msg = '') {
  const el = $('#lock');
  const wait = Math.ceil((st.until - Date.now()) / 1000);
  const gate = (mode === 'set1' || mode === 'set2') && !canCancel ? opts.gate() : null;
  const title = mode === 'enter' ? 'パスコード' : mode === 'set1' ? (canCancel ? '新しいパスコード' : 'パスコードを決める') : mode === 'set2' ? 'もう一度入れてください' : 'パスコードを忘れたとき';
  if (mode === 'forgot') {
    el.innerHTML = `<div class="lk"><h2>${title}</h2>
      <p class="lktext">PCでアビーに「業務アプリのパスコードを再設定して」と頼んでください。再設定されると、この画面で新しいパスコードを決められます（OneDriveと同期したあと）。</p>
      <button class="btn" data-lk="back">戻る</button></div>`;
    return;
  }
  if (gate && gate.signIn) {
    el.innerHTML = `<div class="lk"><h2>はじめに</h2><p class="lktext">${esc(gate.text)}</p>
      <button class="btn pri" data-lk="signin">Microsoft にサインイン</button>${opts.hint ? `<div class="lkhint">${esc(opts.hint)}</div>` : ''}</div>`;
    return;
  }
  const off = wait > 0 || !!gate;
  el.innerHTML = `<div class="lk"><h2>${title}</h2>
    <div class="dots" aria-label="${buf.length}桁入力済み">${[0, 1, 2, 3].map((i) => `<i class="${i < buf.length ? 'f' : ''}"></i>`).join('')}</div>
    <div class="lkmsg">${wait > 0 ? `5回間違えたので、あと ${wait} 秒待ってください` : gate ? `<span class="muted">${esc(gate.text)}</span>` : esc(msg)}</div>
    <div class="keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-lk="key" data-v="${n}" ${off ? 'disabled' : ''}>${n}</button>`).join('')}
      ${canCancel ? '<button class="t" data-lk="cancel">やめる</button>' : mode === 'enter' ? '<button class="t" data-lk="forgot">忘れた</button>' : '<span></span>'}
      <button data-lk="key" data-v="0" ${off ? 'disabled' : ''}>0</button><button class="t" data-lk="del">消す</button></div>
    <div class="lkhint">${mode === 'set1' && !canCancel ? 'この端末を開くときの4桁の番号を決めます。ほかの端末も同じ番号になります。' : ''}${opts.hint ? `<br>${esc(opts.hint)}` : ''}</div></div>`;
  clearTimeout(timer);
  if (wait > 0) timer = setTimeout(() => render(), 1000);
}

function onClick(ev) {
  const b = ev.target.closest('[data-lk]');
  if (!b) return;
  const a = b.dataset.lk;
  if (a === 'key') press(b.dataset.v);
  else if (a === 'del') { buf = buf.slice(0, -1); render(); }
  else if (a === 'forgot') { mode = 'forgot'; render(); }
  else if (a === 'back') { mode = verifier() ? 'enter' : 'set1'; render(); }
  else if (a === 'cancel') { shown = false; $('#lock').classList.remove('on'); cover(false); }
  else if (a === 'signin') opts.signIn?.();
}

let busy = false;
async function press(v) {
  if (busy || Date.now() < st.until) return;
  if ((mode === 'set1' || mode === 'set2') && !canCancel && opts.gate()) return;
  if (buf.length >= 4) return;
  buf += v;
  render();
  if (buf.length < 4) return;
  busy = true;
  const pin = buf;
  buf = '';
  try {
    if (mode === 'enter') {
      const ver = verifier();
      if (ver && (await digest(pin, ver.salt)) === ver.hash) { hide(); return; }
      st.fail = (st.fail || 0) + 1;
      if (st.fail >= 5) { st.fail = 0; st.until = Date.now() + 60000; }
      save();
      render(st.until > Date.now() ? '' : `違います（あと${5 - st.fail}回で1分待ち）`);
    } else if (mode === 'set1') {
      first = pin;
      mode = 'set2';
      render();
    } else if (mode === 'set2') {
      if (pin !== first) { mode = 'set1'; first = ''; render('1回目と違いました。もう一度決めてください'); return; }
      const salt = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('');
      await store.put(COMMON.lock, { id: 'pin', salt, hash: await digest(pin, salt) });
      hide();
      toast('パスコードを決めました。ほかの端末も同じ番号になります');
    }
  } finally {
    busy = false;
  }
}

// お試しモードの最初のパスコード
export async function presetDemo(pin) {
  const salt = 'demo';
  await store.put(COMMON.lock, { id: 'pin', salt, hash: await digest(pin, salt) });
}
