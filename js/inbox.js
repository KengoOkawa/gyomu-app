// inbox.js — アビーの受け取り箱から届いた変更を取り込む
// アビーはアプリのデータファイルを直接書き換えず、OneDrive のアプリ専用フォルダの inbox/ に変更のファイルを置く。
// 形式: { "format": 1, "title": "…", "note": "…",
//         "changes": [ { "file": "2026/classes", "put": [ {"id": "…", …} ], "delete": ["id", …] } ],
//         "passcodeReset": false, "needs": "0.9.11" }   needs（無くてもよい）: この版以上のアプリだけが受け取る（sync.js）
// put は記録を丸ごと置き換える。イニシャルのファイルには書けない。common/ で書けるのは「やること」だけ（パスコードは passcodeReset だけ）。
// スケジュール帳の予定（<年度>/plans）と、やること（common/todos）は本人も画面で直すので、上書きしないように守る:
//   直す・消すときは、アビーが読んだときの最終更新を base に付ける: { "file": "2026/plans", "put": […], "delete": […], "base": { "id": u } }
//   base が無い、または読んだあとで変わっていれば、その1件は変えずに記録に残す。新しく足すものは、使っていない id で（base はいらない）

import * as store from './store.js';
import { COMMON } from './model.js';
import { KINDS } from './away.js';
import { clean as cleanQuiz } from './quiz.js';
import { md, D, WD, isDateK, isTime } from './util.js';

const ALLOWED = /^\d{4}\/(year|classes|moves|lessons|seats|ttchanges|cal|hrtt|hrttchg|syllabus|quizzes)$/;
const LABEL = { year: '時程・期間', classes: '組', moves: '在籍異動', lessons: '担当授業', seats: '座席配置', ttchanges: '時間割の変更', cal: '年間スケジュール', hrtt: '担任の組の時間割', hrttchg: '担任の組の時間割の変更', syllabus: 'シラバス', quizzes: '小テスト' };
export const BY = 'アビー';

// ---------- 予定・やること（本人も直すもの） ----------
const GUARDED = /^(?:\d{4}\/plans|common\/todos)$/;
const realDate = (k) => { if (!isDateK(k)) return false; const d = D(k); return d.getMonth() + 1 === Number(k.slice(5, 7)) && d.getDate() === Number(k.slice(8)); };
const realTime = (s) => isTime(s) && Number(s.split(':')[0]) < 24 && Number(s.split(':')[1]) < 60;
const isP = (p) => Number.isInteger(p) && p >= 1 && p <= 7;
const pick = (r, keys) => Object.fromEntries(keys.filter((k) => r[k] !== undefined && r[k] !== '').map((k) => [k, r[k]]));

// 使える形にそろえる。おかしければ理由を投げる（画面が壊れないように、入れる前に確かめる）
function cleanPlan(raw, y) {
  const r = pick(raw, ['id', 't', 'date', 'p', 's', 'e', 'rep', 'w', 'from', 'to', 'off', 'skip', 'away', 'ps']);
  const inYear = (k) => realDate(k) && k >= `${y}-04-01` && k <= `${y + 1}-03-31`;
  if (typeof r.t !== 'string' || !r.t.trim()) throw new Error('内容がありません');
  if (r.rep !== undefined && r.rep !== 'w') throw new Error('くり返しの形が違います');
  const start = r.rep ? r.from : r.date;
  if (!inYear(start) || (r.to !== undefined && (!inYear(r.to) || r.to < start))) throw new Error('日付が違います');
  if (r.rep && (D(start).getDay() !== r.w || r.away || r.date)) throw new Error('毎週の予定の形が違います');
  if (r.skip !== undefined && (!Array.isArray(r.skip) || !r.skip.every(realDate))) throw new Error('出さない日の形が違います');
  if (r.away !== undefined && !KINDS.includes(r.away)) throw new Error('いない予定の種類が違います');
  if (!r.rep && !r.away && r.to) throw new Error('2日以上の予定は、1日ずつ分けてください');
  if (r.p !== undefined && (!isP(r.p) || r.away)) throw new Error('限が違います');
  if (r.ps !== undefined && (!r.away || !Array.isArray(r.ps) || !r.ps.length || !r.ps.every(isP))) throw new Error('いない限が違います');
  if ((r.s !== undefined && !realTime(r.s)) || (r.e !== undefined && (!realTime(r.e) || !r.s))) throw new Error('時刻が違います');
  // 時刻は「09:00」の形にそろえる（はじめとおわりを、文字の順でも比べられるように）
  for (const k of ['s', 'e']) if (r[k]) r[k] = r[k].padStart(5, '0');
  if (r.e && r.e <= r.s) throw new Error('おわりの時刻が、はじめより前です');
  if ([r.p, r.ps, r.s].filter((x) => x !== undefined).length > 1) throw new Error('限と時刻の両方があります');
  if (r.away && r.to && r.to !== r.date && (r.ps || r.s)) throw new Error('2日以上いない予定に、限や時刻は付けられません');
  return r;
}
function cleanTodo(raw) {
  const r = pick(raw, ['id', 't', 'due', 'done', 'at']);
  if (typeof r.t !== 'string' || !r.t.trim()) throw new Error('内容がありません');
  if (r.due !== undefined && !realDate(r.due)) throw new Error('期限の日付が違います');
  if (r.done !== undefined && !Number.isFinite(r.done)) throw new Error('完了の時刻が違います');
  return { ...r, at: Number.isFinite(r.at) ? r.at : Date.now() };
}
// 記録に出す短い書き方（例「1/15(金) 16:00 会議」）
function nameOf(r, plan) {
  const t = String(r.t || r.away || r.id);
  if (!plan) return `やること「${t}」${r.due ? `（${md(r.due)}まで）` : ''}${r.done ? '（完了）' : ''}`;
  const day = r.rep ? `毎週${WD[r.w]}曜（${md(r.from)}〜${r.to ? md(r.to) : ''}）` : `${md(r.date)}${r.to && r.to !== r.date ? `〜${md(r.to)}` : ''}`;
  const at = r.ps ? ` ${r.ps.join('・')}限` : r.p ? ` ${r.p}限` : r.s ? ` ${r.s}${r.e ? `〜${r.e}` : ''}` : '';
  return `予定「${day}${at} ${r.away && !t.includes(r.away) ? `${r.away}・` : ''}${t}」`;
}
const body = ({ u, by, at, ...r }) => JSON.stringify(Object.entries(r).sort(([a], [b]) => (a < b ? -1 : 1)));

