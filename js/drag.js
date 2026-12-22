// drag.js — 指（マウス）で引いて動かす操作の、共通の部分（座席と、面談の日程で使う）
// 画面ごとの決まりは「役」として watch に渡す。役の中身（d はドラッグ1回分の覚え書き）:
//   pick(t): 押した所 t から引き始められるなら、覚えておくことを返す。違えば null
//   begins?(d, x, y): ドラッグとみなすか（無ければ、指は10px・マウスは5px 動いたら）。そうでなければタップのまま
//   start(d): ドラッグになったとき。false を返すと取りやめ
//   move(d, x, y): 動いたとき。false を返すと取りやめ
//   paint(d): 色と案内の文字を描く
//   end(d): 引くのが終わったとき（離しても、取りやめても）。色を消す
//   drop(d): 離したとき。保存する。何も変えなかったら false（コマが元の場所へ戻る）
//   box?(): 端に近づけたら送る（スクロールする）入れ物

import { toast } from './ui.js';

let drag = null;       // { role, pid, x, y: 始めた点, px, py: 今の点, t: 最後に動いた時, on: ドラッグになったか, ghost: 指についてくるコマ, home: 元の場所, … }
let eatUntil = 0;      // ドラッグのあとに続けて来るクリックを、タップとして数えないため
let late = false;      // ドラッグ中に描き直しの合図が来たか（同期など。終わってから描き直す）
let roles = [];
let rerender = () => {};

// 引いているあいだは描き直さない（指が触れているコマが画面から消えて、動きが途切れるため）。画面の render のはじめで使う
// 10秒: 終わりの合図が届かなかったとき、画面が止まったままにならないように
export function busy() {
  if (!drag || performance.now() - drag.t >= 10000) return false;
  late = true;
  return true;
}
export const repaint = () => { if (drag?.on) drag.role.paint(drag); };
export const redrawAfter = () => { late = true; };

// 指についてくるコマ。src: 元のコマ、w・h: 大きさ
export function lift(d, src, html, w, h = w) {
  const r = src.getBoundingClientRect();
  d.home = [r.left + r.width / 2, r.top + r.height / 2];
  d.ghost = document.createElement('div');
  d.ghost.className = 'sghost';
  d.ghost.innerHTML = html;
  d.ghost.style.width = `${w}px`;
  d.ghost.style.height = `${h}px`;
  document.body.append(d.ghost);
}
const putGhost = (d, x, y) => { if (d.ghost) { d.ghost.style.left = `${x}px`; d.ghost.style.top = `${y}px`; } };

// 端に近づけたら送る。通り過ぎるだけでは動かないように、少し待ってから。端に近いほど速い
const EDGE = 44, WAIT = 300;
let timer = 0;
function edge() {
  const d = drag;
  const box = d?.on ? d.role.box?.() : null;
  if (!box) return;
  const r = box.getBoundingClientRect();
  const pull = (v, a, b) => (v < a + EDGE ? Math.max(-1, (v - a - EDGE) / EDGE) : v > b - EDGE ? Math.min(1, (v - b + EDGE) / EDGE) : 0);
  const inside = d.px >= r.left - 20 && d.px <= r.right + 20 && d.py >= r.top && d.py <= r.bottom;
  const vx = inside ? pull(d.px, r.left, r.right) : 0;
  const vy = inside ? pull(d.py, r.top, r.bottom) : 0;
  if (!vx && !vy) { d.near = 0; return; }
  const now = performance.now();
  d.near = d.near || now;
  if (now - d.near < WAIT) return;
  const [l, t] = [box.scrollLeft, box.scrollTop];
  box.scrollBy(Math.round(vx * 12), Math.round(vy * 12));
  if (box.scrollLeft === l && box.scrollTop === t) return;
  d.t = now;
  d.role.move(d, d.px, d.py);
}

function finish() {
  const d = drag;
  drag = null;
  clearInterval(timer);
  if (d?.on) d.role.end(d);
  if (late) { late = false; setTimeout(() => rerender(), 80); }   // すぐ描き直すと、このあとに来るタップが行き先を失う
  return d;
}
function down(ev) {
  eatUntil = 0;
  if (!ev.isPrimary || ev.button !== 0) return;
  if (drag) cancel({});
  for (const role of roles) {
    const own = ev.target.closest ? role.pick(ev.target) : null;
    if (!own) continue;
    drag = { ...own, role, pid: ev.pointerId, mouse: ev.pointerType === 'mouse', x: ev.clientX, y: ev.clientY, px: ev.clientX, py: ev.clientY, t: performance.now(), on: false, ghost: null, home: null };
    return;
  }
}
const far = (d, x, y) => Math.hypot(x - d.x, y - d.y) > (d.mouse ? 5 : 10);
function move(ev) {
  const d = drag;
  if (!d || ev.pointerId !== d.pid) return;
  if (ev.pointerType === 'mouse' && !(ev.buttons & 1)) { up(ev); return; }   // 画面の外でボタンを離していたとき
  const [x, y] = [ev.clientX, ev.clientY];
  Object.assign(d, { t: performance.now(), px: x, py: y });
  if (!d.on) {
    if (!(d.role.begins || far)(d, x, y)) return;
    if (d.role.start(d) === false) { finish(); return; }
    d.on = true;
    if (d.role.box) timer = setInterval(edge, 16);
  }
  putGhost(d, x, y);
  if (d.role.move(d, x, y) === false) finish()?.ghost?.remove();
}
async function up(ev) {
  if (!drag || ev.pointerId !== drag.pid) return;
  const d = finish();
  if (!d.on) return;   // 動かしていなければタップ（画面ごとの onClick）
  eatUntil = performance.now() + 350;
  let kept = true;
  try { kept = await d.role.drop(d); } catch (e) { console.error(e); toast(`保存できませんでした: ${e.message}`); }
  if (kept === false && d.ghost) {
    d.ghost.classList.add('back');   // 元の場所へ戻って消える
    putGhost(d, ...d.home);
    await new Promise((r) => setTimeout(r, 160));
  }
  d.ghost?.remove();
}
function cancel(ev) {
  if (!drag || (ev.pointerId !== undefined && ev.pointerId !== drag.pid)) return;
  finish().ghost?.remove();
}
export function watch(render, list) {
  rerender = render;
  roles = list;
  document.addEventListener('pointerdown', down);
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', up);
  document.addEventListener('pointercancel', cancel);
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') cancel(ev); });
  document.addEventListener('click', (ev) => { if (performance.now() < eatUntil && ev.target.closest?.('#view')) { ev.stopPropagation(); ev.preventDefault(); } }, true);
}
