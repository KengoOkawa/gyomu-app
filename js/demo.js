// demo.js — お試しモードの架空のデータ（実在の学校・生徒とは関係ない）

import * as store from './store.js';
import * as M from './model.js';
import * as lock from './lock.js';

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
  await lock.presetDemo(DEMO_PIN);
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
