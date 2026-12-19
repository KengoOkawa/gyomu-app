// attendance.js — 担任の出欠（朝礼・終礼）の記録と計算
// 1件 = 日付×生徒。朝の状態 m（欠席・遅刻・出停・公欠・特欠・不明のどれか。無し＝出席）に、早退 e を重ねて持てる。
//   md: 詳細／mt: 詳細の自由記述（「その他」の中身・受験の学校名）／mp: 登校時刻や時間（「3限から」「3限途中から」「1日」）
//   e: 早退の印／ed・et: 早退の詳細／ep: 早退の時間（「5限から」）／log: 変更の経過（時刻と、変わったあとの状態）
// 出停・入院など何日も続くものは「期間の登録」（hrperiods）。その日に記録が無ければ、期間の登録が出る。

import * as store from './store.js';
import * as M from './model.js';
import { addDays, uid } from './util.js';
import { isSchoolDay, scopeOfKey } from './calendar.js';

export const KINDS = ['欠席', '遅刻', '出停', '公欠', '特欠', '不明'];
export const ALL = ['欠席', '遅刻', '早退', '出停', '公欠', '特欠', '不明'];
export const DET = {
  欠席: ['体調不良', '家事都合', '入院', 'その他'],
  遅刻: ['体調不良', '家事都合', 'その他'],
  出停: ['インフルエンザ', 'コロナ', 'その他'],
  公欠: ['部活', '遅延', '非常変災', 'その他'],
  特欠: ['受験'],
  不明: [],
  早退: ['体調不良', '家事都合', 'その他'],
};
export const CLS = { 欠席: 'ab', 遅刻: 'la', 早退: 'el', 出停: 'sus', 公欠: 'off', 特欠: 'sp', 不明: 'un' };
const OUT = ['欠席', '出停', '公欠', '特欠', '不明'];   // その日いない（登校時刻のある公欠は除く）
const FIELDS = ['m', 'md', 'mt', 'mp', 'e', 'ed', 'et', 'ep'];
export const PERIOD_KINDS = ['欠席', '出停', '公欠', '特欠'];

const ym = (day) => day.slice(0, 7);
const rid = (day, key) => `${day}|${key}`;

export const dayRec = (day, key) => store.get(M.F.hratt(ym(day)), rid(day, key));
export const periods = () => store.list(M.F.hrperiods());
export const periodOn = (key, day) => periods().find((p) => p.key === key && p.from <= day && day <= p.to) || null;

// その日の記録（その日の記録が無ければ、期間の登録）
export function rec(key, day) {
  const r = dayRec(day, key);
  if (r) return r;
  const p = periodOn(key, day);
  return p && isSchoolDay(day, scopeOfKey(key)) ? { m: p.m, md: p.md, mt: p.mt, per: p.id } : null;
}

export function summary(r) {
  if (!r) return '';
  const a = [];
  if (r.m) a.push(r.m + (r.md ? `（${r.md}${r.mt ? '：' + r.mt : ''}）` : r.mt ? `（${r.mt}）` : '') + (r.mp ? ' ' + r.mp : ''));
  if (r.e) a.push('早退' + (r.ed ? `（${r.ed}${r.et ? '：' + r.et : ''}）` : '') + (r.ep ? ' ' + r.ep : ''));
  return a.join('・');
}

// 要記入: 公欠の遅延・非常変災で登校時刻が無いもの（朝・終とも）。遅刻で登校時刻が無いもの（終礼だけ）
export const needFill = (r, ses) => !!r && !r.mp && ((r.m === '公欠' && (r.md === '遅延' || r.md === '非常変災')) || (r.m === '遅刻' && ses === '終'));
export const fillLabel = (r) => (r.m === '遅刻' ? '遅刻' : r.md) + 'の登校時刻';
export const isOut = (r) => !!r && OUT.includes(r.m) && !(r.mp && r.mp !== '1日');

// 記録を変える。fn には今の状態の写しが渡る。状態が変わったら経過に足す
export async function set(key, day, fn) {
  const base = dayRec(day, key) || { ...(rec(key, day) || {}), log: [] };
  const cur = { ...base, log: [...(base.log || [])] };
  delete cur.per;
  const before = summary(cur);
  fn(cur);
  for (const f of FIELDS) if (cur[f] === undefined || cur[f] === null || cur[f] === '' || cur[f] === false) delete cur[f];
  const after = summary(cur);
  if (before === after && dayRec(day, key)) return;
  if (before === after && !after) return;            // 出席のまま
  if (before !== after) cur.log.push({ at: Date.now(), s: after || '出席' });
  await store.put(M.F.hratt(ym(day)), { ...cur, id: rid(day, key), date: day, key });
}

// 何日も続くとき: day から to まで、今の状態で期間を登録する（重なる登録は置き換える）
export async function addPeriod(key, day, to) {
  const r = rec(key, day);
  if (!r || !PERIOD_KINDS.includes(r.m)) return null;
  const old = periodOn(key, day);
  if (old) await cutPeriod(key, day);
  const p = { id: uid(), key, m: r.m, md: r.md || null, mt: r.mt || null, from: day, to };
  await store.put(M.F.hrperiods(), p);
  return p;
}

// 期間の取り消し: その日より後を取り消す。その日の記録はそのまま残す
export async function cutPeriod(key, day) {
  const p = periodOn(key, day);
  if (!p) return;
  if (!dayRec(day, key) && isSchoolDay(day, scopeOfKey(key))) {
    await store.put(M.F.hratt(ym(day)), { id: rid(day, key), date: day, key, m: p.m, md: p.md || undefined, mt: p.mt || undefined, log: [{ at: Date.now(), s: summary(p) }] });
  }
  if (p.from < day) await store.put(M.F.hrperiods(), { ...p, to: addDays(day, -1) });
  else await store.remove(M.F.hrperiods(), p.id);
}

// 記録完了の印
const doneId = (day, ses) => `${day}|${ses}`;
export const done = (day, ses) => store.get(M.F.hrdone(), doneId(day, ses));
export const setDone = (day, ses, on) => (on
  ? store.put(M.F.hrdone(), { id: doneId(day, ses), date: day, ses, at: Date.now() })
  : store.remove(M.F.hrdone(), doneId(day, ses)));

// 累計: keys の生徒ごとに、from〜to の種別ごとの回数。早退は欠席・遅刻と重ねて数える
export function counts(keys, from, to) {
  const want = new Set(keys);
  const out = new Map(keys.map((k) => [k, Object.fromEntries(ALL.map((x) => [x, 0]))]));
  const addTo = (key, r) => {
    const c = out.get(key);
    if (r.m && c[r.m] !== undefined) c[r.m]++;
    if (r.e) c['早退']++;
  };
  const seen = new Set();
  for (let m = ym(from); m <= ym(to); m = nextMonth(m)) {
    for (const r of store.list(M.F.hratt(m))) {
      if (!want.has(r.key) || r.date < from || r.date > to) continue;
      seen.add(rid(r.date, r.key));
      addTo(r.key, r);
    }
  }
  for (const p of periods()) {
    if (!want.has(p.key)) continue;
    const a = p.from > from ? p.from : from;
    const b = p.to < to ? p.to : to;
    const sc = scopeOfKey(p.key);
    for (let d = a; d <= b; d = addDays(d, 1)) {
      if (isSchoolDay(d, sc) && !seen.has(rid(d, p.key))) addTo(p.key, p);
    }
  }
  return out;
}
const nextMonth = (m) => { let [y, mo] = m.split('-').map(Number); mo++; if (mo > 12) { mo = 1; y++; } return `${y}-${String(mo).padStart(2, '0')}`; };
