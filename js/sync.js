// sync.js — OneDrive（アプリ専用フォルダ）との同期
// ファイルごとに「OneDriveの版の印（eTag）」を控えておき、
//   ・OneDrive側が変わっていたら読み込んで、記録ごとに新しい方を採用する
//   ・端末側に新しい記録があれば、合わせた結果を書き戻す（If-Match で、間に別の端末が書いていたらやり直す）
// 最後に受け取り箱（inbox/）を見て、アビーの変更を取り込み、取り込んだファイルは inbox-done/ に移す。
// 通信には時間の上限（30秒）を付ける。うまくいかなかったときは、どこで止まったかを画面に出す。

import * as store from './store.js';
import * as auth from './auth.js';
import * as inbox from './inbox.js';
import { idb } from './db.js';
import { sleep } from './util.js';
import { VERSION, older, isVersion } from './update.js';

const GRAPH = 'https://graph.microsoft.com/v1.0';
export const state = { mode: 'idle', at: 0, msg: '', firstDone: false, imported: 0 };
const subs = new Set();
export const onState = (fn) => subs.add(fn);
const setState = (p) => { Object.assign(state, p); for (const fn of subs) fn(state); };

let root = null;
const folders = new Map();
// auth はサインインの部品。動作確認では偽物に差し替えられる
let cfg = { demo: false, fileList: () => [], auth, timeout: 30000 };
const tooNew = new Map();   // 受け取り箱のファイル（id＋版の印）→ 要る版。この版では受け取れないと分かったものを、同期のたびに読み直さない
let step = '';   // いましていること（止まったときに「どこで」を出す）

// 返事が来ないまま待ち続けないように、時間の上限を付けて通信する
async function fetchT(url, opt = {}) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), cfg.timeout);
  try {
    return await fetch(url, { ...opt, signal: ac.signal });
  } catch (e) {
    clearTimeout(t);
    if (e && e.name === 'AbortError') throw Object.assign(new TypeError('返事が来ませんでした'), { timeout: true });
    throw e;
  }
}
// 電波や回線のせいで失敗したか（それなら次の同期でやり直せばよい）
const isNet = (e) => e instanceof TypeError || (e && (e.name === 'AbortError' || e.status === 408 || e.status === 429 || e.status >= 500));
const errText = (e) => (e && e.status ? `${e.status}${e.code ? ' ' + e.code : ''}` : (e && e.name) || 'Error') + (e && e.message ? ': ' + e.message : '');
export function configure(c) { cfg = { ...cfg, ...c }; root = null; folders.clear(); }

async function call(path, opt = {}) {
  const t = await cfg.auth.token();
  const res = await fetchT(path.startsWith('http') ? path : GRAPH + path, {
    ...opt,
    headers: { Authorization: `Bearer ${t}`, ...(opt.headers || {}) },
    cache: 'no-store',
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    let code = '';
    try { code = JSON.parse(body).error.code || ''; } catch { /* 本文がJSONでない */ }
    throw Object.assign(new Error(`OneDriveがエラーを返しました（${res.status}${code ? ' ' + code : ''}）`), { status: res.status, code });
  }
  return res;
}
const callJson = async (p, o) => (await call(p, o)).json();

async function approot() {
  if (!root) root = (await callJson('/me/drive/special/approot')).id;   // 初めての呼び出しでフォルダが作られる
  return root;
}
const enc = (p) => p.split('/').map(encodeURIComponent).join('/');
const byPath = (p) => `/me/drive/items/${root}:/${enc(p)}`;

async function item(p) {
  try { return await callJson(byPath(p)); } catch (e) { if (e.status === 404) return null; throw e; }
}

// フォルダの中を一度に見る（ファイルごとの版の印とダウンロード用URLも付いてくる）。フォルダが無ければ空
async function listFolder(name) {
  const out = [];
  let url = `${byPath(name)}:/children?$top=999`;
  try {
    while (url) {
      const r = await callJson(url);
      out.push(...(r.value || []));
      url = r['@odata.nextLink'] || null;
    }
  } catch (e) {
    if (e.status === 404) return [];
    throw e;
  }
  return out;
}

async function folder(name) {
  if (folders.has(name)) return folders.get(name);
  let it = await item(name);
  if (!it) {
    try {
      it = await callJson(`/me/drive/items/${root}/children`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, folder: {}, '@microsoft.graph.conflictBehavior': 'fail' }),
      });
    } catch (e) {
      if (e.status !== 409) throw e;
      it = await item(name);
    }
  }
  folders.set(name, it.id);
  return it.id;
}

