// store.js — データの置き場。画面はここだけを読み書きする
// 記録は「ファイル」（例 '2026/classes'）ごとに id → 記録 で持つ。
// どの記録にも最終更新 u（ミリ秒）と、書いた端末 by を付ける。消したときは中身を消して印 d だけ残す（同期で消したことを伝えるため）。
// 書き込みは、まず端末の中に保存してすぐ画面に反映する。OneDriveとの同期は sync.js が裏で行う。

import { idb, openDB } from './db.js';
import { uid } from './util.js';

const files = new Map();      // ファイル → Map(id → 記録)
const dirty = new Map();      // ファイル → まだOneDriveに送っていない書き込みの世代
const listeners = new Set();
export let deviceId = '';

export async function load(dbName, deviceKey) {
  deviceId = localStorage.getItem(deviceKey) || '';
  if (!deviceId) { deviceId = 'd' + uid().slice(0, 8); localStorage.setItem(deviceKey, deviceId); }
  await openDB(dbName);
  files.clear();
  for (const r of await idb.allRecords()) bucket(r.f).set(r.id, strip(r));
  dirty.clear();
  for (const [f, g] of Object.entries((await idb.getMeta('dirty')) || {})) dirty.set(f, g);
}

export async function wipe() {
  await idb.clearRecords();
  await idb.clearMeta();
  files.clear();
  dirty.clear();
}

const strip = ({ k, f, ...rest }) => rest;
function bucket(f) {
  let m = files.get(f);
  if (!m) { m = new Map(); files.set(f, m); }
  return m;
}

export const fileNames = () => [...files.keys()];
export const records = (f) => bucket(f);                       // 同期用（消した印も含む）
export const list = (f) => [...bucket(f).values()].filter((r) => !r.d);
export const get = (f, id) => { const r = bucket(f).get(id); return r && !r.d ? r : null; };

let lastU = 0;
const nextU = (prev) => { lastU = Math.max(Date.now(), lastU + 1, (prev || 0) + 1); return lastU; };

async function save(f, recs) {
  for (const r of recs) bucket(f).set(r.id, r);
  await idb.putRecords(recs.map((r) => ({ ...r, k: f + '|' + r.id, f })));
}

async function touch(f) {
  dirty.set(f, (dirty.get(f) || 0) + 1);
  await idb.setMeta('dirty', Object.fromEntries(dirty));
}

// 記録を丸ごと置き換える
export async function put(f, rec, by) {
  return (await putMany(f, [rec], by))[0];
}

export async function putMany(f, recs, by) {
  const out = recs.map((rec) => {
    const { d, u, by: _b, ...clean } = rec;
    return { ...clean, u: nextU(bucket(f).get(rec.id)?.u), by: by || deviceId };
  });
  if (!out.length) return out;
  await save(f, out);
  await touch(f);
  emit(f);
  return out;
}

// 一部だけ変える
export async function patch(f, id, changes) {
  const cur = get(f, id) || { id };
  return put(f, { ...cur, ...changes, id });
}

export async function remove(f, id, by) {
  const prev = bucket(f).get(id);
  if (!prev || prev.d) return;
  await save(f, [{ id, d: 1, u: nextU(prev.u), by: by || deviceId }]);
  await touch(f);
  emit(f);
}

// 書き直しと、いらなくなった id を消すのを、1回の保存でまとめてする（番号の変更で、記録を新しい id へ移すとき）
export async function change(f, puts, dels, by) {
  const ids = new Set(puts.map((r) => r.id));
  const mark = (id) => ({ u: nextU(bucket(f).get(id)?.u), by: by || deviceId });
  const recs = puts.map(({ d, u, by: _b, ...r }) => ({ ...r, ...mark(r.id) }));
  for (const id of dels) if (!ids.has(id) && get(f, id)) recs.push({ id, d: 1, ...mark(id) });
  if (!recs.length) return;
  await save(f, recs);
  await touch(f);
  emit(f);
}

// 同期で受け取った記録（u はそのまま）
export async function applyRemote(f, recs) {
  if (!recs.length) return;
  await save(f, recs);
  emit(f);
}

export const dirtyGen = (f) => dirty.get(f) || 0;
export const isDirty = (f) => dirty.has(f);
export async function clearDirty(f, gen) {
  if (dirty.get(f) !== gen) return;   // 送っている間に書き込みがあったら、次の同期でまた送る
  dirty.delete(f);
  await idb.setMeta('dirty', Object.fromEntries(dirty));
}

export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
let pending = new Set();
let queued = false;
function emit(f) {
  pending.add(f);
  if (queued) return;
  queued = true;
  queueMicrotask(() => {
    queued = false;
    const fs = pending;
    pending = new Set();
    for (const fn of listeners) fn(fs);
  });
}
