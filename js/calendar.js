// calendar.js — 暦: 祝日（保存せず計算で出す）と年間スケジュール（<年度>/cal）
// 年間スケジュールの1件 = { id, from, to?, name, kind, g?, cls?, cut?, pk?, chk? }
//   kind: off＝休み（生徒は登校しない）／school＝登校日（土曜や、休みの期間の中の登校日）／exam＝考査（登校日・授業なし）
//         event＝行事（cut があれば授業が潰れる）／staff＝教員の予定（会議・研修。生徒の登校・授業には関係しない）／pk＝時程だけ
//   g: 対象の学年の並び（無ければ全学年）　cls: 対象の組の並び（無ければその学年の全部）
//   cut: true＝その日の授業なし／[5, 6]＝その限だけなし
//   pk: その日の時程（年度の設定 periods の kinds の id）。無ければ曜日ごとの既定（periods.days）、それも無ければ最初の時程
//   chk: 1＝アビーの読み取りに自信がない（画面で「要確認」と出し、確かめたら消す）
// 行事予定に書いてある月ごとの授業日数は kind: 'count'（{ ym, n: {学年: 日数} }）。突き合わせに使うだけ

import * as store from './store.js';
import * as M from './model.js';
import { D, K, addDays } from './util.js';

export const KIND_LABEL = { off: '休み', school: '登校日', exam: '考査', event: '行事', staff: '教員の予定', pk: '時程' };

// ---------- 祝日 ----------
const hcache = new Map();
const nthMonday = (y, month, n) => {
  const d = new Date(y, month - 1, 1);
  const first = (8 - d.getDay()) % 7 + 1;   // その月の最初の月曜の日
  return K(new Date(y, month - 1, first + (n - 1) * 7));
};

function build(y) {
  const map = new Map();
  const add = (m, d, n) => map.set(K(new Date(y, m - 1, d)), n);
  add(1, 1, '元日'); add(2, 11, '建国記念の日'); add(2, 23, '天皇誕生日'); add(4, 29, '昭和の日'); add(5, 3, '憲法記念日');
  add(5, 4, 'みどりの日'); add(5, 5, 'こどもの日'); add(8, 11, '山の日'); add(11, 3, '文化の日'); add(11, 23, '勤労感謝の日');
  map.set(nthMonday(y, 1, 2), '成人の日');
  map.set(nthMonday(y, 7, 3), '海の日');
  map.set(nthMonday(y, 9, 3), '敬老の日');
  map.set(nthMonday(y, 10, 2), 'スポーツの日');
  const t = y - 1980;
  add(3, Math.floor(20.8431 + 0.242194 * t - Math.floor(t / 4)), '春分の日');
  add(9, Math.floor(23.2488 + 0.242194 * t - Math.floor(t / 4)), '秋分の日');
  // 国民の休日（祝日にはさまれた平日）
  for (const k of [...map.keys()]) {
    const mid = addDays(k, 1);
    if (!map.has(mid) && map.has(addDays(k, 2)) && D(mid).getDay() !== 0) map.set(mid, '国民の休日');
  }
  // 振替休日（日曜の祝日のあと、最初の祝日でない日）
  for (const k of [...map.keys()].sort()) {
    if (D(k).getDay() !== 0) continue;
    let n = addDays(k, 1);
    while (map.has(n)) n = addDays(n, 1);
    map.set(n, '振替休日');
  }
  return map;
}

export function holidayName(k) {
  const y = Number(k.slice(0, 4));
  if (!hcache.has(y)) hcache.set(y, build(y));
  return hcache.get(y).get(k) || '';
}
export const isHoliday = (k) => !!holidayName(k);

// ---------- 年間スケジュール ----------
let idx = null;
let idxSrc = null;
store.onChange((fs) => { if (fs.has(M.F.cal())) idx = null; });

function index() {
  const src = store.records(M.F.cal());
  if (idx && idxSrc === src) return idx;
  idxSrc = src;
  idx = new Map();
  for (const r of store.list(M.F.cal())) {
    if (!r.from || r.kind === 'count') continue;
    const to = r.to && r.to >= r.from ? r.to : r.from;
    for (let k = r.from, i = 0; k <= to && i < 400; k = addDays(k, 1), i++) {
      if (!idx.has(k)) idx.set(k, []);
      idx.get(k).push(r);
    }
  }
  return idx;
}
const ORDER = { off: 0, school: 1, exam: 2, event: 3, staff: 4, pk: 5 };
export const recsOn = (k) => (index().get(k) || []).slice().sort((a, b) => (ORDER[a.kind] ?? 9) - (ORDER[b.kind] ?? 9) || a.from.localeCompare(b.from));
export const calList = () => store.list(M.F.cal());
export const counts = () => calList().filter((r) => r.kind === 'count');