// 中身の読み込み。ダウンロード用URL → 1秒待って再試行 → Graph の /content（接続テストで確かめた順）
async function download(it) {
  const url = it['@microsoft.graph.downloadUrl'];
  const tries = [];
  if (url) {
    tries.push(() => fetchT(url, { cache: 'no-store' }));
    tries.push(async () => { await sleep(1000); return fetchT(url, { cache: 'no-store' }); });
  }
  tries.push(() => call(`/me/drive/items/${it.id}/content`));
  let last;
  for (const run of tries) {
    try {
      const res = await run();
      if (!res.ok) throw Object.assign(new Error(`読み込みに失敗しました（${res.status}）`), { status: res.status });
      return await res.json();
    } catch (e) { last = e; }
  }
  throw last;
}

async function upload(p, text, etag) {
  const q = etag ? '' : '?@microsoft.graph.conflictBehavior=fail';
  const run = () => callJson(`${byPath(p)}:/content${q}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...(etag ? { 'If-Match': etag } : {}) },
    body: text,
  });
  try {
    return await run();
  } catch (e) {
    if (e.status === 404 && !etag && p.includes('/')) { await folder(p.split('/')[0]); return run(); }
    throw e;
  }
}

// 新しい方: 更新時刻が後のもの。同じなら端末の印で決める（どの端末でも同じ答えになるように）
const newer = (a, b) => (a.u || 0) > (b.u || 0) || ((a.u || 0) === (b.u || 0) && String(a.by || '') > String(b.by || ''));

// listed: フォルダの一覧で見つけた OneDrive 側のファイル（無ければ null）。2回目からは1つずつ確かめ直す
async function syncFile(f, listed) {
  const p = f + '.json';
  step = `「${f}」を合わせる`;
  for (let attempt = 0; attempt < 4; attempt++) {
    const gen = store.dirtyGen(f);
    const it = attempt === 0 && listed !== undefined ? listed : await item(p);
    const known = await idb.getMeta('etag:' + f);
    const local = store.records(f);
    if (!it && !local.size) return;
    if (it && it.eTag === known && !gen) return;          // どちらも変わっていない

    let remote = null;
    if (it && it.eTag !== known) {
      const data = await download(it);
      remote = data && typeof data.records === 'object' && data.records ? data.records : {};
      const take = [];
      for (const [id, r] of Object.entries(remote)) {
        if (!r || typeof r !== 'object') continue;
        const l = local.get(id);
        if (!l || newer(r, l)) take.push({ ...r, id });
      }
      await store.applyRemote(f, take);
    }

    let needUp = !it;
    if (it) {
      if (remote) {
        for (const [id, l] of local) { const r = remote[id]; if (!r || newer(l, r)) { needUp = true; break; } }
      } else {
        needUp = gen > 0;
      }
    }
    if (!needUp) {
      await idb.setMeta('etag:' + f, it.eTag);
      await store.clearDirty(f, gen);
      return;
    }
    const body = JSON.stringify({ format: 1, file: f, saved: new Date().toISOString(), records: Object.fromEntries(store.records(f)) });
    try {
      const up = await upload(p, body, it ? it.eTag : null);
      await idb.setMeta('etag:' + f, up.eTag);
      await store.clearDirty(f, gen);
      return;
    } catch (e) {
      if (e.status === 412 || e.status === 409) continue;   // 間に別の端末が書いた → 読み直して合わせ直す
      throw e;
    }
  }
  throw new Error(`「${f}」の同期が何度もぶつかりました。少し待ってからもう一度試してください`);
}

async function processInbox() {
  step = '受け取り箱を見る';
  const items = (await listFolder('inbox')).filter((x) => x.file && x.name.toLowerCase().endsWith('.json')).sort((a, b) => a.name.localeCompare(b.name));
  let n = 0, moveFail = 0, wait = 0;
  for (const it of items) {
    const logId = it.id;
    if (tooNew.has(it.id + it.eTag)) { wait++; continue; }
    if (!store.get('common/inboxlog', logId)) {
      step = `受け取り箱の「${it.name}」を読む`;
      let data = null, bad = null;
      try { data = await download(it); } catch (e) {
        if (isNet(e)) throw e;            // 電波のせい → 取り込まずに残し、次の同期でもう一度
        bad = e;
      }
      // needs: この版以上のアプリで受け取ること。古い版なら触らずに残し、新しい版の端末に任せる（読めずに捨てないように）
      if (!bad && data?.needs !== undefined) {
        if (!isVersion(data.needs)) bad = new Error('needs（要る版）の形が違います');
        else if (older(VERSION, data.needs)) { tooNew.set(it.id + it.eTag, data.needs); wait++; continue; }
      }
      try {
        if (bad) throw bad;
        await inbox.apply(data, logId, it.name);
        n++;
      } catch (e) {
        await inbox.logError(logId, it.name, e.message);
      }
    }
    // 取り込んだファイルは inbox-done/ へ。移せなくても止めない（取り込んだ記録があるので二度は取り込まない。次の同期でもう一度移す）
    step = `受け取り箱の「${it.name}」を片付ける`;
    try {
      const done = await folder('inbox-done');
      const stampName = `${new Date().toISOString().replace(/[:.]/g, '-')}_${it.name}`;
      await call(`/me/drive/items/${it.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ parentReference: { id: done }, name: stampName }),
      });
    } catch (e) {
      if (e instanceof auth.NeedSignIn || e.needSignIn) throw e;
      moveFail++;
      await inbox.noteMove(logId, errText(e));
    }
  }
  return { n, moveFail, wait };
}

