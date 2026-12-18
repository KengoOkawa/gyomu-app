// views/grid.js — 生徒を座席の並びで出す（朝礼・終礼と授業で共通）
// tgt: 座席配置の対象（担任の組の id か、担当授業の id）。cell(s) は1人ぶんのボタンを返す

import * as M from '../model.js';
import { esc } from '../util.js';

export function seatGrid(tgt, list, day, cell, where) {
  const L = M.seatLayouts(tgt).find((l) => l.from <= day);
  if (!L) return `<div class="empty">${esc(where)}の座席配置はまだありません。<br>「名簿・座席」タブの「座席」で作れます。</div>`;
  const idx = Object.keys(L.cells).map(Number);
  if (!idx.length) return '<div class="empty">席が1つもありません。</div>';
  const rs = idx.map((i) => Math.floor(i / 10));
  const cs = idx.map((i) => i % 10);
  const r0 = Math.min(...rs), r1 = Math.max(...rs), c0 = Math.min(...cs), c1 = Math.max(...cs);
  const by = new Map(list.map((s) => [s.key, s]));
  let h = '';
  for (let r = r0; r <= r1; r++) {
    for (let k = c0; k <= c1; k++) {
      const i = r * 10 + k;
      if (!(i in L.cells)) { h += '<span></span>'; continue; }
      const s = by.get(L.cells[i]);
      h += s ? cell(s) : '<span class="seatcell"></span>';
    }
  }
  return `<div class="grid seat" data-c="${c1 - c0 + 1}" data-r="${r1 - r0 + 1}" style="grid-template-columns:repeat(${c1 - c0 + 1},minmax(0,1fr));grid-template-rows:repeat(${r1 - r0 + 1},minmax(0,1fr))">${h}</div><div class="desk">教卓（${esc(L.name)}）</div>`;
}
