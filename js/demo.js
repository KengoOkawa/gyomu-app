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
  await seedLessons(Y, R);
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

// 授業の出欠・メモ・指名（これまでの分）。1-1 化学基礎の 6番は欠課10時間（×5に達した）、11番は9時間（あと1回で×5）
async function seedLessons(Y, R) {
  const d = todayK();
  const lessons = store.list(`${Y}/lessons`);
  const files = new Map();
  const put = (pre, r) => { const k = `${Y}/${pre}-${r.date.slice(0, 7)}`; if (!files.has(k)) files.set(k, []); files.get(k).push(r); };
  const sessions = [];
  for (let k = addDays(d, -1), n = 0; k >= `${Y}-04-01` && n < 50; k = addDays(k, -1)) {
    if (!isSchoolDay(k)) continue;
    n++;
    const w = new Date(`${k}T00:00:00`).getDay();
    for (const L of lessons) for (const [sw, p] of L.slots || []) if (sw === w) sessions.push({ k, p, L });
  }
  sessions.reverse();   // 古い順
  const memos = {
    L1: ['物質量（mol）の導入。次回は練習問題から', '実験: 炎色反応。レポートは次回回収', '問題演習。小テストの範囲を予告', '前回の続き。教科書の章末問題まで'],
    L3: ['プレートの動き。次回は地震の分布', '岩石の観察。スケッチは次回まで', '問題演習。小テストの範囲を予告'],
  };
  const notes = [];
  const forced = { 'H1-1-6': 10, 'H1-1-11': 9 };
  const forcedDone = {};
  const cyc = new Map();   // 担当授業 → {n: 周の番号, done: 当たり済み}
  let at = Date.now() - sessions.length * 3600000;
  let pk = 0;
  for (const { k, p, L } of sessions) {
    at += 3600000;
    const mem = M.lessonStudents(L, k).filter((s) => s.st === 'in');
    const base = { date: k, p, L: L.id };
    const absent = new Set();
    if (L.id === 'L1') {
      for (const [key, n] of Object.entries(forced)) {
        if ((forcedDone[key] || 0) >= n) continue;
        forcedDone[key] = (forcedDone[key] || 0) + 1;
        put('lsatt', { ...base, id: `${k}|${p}|L1|${key}`, key, m: '欠課', ...(R() < 0.3 ? { md: '保健室' } : {}) });
        absent.add(key);
      }
    }
    const c = Math.floor(R() * 2.2);
    for (let i = 0; i < c && mem.length; i++) {
      const s = mem[Math.floor(R() * mem.length)];
      if (forced[s.key] !== undefined || absent.has(s.key)) continue;
      const m = ['欠課', '遅刻', '遅刻', '公欠'][Math.floor(R() * 4)];
      put('lsatt', { ...base, id: `${k}|${p}|${L.id}|${s.key}`, key: s.key, m });
      if (m !== '遅刻') absent.add(s.key);
    }
    if ((L.id === 'L1' || L.id === 'L3') && R() < 0.6) notes.push({ ...base, id: `${k}|${p}|${L.id}`, text: memos[L.id][Math.floor(R() * memos[L.id].length)] });
    // 指名: アプリと同じきまり（全員が1回当たるまで同じ人は出ない。その時間いない生徒は選ばない）
    if (L.id === 'L1' || L.id === 'L4') {
      if (!cyc.has(L.id)) cyc.set(L.id, { n: 1, done: new Set() });
      const st = cyc.get(L.id);
      const n = L.id === 'L4' ? 1 : Math.floor(R() * 3);
      for (let i = 0; i < n; i++) {
        let cand = mem.filter((s) => !absent.has(s.key) && !st.done.has(s.key));
        if (!cand.length) {
          if (mem.some((s) => !st.done.has(s.key))) continue;
          st.n++; st.done.clear();
          cand = mem.filter((s) => !absent.has(s.key));
        }
        const s = cand[Math.floor(R() * cand.length)];
        if (!s) continue;
        st.done.add(s.key);
        put('picks', { ...base, id: `demo-pk${++pk}`, key: s.key, cyc: st.n, at: at + i * 60000 });
      }
    }
  }
  for (const [f, recs] of files) await store.putMany(f, recs);
  await store.putMany(`${Y}/lsnotes`, notes);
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
