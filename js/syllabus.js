// syllabus.js — シラバスと授業の進度（授業内容・延期・考査までの回数）
// シラバス = 学年×コース×科目ごとの、ターム（5区分）別の「1回目・2回目…」の内容。担当授業は L.syl でシラバスを指す
//   （無ければ「高1 化学基礎」のように学年と科目で決まる。同じシラバスを複数の担当授業が使える）。
// 進度 = 担当授業の、そのタームの授業（時間割どおり − 休講・行事 ＋ 追加）を日付順に並べ、シラバスの1回目から当てはめる。
// 出張・年休で自習になる授業（away.js）は、シラバスの回を使わない（「自習でこの回をやる」にしたものだけ使う）。
// シラバスを使わない担当授業（LHR など）は L.nosyl: true。
// 授業1回ごとの記録（lsplan）: post 延期（shift 後ろにずらす／merge まとめてやる）、n その時間を第n回にする（回を合わせる）。

import * as store from './store.js';
import * as M from './model.js';
import * as C from './calendar.js';
import * as AW from './away.js';
import { at as quizAt } from './quiz.js';
import { D, addDays } from './util.js';

export const TERM_IDS = ['t1', 't2', 't3', 't4', 't5'];
export const TERM_NAMES = ['１学期中間', '１学期期末', '２学期中間', '２学期期末', '学年末'];

// ---------- ターム（year.json の terms: {terms: [{id, name, from, to}]}） ----------
export const terms = () => (store.get(M.F.year(), 'terms')?.terms || []).filter((t) => t && t.id && t.from && t.to);
export const term = (id) => terms().find((t) => t.id === id) || null;
export const termOf = (k) => terms().find((t) => t.from <= k && k <= t.to) || null;
export async function setTerms(list) {
  await store.put(M.F.year(), { id: 'terms', terms: list });
}

// ---------- シラバス（syllabus.json。id は「シラバス|ターム」、items: [{t: 内容, q: 小テスト}]） ----------
export function sylId(L) {
  if (L.syl) return L.syl;
  const g = M.cls(L.members?.[0]?.cls)?.grade;
  return `${g ? `高${g} ` : ''}${L.subject}`;
}
export const usersOf = (syl) => M.lessons().filter((L) => sylId(L) === syl);
const sid = (syl, tid) => `${syl}|${tid}`;
export const sylRec = (syl, tid) => store.get(M.F.syllabus(), sid(syl, tid));
export const items = (syl, tid) => sylRec(syl, tid)?.items || [];
export const sylTerms = (syl) => store.list(M.F.syllabus()).filter((r) => r.syl === syl && (r.items || []).length);
export async function setItems(syl, tid, list) {
  if (list.length) await store.put(M.F.syllabus(), { id: sid(syl, tid), syl, term: tid, items: list });
  else if (sylRec(syl, tid)) await store.remove(M.F.syllabus(), sid(syl, tid));
}
// 書くときの形: 1行に1回。小テストのある回は「｜」のあとに書く
export const toLines = (list) => list.map((x) => x.t + (x.q ? `｜${x.q}` : '')).join('\n');
export function fromLines(text) {
  return String(text || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean).map((s) => {
    const i = s.search(/[｜|]/);
    if (i < 0) return { t: s };
    const t = s.slice(0, i).trim();
    const q = s.slice(i + 1).trim();
    return q ? { t: t || '（内容なし）', q } : { t: t || '（内容なし）' };
  });
}

// ---------- 授業1回ごとの延期・回の合わせ（lsplan.json。id は「日付|限|担当授業」） ----------
const pid = (k, p, L) => `${k}|${p}|${L}`;
export const planRec = (k, p, L) => store.get(M.F.lsplan(), pid(k, p, L));
export async function setPlan(k, p, L, fn) {
  const cur = { ...(planRec(k, p, L) || {}) };
  fn(cur);
  const rec = { id: pid(k, p, L), date: k, p, L };
  if (cur.post === 'shift' || cur.post === 'merge') rec.post = cur.post;
  if (Number(cur.n) > 0) rec.n = Number(cur.n);
  if (!rec.post && !rec.n) { if (planRec(k, p, L)) await store.remove(M.F.lsplan(), rec.id); return; }
  await store.put(M.F.lsplan(), rec);
}

// ---------- 担当授業の授業の並び（from〜to。休講・行事で潰れた時間は除き、足した授業は入れる） ----------
export function occurrences(L, from, to) {
  const sc = C.scopeOfLesson(L);
  const chg = store.list(M.F.ttchanges()).filter((c) => c.L === L.id && c.date >= from && c.date <= to);
  const cancel = new Set(chg.filter((c) => c.kind === 'cancel').map((c) => `${c.date}|${c.p}`));
  const ws = new Set((L.slots || []).map(([w]) => w));
  const out = [];
  for (let k = from; k <= to; k = addDays(k, 1)) {
    const w = D(k).getDay();
    if (!ws.has(w) || !C.isSchoolDay(k, sc)) continue;
    for (const [sw, p] of L.slots || []) if (sw === w && !cancel.has(`${k}|${p}`) && !C.cutReason(k, p, sc)) out.push({ k, p });
  }
  for (const c of chg) if (c.kind === 'add' && !out.some((o) => o.k === c.date && o.p === c.p)) out.push({ k: c.date, p: c.p, add: true });
  return out.sort((a, b) => a.k.localeCompare(b.k) || a.p - b.p);
}

