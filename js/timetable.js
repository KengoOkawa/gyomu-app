// timetable.js — 担任の組の時間割（版つき）と、その変更
// 時間割の1件（hrtt）= { id: '組|適用開始日', cls, from, days: { '1': ['英語', '体育', …], … } }
//   days は 曜日（1=月 … 5=金）→ 1限からの並び。A・B で違う時間は { A: '…', B: '…' }。空の時間は ''
//   同じ組に版が複数あれば、その日より前でいちばん新しい適用開始日のものを使う
// 変更の1件（hrttchg）= { id: '日付|組|限', date, cls, p, to: '変更後の科目', t: '説明（例「英C → 数Ⅱ（3限と入れ替え）」）', grp?: 'A' | 'B' }
//   教務の時間割変更（PDF）を、アビーが受け取り箱から入れる

import * as store from './store.js';
import * as M from './model.js';
import * as C from './calendar.js';
import { D } from './util.js';

export function ttOf(clsId, day) {
  return store.list(M.F.hrtt())
    .filter((r) => r.cls === clsId && (!r.from || r.from <= day))
    .sort((a, b) => String(b.from || '').localeCompare(String(a.from || '')))[0] || null;
}
export const changesOn = (clsId, day) => store.list(M.F.hrttchg())
  .filter((r) => r.cls === clsId && r.date === day)
  .sort((a, b) => a.p - b.p || String(a.grp || '').localeCompare(String(b.grp || '')));
export const hasTimetable = (clsId) => store.list(M.F.hrtt()).some((r) => r.cls === clsId);

// その日の並び: [{ p, s: 科目 または {A, B}, chg: [変更], cut: 潰れている理由 }]。登校日でなければ null
export function dayRow(c, day) {
  const sc = C.scopeOfClass(c);
  if (!C.isSchoolDay(day, sc)) return null;
  const tt = ttOf(c.id, day);
  const base = tt?.days?.[D(day).getDay()] || [];
  const chg = changesOn(c.id, day);
  const n = Math.max(base.length, ...chg.map((x) => Number(x.p) || 0), 0);
  const out = [];
  for (let p = 1; p <= n; p++) out.push({ p, s: base[p - 1] ?? '', chg: chg.filter((x) => Number(x.p) === p), cut: C.cutReason(day, p, sc) });
  return out;
}
