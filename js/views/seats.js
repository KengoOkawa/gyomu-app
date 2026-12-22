// views/seats.js — 座席の設定（10×10 のマス目から、生徒のいる席をタップして作る。教卓は画面の下）
// 席を作るときは、ドラッグした範囲（始めた点と今の点を対角とする長方形）に触れるマスを、まとめて席にする・なくすこともできる。
// 生徒を座らせるときは、生徒のコマをドラッグして席へ動かす・別の席の生徒と入れ替える・下の一覧へ戻すことができる（タップでもよい）。
// 配置は対象（担任の組 or 担当授業）ごとに複数持てる。名前と「この日から」を付け、席替えは新しい配置を足す（古い配置は残る）。

import * as store from '../store.js';
import * as M from '../model.js';
import { $, $$, esc, md, todayK, uid, isDateK } from '../util.js';
import { toast, ask } from '../ui.js';

const ui = { tgt: null, lay: null, mode: 'seat', sel: null };

const hint = () => (ui.mode === 'seat' ? 'タップで1つずつ、ドラッグでまとめて席にする（席から始めると、まとめてなくす）'
  : ui.sel != null ? '選んだ席に座らせる生徒をタップ（席を続けてタップすると入れ替え）'
  : '生徒をドラッグで席へ。下に戻すと立たせる。番号のタップは、前の空いた席へ');
// ドラッグ中のこと: { kind: 'area'（席を作る）| 'stu'（生徒を動かす）, pid, lay: 配置の id, x, y: 始めた点, t: 最後に動いた時, on: ドラッグになったか }
//   area: add: 席にするか（なくすか）, set: 触れているマス
//   stu: key: 生徒, from・to: 'list'（一覧）かマスの番号（to の null は元のまま）, miss: 席でないマスの上か, ghost: 指についてくるコマ, home: 元の場所
let drag = null;
let eatUntil = 0;   // ドラッグのあとに続けて来るクリックを、タップとして数えないため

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
  if (dragging() && el.querySelector('.sgrid')) { late = true; return; }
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
  if (drag?.on) paint();
}

const saveLay = (L) => store.put(M.F.seats(), L);

// ---------- ドラッグでまとめて席にする・なくす ----------
// 1方向（横か縦）で、a〜b の範囲に触れるマスの番号。len: マス目全体の長さ
const GAP = 4;   // .sgrid の gap と同じ
export function hitRange(a, b, len) {
  const w = (len - GAP * 9) / 10;
  const lo = Math.min(a, b), hi = Math.max(a, b);
  return [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].filter((c) => c * (w + GAP) <= hi && c * (w + GAP) + w >= lo);
}
// 変わるマスだけ色を付ける（もう席のマスを「席にする」ときは、そのまま）
const pickCls = (isSeat) => (drag.add ? (isSeat ? '' : 'pick') : isSeat ? 'drop' : '');
function paintArea() {
  const d = drag?.kind === 'area' && drag.on ? drag : null;
  let n = 0;
  for (const c of $$('.sgrid .cell')) {
    const cls = d && d.set.has(Number(c.dataset.i)) ? pickCls(c.classList.contains('on')) : '';
    c.classList.toggle('pick', cls === 'pick');
    c.classList.toggle('drop', cls === 'drop');
    if (cls) n++;
  }
  return d ? (d.add ? `${n}席を足す` : `${n}席をなくす`) : '';
}
function moveArea(ev) {
  const g = $('.sgrid.mk');
  if (!g) { finish(); return; }
  const r = g.getBoundingClientRect();
  const cs = hitRange(drag.x - r.left, ev.clientX - r.left, r.width);
  const rs = hitRange(drag.y - r.top, ev.clientY - r.top, r.height);
  const set = new Set(rs.flatMap((y) => cs.map((x) => y * 10 + x)));
  const same = set.size === drag.set.size && [...set].every((i) => drag.set.has(i));
  const on = drag.on || set.size > 1 || Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) > 8;
  if (same && on === drag.on) return;
  if (on && !drag.on) holdPalette();
  drag.set = set; drag.on = on;
  paint();
}
async function dropArea(d, L) {
  const cells = { ...L.cells };
  const hit = [...d.set].filter((i) => (i in cells) !== d.add);
  const sit = d.add ? 0 : hit.filter((i) => cells[i]).length;
  if (!hit.length || (sit && !(await ask('席をまとめてなくす', `${hit.length}席をなくします。座っている生徒 ${sit}人は立たせます。`, 'なくす')))) return;
  for (const i of hit) { if (d.add) cells[i] = ''; else delete cells[i]; }
  await saveLay({ ...L, cells });
}

