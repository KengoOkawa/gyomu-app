// away.js — 出張・年休など、本人が学校にいない時間と、その時間の授業（自習）
// いない予定 = スケジュール帳の予定（<年度>/plans）のうち away があるもの（1回だけの予定。毎週のものは無い）
//   { id, t, date, to?: 2日以上のときの最後の日, away: '出張' | '年休' | '不在', ps?: [いない限], s?: 出る時刻, e?: 戻る時刻 }
//   ps も s も無ければ1日いない。2日以上のときは、どの日も1日いない
// その時間の授業は、何もしなくても「自習」になる（計算で出す。予定を消せば、ふつうの授業に戻る）。
//   自習の時間は、シラバスの回を使わない（次の授業に回る）。出欠と欠課時数は、ふだんどおり
// 自習の記録 <年度>/selfstudy の1件（授業1回ごと。id は「日付|限|担当授業」）
//   { task?: 課題, ready?: 1（課題の準備ができた）, adv?: 1（自習でこの回をやる＝シラバスを進める）, teach?: 1（ふつうに授業する） }

import * as store from './store.js';
import * as M from './model.js';
import * as C from './calendar.js';
import * as R from './lessonrec.js';
import { todayK, addDays, toMin, isTime } from './util.js';

export const KINDS = ['出張', '年休', '不在'];

// ---------- いない予定 ----------
export const awayPlans = () => store.list(M.F.plans()).filter((r) => r.away && !r.rep && r.date);
export const lastDay = (r) => (r.to && r.to > r.date ? r.to : r.date);
export const isAllDay = (r) => !r.ps?.length && !isTime(r.s);
export const awaysOn = (k, list = awayPlans()) => list.filter((r) => r.date <= k && k <= lastDay(r));
export function daysOf(r) {
  const out = [];
  for (let k = r.date; k <= lastDay(r); k = addDays(k, 1)) out.push(k);
  return out;
}
// 「出張・研究会」のような短い書き方
export const why = (r) => (!note(r) ? r.away : r.t.includes(r.away) ? r.t : `${r.away}・${r.t}`);
// 休み（年休）か。出張・ほかの不在は休みとは限らないので、見た目を分ける
export const isRest = (r) => r.away === '年休';
const REST_WORD = '(?:年休|有休|有給|有給休暇|年次休暇|年次有給休暇)';
// 種類の印（views/away.js の kind）のとなりに書く内容。種類と同じ言葉だけなら空
export const note = (r) => (!r.t || r.t === r.away || (isRest(r) && new RegExp(`^${REST_WORD}$`).test(r.t)) ? '' : r.t);
// ふつうの予定の内容が、年休のことらしいか（「有休」「有休（午後）」など。「有休の申請」は違う）
export const looksRest = (t) => new RegExp(`^${REST_WORD}(?:$|[（(・、 　])`).test(t);
export function psText(ps) {
  const a = [...ps].sort((x, y) => x - y);
  return a.length >= 3 && a.every((p, i) => i === 0 || p === a[i - 1] + 1) ? `${a[0]}〜${a[a.length - 1]}限` : `${a.join('・')}限`;
}
export const whenText = (r) => (r.ps?.length ? psText(r.ps) : isTime(r.s) ? `${r.s}〜${isTime(r.e) ? r.e : ''}` : '終日');

function covers(r, k, p) {
  if (r.ps?.length) return r.ps.includes(p);
  if (!isTime(r.s)) return true;
  const tm = C.periodTimes(k)[p];
  const s = tm ? toMin(tm.s) : 8 * 60 + p * 55;
  const e = tm ? toMin(tm.e) : s + 50;
  return toMin(r.s) < e && (isTime(r.e) ? toMin(r.e) : 24 * 60) > s;
}
// その限にいない理由の予定（いれば null）
export const awayAt = (k, p, list) => awaysOn(k, list).find((r) => covers(r, k, p)) || null;
export const awayAllDay = (k) => awaysOn(k).some(isAllDay);
// 年休で休む時間か（スケジュール帳のマスの斜線）。row: 'all'・'am'・1〜7・'pm'
export const restAt = (k, row, list) => awaysOn(k, list).some((r) => isRest(r) && (isAllDay(r) || (typeof row === 'number' ? covers(r, k, row) : row === 'pm' && isTime(r.s) && !isTime(r.e))));
export const restAllDay = (k, list) => awaysOn(k, list).some((r) => isRest(r) && isAllDay(r));

// ---------- 自習 ----------
const sid = (k, p, L) => `${k}|${p}|${L}`;
export const rec = (k, p, L) => store.get(M.F.selfstudy(), sid(k, p, L));
export async function save(k, p, L, fn) {
  const cur = { ...(rec(k, p, L) || {}) };
  fn(cur);
  const out = { id: sid(k, p, L), date: k, p, L };
  if (cur.task) out.task = cur.task;
  for (const f of ['ready', 'adv', 'teach']) if (cur[f]) out[f] = 1;
  if (out.task || out.ready || out.adv || out.teach) await store.put(M.F.selfstudy(), out);
  else if (rec(k, p, L)) await store.remove(M.F.selfstudy(), out.id);
}
// その授業が自習なら { r: いない予定, why, task, ready, adv, left: 課題の準備がまだ（過ぎた日は知らせない） }。自習でなければ null
export function selfAt(k, p, L, list) {
  const r = awayAt(k, p, list);
  if (!r) return null;
  const x = rec(k, p, L);
  if (x?.teach) return null;
  return { r, why: why(r), task: x?.task || '', ready: !!x?.ready, adv: !!x?.adv, left: !x?.ready && k >= todayK() };
}

// いない時間に当たる授業（行事で潰れたものは除く。休講・移動にしたもの、ふつうに授業するものも入れる）
export function lessonsOn(k, list = awayPlans()) {
  if (!awaysOn(k, list).length) return [];
  return R.dayLessons(k).filter((x) => !x.cut && awayAt(k, x.p, list))
    .map((x) => ({ ...x, k, self: x.cancel ? null : selfAt(k, x.p, x.L.id, list) }));
}
// 課題の準備がまだの授業
export const leftOn = (k, list) => lessonsOn(k, list).filter((x) => x.self?.left);
// from〜to の、課題の準備がまだの日: [{ k, rs: いない予定, left: [授業] }]
export function pending(from, to) {
  const list = awayPlans();
  const ks = new Set();
  for (const r of list) for (const k of daysOf(r)) if (k >= from && k <= to) ks.add(k);
  return [...ks].sort().map((k) => ({ k, rs: awaysOn(k, list), left: leftOn(k, list) })).filter((x) => x.left.length);
}
