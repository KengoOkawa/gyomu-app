// meetings.js — 三者面談などの日程（担任の組）
// <年度>/meetings に、2種類の記録を置く
//   面談（1回の三者面談など）: { id, kind: 'set', t: 名前, cls: 組, len: 1人の分, days: [{ d: 日付, s: はじめ, e: おわり }], off?: ['日付|時刻'…]（使わない枠） }
//     同じ日を2つに分けてもよい（午前と午後など）。枠は、はじめから len 分ずつ、おわりを越えないところまで
//   生徒1人分: { id: '面談|生徒キー', kind: 'stu', set, key, date?, s?: 入れた枠, note?: メモ（希望など）, ok?: 1（済んだ） }
//     生徒ごとに1件なので、同じ生徒が2つの枠に入ることはない。日付の名前は date（d は store.js が「消した印」に使うため）
// 日にちや時間を変えて枠がなくなった生徒は「まだ」に戻る（前の時刻は was に出す）

import * as store from './store.js';
import * as M from './model.js';
import { todayK, isDateK, isTime, toMin, fromMin } from './util.js';

const F = () => M.F.meetings();
export const slotKey = (d, s) => `${d}|${s}`;

// ---------- 面談と枠 ----------
export const get = (id) => { const r = store.get(F(), id); return r?.kind === 'set' ? r : null; };
export function daysOf(x) {
  return (x.days || []).filter((r) => isDateK(r.d) && isTime(r.s) && isTime(r.e)).sort((a, b) => a.d.localeCompare(b.d) || toMin(a.s) - toMin(b.s));
}
export const firstDay = (x) => daysOf(x)[0]?.d || '';
export const lastDay = (x) => daysOf(x).at(-1)?.d || '';
export const sets = () => store.list(F()).filter((r) => r.kind === 'set').sort((a, b) => firstDay(a).localeCompare(firstDay(b)));
export function slots(x) {
  const len = Math.max(5, Number(x.len) || 15);
  const off = new Set(x.off || []);
  const out = new Map();
  for (const r of daysOf(x)) {
    for (let m = toMin(r.s); m + len <= toMin(r.e); m += len) {
      const s = fromMin(m);
      const k = slotKey(r.d, s);
      if (!out.has(k)) out.set(k, { d: r.d, s, e: fromMin(m + len), off: off.has(k) });
    }
  }
  return [...out.values()].sort((a, b) => a.d.localeCompare(b.d) || a.s.localeCompare(b.s));
}
// 最初に見せる面談: まだ終わっていないもののうち、いちばん早いもの。無ければ最後のもの
export function current() {
  const all = sets();
  const t = todayK();
  return all.find((x) => lastDay(x) >= t) || all.at(-1) || null;
}

// ---------- 生徒 ----------
export const rec = (x, key) => store.get(F(), `${x.id}|${key}`);
const recsOf = (x) => store.list(F()).filter((r) => r.kind === 'stu' && r.set === x.id);
// 在籍を見る日: 面談が終わるまでは今日、終わったあとは最後の日
const refDay = (x) => { const t = todayK(); const l = lastDay(x); return l && l < t ? l : t; };

// 面談1つ分の様子: { slots: [{ d, s, e, off, stu: [生徒] }], rest: まだの生徒, total: 対象の人数, placed, ok, free: 空いている枠の数 }
//   生徒には note・ok と、枠がなくなった生徒には was（前の日付と時刻）を足す
export function board(x) {
  const ss = slots(x).map((y) => ({ ...y, stu: [] }));
  const at = new Map(ss.map((y) => [slotKey(y.d, y.s), y]));
  const rs = new Map(recsOf(x).map((r) => [r.key, r]));
  const rest = [];
  let placed = 0;
  let ok = 0;
  let total = 0;
  for (const st of M.students(x.cls, refDay(x))) {
    const r = rs.get(st.key);
    const y = r?.date ? at.get(slotKey(r.date, r.s)) : null;
    const on = st.st === 'in';
    const v = { ...st, note: r?.note || '', ok: !!r?.ok };
    if (on) total++;
    if (y) { y.stu.push(v); if (on) { placed++; if (v.ok) ok++; } } else if (on) { if (r?.date) v.was = { d: r.date, s: r.s }; rest.push(v); }
  }
  return { slots: ss, rest, total, placed, ok, free: ss.filter((y) => !y.off && !y.stu.length).length };
}

// その日の面談を1件にまとめたもの: [{ x, s, e, stu: [{ …生徒, s, e }] }]。まだ1人も入っていない日は、枠の時間だけ
export function onDay(k) {
  const out = [];
  for (const x of sets()) {
    if (!(x.days || []).some((r) => r.d === k)) continue;
    const ys = board(x).slots.filter((y) => y.d === k);
    const used = ys.filter((y) => y.stu.length);
    const span = used.length ? used : ys.filter((y) => !y.off);
    if (span.length) out.push({ x, s: span[0].s, e: span.at(-1).e, stu: used.flatMap((y) => y.stu.map((v) => ({ ...v, s: y.s, e: y.e }))) });
  }
  return out;
}
// その生徒の、この日から先でいちばん早い、まだ済んでいない面談
export function nextOf(key, day) {
  for (const x of sets()) {
    if (lastDay(x) < day) continue;
    const r = rec(x, key);
    if (r?.date && !r.ok && r.date >= day && slots(x).some((y) => y.d === r.date && y.s === r.s)) return { x, d: r.date, s: r.s };
  }
  return null;
}

// ---------- 書き込み ----------
// 生徒の記録を変える。list: [[生徒キー, 変える関数]…]。戻すための前の中身を返す（restore に渡す）
export async function change(x, list) {
  const prev = [];
  const puts = [];
  const dels = [];
  for (const [key, fn] of list) {
    const id = `${x.id}|${key}`;
    const cur = rec(x, key);
    prev.push([id, cur]);
    const n = { ...(cur || {}) };
    fn(n);
    const r = { id, kind: 'stu', set: x.id, key };
    if (n.date && n.s) { r.date = n.date; r.s = n.s; if (n.ok) r.ok = 1; }
    if (n.note) r.note = n.note;
    if (r.date || r.note) puts.push(r); else if (cur) dels.push(id);
  }
  if (puts.length) await store.putMany(F(), puts);
  for (const id of dels) await store.remove(F(), id);
  return prev;
}
export async function restore(prev) {
  const puts = prev.filter(([, r]) => r).map(([, r]) => r);
  if (puts.length) await store.putMany(F(), puts);
  for (const [id, r] of prev) if (!r) await store.remove(F(), id);
}
export const saveSet = (x) => store.put(F(), { ...x, kind: 'set' });
export async function removeSet(x) {
  for (const r of recsOf(x)) await store.remove(F(), r.id);
  await store.remove(F(), x.id);
}
export async function setOff(x, d, s, on) {
  const off = new Set(x.off || []);
  if (on) off.add(slotKey(d, s)); else off.delete(slotKey(d, s));
  const { off: _o, ...rest } = x;
  await saveSet(off.size ? { ...rest, off: [...off].sort() } : rest);
}
