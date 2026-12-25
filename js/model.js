// model.js — 組・名簿・担当授業・座席の読み方
// 生徒キー＝組＋番号（例 'H1-2-5'）。在籍は異動の記録（日付つき）から、その日ごとに計算する。

import * as store from './store.js';
import { todayK } from './util.js';

export let Y = 2026;
export const setYear = (y) => { Y = y; };

// OneDrive のアプリ専用フォルダの中のファイル（.json を付けて置く）
export const F = {
  year: () => `${Y}/year`,          // 時程・ターム（シラバスの区切り）・出欠記録上の学期
  classes: () => `${Y}/classes`,    // 組（人数・担任・A/B の分かれ目）
  moves: () => `${Y}/moves`,        // 在籍異動（転入・転出・休学・復学・退学）
  initials: () => `${Y}/initials`,  // イニシャル（アビーは読まない）
  lessons: () => `${Y}/lessons`,    // 担当授業
  seats: () => `${Y}/seats`,        // 座席配置
  hratt: (ym) => `${Y}/hratt-${ym}`, // 担任の出欠（月ごと。ym は 'YYYY-MM'）
  hrperiods: () => `${Y}/hrperiods`, // 担任の出欠の期間の登録（出停・入院など）
  hrdone: () => `${Y}/hrdone`,      // 朝礼・終礼の記録完了の印
  notes: () => `${Y}/notes`,        // 連絡事項
  items: () => `${Y}/items`,        // 回収物・生徒タスク
  lsatt: (ym) => `${Y}/lsatt-${ym}`, // 授業の出欠（月ごと）
  picks: (ym) => `${Y}/picks-${ym}`, // 指名（月ごと）
  lsnotes: () => `${Y}/lsnotes`,    // 授業メモ
  ttchanges: () => `${Y}/ttchanges`, // 担当授業の時間割の変更（休講・追加）
  cal: () => `${Y}/cal`,            // 年間スケジュール（休み・登校日・考査・行事・教員の予定・時程）
  hrtt: () => `${Y}/hrtt`,          // 担任の組の時間割（版つき）
  hrttchg: () => `${Y}/hrttchg`,    // 担任の組の時間割の変更
  syllabus: () => `${Y}/syllabus`,  // シラバス（シラバス×ターム → 回ごとの内容・小テスト）
  lsplan: () => `${Y}/lsplan`,      // 授業の延期・回の合わせ（授業1回ごと）
  plans: () => `${Y}/plans`,        // スケジュール帳の予定（1回だけ・毎週・出張や年休）
  selfstudy: () => `${Y}/selfstudy`, // 出張・年休の時間の授業（自習課題と、準備ができたか）
  quizzes: () => `${Y}/quizzes`,    // 小テスト（問題・正答・正答率。アビーだけが書く）
  meetings: () => `${Y}/meetings`,  // 三者面談などの日程（面談と、生徒ごとの枠）
};
export const COMMON = { lock: 'common/lock', inboxlog: 'common/inboxlog', todos: 'common/todos' };   // todos: やること（年度をまたいで残す）
// 同期するファイル。月ごとのファイルは、今月のぶんだけ挙げる（ほかの月は、OneDrive のフォルダの中身から見つける）
export const fileList = () => {
  const ym = todayK().slice(0, 7);
  return [COMMON.lock, COMMON.inboxlog, COMMON.todos,
    ...['year', 'classes', 'moves', 'initials', 'lessons', 'seats', 'hrperiods', 'hrdone', 'notes', 'items', 'lsnotes', 'ttchanges', 'cal', 'hrtt', 'hrttchg', 'syllabus', 'lsplan', 'plans', 'selfstudy', 'meetings', 'quizzes'].map((k) => F[k]()),
    F.hratt(ym), F.lsatt(ym), F.picks(ym)];
};
// 月ごとのファイルのうち、端末の中にあるもの（prefix は 'lsatt' など）
export const monthFiles = (prefix) => store.fileNames().filter((f) => f.startsWith(`${Y}/${prefix}-`));

// 年度の設定から、出欠記録上の学期（{name, from, to} の並び）
export const aterms = () => (store.get(F.year(), 'aterms')?.terms || []).filter((t) => t && t.from && t.to);
export const yearStart = () => `${Y}-04-01`;
export const yearEnd = () => `${Y + 1}-03-31`;

export const MOVE_KINDS = ['転入', '転出', '休学', '復学', '退学'];

