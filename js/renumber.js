// renumber.js — 生徒の番号を変える（選択の生徒だけの組など、番号が1から順でないとき・直すとき）
// 番号が変わると生徒キー（組-番号）も変わるので、その番号で残してある記録も一緒に新しい番号へ移す:
// イニシャル・在籍異動・担任の出欠と期間・授業の出欠・指名・面談・座席・回収物の提出・担当授業の対象

import * as store from './store.js';
import * as M from './model.js';

// 記録を1件ずつ見て、変えるものだけを書き直す。fn は新しい記録か null（変えない）を返す
async function rewrite(f, fn) {
  const puts = [];
  const dels = [];
  for (const r of store.list(f)) {
    const x = fn(r);
    if (!x) continue;
    puts.push(x);
    if (x.id !== r.id) dels.push(r.id);
  }
  if (puts.length) await store.change(f, puts, dels);
}

// map: Map(今の番号 → 新しい番号)。入れ替え（1→2 と 2→1）もできる。組の番号は最後に書く（途中で止まっても、やり直せば続きが移る）
export async function renumber(clsId, map) {
  const c = M.cls(clsId);
  const mv = new Map([...map].filter(([a, b]) => a !== b));
  if (!c || !mv.size) return;
  const to = (no) => mv.get(Number(no)) ?? Number(no);
  const nos = M.nosOf(c).map(to);
  if (new Set(nos).size !== nos.length) throw new Error('同じ番号が2つあります');
  const keys = new Map([...mv].map(([a, b]) => [M.skey(clsId, a), M.skey(clsId, b)]));

  await rewrite(M.F.initials(), (r) => (keys.has(r.id) ? { ...r, id: keys.get(r.id) } : null));
  const byKey = (r) => {
    const k = keys.get(r.key);
    if (!k) return null;
    const i = r.id.lastIndexOf(r.key);   // id に生徒キーが入っている記録は、id も直す
    return { ...r, key: k, id: i < 0 ? r.id : r.id.slice(0, i) + k + r.id.slice(i + r.key.length) };
  };
  for (const f of [M.F.moves(), M.F.hrperiods(), M.F.meetings(), ...['hratt', 'lsatt', 'picks'].flatMap(M.monthFiles)]) await rewrite(f, byKey);
  await rewrite(M.F.seats(), (r) => {
    const cells = Object.entries(r.cells || {});
    return cells.some(([, k]) => keys.has(k)) ? { ...r, cells: Object.fromEntries(cells.map(([i, k]) => [i, keys.get(k) ?? k])) } : null;
  });
  await rewrite(M.F.items(), (r) => {
    const sub = Object.entries(r.sub || {});
    return r.cls === clsId && sub.some(([no]) => mv.has(Number(no))) ? { ...r, sub: Object.fromEntries(sub.map(([no, d]) => [to(no), d])) } : null;
  });
  await rewrite(M.F.lessons(), (r) => {
    const hit = (m) => m.cls === clsId && m.nos?.some((no) => mv.has(no));
    return (r.members || []).some(hit) ? { ...r, members: r.members.map((m) => (hit(m) ? { ...m, nos: M.sortNos(m.nos.map(to)) } : m)) } : null;
  });
  await store.patch(M.F.classes(), clsId, M.packNos(nos));
}
