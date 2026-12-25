// quiz.js — 小テスト（Forms で行い、問題・正答・正答率をアビーが受け取り箱から入れる。アプリでは見るだけ）
// 1件 = フォーム1つ（担当授業1つの1回分）:
//   { id, L: 担当授業, date, p, t: 題, qs: [{ q: 問題文, ch: [選択肢], a: 正解の番号（0から）か、正解の文字 }],
//     live: Forms の集計画面のURL, n: 答えた人数, ok: [問題ごとの正解の人数] }
// n・ok は、アビーが採点し直した確定の数。まだなら無い。生徒1人ずつの得点は、ここには入れない（スマホにも届くファイルのため）

import * as store from './store.js';
import * as M from './model.js';
import { isDateK, D, todayK, toMin } from './util.js';
import * as C from './calendar.js';

export const LOW = 0.6;   // これより低い正答率に色を付ける
const KANA = 'アイウエオカキク';
export const mark = (i) => KANA[i] || String(i + 1);

export const list = () => store.list(M.F.quizzes());
export const get = (id) => store.get(M.F.quizzes(), id);
export const at = (k, p, L) => list().find((r) => r.date === k && r.p === p && r.L === L) || null;
export const answer = (q) => (typeof q.a === 'number' ? `${mark(q.a)}　${q.ch?.[q.a] ?? ''}` : String(q.a));
// 問題 i の正答率（0〜1）。まだ集計していなければ null
export const rate = (r, i) => (r.n > 0 && Array.isArray(r.ok) ? r.ok[i] / r.n : null);
export const average = (r) => (r.n > 0 && Array.isArray(r.ok) ? r.ok.reduce((a, b) => a + b, 0) / (r.n * r.qs.length) : null);

// その授業が始まったか（始まる前の問題と正答は、一覧に並べない。タップすれば見られる）
export function started(r, now = new Date()) {
  const t = todayK();
  if (r.date !== t) return r.date < t;
  const s = toMin(C.periodTimes(r.date)[r.p]?.s);
  return s === null || now.getHours() * 60 + now.getMinutes() >= s;
}

// 開いてよいリンクは Microsoft Forms だけ
export function liveUrl(v) {
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && ['forms.cloud.microsoft', 'forms.office.com', 'forms.microsoft.com'].includes(u.hostname) ? u.href : '';
  } catch { return ''; }
}

// 受け取り箱から入れる前に、形を確かめてそろえる。おかしければ理由を投げる
export function clean(raw, y) {
  const str = (v) => typeof v === 'string' && v.trim() !== '';
  const int = (v) => Number.isInteger(v) && v >= 0;
  const { id, L, date, p, t, qs, live, n, ok } = raw;
  if (!str(t)) throw new Error('題がありません');
  if (!str(L)) throw new Error('担当授業がありません');
  if (!isDateK(date) || D(date).getDate() !== Number(date.slice(8)) || date < `${y}-04-01` || date > `${y + 1}-03-31`) throw new Error('日付が違います');
  if (!int(p) || p < 1 || p > 8) throw new Error('限が違います');
  if (!Array.isArray(qs) || !qs.length) throw new Error('問題がありません');
  const q2 = qs.map((q, i) => {
    const no = `問${i + 1}の`;
    if (!q || !str(q.q)) throw new Error(`${no}問題文がありません`);
    if (q.ch !== undefined && (!Array.isArray(q.ch) || q.ch.length < 2 || q.ch.length > KANA.length || !q.ch.every(str))) throw new Error(`${no}選択肢が違います`);
    if (q.ch ? !(int(q.a) && q.a < q.ch.length) : !str(q.a)) throw new Error(`${no}正解が違います`);
    return q.ch ? { q: q.q, ch: q.ch, a: q.a } : { q: q.q, a: q.a };
  });
  const r = { id, L, date, p, t, qs: q2 };
  if (live !== undefined) { r.live = liveUrl(live); if (!r.live) throw new Error('集計速報のリンクが Forms のものではありません'); }
  if ((n === undefined) !== (ok === undefined)) throw new Error('人数と正解の数は、両方いります');
  if (n !== undefined) {
    if (!int(n) || !Array.isArray(ok) || ok.length !== qs.length || !ok.every((x) => int(x) && x <= n)) throw new Error('正解の人数が違います');
    Object.assign(r, { n, ok });
  }
  return r;
}