export const skey = (cls, no) => `${cls}-${no}`;

const byClass = (a, b) => (a.grade || 0) - (b.grade || 0) || String(a.name).localeCompare(String(b.name), 'ja', { numeric: true });
export const classes = () => store.list(F.classes()).sort(byClass);
export const cls = (id) => store.get(F.classes(), id);
export const clsName = (id) => cls(id)?.name || String(id).replace(/^H/, '');
export const hrClasses = () => classes().filter((c) => c.hr);

export const initial = (key) => store.get(F.initials(), key)?.ini || '';

export function movesOf(key) {
  return store.list(F.moves()).filter((m) => m.key === key)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.u || 0) - (b.u || 0));
}

// その日の在籍の状態: in（在籍）／out（転出・退学）／leave（休学）／notyet（転入より前）
export function status(key, day) {
  const ms = movesOf(key);
  const inMove = ms.find((m) => m.kind === '転入');
  if (inMove && day < inMove.date) return 'notyet';
  let s = 'in';
  for (const m of ms) {
    if (m.date > day) break;
    if (m.kind === '転出' || m.kind === '退学') s = 'out';
    else if (m.kind === '休学') s = 'leave';
    else s = 'in';
  }
  return s;
}
export const STATUS_TAG = { out: '', leave: '休学', notyet: '転入前' };

export const group = (c, no) => (c && c.groupA ? (no <= c.groupA ? 'A' : 'B') : '');

const student = (c, clsId, no, day) => {
  const key = skey(clsId, no);
  return { key, cls: clsId, no, ini: initial(key), st: status(key, day), grp: group(c, no) };
};

// 組の番号の並び。ふつうは 1〜人数。1から順でない組（選択の生徒だけの組など）は、nos に番号を並べて持つ
export const nosOf = (c) => (c?.nos?.length ? c.nos : Array.from({ length: c?.n || 0 }, (_, i) => i + 1));
export const sortNos = (nos) => [...new Set(nos)].sort((a, b) => a - b);
// 番号の並びを、組の記録に入れる形にする（1から順なら nos は持たない）
export const packNos = (list) => { const nos = sortNos(list); return { n: nos.length, nos: nos.every((v, i) => v === i + 1) ? null : nos }; };

// 組の全員（人数が未設定の組＝選択の生徒しか分からない組は、空になる）
export function students(clsId, day) {
  const c = cls(clsId);
  if (!c) return [];
  return nosOf(c).map((no) => student(c, clsId, no, day));
}
export const active = (list) => list.filter((s) => s.st === 'in');

// 担当授業
export const lessons = () => store.list(F.lessons())
  .sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || String(a.label).localeCompare(String(b.label), 'ja', { numeric: true }));
export const lesson = (id) => store.get(F.lessons(), id);

// 対象: [{cls}] 組まるごと／[{cls, grp:'A'}] 組のAだけ／[{cls, nos:[…]}] 選んだ番号だけ
export function lessonStudents(L, day) {
  const out = [];
  for (const m of L.members || []) {
    if (m.nos) { for (const no of m.nos) out.push(student(cls(m.cls), m.cls, no, day)); continue; }
    for (const s of students(m.cls, day)) {
      if (m.grp && s.grp !== m.grp) continue;
      out.push(s);
    }
  }
  return out;
}
export const isMixed = (L) => new Set((L.members || []).map((m) => m.cls)).size > 1;
export function membersLabel(L) {
  return (L.members || []).map((m) => {
    const c = clsName(m.cls);
    if (m.grp) return `${c}${m.grp}`;
    if (m.nos) return `${c}の${m.nos.join('・')}番`;
    return `${c}全員`;
  }).join('、');
}

// 生徒の表示名（混ざる授業では組も付ける）
export const stuLabel = (s, withCls) => (withCls ? `${clsName(s.cls)}-` : '') + s.no;

// 座席の対象: 担任の組と、担当授業
export function seatTargets(day) {
  return [
    ...hrClasses().map((c) => ({ id: c.id, name: `${c.name}（担任）`, mixed: false, mem: students(c.id, day) })),
    ...lessons().map((L) => ({ id: L.id, name: `${L.label} ${L.subject}`, mixed: isMixed(L), mem: lessonStudents(L, day) })),
  ];
}
export const seatLayouts = (tgt) => store.list(F.seats()).filter((l) => l.tgt === tgt).sort((a, b) => b.from.localeCompare(a.from));