async function runOnce() {
  if (cfg.demo) return setState({ mode: 'demo', firstDone: true });
  if (!navigator.onLine) return setState({ mode: 'offline', msg: '', firstDone: true });
  if (!cfg.auth.hasAccount()) return setState({ mode: 'signin', msg: 'まだサインインしていません', firstDone: true });
  setState({ mode: 'syncing' });
  step = 'OneDriveにつなぐ';
  try {
    await approot();
    // 年度のフォルダと common を一覧で見て、変わったファイルだけ読み書きする（ほかの端末が作った月のファイルもここで見つかる）
    const all = async () => {
      const names = new Set([...cfg.fileList(), ...store.fileNames()]);
      const remote = new Map();
      step = 'OneDriveのファイルの一覧を見る';
      for (const d of new Set([...names].map((f) => f.split('/')[0]))) {
        for (const it of await listFolder(d)) if (it.file && it.name.endsWith('.json')) remote.set(`${d}/${it.name.slice(0, -5)}`, it);
      }
      for (const f of new Set([...names, ...remote.keys()])) await syncFile(f, remote.get(f) || null);
    };
    await all();
    const { n, moveFail, wait } = await processInbox();
    if (n || moveFail) await all();     // 取り込んだ分（と片付けの記録）をすぐOneDriveへ
    const msg = moveFail ? '受け取り箱のファイルを片付けられませんでした（中身は取り込み済み。次の同期でもう一度片付けます）'
      : wait ? 'アビーからのデータのうち、新しい版でないと受け取れないものが残っています。アプリを更新すると入ります' : '';
    setState({ mode: 'ok', at: Date.now(), msg, firstDone: true, imported: state.imported + n });
  } catch (e) {
    const where = step ? `（${step}ところで${e && e.timeout ? '。30秒待っても返事が来ませんでした' : ''}）` : '';
    if (e instanceof auth.NeedSignIn || e.needSignIn) setState({ mode: 'signin', msg: e.message, firstDone: true });
    else if (e instanceof TypeError || (e && e.name === 'AbortError')) setState({ mode: 'offline', msg: '通信できませんでした' + where, firstDone: true });
    else setState({ mode: 'error', msg: e.message + where, firstDone: true });
  }
}

let running = null;
let again = false;
export function request() {
  if (running) { again = true; return running; }
  running = (async () => {
    do { again = false; await runOnce(); } while (again);
  })().finally(() => { running = null; });
  return running;
}

// 書き込みのあと少し待ってから送る（続けて入力しているあいだは待つ）
let soonTimer = 0;
export function soon(ms = 2500) {
  clearTimeout(soonTimer);
  soonTimer = setTimeout(() => request(), ms);
}