// ---------- 生徒のコマをドラッグして、座らせる・入れ替える・一覧に戻す ----------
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
function moveStu(ev) {
  const d = drag;
  if (!d.on) {
    if (Math.hypot(ev.clientX - d.x, ev.clientY - d.y) <= (ev.pointerType === 'mouse' ? 5 : 10)) return;
    const src = $$('.v-seats [data-k]').find((n) => n.dataset.k === d.key);
    if (!src) { finish(); return; }
    d.on = true;
    d.from = src.dataset.i === undefined ? 'list' : Number(src.dataset.i);
    ui.sel = null;
    $('.sgrid .cell.sel')?.classList.remove('sel');
    holdPalette();
    const r = src.getBoundingClientRect();
    d.home = [r.left + r.width / 2, r.top + r.height / 2];
    d.ghost = document.createElement('div');
    d.ghost.className = 'sghost';
    d.ghost.innerHTML = src.innerHTML;
    const size = $('.sgrid .cell').getBoundingClientRect().width;   // 席と同じ大きさ（大きいと、行き先の席の枠が隠れる）
    d.ghost.style.width = d.ghost.style.height = `${Math.max(34, size)}px`;
    document.body.append(d.ghost);
  }
  d.ghost.style.left = `${ev.clientX}px`;
  d.ghost.style.top = `${ev.clientY}px`;
  const { to, miss } = targetAt(ev.clientX, ev.clientY);
  d.miss = miss;
  const t = to === d.from ? null : to;
  if (t !== d.to) { d.to = t; paint(); }
}
function paintStu() {
  const d = drag?.kind === 'stu' && drag.on ? drag : null;
  for (const n of $$('.v-seats [data-k]')) n.classList.toggle('lift', !!d && n.dataset.k === d.key);
  for (const c of $$('.sgrid .cell')) c.classList.toggle('to', !!d && d.to === Number(c.dataset.i));
  $('.v-seats .palette')?.classList.toggle('to', d?.to === 'list');
  if (!d) return '';
  const { T, L } = current();
  const name = (key) => { const s = T?.mem.find((x) => x.key === key); return s ? `${M.stuLabel(s, T.mixed)}番` : ''; };
  const me = name(d.key);
  if (d.to === null) return `${me}を動かしています（席と一覧のほかで離すと、元のまま）`;
  if (d.to === 'list') return `${me}を立たせる`;
  const other = name(L?.cells[d.to]);
  return !other ? `${me}をこの席へ` : d.from === 'list' ? `${me}をこの席へ（${other}は一覧に戻す）` : `${me}と ${other}を入れ替える`;
}
async function dropStu(d, { T, L }) {
  const known = (key) => T.mem.some((s) => s.key === key);
  const out = d.from === 'list' && typeof d.to === 'number' ? T.mem.find((s) => s.key === L.cells[d.to]) : null;
  const cells = d.to === null ? null : place(L.cells, d.key, d.to, known);
  if (!cells) {
    if (d.miss) toast('ここは席ではありません（「席を作る」で席にできます）');
    d.ghost.classList.add('back');   // 元の場所へ戻って消える
    d.ghost.style.left = `${d.home[0]}px`;
    d.ghost.style.top = `${d.home[1]}px`;
    await new Promise((r) => setTimeout(r, 160));
    return;
  }
  await saveLay({ ...L, cells });
  if (out && out.st === 'in') toast(`${M.stuLabel(out, T.mixed)}番は一覧に戻しました`);
}

// ---------- ドラッグの共通 ----------
let rerender = () => {};
let late = false;   // ドラッグ中に描き直しの合図が来たか（同期など。終わってから描き直す）
const dragging = () => drag && performance.now() - drag.t < 10000;   // 終わりの合図が届かなかったとき、画面が止まったままにならないように
// 引いているあいだに案内の文字の長さが変わっても、マス目・一覧・ボタンが動かないように、大きさを止めておく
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
function paint() {
  const text = [paintArea(), paintStu()].find(Boolean);
  const h = $('#s-hint');
  if (h) h.textContent = text || hint();
}
function finish() {
  const d = drag;
  drag = null;
  if (d?.on) {
    paint();
    freePalette();
  }
  if (late) { late = false; setTimeout(rerender, 80); }   // すぐ描き直すと、このあとに来るタップが行き先を失う
  return d;
}
function down(ev) {
  eatUntil = 0;
  if (!ev.isPrimary || ev.button !== 0) return;
  if (drag) cancel({});
  const c = ev.target.closest?.('.v-seats .sgrid .cell, .v-seats .nb[data-k]');
  if (!c) return;
  const base = { pid: ev.pointerId, lay: ui.lay, x: ev.clientX, y: ev.clientY, t: performance.now(), on: false };
  if (c.closest('.sgrid.mk')) drag = { ...base, kind: 'area', add: !c.classList.contains('on'), set: new Set([Number(c.dataset.i)]) };
  else if (c.dataset.k) drag = { ...base, kind: 'stu', key: c.dataset.k, from: null, to: undefined, miss: false, ghost: null, home: null };
}
function move(ev) {
  if (!drag || ev.pointerId !== drag.pid) return;
  if (ev.pointerType === 'mouse' && !(ev.buttons & 1)) { up(ev); return; }   // 画面の外でボタンを離していたとき
  drag.t = performance.now();
  if (drag.kind === 'area') moveArea(ev); else moveStu(ev);
}
async function up(ev) {
  if (!drag || ev.pointerId !== drag.pid) return;
  const d = finish();
  if (!d.on) return;   // 動かしていなければタップ（onClick の s-cell・s-chip）
  eatUntil = performance.now() + 350;
  const cur = current();
  try {
    if (cur.L && cur.L.id === d.lay) await (d.kind === 'area' ? dropArea(d, cur.L) : dropStu(d, cur));
  } catch (e) { console.error(e); toast(`保存できませんでした: ${e.message}`); }
  d.ghost?.remove();
}
function cancel(ev) {
  if (!drag || (ev.pointerId !== undefined && ev.pointerId !== drag.pid)) return;
  finish().ghost?.remove();
}
export function watchDrag(render) {
  rerender = render;
  document.addEventListener('pointerdown', down);
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', up);
  document.addEventListener('pointercancel', cancel);
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') cancel(ev); });
  document.addEventListener('click', (ev) => { if (performance.now() < eatUntil && ev.target.closest?.('.v-seats')) { ev.stopPropagation(); ev.preventDefault(); } }, true);
}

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