async function applyGuarded(f, ch, lines) {
  const plan = f !== COMMON.todos;
  const base = ch.base || {};
  const has = (id) => Object.prototype.hasOwnProperty.call(base, id);
  // 直してよければ null、だめなら理由
  const blocked = (id) => {
    const cur = store.records(f).get(id);
    if (!cur) return has(id) ? 'アプリに見つからない' : null;
    if (cur.d) return 'アプリで消してある';
    return has(id) && base[id] === cur.u ? null : 'アビーが読んだあとで、アプリで直してある';
  };
  for (const raw of ch.put || []) {
    if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id) continue;
    let r;
    try { r = plan ? cleanPlan(raw, Number(f.slice(0, 4))) : cleanTodo(raw); } catch (e) { lines.push(`「${String(raw.t || raw.id)}」は入れませんでした（${e.message}）`); continue; }
    const cur = store.get(f, r.id);
    if (cur && cur.by === BY && body(cur) === body(r)) { lines.push(`${nameOf(r, plan)}は入っています`); continue; }   // 取り込みの途中で閉じて、もう一度来たとき
    const ng = blocked(r.id);
    if (ng) { lines.push(`${nameOf(cur || r, plan)}は変えませんでした（${ng}ため）`); continue; }
    if (cur && !plan && raw.at === undefined && cur.at) r.at = cur.at;
    await store.put(f, r, BY);
    lines.push(cur ? `${nameOf(cur, plan)}を直しました → ${nameOf(r, plan)}` : `${nameOf(r, plan)}を足しました`);
  }
  for (const id of ch.delete || []) {
    const cur = store.get(f, id);
    if (!cur) continue;   // もう無い
    const ng = blocked(id);
    if (ng) { lines.push(`${nameOf(cur, plan)}は消しませんでした（${ng}ため）`); continue; }
    await store.remove(f, id, BY);
    lines.push(`${nameOf(cur, plan)}を消しました`);
  }
}

export async function apply(data, logId, fileName) {
  if (!data || data.format !== 1 || !Array.isArray(data.changes)) throw new Error('受け取り箱のファイルの形が違います');
  const lines = [];
  for (const ch of data.changes) {
    const f = String(ch.file || '');
    if (GUARDED.test(f)) { await applyGuarded(f, ch, lines); continue; }
    if (!ALLOWED.test(f)) { lines.push(`「${f}」は取り込めない場所なので飛ばしました`); continue; }
    let puts = (ch.put || []).filter((r) => r && typeof r === 'object' && typeof r.id === 'string' && r.id);
    if (f.endsWith('/quizzes')) {   // 形のおかしい小テストは入れない（画面が壊れないように）
      puts = puts.flatMap((r) => { try { return [cleanQuiz(r, Number(f.slice(0, 4)))]; } catch (e) { lines.push(`小テスト「${String(r.t || r.id)}」は入れませんでした（${e.message}）`); return []; } });
    }
    await store.putMany(f, puts, BY);
    let removed = 0;
    for (const id of ch.delete || []) {
      if (store.get(f, id)) { await store.remove(f, id, BY); removed++; }
    }
    const kind = LABEL[f.split('/')[1]];
    if (puts.length || removed) lines.push(`${kind}: ${puts.length ? `${puts.length}件を入れました` : ''}${puts.length && removed ? '・' : ''}${removed ? `${removed}件を消しました` : ''}`);
  }
  if (data.passcodeReset) {
    await store.remove(COMMON.lock, 'pin', BY);
    lines.push('パスコードを消しました（次に開いたときに新しく決めます）');
  }
  const rec = { id: logId, file: fileName || logId, title: String(data.title || fileName || '受け取り箱'), note: String(data.note || ''), lines, at: Date.now() };
  await store.put(COMMON.inboxlog, rec, BY);
  return rec;
}

export async function logError(logId, fileName, message) {
  await store.put(COMMON.inboxlog, { id: logId, file: fileName, title: fileName, note: '', lines: [`取り込めませんでした: ${message}`], at: Date.now(), error: true }, BY);
}

// 受け取り箱のファイルを inbox-done/ に移せなかったとき、理由を記録に残す（アビーが原因を調べるため。同じ理由なら書き直さない）
export async function noteMove(logId, text) {
  const r = store.get(COMMON.inboxlog, logId);
  if (!r || r.moveErr === text) return;
  const { u, by, ...rest } = r;
  await store.put(COMMON.inboxlog, { ...rest, moveErr: String(text).slice(0, 200), moveAt: Date.now() }, BY);
}

export const log = () => store.list(COMMON.inboxlog).sort((a, b) => (b.at || 0) - (a.at || 0));
