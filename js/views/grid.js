// views/grid.js — 生徒を座席の並びで出す（朝礼・終礼と授業で共通）
// tgt: 座席配置の対象（担任の組の id か、担当授業の id）。cell(s) は1人ぶんのボタンを返す

import * as M from '../model.js';
import { esc } from '../util.js';

export function seatGrid(tgt, list, day, cell, where) {
  const L = M.seatLayouts(tgt).find((l) => l.from <= day);
  const idx = L ? Object.keys(L.cells).map(Number) : [];
  // 「座席」の表示は端末が覚えているので、座席を作っていない授業でも出欠が取れるように一覧を出す
  if (!idx.length) return `<p class="gnote">${esc(where)}の座席配置はまだないので、一覧で出しています（「名簿・座席」タブの「座席」で作れます）</p><div class="grid list">${list.map(cell).join('')}</div>`;
  const rs = idx.map((i) => Math.floor(i / 10));
  const cs = idx.map((i) => i % 10);
  const r0 = Math.min(...rs), r1 = Math.max(...rs), c0 = Math.min(...cs), c1 = Math.max(...cs);
  const by = new Map(list.map((s) => [s.key, s]));
  // 席に座らせていない在籍の生徒（転入など）。座席の並びには出ないので、番号で知らせる
  const seated = new Set(Object.values(L.cells));
  const un = list.filter((s) => (!s.st || s.st === 'in') && !seated.has(s.key));
  const mixed = new Set(list.map((s) => s.cls)).size > 1;
  let h = '';
  for (let r = r0; r <= r1; r++) {
    for (let k = c0; k <= c1; k++) {
      const i = r * 10 + k;
      if (!(i in L.cells)) { h += '<span></span>'; continue; }
      const s = by.get(L.cells[i]);
      h += s ? cell(s) : '<span class="seatcell"></span>';
    }
  }
  return `${un.length ? `<p class="gnote w">席のない生徒: ${un.map((s) => (mixed ? `${esc(M.clsName(s.cls))}-` : '') + s.no).join('・')}（「一覧」で記録できます）</p>` : ''}<div class="grid seat" data-c="${c1 - c0 + 1}" data-r="${r1 - r0 + 1}" style="grid-template-columns:repeat(${c1 - c0 + 1},minmax(0,1fr));grid-template-rows:repeat(${r1 - r0 + 1},minmax(0,1fr))">${h}</div><div class="desk">教卓（${esc(L.name)}）</div>`;
}
