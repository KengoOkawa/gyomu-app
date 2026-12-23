// lessonrec.js — 授業の記録（その日の授業・出欠・欠課時数・指名のくじ・授業メモ・時間割の変更）
// 授業の1回 = 日付×限×担当授業。何も記録しなければ全員出席。
// 出欠の1件 = 授業の1回×生徒（lsatt-YYYY-MM）。m: 欠課／遅刻／公欠／出停、md: 詳細（DET）、mt: その他の中身
// 指名の1件 = 1回の指名（picks-YYYY-MM）。cyc: 周の番号。x: 周の外（残りが欠課の生徒だけのとき、当たり済みの中から選んだ）

import * as store from './store.js';
import * as M from './model.js';
import { D, uid } from './util.js';
import * as C from './calendar.js';

export const KINDS = ['欠課', '遅刻', '公欠', '出停'];
// 種別ごとの詳細（朝礼・終礼の attendance.js の DET に、保健室を足したもの）
export const DET = {
  欠課: ['保健室', '体調不良', '家事都合', '入院', 'その他'],
  遅刻: ['保健室', '体調不良', '家事都合', 'その他'],
  公欠: ['部活', '遅延', '非常変災', 'その他'],
  出停: ['インフルエンザ', 'コロナ', 'その他'],
};
// 選択肢。前の版で付けた、今の一覧に無い詳細も、外せるように出す
export const detOf = (r) => { const a = DET[r.m] || []; return r.md && !a.includes(r.md) ? [r.md, ...a] : a; };
export const CLS = { 欠課: 'ab', 遅刻: 'la', 公欠: 'off', 出停: 'sus' };
const OUT = ['欠課', '公欠', '出停'];    // その時間いない（遅刻は来ている）
export const isOut = (r) => !!r && OUT.includes(r.m);

const ym = (day) => day.slice(0, 7);
export const sid = (day, p, L) => `${day}|${p}|${L}`;

// ---------- その日の授業（時間割どおり − 休講 ＋ 追加。年間スケジュールで休み・潰れる時間は cut に理由） ----------
export const changesOn = (day) => store.list(M.F.ttchanges()).filter((c) => c.date === day);
export function dayLessons(day) {
  const chg = changesOn(day);
  const w = D(day).getDay();
  const out = [];
  for (const L of M.lessons()) {
    if (!(L.slots || []).some(([sw]) => sw === w)) continue;
    const sc = C.scopeOfLesson(L);
    if (!C.isSchoolDay(day, sc)) continue;
    for (const [sw, p] of L.slots || []) {
      if (sw !== w) continue;
      const cancel = chg.find((c) => c.kind === 'cancel' && c.L === L.id && c.p === p);
      out.push({ L, p, cancel: cancel || null, cut: C.cutReason(day, p, sc) });
    }
  }
  for (const c of chg) {
    if (c.kind !== 'add') continue;
    const L = M.lesson(c.L);
    if (L && !out.some((x) => x.L.id === L.id && x.p === c.p)) out.push({ L, p: c.p, add: c });
  }
  return out.sort((a, b) => a.p - b.p || (a.L.order ?? 99) - (b.L.order ?? 99));
}
export const held = (day) => dayLessons(day).filter((x) => !x.cancel && !x.cut);

export async function setCancel(day, p, L, on) {
  const id = `${day}|${p}|${L}|cancel`;
  if (on) await store.put(M.F.ttchanges(), { id, date: day, p, L, kind: 'cancel' });
  else {
    // 別の時間に移した授業なら、移した先に足したものも消す
    const to = store.get(M.F.ttchanges(), id)?.to;
    if (to) { const add = store.get(M.F.ttchanges(), `${to}|${L}|add`); if (add) await store.remove(M.F.ttchanges(), add.id); }
    await store.remove(M.F.ttchanges(), id);
  }
}
export async function addLesson(day, p, L) {
  await store.put(M.F.ttchanges(), { id: `${day}|${p}|${L}|add`, date: day, p, L, kind: 'add' });
}
export const removeAdded = (c) => store.remove(M.F.ttchanges(), c.id);
// 授業 x（dayLessons の1件＋日付 k）を、別の日・限に移す = もとを休講（to: '移した先の日付|限'）＋移した先に追加
export async function moveLesson(x, day, p) {
  if (x.add) await removeAdded(x.add);
  else await store.put(M.F.ttchanges(), { id: `${x.k}|${x.p}|${x.L.id}|cancel`, date: x.k, p: x.p, L: x.L.id, kind: 'cancel', to: `${day}|${p}` });
  await addLesson(day, p, x.L.id);
}

// ---------- 出欠 ----------
const aid = (day, p, L, key) => `${day}|${p}|${L}|${key}`;
export const rec = (day, p, L, key) => store.get(M.F.lsatt(ym(day)), aid(day, p, L, key));
export const sessionRecs = (day, p, L) => store.list(M.F.lsatt(ym(day))).filter((r) => r.date === day && r.p === p && r.L === L);

export function summary(r) {
  if (!r || !r.m) return '';
  return r.m + (r.md ? `（${r.md}${r.mt ? '：' + r.mt : ''}）` : '');
}

// 記録を変える。出席に戻したら記録を消す
export async function set(day, p, L, key, fn) {
  const cur = { ...(rec(day, p, L, key) || {}) };
  fn(cur);
  for (const f of ['m', 'md', 'mt']) if (cur[f] === undefined || cur[f] === null || cur[f] === '') delete cur[f];
  if (!cur.m) { if (rec(day, p, L, key)) await store.remove(M.F.lsatt(ym(day)), aid(day, p, L, key)); return; }
  await store.put(M.F.lsatt(ym(day)), { id: aid(day, p, L, key), date: day, p, L, key, m: cur.m, md: cur.md, mt: cur.mt });
}

