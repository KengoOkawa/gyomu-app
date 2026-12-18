// demo.js — お試しモードの架空のデータ（実在の学校・生徒とは関係ない）

import * as store from './store.js';
import * as M from './model.js';
import * as lock from './lock.js';
import { todayK, addDays } from './util.js';
import { isSchoolDay } from './calendar.js';

export const DEMO_PIN = '1234';

export async function seed(Y) {
  let sd = 20261218;
  const R = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const L = 'ABCDEFGHIKMNOSTUWY';
  const ini = () => L[Math.floor(R() * L.length)] + L[Math.floor(R() * L.length)];
  const classes = [
    { id: 'H1-1', name: '1-1', grade: 1, n: 30, groupA: 15, hr: true },
    { id: 'H1-2', name: '1-2', grade: 1, n: 32 },
    { id: 'H2-1', name: '2-1', grade: 2, n: 14, groupA: 6 },
    { id: 'H2-2', name: '2-2', grade: 2, n: 20, groupA: 10 },
    { id: 'H3-1', name: '3-1', grade: 3, n: 30 },
  ];
  await store.putMany(`${Y}/classes`, classes);
  const inis = [];
  for (const c of classes) for (let no = 1; no <= c.n; no++) if (!(c.id === 'H1-2' && no === 32)) inis.push({ id: `${c.id}-${no}`, ini: ini() });
  await store.putMany(`${Y}/initials`, inis);
  await store.putMany(`${Y}/moves`, [
    { id: 'H1-1-9@2026-11-20@転出', key: 'H1-1-9', kind: '転出', date: '2026-11-20' },
    { id: 'H1-2-12@2026-10-01@休学', key: 'H1-2-12', kind: '休学', date: '2026-10-01' },
    { id: 'H1-2-32@2027-01-08@転入', key: 'H1-2-32', kind: '転入', date: '2027-01-08' },
  ]);
  await store.putMany(`${Y}/lessons`, [
    { id: 'L1', label: '1-1', subject: '化学基礎', color: 'chem', units: 2, slots: [[1, 2], [4, 3]], members: [{ cls: 'H1-1' }], order: 1 },
    { id: 'L2', label: '1-2', subject: '化学基礎', color: 'chem', units: 2, slots: [[2, 1], [4, 5]], members: [{ cls: 'H1-2' }], order: 2 },
    { id: 'L3', label: '2年合同', subject: '地学基礎', color: 'earth', units: 2, slots: [[1, 6], [5, 2]], members: [{ cls: 'H2-1', grp: 'A' }, { cls: 'H2-2', grp: 'A' }], order: 3 },
    { id: 'L4', label: '3-1選', subject: '物理基礎', color: 'phys', units: 2, slots: [[3, 1], [5, 4]], members: [{ cls: 'H3-1', nos: [4, 9, 17] }], order: 4 },
    { id: 'L5', label: '1-1', subject: 'LHR', color: '', units: 1, slots: [[5, 6]], members: [{ cls: 'H1-1' }], order: 5 },
  ]);
  const rows = (start, len, brk) => {
    const out = [];
    let t = start;
    const f = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
    for (let p = 1; p <= 7; p++) { out.push({ p, s: f(t), e: f(t + len) }); t += len + (p === 4 ? 45 : brk); }
    return out;
  };
  await store.put(`${Y}/year`, {
    id: 'periods',
    kinds: [
      { id: 'normal', name: '通常', rows: rows(9 * 60, 50, 10) },
      { id: 'shortA', name: '短縮A', rows: rows(9 * 60, 40, 10) },
      { id: 'shortB', name: '短縮B', rows: rows(9 * 60 + 15, 45, 5) },
    ],
  });
  await store.put(`${Y}/year`, {
    id: 'aterms',
    terms: [
      { name: '1学期', from: `${Y}-04-01`, to: `${Y}-07-20` },
      { name: '2学期', from: `${Y}-07-21`, to: `${Y}-12-24` },
      { name: '3学期', from: `${Y}-12-25`, to: `${Y + 1}-03-31` },
    ],
  });
  await seedHomeroom(Y, R);
  await lock.presetDemo(DEMO_PIN);
}

