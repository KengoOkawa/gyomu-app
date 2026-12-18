// calendar.js — 祝日と授業日（祝日は保存せず計算で出す）
// 今は「月〜金で祝日でない日」を授業日とする。長期休業・行事は、年間スケジュールを作るときにここへ足す。

import { D, K, addDays } from './util.js';

const cache = new Map();

// n番目の月曜（month は 1〜12）
const nthMonday = (y, month, n) => {
  const d = new Date(y, month - 1, 1);
  const first = (8 - d.getDay()) % 7 + 1;   // その月の最初の月曜の日
  return K(new Date(y, month - 1, first + (n - 1) * 7));
};

function build(y) {
  const set = new Set();
  const add = (m, d) => set.add(K(new Date(y, m - 1, d)));
  add(1, 1); add(2, 11); add(2, 23); add(4, 29); add(5, 3); add(5, 4); add(5, 5); add(8, 11); add(11, 3); add(11, 23);
  set.add(nthMonday(y, 1, 2));    // 成人の日
  set.add(nthMonday(y, 7, 3));    // 海の日
  set.add(nthMonday(y, 9, 3));    // 敬老の日
  set.add(nthMonday(y, 10, 2));   // スポーツの日
  const t = y - 1980;
  add(3, Math.floor(20.8431 + 0.242194 * t - Math.floor(t / 4)));   // 春分の日
  add(9, Math.floor(23.2488 + 0.242194 * t - Math.floor(t / 4)));   // 秋分の日
  // 国民の休日（祝日にはさまれた平日）
  for (const k of [...set]) {
    const mid = addDays(k, 1);
    if (!set.has(mid) && set.has(addDays(k, 2)) && D(mid).getDay() !== 0) set.add(mid);
  }
  // 振替休日（日曜の祝日のあと、最初の祝日でない日）
  for (const k of [...set].sort()) {
    if (D(k).getDay() !== 0) continue;
    let n = addDays(k, 1);
    while (set.has(n)) n = addDays(n, 1);
    set.add(n);
  }
  return set;
}

export function isHoliday(k) {
  const y = Number(k.slice(0, 4));
  if (!cache.has(y)) cache.set(y, build(y));
  return cache.get(y).has(k);
}

export function isSchoolDay(k) {
  const w = D(k).getDay();
  return w >= 1 && w <= 5 && !isHoliday(k);
}

export function nextSchoolDay(k, dir = 1) {
  let n = addDays(k, dir);
  for (let i = 0; i < 30 && !isSchoolDay(n); i++) n = addDays(n, dir);
  return n;
}

// その週の月曜
export const weekStart = (k) => { const w = D(k).getDay(); return addDays(k, w === 0 ? -6 : 1 - w); };