// 欠課時数: 担当授業 L の、from〜to の欠課の回数（生徒キー → 時数）
// 休講にした時間と、年間スケジュールで休み・潰れた時間の記録は数えない（その時間に授業を足してあれば数える）
export function absHours(L, from, to) {
  const out = new Map();
  const chg = store.list(M.F.ttchanges()).filter((c) => c.L === L);
  const added = new Set(chg.filter((c) => c.kind === 'add').map((c) => `${c.date}|${c.p}`));
  const cancelled = new Set(chg.filter((c) => c.kind === 'cancel').map((c) => `${c.date}|${c.p}`));
  const sc = C.scopeOfLesson(M.lesson(L));
  const memo = new Map();
  const dropped = (d, p) => {
    const k = `${d}|${p}`;
    if (cancelled.has(k)) return true;
    if (added.has(k)) return false;
    if (!memo.has(k)) memo.set(k, !C.isSchoolDay(d, sc) || !!C.cutReason(d, p, sc));
    return memo.get(k);
  };
  for (const f of M.monthFiles('lsatt')) {
    const m = f.slice(-7);
    if (m < ym(from) || m > ym(to)) continue;
    for (const r of store.list(f)) {
      if (r.L !== L || r.m !== '欠課' || r.date < from || r.date > to || dropped(r.date, r.p)) continue;
      out.set(r.key, (out.get(r.key) || 0) + 1);
    }
  }
  return out;
}
// 単位数×5・×7・×9 のどこまで達したか（0 なら まだ）
export const level = (h, units) => (units ? [9, 7, 5].find((x) => h >= units * x) || 0 : 0);

// ---------- 指名のくじ ----------
// 担当授業ごとに周を続ける。候補 = 在籍者 − 今の周で当たり済み − その時間いない生徒
export const picksOf = (L) => M.monthFiles('picks').flatMap((f) => store.list(f)).filter((x) => x.L === L).sort((a, b) => a.at - b.at);
export const sessionPicks = (day, p, L) => picksOf(L).filter((x) => x.date === day && x.p === p);

export function cycle(L) {
  const all = picksOf(L);
  const cyc = all.reduce((m, x) => Math.max(m, x.cyc || 1), 1);
  return { cyc, done: new Set(all.filter((x) => (x.cyc || 1) === cyc && !x.x).map((x) => x.key)) };
}

// act: その日の在籍者（生徒の並び）。戻り値 {key, note}（note は知らせること）。選べないときは null
export async function pick(day, p, L, act) {
  const { cyc, done } = cycle(L);
  const present = act.filter((s) => !isOut(rec(day, p, L, s.key)));
  if (!present.length) return { key: null, note: '出席している生徒がいません' };
  let cand = present.filter((s) => !done.has(s.key));
  let useCyc = cyc;
  let x = false;
  let note = '';
  if (!cand.length) {
    if (act.some((s) => !done.has(s.key))) {
      cand = present; x = true;
      note = '残りはこの時間いない生徒だけなので、当たり済みの中から選びました（一巡の途中のまま続きます）';
    } else {
      useCyc = cyc + 1;
      cand = present;
      note = '全員が1回ずつ当たりました。次の一巡を始めます';
    }
  }
  // この時間にもう当たった生徒は、ほかに候補がいれば選ばない
  const today = new Set(sessionPicks(day, p, L).map((h) => h.key));
  const fresh = cand.filter((s) => !today.has(s.key));
  if (fresh.length) cand = fresh;
  const s = cand[Math.floor(Math.random() * cand.length)];
  await store.put(M.F.picks(ym(day)), { id: uid(), L, date: day, p, key: s.key, cyc: useCyc, ...(x ? { x: true } : {}), at: Date.now() });
  return { key: s.key, note };
}

// 直前の1回（この時間の最後の指名）を取り消す
export async function unpick(day, p, L) {
  const h = sessionPicks(day, p, L);
  const last = h[h.length - 1];
  if (!last) return null;
  await store.remove(M.F.picks(ym(last.date)), last.id);
  return last;
}

// ---------- 授業メモ ----------
export const note = (day, p, L) => store.get(M.F.lsnotes(), sid(day, p, L));
export async function setNote(day, p, L, text) {
  if (text) await store.put(M.F.lsnotes(), { id: sid(day, p, L), date: day, p, L, text });
  else if (note(day, p, L)) await store.remove(M.F.lsnotes(), sid(day, p, L));
}
// この時間より前の、いちばん新しいメモ
export function prevNote(day, p, L) {
  return store.list(M.F.lsnotes()).filter((n) => n.L === L && (n.date < day || (n.date === day && n.p < p)))
    .sort((a, b) => b.date.localeCompare(a.date) || b.p - a.p)[0] || null;
}

// この授業の記録が最初にある日（過去の記録の一覧の始まり）
export function firstDate(L) {
  let first = null;
  const see = (d) => { if (d && (!first || d < first)) first = d; };
  for (const f of M.monthFiles('lsatt')) for (const r of store.list(f)) if (r.L === L) see(r.date);
  for (const x of picksOf(L)) see(x.date);
  for (const n of store.list(M.F.lsnotes())) if (n.L === L) see(n.date);
  return first;
}
