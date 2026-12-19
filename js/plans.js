// plans.js — スケジュール帳: 予定（1回だけ・毎週）と、やること
// 予定 <年度>/plans の1件
//   1回だけ: { id, t: 内容, date }
//   毎週:   { id, t, rep: 'w', w: 曜日（0＝日 … 6＝土）, from, to?, off?: 1（休みの日も出す）, skip?: [出さない日] }
//   いつ: p（1〜7限）か、s（はじめ 'HH:MM'）と e（おわり。無くてもよい）。どちらも無ければ「終日」
//   「休み」＝どの学年も登校しない日（土日・祝日・長期休業など）。毎週の予定は、休みの日には出さない（off で出す）
// やること common/todos の1件: { id, t, due?: 期限の日付, done?: 完了にした時刻(ms), at: 作った時刻(ms) }
//   年度をまたいで残すので、年度のフォルダではなく common に置く
// 表示: 1〜7限は「◯限」、それ以外（8限・時刻指定）は時刻

import * as store from './store.js';
import * as M from './model.js';
import * as C from './calendar.js';
import * as R from './lessonrec.js';
import { D, todayK, uid, addDays } from './util.js';

export const LAST_P = 7;   // 「◯限」で出すのはここまで
export const ROWS = ['am', 1, 2, 3, 4, 5, 6, 7, 'pm'];
export const ROW_LABEL = { am: '朝', pm: '放課後', all: '終日' };

const toMin = (s) => { const [h, m] = String(s || '').split(':').map(Number); return Number.isFinite(h) ? h * 60 + (m || 0) : null; };
export const isTime = (s) => /^\d{1,2}:\d{2}$/.test(s || '');

// 学年（組の設定から。無ければ 1〜3）
const grades = () => { const g = [...new Set(M.classes().map((c) => c.grade).filter(Boolean))].sort((a, b) => a - b); return g.length ? g : [1, 2, 3]; };
// どれかの学年が登校する日か
export const anySchool = (k) => grades().some((g) => C.isSchoolDay(k, C.scopeOfGrade(g)));

// ---------- 予定 ----------
export const plan = (id) => store.get(M.F.plans(), id);
export function plansOn(k) {
  const w = D(k).getDay();
  let school = null;
  const out = [];
  for (const r of store.list(M.F.plans())) {
    if (r.rep === 'w') {
      if (r.w !== w || !r.from || k < r.from || (r.to && k > r.to) || (r.skip || []).includes(k)) continue;
      if (!r.off) { if (school === null) school = anySchool(k); if (!school) continue; }
      out.push(r);
    } else if (r.date === k) out.push(r);
  }
  return out;
}
export const savePlan = (r) => store.put(M.F.plans(), r);
export const removePlan = (id) => store.remove(M.F.plans(), id);
export async function skipDay(id, k, on = true) {
  const r = plan(id);
  if (!r) return;
  const skip = new Set(r.skip || []);
  if (on) skip.add(k); else skip.delete(k);
  const { skip: _s, ...rest } = r;
  await savePlan(skip.size ? { ...rest, skip: [...skip].sort() } : rest);
}
export const newId = () => `p-${uid()}`;

// 時刻 → 週の表の行（朝・1〜7限・放課後）。限の時刻が無い日は、正午より前を朝、あとを放課後にする
function rowOfTime(s, times) {
  const t = toMin(s);
  const ps = Object.keys(times).map(Number).filter((p) => p >= 1 && p <= LAST_P).sort((a, b) => a - b);
  if (!ps.length) return t < 12 * 60 ? 'am' : 'pm';
  if (t < toMin(times[ps[0]].s)) return 'am';
  const last = ps[ps.length - 1];
  if (t >= toMin(times[last].e)) return 'pm';
  let row = ps[0];
  for (const p of ps) if (toMin(times[p].s) <= t) row = p;
  return row;
}

// その日の並び（授業＋予定）。授業は行事で潰れたものを除き、休講は印を付けて残す
// 1件: { type: 'lesson'|'plan', row: 'all'|'am'|1〜7|'pm', min: 並べる順, when: 表示する時（1限・16:30〜18:00・終日）, … }
export function itemsOn(k) {
  const times = C.periodTimes(k);
  const items = [];
  for (const x of R.dayLessons(k)) if (!x.cut) items.push({ type: 'lesson', L: x.L, p: x.p, cancel: !!x.cancel, add: !!x.add });
  for (const r of plansOn(k)) items.push({ type: 'plan', r, p: r.p, s: r.s, e: r.e });
  for (const it of items) {
    if (it.p) {
      const tm = times[it.p];
      it.row = it.p <= LAST_P ? it.p : 'pm';
      it.min = tm ? toMin(tm.s) : 8 * 60 + it.p * 55;
      it.when = it.p <= LAST_P ? `${it.p}限` : tm ? tm.s : `${it.p}限`;
    } else if (isTime(it.s)) {
      it.row = rowOfTime(it.s, times);
      it.min = toMin(it.s);
      it.when = isTime(it.e) ? `${it.s}〜${it.e}` : it.s;
    } else {
      it.row = 'all'; it.min = -1; it.when = '終日';
    }
  }
  return items.sort((a, b) => a.min - b.min || (a.type === 'lesson' ? 0 : 1) - (b.type === 'lesson' ? 0 : 1) || (a.L?.order ?? 99) - (b.L?.order ?? 99));
}

// 「明日の準備」に出す日: 次の登校日（どれかの学年）まで。その間の休みの日は、予定か締切がある日だけ。7日先まで見る
export function nextDays(d) {
  const out = [];
  for (let i = 1; i <= 7; i++) {
    const k = addDays(d, i);
    const school = anySchool(k);
    if (school || itemsOn(k).length || dueOn(k).length) out.push({ k, school });
    if (school) break;
  }
  return out;
}

// ---------- やること ----------
export const todo = (id) => store.get(M.COMMON.todos, id);
const byDue = (a, b) => (a.due || '9999-99-99').localeCompare(b.due || '9999-99-99') || (a.at || 0) - (b.at || 0);
export const openTodos = () => store.list(M.COMMON.todos).filter((t) => !t.done).sort(byDue);
export const doneTodos = (days = 14) => {
  const since = Date.now() - days * 86400000;
  return store.list(M.COMMON.todos).filter((t) => t.done && t.done >= since).sort((a, b) => b.done - a.done);
};
export const dueOn = (k) => openTodos().filter((t) => t.due === k);
export const overdue = () => { const k = todayK(); return openTodos().filter((t) => t.due && t.due < k); };
export const saveTodo = (t) => store.put(M.COMMON.todos, t);
export const removeTodo = (id) => store.remove(M.COMMON.todos, id);
export async function setDone(id, on) {
  const t = todo(id);
  if (!t) return;
  const { done, ...rest } = t;
  await saveTodo(on ? { ...rest, done: Date.now() } : rest);
}