// 担任の組（1-1）の出欠・連絡事項・回収物。日付は開いた日を基準にする
async function seedHomeroom(Y, R) {
  const d = todayK();
  const now = Date.now();
  const at = (min) => now - min * 60000;
  const byMonth = new Map();
  const add = (r) => { const f = `${Y}/hratt-${r.date.slice(0, 7)}`; if (!byMonth.has(f)) byMonth.set(f, []); byMonth.get(f).push({ ...r, id: `${r.date}|${r.key}` }); };
  add({ date: d, key: 'H1-1-4', m: '欠席', md: '体調不良', log: [{ at: at(15), s: '欠席（体調不良）' }] });
  add({ date: d, key: 'H1-1-17', m: '遅刻', log: [{ at: at(14), s: '遅刻' }] });
  add({ date: d, key: 'H1-1-23', m: '公欠', md: '部活', mp: '3限から', log: [{ at: at(13), s: '公欠（部活） 3限から' }] });
  // これまでの分（累計の確かめ用）
  const kinds = ['欠席', '欠席', '遅刻', '遅刻', '遅刻', '公欠', '不明'];
  for (let k = addDays(d, -1), n = 0; k >= `${Y}-04-01` && n < 60; k = addDays(k, -1)) {
    if (!isSchoolDay(k)) continue;
    n++;
    const c = Math.floor(R() * 3);
    for (let i = 0; i < c; i++) {
      const no = 1 + Math.floor(R() * 30);
      if (no === 9) continue;
      const m = kinds[Math.floor(R() * kinds.length)];
      add({ date: k, key: `H1-1-${no}`, m, ...(m === '遅刻' ? { mp: `${1 + Math.floor(R() * 3)}限から` } : {}), ...(R() < 0.15 ? { e: true, ed: '体調不良', ep: '5限から' } : {}), log: [] });
    }
  }
  for (const [f, recs] of byMonth) await store.putMany(f, recs);
  await store.put(`${Y}/hrperiods`, { id: 'demo-p1', key: 'H1-1-12', m: '出停', md: 'インフルエンザ', from: addDays(d, -2), to: addDays(d, 2) });
  await store.putMany(`${Y}/notes`, [
    { id: 'demo-n1', date: d, when: '朝', text: '3限は化学室に集合', dm: false, de: false },
    { id: 'demo-n2', date: d, when: '両', text: '来週の模試の受験票を配る（なくさないこと）', dm: false, de: false },
    { id: 'demo-n3', date: d, when: '朝', text: '自転車置き場の整理', dm: true, de: false },
    { id: 'demo-n4', date: d, when: '終', text: '掃除当番の交代（今週は3班）', dm: false, de: false },
  ]);
  const sub = (nos, k) => Object.fromEntries(nos.map((n) => [n, k]));
  const all = Array.from({ length: 30 }, (_, i) => i + 1).filter((n) => n !== 9);
  await store.putMany(`${Y}/items`, [
    { id: 'demo-i1', cls: 'H1-1', kind: '回収', title: '進路希望調査票', due: d, sub: sub(all.filter((n) => ![3, 8, 14, 22].includes(n)), d) },
    { id: 'demo-i2', cls: 'H1-1', kind: '回収', title: '保護者面談の希望日', due: addDays(d, -3), sub: sub(all.filter((n) => ![5, 27].includes(n)), addDays(d, -3)) },
    { id: 'demo-i3', cls: 'H1-1', kind: 'タスク', title: '生活アンケートに回答（Forms）', due: addDays(d, 6), sub: sub(all.filter((n) => n % 4), d) },
    { id: 'demo-i4', cls: 'H1-1', kind: '回収', title: '修学旅行の保険書類', due: addDays(d, 10), sub: {} },
  ]);
}

// 受け取り箱の試し（アビーが置くファイルと同じ形）
export function sampleInbox(Y) {
  return {
    format: 1,
    title: 'お試し: 担当授業を1つ足す',
    note: '架空の変更です',
    changes: [
      { file: `${Y}/lessons`, put: [{ id: 'L6', label: '1-1', subject: '化学演習', color: 'chem', units: 1, slots: [[3, 5]], members: [{ cls: 'H1-1' }], order: 6 }] },
    ],
  };
}

export const resetFiles = () => M.fileList();
