// views/seats.js — 座席の設定（10×10 のマス目から、生徒のいる席をタップして作る。教卓は画面の下）
// 席を作るときは、ドラッグした範囲（始めた点と今の点を対角とする長方形）に触れるマスを、まとめて席にする・なくすこともできる。
// 生徒を座らせるときは、生徒のコマをドラッグして席へ動かす・別の席の生徒と入れ替える・下の一覧へ戻すことができる（タップでもよい）。
// 配置は対象（担任の組 or 担当授業）ごとに複数持てる。名前と「この日から」を付け、席替えは新しい配置を足す（古い配置は残る）。

import * as store from '../store.js';
import * as M from '../model.js';
import { $, $$, esc, md, todayK, uid, isDateK } from '../util.js';
import { toast, ask } from '../ui.js';
import * as dg from '../drag.js';

const ui = { tgt: null, lay: null, mode: 'seat', sel: null };

const hint = () => (ui.mode === 'seat' ? 'タップで1つずつ、ドラッグでまとめて席にする（席から始めると、まとめてなくす）'
  : ui.sel != null ? '選んだ席に座らせる生徒をタップ（席を続けてタップすると入れ替え）'
  : '生徒をドラッグで席へ。下に戻すと立たせる。番号のタップは、前の空いた席へ');

// 教卓に近い列の前から（左の列の、下の行から上へ）
const order = (cells) => Object.keys(cells).map(Number).sort((x, y) => (x % 10) - (y % 10) || Math.floor(y / 10) - Math.floor(x / 10));

function current() {
  const day = todayK();
  const tg = M.seatTargets(day);
  const T = tg.find((t) => t.id === ui.tgt) || tg[0] || null;
  ui.tgt = T ? T.id : null;
  const lays = T ? M.seatLayouts(T.id) : [];
  const L = lays.find((l) => l.id === ui.lay) || lays[0] || null;
  ui.lay = L ? L.id : null;
  return { tg, T, lays, L };
}

