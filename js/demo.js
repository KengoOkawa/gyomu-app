// demo.js — お試しモードの架空のデータ（実在の学校・生徒とは関係ない）

import * as store from './store.js';
import * as M from './model.js';
import * as lock from './lock.js';
import { todayK, addDays } from './util.js';
import * as C from './calendar.js';
import * as S from './syllabus.js';
import * as LR from './lessonrec.js';
import * as AW from './away.js';
import * as MT from './meetings.js';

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
    { id: 'L5', label: '1-1', subject: 'LHR', color: '', units: 1, slots: [[5, 6]], members: [{ cls: 'H1-1' }], order: 5, nosyl: true },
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
  await seedCalendar(Y);
  await seedHomeroom(Y, R);
  await seedLessons(Y, R);
  await seedSyllabus(Y);
  await seedQuizzes(Y);
  await seedPlans(Y);
  await seedMeetings();
  await lock.presetDemo(DEMO_PIN);
}

// 年間スケジュールと担任の組の時間割（架空）。長期休業などは日付で決め、いくつかの行事は開いた日を基準に置く
async function seedCalendar(Y) {
  const y1 = Y + 1;
  const cal = [
    { id: 'demo-c1', from: `${Y}-12-24`, name: '終業式', kind: 'event', cut: true },
    { id: 'demo-c2', from: `${Y}-12-25`, to: `${y1}-01-07`, name: '冬休み', kind: 'off' },
    { id: 'demo-c3', from: `${y1}-01-08`, name: '始業式', kind: 'event', cut: true },
    { id: 'demo-c4', from: `${y1}-01-20`, to: `${y1}-01-22`, name: '卒業考査', kind: 'exam', g: [3] },
    { id: 'demo-c5', from: `${y1}-01-25`, to: `${y1}-02-28`, name: '家庭学習期間', kind: 'off', g: [3] },
    { id: 'demo-c6', from: `${y1}-02-10`, name: '入試（生徒は休み）', kind: 'off' },
    { id: 'demo-c7', from: `${y1}-02-24`, to: `${y1}-02-26`, name: '学年末考査', kind: 'exam', g: [1, 2] },
    { id: 'demo-c8', from: `${y1}-03-01`, name: '卒業式', kind: 'school', g: [3], cut: true },
    { id: 'demo-c9', from: `${y1}-03-01`, name: '卒業式（在校生は休み）', kind: 'off', g: [1, 2] },
    { id: 'demo-c10', from: `${y1}-03-19`, name: '修了式', kind: 'event', cut: true },
    { id: 'demo-c11', from: `${y1}-03-20`, to: `${y1}-03-31`, name: '春休み', kind: 'off' },
    { id: 'demo-c12', from: `${y1}-01-30`, name: '学校説明会の手伝い（登校日）', kind: 'school', g: [1, 2], cut: true },
    { id: 'demo-c13', from: `${y1}-02-05`, name: '球技大会', kind: 'event', cut: [5, 6, 7] },
    { id: 'demo-c14', from: `${y1}-01-13`, name: '職員会議', kind: 'staff' },
    { id: 'demo-n1', kind: 'count', ym: `${y1}-01`, n: { 1: 17, 2: 17, 3: 12 } },
  ];
  // 開いた日の近くに、行事・時程・要確認の例を置く（休みの日には置かない）
  const near = [];
  let k = todayK();
  for (let i = 0; i < 40 && near.length < 4; i++) { k = addDays(k, 1); const w = new Date(`${k}T00:00:00`).getDay(); if (w >= 1 && w <= 5 && k < `${Y}-12-24` || (k > `${y1}-01-08` && w >= 1 && w <= 5)) near.push(k); }
  if (near[0]) cal.push({ id: 'demo-r1', from: near[0], name: '避難訓練', kind: 'event', cut: [6] });
  if (near[1]) cal.push({ id: 'demo-r2', from: near[1], name: '職員研修', kind: 'staff' });
  if (near[2]) cal.push({ id: 'demo-r3', from: near[2], name: '校外学習', kind: 'event', g: [1], cut: true, chk: 1 });
  const wed = near.find((x) => new Date(`${x}T00:00:00`).getDay() === 3);
  if (wed) cal.push({ id: 'demo-r4', from: wed, kind: 'pk', pk: 'shortA', name: '' });
  await store.putMany(`${Y}/cal`, cal);
  await store.put(`${Y}/hrtt`, {
    id: `H1-1|${Y}-04-01`, cls: 'H1-1', from: `${Y}-04-01`,
    days: {
      1: ['現代の国語', '化学基礎', '数学Ⅰ', '英語コミュⅠ', '体育', '歴史総合'],
      2: ['数学Ⅰ', '英語コミュⅠ', '地理総合', '保健', '言語文化', '情報Ⅰ'],
      3: ['英語コミュⅠ', '数学A', '生物基礎', '現代の国語', '家庭基礎', '総合探究'],
      4: ['体育', '論理・表現Ⅰ', '化学基礎', '数学A', { A: '音楽Ⅰ', B: '美術Ⅰ' }, { A: '美術Ⅰ', B: '音楽Ⅰ' }],
      5: ['言語文化', '数学Ⅰ', '英語コミュⅠ', '地理総合', '生物基礎', 'LHR'],
    },
  });
  const sc = C.scopeOfClass(store.get(`${Y}/classes`, 'H1-1'));
  const n1 = C.nextSchoolDay(todayK(), 1, sc);
  const t0 = C.isSchoolDay(todayK(), sc) ? todayK() : null;
  const chg = [
    { id: `${n1}|H1-1|3`, date: n1, cls: 'H1-1', p: 3, to: '自習', t: '担当の先生の出張で自習' },
    { id: `${n1}|H1-1|5|A`, date: n1, cls: 'H1-1', p: 5, grp: 'A', to: '数学Ⅰ', t: 'A だけ 数学Ⅰ に変更' },
  ];
  if (t0) chg.push({ id: `${t0}|H1-1|4`, date: t0, cls: 'H1-1', p: 4, to: '学年集会', t: '学年集会（体育館）' });
  await store.putMany(`${Y}/hrttchg`, chg);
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
    if (!C.isSchoolDay(k, C.scopeOfClass(store.get(`${Y}/classes`, 'H1-1')))) continue;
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
    if (!C.isSchoolDay(k)) continue;
    n++;
    const w = new Date(`${k}T00:00:00`).getDay();
    for (const L of lessons) for (const [sw, p] of L.slots || []) if (sw === w && C.isSchoolDay(k, C.scopeOfLesson(L)) && !C.cutReason(k, p, C.scopeOfLesson(L))) sessions.push({ k, p, L });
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

// ターム・シラバス・延期（架空。教科書によくある単元の並び）
async function seedSyllabus(Y) {
  const y1 = Y + 1;
  await store.put(`${Y}/year`, {
    id: 'terms',
    terms: [
      { id: 't1', name: '１学期中間', from: `${Y}-04-08`, to: `${Y}-05-22` },
      { id: 't2', name: '１学期期末', from: `${Y}-05-25`, to: `${Y}-07-10` },
      { id: 't3', name: '２学期中間', from: `${Y}-07-11`, to: `${Y}-10-09` },
      { id: 't4', name: '２学期期末', from: `${Y}-10-10`, to: `${Y}-12-04` },
      { id: 't5', name: '学年末', from: `${Y}-12-05`, to: `${y1}-02-26` },
    ],
  });
  const L = (t) => S.fromLines(t.trim());
  await store.putMany(`${Y}/syllabus`, [
    { id: '高1 化学基礎|t4', syl: '高1 化学基礎', term: 't4', items: L(`
物質量（mol）の考え方
アボガドロ数と粒子の数
モル質量
気体の体積と物質量
溶液の濃度｜小テスト3 物質量
モル濃度の計算
化学反応式の書き方
化学反応式と量的関係
量的関係の計算演習｜小テスト4 化学反応式
２学期期末のまとめ`) },
    { id: '高1 化学基礎|t5', syl: '高1 化学基礎', term: 't5', items: L(`
酸と塩基の定義
酸・塩基の強弱と電離度
水素イオン濃度とpH
pHの計算
中和反応と塩
中和滴定の計算｜小テスト5 中和の量的関係
中和滴定の実験
滴定曲線と指示薬
酸化と還元の定義
酸化数
酸化剤と還元剤
酸化還元反応の量的関係｜小テスト6 酸化数
金属のイオン化傾向
電池のしくみ
電気分解の基礎
学年末のまとめ`) },
    { id: '高2 地学基礎|t5', syl: '高2 地学基礎', term: 't5', items: L(`
大気の構造
大気中の水蒸気と雲
地球のエネルギー収支
大気の大循環｜小テスト4 大気
海水の構造と海流
日本の天気（冬）
日本の天気（夏・梅雨）
気象災害
宇宙のはじまり
太陽のつくり｜小テスト5 天気
恒星の一生
太陽系の天体
地球環境と人間`) },
    { id: '高3 物理基礎|t5', syl: '高3 物理基礎', term: 't5', items: L(`
力のつり合いの復習
運動方程式の演習
仕事とエネルギーの演習
熱の演習｜小テスト 熱
波の演習
電気の演習
共通テスト形式の問題
卒業考査の範囲の確認
まとめ`) },
  ]);
  // これまでの授業に、延期の例を置く（1-1 化学基礎は「後ろにずらす」、2年合同 地学基礎は「まとめてやる」）
  const T = S.term('t5');
  const y = addDays(todayK(), -1);
  if (!T || y < T.from) return;
  const plans = [];
  const l1 = store.get(`${Y}/lessons`, 'L1');
  const o1 = l1 && S.occurrences(l1, T.from, y);
  if (o1 && o1.length >= 2) plans.push({ id: `${o1[1].k}|${o1[1].p}|L1`, date: o1[1].k, p: o1[1].p, L: 'L1', post: 'shift' });
  const l3 = store.get(`${Y}/lessons`, 'L3');
  const o3 = l3 && S.occurrences(l3, T.from, y);
  if (o3 && o3.length) { const o = o3[o3.length - 1]; plans.push({ id: `${o.k}|${o.p}|L3`, date: o.k, p: o.p, L: 'L3', post: 'merge' }); }
  await store.putMany(`${Y}/lsplan`, plans);
}

// 小テスト（問題も数字も架空）。これまでの授業に、集計の済んだものと、まだのもの。これからの授業にも1つずつ
async function seedQuizzes(Y) {
  const live = 'https://forms.office.com/';
  const sets = {
    chem: [
      { t: '物質の分類', qs: [{ q: '次のうち、単体はどれか。', ch: ['水', '空気', '鉄', '食塩'], a: 2 }, { q: '次のうち、混合物はどれか。', ch: ['海水', '酸素', '二酸化炭素', '銅'], a: 0 }, { q: '砂の混じった水から砂を取り除く操作はどれか。', ch: ['蒸留', 'ろ過', '抽出', '昇華'], a: 1 }] },
      { t: '原子の構造', qs: [{ q: '原子核をつくる粒子の組み合わせはどれか。', ch: ['陽子と電子', '中性子と電子', '陽子と中性子', '電子だけ'], a: 2 }, { q: '原子番号と等しいものはどれか。', ch: ['陽子の数', '中性子の数', '質量数', '陽子と中性子の数の和'], a: 0 }, { q: '炭素の原子番号は 6 である。\n質量数 13 の炭素原子がもつ中性子の数を、数字だけで答えよ。', a: '7' }] },
    ],
    earth: [{ t: '地球の形と大きさ', qs: [{ q: '地球の形に最も近いものはどれか。', ch: ['完全な球', '赤道方向にふくらんだ回転だ円体', '極方向にふくらんだ回転だ円体', '円柱'], a: 1 }, { q: '地球の半径はおよそ何kmか。', ch: ['640km', '6400km', '40000km', '64000km'], a: 1 }] }],
  };
  const T = S.term('t5');
  if (!T) return;
  const t = todayK();
  const out = [];
  for (const [id, set, n] of [['L1', sets.chem, 27], ['L2', sets.chem, 30], ['L3', sets.earth, 15]]) {
    const occ = S.occurrences(store.get(`${Y}/lessons`, id), T.from, T.to);
    const past = occ.filter((o) => o.k < t).slice(-3);
    [...past, ...occ.filter((o) => o.k >= t).slice(0, 2)].forEach((o, i) => {
      const x = set[i % set.length];
      const done = i < past.length - 1 || (i < past.length && id === 'L2');
      out.push({ id: `qz-${id}-${o.k}-${o.p}`, L: id, date: o.k, p: o.p, t: x.t, qs: x.qs, live, ...(done ? { n, ok: x.qs.map((_, j) => Math.round(n * [0.9, 0.72, 0.48][(i + j) % 3])) } : {}) });
    });
  }
  await store.putMany(M.F.quizzes(), out);
}

// スケジュール帳: 毎週の予定・1回だけの予定・やること（今週を中心に）
async function seedPlans(Y) {
  const t = todayK();
  const mon = C.weekStart(t);
  const from = `${Y}-04-06`;
  await store.putMany(M.F.plans(), [
    { id: 'p-d1', t: '学年会', rep: 'w', w: 1, from, p: 7 },
    { id: 'p-d2', t: '部活（自然科学部）', rep: 'w', w: 2, from, s: '16:30', e: '18:00' },
    { id: 'p-d3', t: '部活（自然科学部）', rep: 'w', w: 4, from, s: '16:30', e: '18:00' },
    { id: 'p-d4', t: '教科会', rep: 'w', w: 3, from, s: '15:45' },
    { id: 'p-d5', t: '朝の打ち合わせ', rep: 'w', w: 1, from, s: '08:15' },
    { id: 'p-d6', t: '保護者面談', date: addDays(mon, 1), s: '15:30', e: '16:00' },
    { id: 'p-d7', t: '研修会', away: '出張', date: addDays(mon, 3) },
    { id: 'p-d8', t: '授業見学', date: addDays(mon, 2), p: 4 },
    { id: 'p-d9', t: '実験の準備', date: addDays(mon, 4), p: 6 },
    { id: 'p-d10', t: '模試の監督', date: addDays(mon, 5), s: '09:00', e: '12:00' },
  ]);
  // 出張・年休の例: あさってから先で、授業が2つ以上ある最初の日に出張、その次に授業のある日の午後に年休
  let k = addDays(t, 1);
  const find = (n) => { for (let i = 0; i < 60; i++) { k = addDays(k, 1); if (LR.held(k).length >= n) return k; } return null; };
  const d1 = find(2);
  if (d1) {
    await store.put(M.F.plans(), { id: 'p-d11', t: '研究会', away: '出張', date: d1 });
    const x = LR.held(d1)[0];
    await AW.save(d1, x.p, x.L.id, (r) => { r.task = '問題集 p.24〜27。プリントは監督の先生の机'; r.ready = true; });
    const d2 = find(1);
    if (d2) await store.put(M.F.plans(), { id: 'p-d12', t: '年休', away: '年休', date: d2, s: '13:00' });
  }
  const now = Date.now();
  await store.putMany(M.COMMON.todos, [
    { id: 't-d1', t: '研修のレポートを出す', due: addDays(t, -2), at: now - 9e8 },
    { id: 't-d2', t: '次の時間のプリントを印刷', due: t, at: now - 5e8 },
    { id: 't-d3', t: '成績の入力', due: addDays(t, 4), at: now - 4e8 },
    { id: 't-d4', t: '実験器具の注文', at: now - 3e8 },
    { id: 't-d5', t: '保護者への連絡', due: addDays(t, -1), at: now - 8e8, done: now - 2e7 },
  ]);
}

// 三者面談の例: きょう（平日なら）から3日間。半分ほど入れて、残りは「まだ」にしておく
async function seedMeetings() {
  const t = todayK();
  const days = [];
  for (let k = t; days.length < 3; k = addDays(k, 1)) { const w = new Date(`${k}T00:00:00`).getDay(); if (w >= 1 && w <= 5 && !C.isHoliday(k)) days.push(k); }
  if (days[2] > M.yearEnd()) return;
  const x = { id: 'm-demo1', t: '三者面談', cls: 'H1-1', len: 15, days: days.map((d) => ({ d, s: '14:00', e: '17:00' })), off: [MT.slotKey(days[0], '15:30'), MT.slotKey(days[1], '15:30')] };
  await MT.saveSet(x);
  const free = MT.slots(x).filter((y) => !y.off);
  const nos = [14, 3, 22, 7, 18, 1, 26, 11, 5, 30, 16, 2, 24, 19, 8, 13];   // 9番は転出
  const at = free.filter((y) => y.s >= '15:00' || y.d === days[2]);
  const memo = { 7: '16時以降', 10: '2日目は不可', 21: 'オンライン', 28: '最後の枠がよい' };
  await MT.change(x, nos.map((no, i) => [M.skey('H1-1', no), (r) => { if (at[i]) { r.date = at[i].d; r.s = at[i].s; } if (memo[no]) r.note = memo[no]; }]));
  await MT.change(x, [10, 21, 28].map((no) => [M.skey('H1-1', no), (r) => { r.note = memo[no]; }]));
}

// 受け取り箱の試し（アビーが置くファイルと同じ形）
export function sampleInbox(Y) {
  return {
    format: 1,
    title: 'お試し: 担当授業・予定・やることを1つずつ足す',
    note: '架空の変更です',
    changes: [
      { file: `${Y}/lessons`, put: [{ id: 'L6', label: '1-1', subject: '化学演習', color: 'chem', units: 1, slots: [[3, 5]], members: [{ cls: 'H1-1' }], order: 6 }] },
      { file: `${Y}/plans`, put: [{ id: `p-abby-${Date.now()}`, t: '臨時の打ち合わせ', date: todayK(), s: '17:00', e: '17:30' }] },
      { file: 'common/todos', put: [{ id: `t-abby-${Date.now()}`, t: '資料の確認', due: addDays(todayK(), 2) }] },
    ],
  };
}

export const resetFiles = () => M.fileList();