// 進度: そのタームの授業に、シラバスの回を当てはめる
//   延期「後ろにずらす」→ 次の授業も同じ回（前回の続き）。「まとめてやる」→ 次の授業に「前回の残り」と次の回を並べる（回は1つ進む）
//   「第n回にする」→ その授業から第n回として数え直す
//   over: {k, p, post} 延期を選んだときにどうなるかを見るため、1回分だけ差し替える。{k, p, adv} なら、自習の時間も回を使うものとして見る
//   out: シラバスの回を当てはめた授業　selfs: 自習で回を使わない授業 [{k, p, self}]
export function plan(L, T, over = null) {
  const syl = sylId(L);
  const list = items(syl, T.id);
  const occ = occurrences(L, T.from, T.to);
  const recs = new Map(store.list(M.F.lsplan()).filter((r) => r.L === L.id && r.date >= T.from && r.date <= T.to).map((r) => [`${r.date}|${r.p}`, r]));
  let i = 0;
  let carry = null;
  let again = false;
  const out = [];
  const selfs = [];
  const aw = AW.awayPlans();
  for (const o of occ) {
    let r = recs.get(`${o.k}|${o.p}`) || null;
    const ov = over && over.k === o.k && over.p === o.p ? over : null;
    if (ov && 'post' in ov) r = { ...(r || {}), post: ov.post };
    if (r?.n) { i = r.n - 1; carry = null; again = false; }
    const self = aw.length ? AW.selfAt(o.k, o.p, L.id, aw) : null;
    if (self && !self.adv && !ov?.adv) { selfs.push({ ...o, self }); continue; }
    const parts = [];
    if (carry !== null) parts.push({ i: carry, carry: true });
    parts.push({ i, again });
    carry = null;
    again = false;
    out.push({ ...o, parts, n: i + 1, post: r?.post || null, set: r?.n || null, self });
    if (r?.post === 'shift') again = true;
    else if (r?.post === 'merge') { carry = i; i++; }
    else i++;
  }
  return { syl, list, out, selfs, short: list.length - i, T };
}
export const partText = (list, i) => (i < list.length ? list[i].t : '予備（シラバスの外）');
export const quizLabel = (q) => (/^小テスト/.test(q) ? q : `小テスト ${q}`);
export const quizOf = (list, e) => e.parts.filter((x) => !x.carry && !x.again).map((x) => list[x.i]?.q).find(Boolean) || '';

// その日その時間の内容（朝礼・終礼の予定に出す短い形）。シラバスが無い・タームの外・自習で回を使わないなら null
export function contentAt(L, k, p, over = null) {
  if (!L || L.nosyl) return null;
  const T = termOf(k);
  if (!T) return null;
  const pl = plan(L, T, over);
  if (!pl.list.length) return null;
  const e = pl.out.find((o) => o.k === k && o.p === p);
  if (!e) return null;
  const text = e.parts.map((pt) => (pt.carry ? '前回の残り＋' : `第${pt.i + 1}回 ${partText(pl.list, pt.i)}${pt.again ? '（続き）' : ''}`)).join('');
  const q = quizAt(k, p, L.id)?.t || quizOf(pl.list, e);
  return { text, quiz: q ? quizLabel(q) : '' };
}

// 自習にしなければ、その時間にやる回
export const peek = (L, k, p) => contentAt(L, k, p, { k, p, adv: true })?.text || '';

// そのタームの考査（担当授業の学年に当たる、ターム内の最初の考査）
export function examOf(L, T) {
  const sc = C.scopeOfLesson(L);
  const ex = C.calList().filter((r) => r.kind === 'exam' && r.from >= T.from && r.from <= T.to && C.hits(r, sc)).sort((a, b) => a.from.localeCompare(b.from))[0];
  return ex ? { name: ex.name || `${T.name}考査`, from: ex.from } : { name: `${T.name}考査`, from: null };
}

// その授業の時間の内容（過去の記録の一覧用）。キーは「日付|限」
export function contentMap(L, from, to) {
  const m = new Map();
  for (const T of terms()) {
    if (T.to < from || T.from > to) continue;
    const pl = plan(L, T);
    if (!pl.list.length) continue;
    for (const e of pl.out) m.set(`${e.k}|${e.p}`, { e, list: pl.list });
  }
  return m;
}