export function render(el) {
  if (el.querySelector('.sgrid') && dg.busy()) return;   // 引いているあいだは描き直さない（終わってから描き直す）
  const { tg, T, lays, L } = current();
  if (!T) {
    el.innerHTML = `<div class="stu"><div class="empty">座席を作る対象（担任の組・担当授業）がまだありません。<br>名簿で担任の組を決めるか、担当授業を入れてください。</div></div>`;
    return;
  }
  const act = M.active(T.mem);
  const byKey = new Map(T.mem.map((s) => [s.key, s]));
  const placed = L ? new Set(Object.values(L.cells).filter(Boolean)) : new Set();
  const un = act.filter((s) => !placed.has(s.key));
  const nSeat = L ? Object.keys(L.cells).length : 0;
  const face = (s) => `${T.mixed ? `<small>${esc(M.clsName(s.cls))}</small>` : ''}${s.no}<small>${esc(s.ini)}</small>`;   // 生徒のコマ（席でも一覧でも同じ）
  let grid = '';
  if (L) {
    for (let i = 0; i < 100; i++) {
      const on = i in L.cells;
      const s = on && L.cells[i] ? byKey.get(L.cells[i]) : null;
      const gone = s && s.st !== 'in';
      grid += `<button class="cell ${on ? 'on' : ''} ${on && !s ? 'vac' : ''} ${gone ? 'gone' : ''} ${ui.sel === i ? 'sel' : ''}" data-act="s-cell" data-i="${i}"${s ? ` data-k="${esc(s.key)}"` : ''} aria-label="${Math.floor(i / 10) + 1}行${(i % 10) + 1}列">${s ? face(s) : on ? '空' : ''}</button>`;
    }
  }
  const chips = un.map((s) => `<button class="nb" data-act="s-chip" data-k="${esc(s.key)}">${face(s)}</button>`).join('');
  const scroll = el.querySelector('.nums')?.scrollLeft || 0;   // スマホでは一覧を横に送る。描き直しても同じ所を見せる
  el.innerHTML = `
  <div class="sform">
    <label>対象 <select id="s-tgt">${tg.map((t) => `<option value="${t.id}" ${t.id === T.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
    ${lays.length ? `<label>配置 <select id="s-lay">${lays.map((l) => `<option value="${l.id}" ${L && l.id === L.id ? 'selected' : ''}>${esc(l.name)}（${md(l.from)}〜）</option>`).join('')}</select></label>` : ''}
    <button class="btn sm" data-act="s-new">${lays.length ? '＋席替え（新しい配置）' : '＋座席配置を作る'}</button>
    ${L ? `<label>名前 <input id="s-name" value="${esc(L.name)}" style="width:10em"></label><label>この日から <input id="s-from" type="date" value="${L.from}"></label>
    <div class="seg"><button class="${ui.mode === 'seat' ? 'on' : ''}" data-act="s-mode" data-v="seat">席を作る</button><button class="${ui.mode === 'put' ? 'on' : ''}" data-act="s-mode" data-v="put">生徒を座らせる</button></div>
    <button class="btn sm" data-act="s-del">この配置を消す</button>` : ''}
  </div>
  <div class="stu">${L ? `<div class="sgw"><div class="sgrid ${ui.mode === 'seat' ? 'mk' : 'pt'}">${grid}</div></div><div class="desk">教卓</div>` : `<div class="empty">この対象の座席配置はまだありません。<br>上の「＋座席配置を作る」から作れます。</div>`}</div>
  <div class="palette">${L ? `<div class="r1"><span style="font-size:14px">席 <b>${nSeat}</b>・生徒 <b>${act.length}</b>・まだ座っていない <b>${un.length}</b>人</span><span class="muted" id="s-hint" style="font-size:13px">${hint()}</span>
    <span class="sp"></span><button class="btn sm" data-act="s-auto">番号順に並べる</button><button class="btn sm" data-act="s-clear">全員を立たせる</button></div>
    ${ui.mode !== 'put' ? '' : un.length ? `<div class="nums">${chips}</div>` : `<div class="nums none">${act.length ? '全員座っています。席の生徒をここへ動かすと、立たせます' : 'この対象には生徒がいません'}</div>`}` : ''}</div>`;
  const nums = el.querySelector('.nums');
  if (nums && scroll) nums.scrollLeft = scroll;
  dg.repaint();
}

const saveLay = (L) => store.put(M.F.seats(), L);

// ---------- 引いているあいだの見せ方 ----------
const say = (text) => { const h = $('#s-hint'); if (h) h.textContent = text || hint(); };
// 案内の文字の長さが変わっても、マス目・一覧・ボタンが動かないように、大きさを止めておく
function holdPalette() {
  const p = $('.v-seats .palette'), h = $('#s-hint');
  if (!p || !h) return;
  p.style.height = `${p.offsetHeight}px`;
  h.style.width = `${Math.ceil(h.getBoundingClientRect().width)}px`;
  h.style.flex = 'none';
}
function freePalette() {
  const p = $('.v-seats .palette'), h = $('#s-hint');
  if (p) p.style.height = '';
  if (h) { h.style.width = ''; h.style.flex = ''; }
}

// ---------- ドラッグでまとめて席にする・なくす ----------
// 覚えておくこと: lay: 配置の id, add: 席にするか（なくすか）, set: 触れているマス
// 1方向（横か縦）で、a〜b の範囲に触れるマスの番号。len: マス目全体の長さ
const GAP = 4;   // .sgrid の gap と同じ
export function hitRange(a, b, len) {
  const w = (len - GAP * 9) / 10;
  const lo = Math.min(a, b), hi = Math.max(a, b);
  return [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].filter((c) => c * (w + GAP) <= hi && c * (w + GAP) + w >= lo);
}
// 始めた点から今の点までの長方形に触れるマス
function hitSet(d, x, y) {
  const r = $('.sgrid.mk')?.getBoundingClientRect();
  if (!r) return null;
  const cs = hitRange(d.x - r.left, x - r.left, r.width);
  return new Set(hitRange(d.y - r.top, y - r.top, r.height).flatMap((v) => cs.map((c) => v * 10 + c)));
}
// 変わるマスだけ色を付ける（もう席のマスを「席にする」ときは、そのまま）。d が無ければ消す
function paintArea(d) {
  let n = 0;
  for (const c of $$('.sgrid .cell')) {
    const hit = !!d && d.set.has(Number(c.dataset.i)) && c.classList.contains('on') !== d.add;
    c.classList.toggle('pick', hit && d.add);
    c.classList.toggle('drop', hit && !d.add);
    if (hit) n++;
  }
  say(d && (d.add ? `${n}席を足す` : `${n}席をなくす`));
}
export const areaDrag = {
  pick(t) {
    const c = t.closest('.v-seats .sgrid.mk .cell');
    return c && { lay: ui.lay, add: !c.classList.contains('on'), set: new Set() };
  },
  begins: (d, x, y) => Math.hypot(x - d.x, y - d.y) > 8 || hitSet(d, x, y)?.size > 1,
  start: () => holdPalette(),
  move(d, x, y) {
    const set = hitSet(d, x, y);
    if (!set) return false;
    if (set.size === d.set.size && [...set].every((i) => d.set.has(i))) return true;
    d.set = set;
    paintArea(d);
    return true;
  },
  paint: paintArea,
  end() { paintArea(null); freePalette(); },
  async drop(d) {
    const { L } = current();
    if (L?.id !== d.lay) return;
    const cells = { ...L.cells };
    const hit = [...d.set].filter((i) => (i in cells) !== d.add);
    const sit = d.add ? 0 : hit.filter((i) => cells[i]).length;
    if (!hit.length || (sit && !(await ask('席をまとめてなくす', `${hit.length}席をなくします。座っている生徒 ${sit}人は立たせます。`, 'なくす')))) return;
    for (const i of hit) { if (d.add) cells[i] = ''; else delete cells[i]; }
    await saveLay({ ...L, cells });
  },
};

// ---------- 生徒のコマをドラッグして、座らせる・入れ替える・一覧に戻す ----------
// 覚えておくこと: lay, key: 生徒, from・to: 'list'（一覧）かマスの番号（to の null は元のまま）, miss: 席でないマスの上か
// 生徒を動かしたあとの席。to: マスの番号 か 'list'（一覧）。変わらないときは null。known: 今の対象にいる生徒か
export function place(cells, key, to, known = () => true) {
  const next = { ...cells };
  const from = Object.keys(next).find((i) => next[i] === key);
  if (to === 'list') {
    if (from === undefined) return null;
    next[from] = '';
    return next;
  }
  if (!(to in next) || Number(from) === to) return null;
  if (from !== undefined) next[from] = known(next[to]) ? next[to] : '';   // 席から席へは入れ替え。一覧からなら、座っていた生徒は一覧に戻る
  next[to] = key;
  return next;
}
// 指（マウス）のある所。{ to: マスの番号 | 'list' | null, miss: 席でないマスの上か }
function targetAt(x, y) {
  const inside = (r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  const g = $('.sgrid.pt')?.getBoundingClientRect();
  if (g && inside(g)) {
    const at = (v, len) => Math.min(9, Math.floor((v + GAP / 2) / ((len + GAP) / 10)));
    const i = at(y - g.top, g.height) * 10 + at(x - g.left, g.width);
    const seat = $(`.sgrid.pt .cell[data-i="${i}"]`)?.classList.contains('on');
    return { to: seat ? i : null, miss: !seat };
  }
  const p = $('.v-seats .palette')?.getBoundingClientRect();
  return { to: p && inside(p) ? 'list' : null, miss: false };
}
// 離すとどうなるか
function stuText(d) {
  const { T, L } = current();
  const name = (key) => { const s = T?.mem.find((x) => x.key === key); return s ? `${M.stuLabel(s, T.mixed)}番` : ''; };
  const me = name(d.key);
  if (d.to === null) return `${me}を動かしています（席と一覧のほかで離すと、元のまま）`;
  if (d.to === 'list') return `${me}を立たせる`;
  const other = name(L?.cells[d.to]);
  return !other ? `${me}をこの席へ` : d.from === 'list' ? `${me}をこの席へ（${other}は一覧に戻す）` : `${me}と ${other}を入れ替える`;
}
function paintStu(d) {
  for (const n of $$('.v-seats [data-k]')) n.classList.toggle('lift', !!d && n.dataset.k === d.key);
  for (const c of $$('.sgrid .cell')) c.classList.toggle('to', !!d && d.to === Number(c.dataset.i));
  $('.v-seats .palette')?.classList.toggle('to', d?.to === 'list');
  say(d && stuText(d));
}
export const stuDrag = {
  pick(t) {
    const c = t.closest('.v-seats .sgrid.pt .cell[data-k], .v-seats .nb[data-k]');
    return c && { lay: ui.lay, key: c.dataset.k, from: null, to: undefined, miss: false };
  },
  start(d) {
    const src = $$('.v-seats [data-k]').find((n) => n.dataset.k === d.key);
    if (!src) return false;
    d.from = src.dataset.i === undefined ? 'list' : Number(src.dataset.i);
    ui.sel = null;
    $('.sgrid .cell.sel')?.classList.remove('sel');
    holdPalette();
    dg.lift(d, src, src.innerHTML, Math.max(34, $('.sgrid .cell').getBoundingClientRect().width));   // 席と同じ大きさ（大きいと、行き先の席の枠が隠れる）
    return true;
  },
  move(d, x, y) {
    const { to, miss } = targetAt(x, y);
    d.miss = miss;
    const t = to === d.from ? null : to;
    if (t !== d.to) { d.to = t; paintStu(d); }
    return true;
  },
  paint: paintStu,
  end() { paintStu(null); freePalette(); },
  async drop(d) {
    const { T, L } = current();
    if (L?.id !== d.lay) return false;
    const known = (key) => T.mem.some((s) => s.key === key);
    const out = d.from === 'list' && typeof d.to === 'number' ? T.mem.find((s) => s.key === L.cells[d.to]) : null;
    const cells = d.to === null ? null : place(L.cells, d.key, d.to, known);
    if (!cells) {
      if (d.miss) toast('ここは席ではありません（「席を作る」で席にできます）');
      return false;
    }
    await saveLay({ ...L, cells });
    if (out && out.st === 'in') toast(`${M.stuLabel(out, T.mixed)}番は一覧に戻しました`);
    return true;
  },
};

// ---------- 操作 ----------
export async function onClick(act, b, rerender) {
  const { T, lays, L } = current();
  switch (act) {
    case 's-mode': ui.mode = b.dataset.v; ui.sel = null; rerender(); return true;
    case 's-new': {
      const old = lays[0];
      const n = lays.length + 1;
      const nl = { id: uid(), tgt: T.id, name: old ? `${n}回目の席` : '最初の席', from: todayK(), cells: {} };
      if (old) for (const i of Object.keys(old.cells)) nl.cells[i] = '';
      ui.lay = nl.id;
      ui.mode = old ? 'put' : 'seat';
      await saveLay(nl);
      toast(old ? '前の配置の席の形をそのまま使い、生徒は全員立たせました。前の配置は残っています' : 'マスをドラッグすると、まとめて席にできます（1つずつタップでもよい）');
      return true;
    }
    case 's-del': {
      if (!L) return true;
      if (await ask('配置を消す', `「${L.name}」（${md(L.from)}〜）を消しますか？`, '消す', true)) { await store.remove(M.F.seats(), L.id); ui.lay = null; }
      return true;
    }
    case 's-cell': {
      if (!L) return true;
      const i = Number(b.dataset.i);
      const cells = { ...L.cells };
      if (ui.mode === 'seat') {
        if (i in cells) {
          if (cells[i] && !(await ask('席をなくす', 'この席に座っている生徒は立たせます。席をなくしますか？', 'なくす'))) return true;
          delete cells[i];
        } else cells[i] = '';
      } else {
        if (!(i in cells)) { toast('ここは席ではありません（「席を作る」で席にできます）'); return true; }
        if (ui.sel == null) { ui.sel = i; rerender(); return true; }
        if (ui.sel === i) { ui.sel = null; rerender(); return true; }
        const t = cells[i]; cells[i] = cells[ui.sel]; cells[ui.sel] = t; ui.sel = null;
      }
      await saveLay({ ...L, cells });
      return true;
    }
    case 's-chip': {
      if (!L) return true;
      const cells = { ...L.cells };
      let i = ui.sel;
      if (i == null) {
        i = order(cells).find((j) => !cells[j]);
        if (i == null) { toast('空いている席がありません'); return true; }
      }
      cells[i] = b.dataset.k;
      ui.sel = null;
      await saveLay({ ...L, cells });
      return true;
    }
    case 's-auto': {
      if (!L) return true;
      const act2 = M.active(T.mem);
      const cells = { ...L.cells };
      const ord = order(cells);
      ord.forEach((j, n) => { cells[j] = act2[n] ? act2[n].key : ''; });
      await saveLay({ ...L, cells });
      toast(act2.length > ord.length ? `席が ${act2.length - ord.length} 席足りません` : '左の列の前（教卓側）から番号順に並べました');
      return true;
    }
    case 's-clear': {
      if (!L) return true;
      const cells = {};
      for (const j of Object.keys(L.cells)) cells[j] = '';
      ui.sel = null;
      await saveLay({ ...L, cells });
      return true;
    }
  }
  return false;
}

export async function onChange(t, rerender) {
  const { L } = current();
  if (t.id === 's-tgt') { ui.tgt = t.value; ui.lay = null; ui.sel = null; rerender(); return true; }
  if (t.id === 's-lay') { ui.lay = t.value; ui.sel = null; rerender(); return true; }
  if (t.id === 's-name' && L) { await saveLay({ ...L, name: t.value.trim() || L.name }); return true; }
  if (t.id === 's-from' && L) {
    if (!isDateK(t.value)) { toast('日付を入れてください'); rerender(); return true; }
    await saveLay({ ...L, from: t.value });
    return true;
  }
  return false;
}