// 対象: { g: [学年…], cls: 組のid } または { g, clsList: [組のid…] }。null は「全体」（学年・組を限らない記録だけを見る）
export const scopeOfClass = (c) => (c ? { g: c.grade ? [c.grade] : [], cls: c.id } : null);
export const scopeOfKey = (key) => scopeOfClass(M.cls(String(key).replace(/-\d+$/, '')));
export function scopeOfLesson(L) {
  const cs = (L?.members || []).map((m) => M.cls(m.cls)).filter(Boolean);
  return { g: [...new Set(cs.map((c) => c.grade).filter(Boolean))], clsList: [...new Set(cs.map((c) => c.id))] };
}
export const scopeOfGrade = (g) => ({ g: [g] });

export function hits(r, sc) {
  if (r.g?.length) {
    if (!sc || !sc.g?.length || !r.g.some((g) => sc.g.includes(Number(g)))) return false;
  }
  if (r.cls?.length) {
    const mine = sc?.cls ? [sc.cls] : sc?.clsList || [];
    if (!r.cls.some((c) => mine.includes(c))) return false;
  }
  return true;
}

// その日の様子（対象ごと）: { school: 登校日か, cut: true | Set(限) | null, why: [授業が潰れる理由], off: 休みの名前, rs: 当たる記録 }
export function dayFor(k, sc = null) {
  const rs = recsOn(k).filter((r) => hits(r, sc));
  const w = D(k).getDay();
  const hol = holidayName(k);
  const sch = rs.find((r) => r.kind === 'school');
  const off = rs.find((r) => r.kind === 'off');
  const school = sch ? true : off ? false : w >= 1 && w <= 5 && !hol;
  let cut = null;
  const why = [];
  if (school) {
    for (const r of rs) {
      const c = r.kind === 'exam' ? true : r.kind === 'event' || r.kind === 'school' ? r.cut : null;
      if (!c || (Array.isArray(c) && !c.length)) continue;
      why.push(r.name);
      if (c === true || cut === true) cut = true;
      else { cut = cut || new Set(); for (const p of c) cut.add(Number(p)); }
    }
  }
  return { school, cut, why, off: school ? '' : off?.name || hol || '', rs };
}
export const isSchoolDay = (k, sc = null) => dayFor(k, sc).school;

// その限が潰れているなら、その理由（行事の名前）。潰れていなければ ''
export function cutReason(k, p, sc = null) {
  for (const r of recsOn(k)) {
    if (!hits(r, sc)) continue;
    if (r.kind === 'exam') return r.name || '考査';
    if ((r.kind === 'event' || r.kind === 'school') && (r.cut === true || (Array.isArray(r.cut) && r.cut.map(Number).includes(p)))) return r.name || '行事';
  }
  return '';
}

// 授業が潰れる限の短い書き方（true → 授業なし、[5,6,7,8] → 5限から なし、[2,3] → 2・3限 なし）
export function cutText(cut) {
  if (!cut) return '';
  if (cut === true) return '授業なし';
  const ps = [...cut].map(Number).sort((a, b) => a - b);
  if (ps.length >= 3 && ps[ps.length - 1] >= 7 && ps.every((p, i) => i === 0 || p === ps[i - 1] + 1)) return `${ps[0]}限から なし`;
  return `${ps.join('・')}限 なし`;
}

// ---------- その日の時程 ----------
export const periodKinds = () => { const per = store.get(M.F.year(), 'periods'); return Array.isArray(per?.kinds) ? per.kinds : []; };
export function periodKind(k) {
  const per = store.get(M.F.year(), 'periods');
  const kinds = periodKinds();
  if (!kinds.length) return null;
  const r = recsOn(k).find((x) => x.pk && kinds.some((y) => y.id === x.pk));
  const id = r?.pk || per?.days?.[D(k).getDay()];
  return kinds.find((x) => x.id === id) || kinds[0];
}
// 限 → { s: 開始, e: 終了 }
export function periodTimes(k) {
  const kd = periodKind(k);
  if (!kd) return {};
  return Object.fromEntries((kd.rows || []).filter((r) => typeof r.p === 'number').map((r) => [r.p, { s: r.s, e: r.e }]));
}

// ---------- 日をたどる ----------
export function nextSchoolDay(k, dir = 1, sc = null, test = null) {
  const ok = test || ((x) => isSchoolDay(x, sc));
  let n = addDays(k, dir);
  for (let i = 0; i < 120 && !ok(n); i++) n = addDays(n, dir);
  return n;
}

// その月の登校日の数（ym は 'YYYY-MM'）
export function schoolDays(ym, sc) {
  let n = 0;
  for (let k = `${ym}-01`; k.slice(0, 7) === ym; k = addDays(k, 1)) if (isSchoolDay(k, sc)) n++;
  return n;
}

// その週の月曜
export const weekStart = (k) => { const w = D(k).getDay(); return addDays(k, w === 0 ? -6 : 1 - w); };
