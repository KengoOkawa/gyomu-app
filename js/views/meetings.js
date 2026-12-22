// views/meetings.js — 三者面談などの日程表（担任の組。番号で入れる）
// 左（上）に日にち×時刻の枠、右（下）にまだの番号。操作の名前は mt- で始まる。
//   番号のコマをドラッグ: 枠へ入れる・別の枠へ移す（入っていれば入れ替え）・「まだの番号」へ戻して枠から外す
//   枠をタップ → 番号をタップ: 入ったら次の空いた枠へ移るので、番号を続けてタップできる
//   番号をタップ → 枠をタップ: でも入る。入っている番号を選んで別の枠をタップすると移る（入っている枠なら入れ替え）
// 自分の授業・予定・出張と重なる枠には印を出す（入れることはできる）。

import * as M from '../model.js';
import * as C from '../calendar.js';
import * as P from '../plans.js';
import * as AW from '../away.js';
import * as MT from '../meetings.js';
import { $, $$, esc, md, todayK, addDays, D, uid, isDateK, isTime, toMin } from '../util.js';
import { modal, closeModal, toast, ask } from '../ui.js';
import * as dg from '../drag.js';

const NAMES = ['三者面談', '二者面談', '保護者面談'];
const LENS = [10, 15, 20, 30];
// sel: 選んでいるもの（{ key } か { d, s }）　undo: 戻すための前の中身の並び　go: 描いたあとに見せる日　hl: 描いたあとに光らせる生徒
const ui = { id: sessionStorage.getItem('g7.mtid') || '', sel: null, undo: [], go: '', hl: '', f: null, note: null, at: ['', 0, 0] };

const hrClass = () => M.hrClasses()[0] || null;
const cur = () => MT.get(ui.id) || MT.current();
const pick = (id) => { ui.id = id; ui.sel = null; ui.undo = []; ui.go = todayK(); sessionStorage.setItem('g7.mtid', id); };
const who = (v) => `${v.no}番${v.ini ? ` ${v.ini}` : ''}`;
const when = (y) => `${md(y.d)} ${y.s}`;

// スケジュール帳・朝礼と終礼の予定から開く（'面談|日付' か '面談|日付|生徒キー'）
export function show(v) { const [id, k, key] = v.split('|'); if (MT.get(id)) pick(id); ui.go = k; ui.hl = key || ''; }

export const title = () => esc(cur()?.t || '面談');
export const head = () => '<button class="btn sm" data-act="mt-new">＋面談</button>';

// ---------- ほかの画面に出す部品（スケジュール帳・朝礼と終礼の予定） ----------
// スケジュール帳は1人ずつ、朝礼・終礼は1日1件（plans.js の itemsOn）
export const goTo = (it, k) => `${esc(it.x.id)}|${k}${it.v ? `|${esc(it.v.key)}` : ''}`;
export const itemOne = (it) => (it.v ? `<b>${it.v.no}</b>${it.v.ini ? ` ${esc(it.v.ini)}` : ''}${it.v.ok ? '<em>済</em>' : ''}${it.v.st !== 'in' ? `<em class="ng">${esc(M.STATUS_TAG[it.v.st] || '在籍外')}</em>` : ''}<i>${esc(it.x.t)}</i>` : esc(itemName(it)));
export const itemName = (it) => `${it.x.t}${it.stu.length ? ` ${it.stu.length}人` : '（番号はまだ）'}`;
export const itemList = (it) => (it.stu.length ? `<small class="mtl">${it.stu.map((v) => `<span class="${v.ok ? 'ok' : ''}">${v.s} <b>${v.no}</b>${v.ini ? ` ${esc(v.ini)}` : ''}${v.ok ? ' 済' : ''}</span>`).join('')}</small>` : '');

// ---------- 自分の予定との重なり ----------
// その日の [はじめ, おわり, 名前]（分）。休講と自習の授業は除く（いない時間は、出張などの予定のほうで出す）
function busyOn(k) {
  const times = C.periodTimes(k);
  const out = [];
  const addP = (p, name) => { const t = times[p]; if (t) out.push([toMin(t.s), toMin(t.e), name]); };
  for (const it of P.itemsOn(k)) {
    if (it.type === 'mt' || it.cancel || it.self) continue;
    if (it.type === 'lesson') { addP(it.p, `${it.p}限 ${it.L.label}`); continue; }
    const r = it.r;
    const name = r.away ? AW.why(r) : r.t;
    if (r.ps?.length) for (const p of r.ps) addP(p, name);
    else if (r.p) addP(r.p, name);
    else if (isTime(r.s)) out.push([toMin(r.s), isTime(r.e) ? toMin(r.e) : r.away ? 1440 : toMin(r.s) + 1, name]);
    else if (r.away) out.push([0, 1440, name]);
  }
  return out;
}
function busyMap(b) {
  const days = new Map();
  for (const y of b.slots) if (!days.has(y.d)) days.set(y.d, busyOn(y.d));
  return (y) => [...new Set(days.get(y.d).filter(([s, e]) => s < toMin(y.e) && e > toMin(y.s)).map((r) => r[2]))].join('・');
}

// ---------- 画面 ----------
const isSel = (y) => (ui.sel?.key ? y.stu.some((v) => v.key === ui.sel.key) : ui.sel?.d === y.d && ui.sel?.s === y.s);
const slotAt = (b, d, s) => b.slots.find((y) => y.d === d && y.s === s) || null;
const slotOf = (b, key) => b.slots.find((y) => y.stu.some((v) => v.key === key)) || null;
const stuOf = (b, key) => slotOf(b, key)?.stu.find((v) => v.key === key) || b.rest.find((v) => v.key === key) || null;

function slotHtml(y, busy) {
  const w = busy(y);
  const body = y.stu.length
    ? `${y.stu.map((v) => `<span class="mw ${v.ok ? 'ok' : ''}" data-k="${esc(v.key)}"><b>${v.no}</b>${esc(v.ini)}${v.ok ? '<em>済</em>' : ''}${v.st !== 'in' ? `<em class="ng">${esc(M.STATUS_TAG[v.st] || '在籍外')}</em>` : ''}</span>`).join('')}${y.stu.length > 1 ? '<em class="ng">重なり</em>' : ''}`
    : y.off ? '<span class="muted">使わない</span>' : '';
  const note = y.stu.map((v) => v.note).filter(Boolean).join('・');
  return `<button class="ms ${y.stu.length ? 'in' : y.off ? 'no' : 'fr'} ${isSel(y) ? 'sel' : ''} ${y.stu.some((v) => v.key === ui.hl) ? 'hl' : ''}" data-act="mt-slot" data-v="${y.d}|${y.s}"${y.off ? ' data-off="1"' : ''} aria-label="${when(y)} ${y.stu.length ? y.stu.map(who).join('と') : y.off ? '使わない枠' : '空き'}"><span class="tm">${y.s}</span><span class="mb">${body}${note ? `<small>${esc(note)}</small>` : ''}${w && !y.off ? `<small class="w">${esc(w)}</small>` : ''}</span></button>`;
}
function dayTags(k, c) {
  const i = C.dayFor(k, C.scopeOfClass(c));
  const names = i.rs.filter((r) => r.name && r.kind !== 'pk').map((r) => r.name);
  if (!i.school && !names.length) names.push(i.off || '登校日ではない');
  return names.length ? `<small>${esc(names.join('・'))}</small>` : '';
}

function palette(x, b) {
  const s = ui.sel;
  const stop = '<button class="btn sm" data-act="mt-unsel">やめる</button>';
  let msg = '';
  let btns = '';
  if (s?.key) {
    const v = stuOf(b, s.key);
    const y = slotOf(b, s.key);
    msg = `<b class="big">${who(v)}</b>${y ? `<span>${when(y)}</span>` : ''}${v.note ? `<span class="muted">${esc(v.note)}</span>` : ''}<span class="muted hint">${y ? '別の枠をタップすると移ります（入っている枠なら入れ替え）' : '入れる枠をタップ'}</span>`;
    btns = `${y ? `<button class="btn sm ${v.ok ? 'done' : ''}" data-act="mt-ok">${v.ok ? '済んだ（取り消す）' : '済んだ'}</button>` : ''}<button class="btn sm" data-act="mt-memo">メモ</button>${y ? '<button class="btn sm" data-act="mt-out">枠から外す</button>' : ''}${stop}`;
  } else if (s) {
    const y = slotAt(b, s.d, s.s);
    msg = `<b class="big">${when(y)}</b><span class="muted hint">${y.off ? '使わないことにした枠です' : b.rest.length ? 'ここに入れる番号をタップ' : '入れる番号はもうありません'}</span>`;
    btns = `<button class="btn sm" data-act="mt-off">${y.off ? '使う枠に戻す' : 'この枠は使わない'}</button>${stop}`;
  } else msg = `<span class="muted hint">${b.rest.length ? '番号を枠へドラッグ。枠か番号をタップしても入れられます' : '全員の枠が決まりました。番号をドラッグすると移せます。タップすると、済んだ・メモができます'}</span>`;
  const nums = b.rest.map((v) => `<button class="nb ${s?.key === v.key ? 'on' : ''}" data-act="mt-num" data-k="${v.key}" aria-label="${who(v)}">${v.no}<small>${esc(v.ini)}</small>${v.note ? `<small class="nt">${esc(v.note)}</small>` : v.was ? `<small class="nt">前 ${esc(md(v.was.d).replace(/\(.\)/, ''))} ${esc(v.was.s)}</small>` : ''}</button>`).join('');
  return `<div class="palette"><div class="r1" id="mt-hint">${msg}</div>${btns ? `<div class="r1">${btns}</div>` : ''}
    ${b.rest.length ? `<p class="sub" style="margin:2px 0 0">まだの番号（${b.rest.length}人）</p><div class="nums">${nums}</div>` : b.placed ? '<div class="nums none">枠の番号をここへ動かすと、枠から外せます</div>' : ''}
    ${b.rest.length || ui.undo.length ? `<div class="r1">${b.rest.length ? '<button class="btn sm" data-act="mt-auto">残りを番号順に入れる</button>' : ''}${ui.undo.length ? '<button class="btn sm" data-act="mt-undo">ひとつ戻す</button>' : ''}</div>` : ''}</div>`;
}

export function render(el) {
  if ($('.mbd', el) && dg.busy()) return;   // 引いているあいだは描き直さない（終わってから描き直す）
  const c = hrClass();
  const x = cur();
  if (!c || !x) {
    el.innerHTML = `<div class="empty"><div>${c ? `三者面談などの日程を、番号で作れます。<br>日にちと1人の時間を決めると枠ができて、そこに ${esc(c.name)} の番号を入れていきます。<br><button class="btn pri" data-act="mt-new" style="margin-top:12px">面談の日程を作る</button>` : '担任の組がまだ決まっていません。<br>「名簿・座席」→「組の設定」で「担任の組」に印を付けてください。'}</div></div>`;
    return;
  }
  // 描き直しても、見ていた場所（スクロール）を保つ
  const old = $('.mbd', el);
  const nx = $('.nums', el)?.scrollLeft || 0;
  if (old) ui.at = [old.dataset.id, old.scrollLeft, old.scrollTop];
  const b = MT.board(x);
  if (ui.sel && !(ui.sel.key ? stuOf(b, ui.sel.key) : slotAt(b, ui.sel.d, ui.sel.s))) ui.sel = null;
  const busy = busyMap(b);
  const t = todayK();
  const days = [...new Set(b.slots.map((y) => y.d))];
  const cols = days.map((k) => {
    const ys = b.slots.filter((y) => y.d === k);
    const n = ys.reduce((a, y) => a + y.stu.length, 0);
    return `<section class="mcol ${k === t ? 'td' : ''} ${k < t ? 'past' : ''}" data-d="${k}"><h3><span>${md(k)}</span>${dayTags(k, c)}<span class="muted">${n}人</span></h3>${ys.map((y) => slotHtml(y, busy)).join('')}</section>`;
  }).join('');
  const all = MT.sets();
  const lack = b.rest.length - b.free;
  el.innerHTML = `<div class="sform">
      ${all.length > 1 ? `<select id="mt-pick" aria-label="面談を選ぶ">${all.map((r) => `<option value="${esc(r.id)}" ${r.id === x.id ? 'selected' : ''}>${esc(r.t)}（${md(MT.firstDay(r)).replace(/\(.\)/, '')}〜）</option>`).join('')}</select>` : ''}
      <span>決まった <b class="n">${b.placed}</b>／${b.total}人</span>
      <span class="muted">空いた枠 ${b.free}・1人 ${esc(x.len)}分${b.ok ? `・済んだ ${b.ok}人` : ''}</span>
      ${lack > 0 ? `<span class="tagw">枠が ${lack} 足りません</span>` : ''}
      <button class="btn sm sp" data-act="mt-edit">日にちと時間</button>
    </div>
    <div class="mbd" data-id="${esc(x.id)}">${cols || '<div class="empty">枠がありません。「日にちと時間」で決めてください。</div>'}</div>
    ${palette(x, b)}`;
  const box = $('.mbd', el);
  const nums = $('.nums', el);   // スマホでは番号の一覧を横に送る。描き直しても同じ所を見せる
  if (nums && nx) nums.scrollLeft = nx;
  if (ui.at[0] === x.id) { box.scrollLeft = ui.at[1]; box.scrollTop = ui.at[2]; }
  if (ui.go) {
    const i = days.findIndex((k) => k >= ui.go);
    const m = i > 0 ? $$('.mcol', box)[i] : null;
    box.scrollTop = 0;
    box.scrollLeft = m ? m.offsetLeft - box.offsetLeft : 0;
    ui.go = '';
    if (ui.hl) { $('.ms.hl', box)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const h = ui.hl; setTimeout(() => { if (ui.hl === h) ui.hl = ''; }, 2000); }
  }
  dg.repaint();
}

// ---------- 入れる・移す ----------
const remember = (prev) => { ui.undo.push(prev); if (ui.undo.length > 30) ui.undo.shift(); };
async function place(x, b, key, y) {
  const v = stuOf(b, key);
  const from = slotOf(b, key);
  const other = y.stu.filter((o) => o.key !== key);
  const put = (d, s) => (r) => { delete r.ok; if (d) { r.date = d; r.s = s; } else { delete r.date; delete r.s; } };
  remember(await MT.change(x, [[key, put(y.d, y.s)], ...other.map((o) => [o.key, put(from?.d, from?.s)])]));
  if (other.length) toast(from ? `${v.no}番と ${other.map((o) => o.no).join('・')}番 を入れ替えました` : `${v.no}番を入れました。${other.map((o) => o.no).join('・')}番 は「まだ」に戻りました`, 4000);
  else if (from) toast(`${v.no}番を ${when(y)} に移しました`);
}
const takeOut = async (x, key) => remember(await MT.change(x, [[key, (r) => { delete r.date; delete r.s; delete r.ok; }]]));
// 続けて入れるときの、次の空いた枠（自分の授業などと重なる枠は飛ばす）
function nextFree(x, y) {
  const b = MT.board(x);
  if (!b.rest.length) return null;
  const busy = busyMap(b);
  const n = b.slots.find((z) => (z.d > y.d || (z.d === y.d && z.s > y.s)) && !z.off && !z.stu.length && !busy(z));
  return n ? { d: n.d, s: n.s } : null;
}
async function auto(x, b) {
  const busy = busyMap(b);
  const t = todayK();
  const ys = b.slots.filter((y) => !y.off && !y.stu.length && y.d >= t && !busy(y));
  const vs = b.rest.filter((v) => !v.note);
  const keep = b.rest.filter((v) => v.note);
  const n = Math.min(ys.length, vs.length);
  if (!n) { toast(vs.length ? '入れられる枠がありません（過ぎた日と、授業などと重なる枠は使いません）' : '残りはメモのある番号だけです。ひとりずつ入れてください', 4500); return false; }
  const msg = `${n}人を、番号の小さい順に、早い枠から入れます。過ぎた日と、授業などと重なる枠は使いません。${keep.length ? `メモのある ${keep.map((v) => v.no).join('・')}番 は、希望があるかもしれないので残します。` : ''}${vs.length > n ? `枠が足りないので、${vs.length - n}人は残ります。` : ''}`;
  if (!(await ask('残りを番号順に入れる', msg, '入れる'))) return false;
  remember(await MT.change(x, ys.slice(0, n).map((y, i) => [vs[i].key, (r) => { r.date = y.d; r.s = y.s; }])));
  toast(`${n}人を入れました（「ひとつ戻す」でもとに戻せます）`, 4000);
  ui.sel = null;
  return true;
}

// ---------- 番号のコマをドラッグして、入れる・移す・外す ----------
// 覚えておくこと: set: 面談の id, key: 生徒, from・to: 'list'（まだの番号）か '日付|時刻'（to の null は元のまま）, off: 使わない枠の上か
const slotOn = (b, v) => { const [d, s] = v.split('|'); return slotAt(b, d, s); };
// 離すとどうなるか
function dragText(d) {
  const x = MT.get(d.set);
  const b = x && MT.board(x);
  const v = b && stuOf(b, d.key);
  if (!v) return '';
  if (d.to === null) return d.off ? 'ここは使わない枠です' : `${who(v)} を動かしています（枠と「まだの番号」のほかで離すと、元のまま）`;
  if (d.to === 'list') return `${who(v)} を枠から外す`;
  const y = slotOn(b, d.to);
  const others = y.stu.map((o) => `${o.no}番`).join('・');
  const w = busyMap(b)(y);
  return `${who(v)} を ${when(y)} へ${!others ? '' : d.from === 'list' ? `（${others}は「まだ」に戻す）` : `（${others}と入れ替え）`}${w ? `　${w} と重なります` : ''}`;
}
function paintDrag(d) {
  for (const n of $$('.v-meet [data-k]')) n.classList.toggle('lift', !!d && n.dataset.k === d.key);
  for (const n of $$('.v-meet .ms')) n.classList.toggle('to', !!d && d.to === n.dataset.v);
  $('.v-meet .palette')?.classList.toggle('to', d?.to === 'list');
  const h = $('#mt-hint');
  if (d && h) h.innerHTML = `<span class="hint">${esc(dragText(d))}</span>`;
}
export const stuDrag = {
  pick(t) {
    const n = t.closest('.v-meet .mw[data-k], .v-meet .nb[data-k]');
    return n && { set: cur()?.id, key: n.dataset.k, from: null, to: undefined, off: false };
  },
  start(d) {
    const src = $$('.v-meet [data-k]').find((n) => n.dataset.k === d.key);
    const x = MT.get(d.set);
    const v = x && stuOf(MT.board(x), d.key);
    if (!src || !v) return false;
    d.from = src.closest('.ms')?.dataset.v || 'list';
    ui.sel = null;
    $('.v-meet .ms.sel')?.classList.remove('sel');
    $('.v-meet .nb.on')?.classList.remove('on');
    const p = $('.v-meet .palette');
    // 案内の文字の長さが変わっても、枠の表が動かないように
    if (p.scrollHeight <= p.clientHeight) p.style.overflow = 'hidden';
    p.style.height = `${p.offsetHeight}px`;
    dg.lift(d, src, `${v.no}<small>${esc(v.ini)}</small>`, 52, 44);
    dg.redrawAfter();   // 選んでいた番号のボタンなどを、終わったあとに描き直す
    return true;
  },
  move(d, x, y) {
    const n = document.elementFromPoint(x, y);
    const s = n?.closest('.v-meet .ms');
    d.off = !!s?.dataset.off;
    const to = s && !d.off ? s.dataset.v : n?.closest('.v-meet .palette') ? 'list' : null;
    const t = to === d.from ? null : to;
    if (t !== d.to || d.off !== d.was) { d.to = t; d.was = d.off; paintDrag(d); }
    return true;
  },
  paint: paintDrag,
  end() { paintDrag(null); const p = $('.v-meet .palette'); if (p) { p.style.height = ''; p.style.overflow = ''; } },
  box: () => $('.v-meet .mbd'),
  async drop(d) {
    const x = MT.get(d.set);
    if (!x || !d.to) {
      if (d.off) toast('使わない枠です（枠をタップして「使う枠に戻す」と入れられます）', 4000);
      return false;
    }
    const b = MT.board(x);
    if (d.to === 'list') { await takeOut(x, d.key); return true; }
    const y = slotOn(b, d.to);
    if (!y || y.off || !stuOf(b, d.key)) return false;
    await place(x, b, d.key, y);
    return true;
  },
};

// ---------- メモ ----------
function openMemo(v) {
  ui.note = v.key;
  modal(`${who(v)} のメモ`, `<input class="inp" id="mt-note" style="width:100%" placeholder="希望など（例 16時以降・火曜は不可）" value="${esc(v.note)}" autocomplete="off">
    <p class="muted" style="margin:0;font-size:13px">枠の表に小さく出ます。まわりの生徒に見えてもよい、短い書き方にしてください。</p>`,
  '<button class="btn" data-act="close-modal">やめる</button><button class="btn pri" data-act="mt-nsave">保存する</button>');
}

// ---------- 日にちと時間 ----------
// 次の平日（長期休業でもよい。土日と祝日は飛ばす）
function nextWeekday(k) {
  let n = addDays(k, 1);
  while ([0, 6].includes(D(n).getDay()) || C.isHoliday(n)) n = addDays(n, 1);
  return n;
}
function formOf(x) {
  if (x) return { id: x.id, t: x.t, len: String(x.len), days: MT.daysOf(x).map((r) => ({ ...r })) };
  const last = MT.sets().at(-1);   // 前の面談があれば、名前・1人の時間・時刻を引き継ぐ
  const d = last && MT.daysOf(last)[0];
  return { id: null, t: last?.t || NAMES[0], len: String(last?.len || 15), days: [{ d: nextWeekday(todayK()), s: d?.s || '13:30', e: d?.e || '16:30' }] };
}
function readForm() {
  const f = ui.f;
  if (!f || !$('#mt-t')) return;
  f.t = $('#mt-t').value.trim();
  f.len = $('#mt-len').value;
  f.days.forEach((r, i) => { r.d = $(`#mt-d${i}`).value; r.s = $(`#mt-s${i}`).value; r.e = $(`#mt-e${i}`).value; });
}
function sumText() {
  const f = ui.f;
  const c = M.cls(MT.get(f.id)?.cls) || hrClass();
  const n = MT.slots({ len: f.len, days: f.days }).length;
  const m = M.active(M.students(c.id, todayK())).length;
  return `枠は全部で ${n}（${c.name} は ${m}人）${n < m ? `　あと ${m - n} 足りません` : n > m ? `　${n - m} 余ります` : ''}`;
}
function openForm() {
  const f = ui.f;
  const chip = (on, act, v, t) => `<button class="chip ${on ? 'on' : ''}" data-act="${act}" data-v="${v}" aria-pressed="${on}">${t}</button>`;
  modal(f.id ? '面談の日にちと時間' : '面談の日程を作る', `<div class="form">
    <div class="chips"><span class="lb">名前</span><input class="inp" id="mt-t" value="${esc(f.t)}" autocomplete="off" style="flex:0 1 12em">${NAMES.map((n) => chip(f.t === n, 'mt-fn', n, n)).join('')}</div>
    <div class="chips"><span class="lb">1人の時間</span><input class="inp" id="mt-len" type="number" inputmode="numeric" min="5" max="120" value="${esc(f.len)}" style="flex:0 0 5em;min-width:0"><span>分</span>${LENS.map((n) => chip(Number(f.len) === n, 'mt-fl', n, `${n}分`)).join('')}</div>
    ${f.days.map((r, i) => `<div class="chips mday"><input class="inp" type="date" id="mt-d${i}" value="${esc(r.d)}" aria-label="日にち"><input class="inp" type="time" id="mt-s${i}" value="${esc(r.s)}" aria-label="はじめ"><span>〜</span><input class="inp" type="time" id="mt-e${i}" value="${esc(r.e)}" aria-label="おわり">${f.days.length > 1 ? `<button class="btn sm" data-act="mt-fdel" data-v="${i}" aria-label="この日にちを消す">×</button>` : ''}</div>`).join('')}
    <div class="chips"><button class="chip" data-act="mt-fadd">＋日にち</button><span class="muted" style="font-size:13px">次の平日を、同じ時刻で足します。午前と午後に分けるときは、同じ日を2つ入れます</span></div>
    <p id="mt-sum" style="margin:0;font-weight:700">${esc(sumText())}</p>
    <p class="muted" style="margin:0;font-size:13px">休憩などで使わない枠は、できた表で枠をタップして「この枠は使わない」にします。</p>
  </div>`, `${f.id ? '<button class="btn" data-act="mt-del" style="color:var(--danger)">消す</button>' : ''}<button class="btn" data-act="close-modal">やめる</button><button class="btn pri" data-act="mt-save">${f.id ? '保存する' : '作る'}</button>`);
}
async function save() {
  readForm();
  const f = ui.f;
  const len = Number(f.len);
  if (!f.t) { toast('名前を入れてください'); return false; }
  if (!Number.isInteger(len) || len < 5 || len > 120) { toast('1人の時間は、5〜120分にしてください'); return false; }
  const days = [...f.days].sort((a, b) => a.d.localeCompare(b.d) || a.s.localeCompare(b.s));
  for (const [i, r] of days.entries()) {
    if (!isDateK(r.d)) { toast('日にちを入れてください'); return false; }
    if (r.d < M.yearStart() || r.d > M.yearEnd()) { toast(`${md(r.d)} は、この年度（4月〜3月）の日付ではありません`); return false; }
    if (!isTime(r.s) || !isTime(r.e) || toMin(r.s) + len > toMin(r.e)) { toast(`${md(r.d)} の時刻を確かめてください（1人分の枠もできません）`, 4000); return false; }
    const p = days[i - 1];
    if (p && p.d === r.d && toMin(r.s) < toMin(p.e)) { toast(`${md(r.d)} の時間が重なっています`); return false; }
  }
  const old = MT.get(f.id);
  const x = { ...(old || { id: `m-${uid()}`, cls: hrClass().id }), t: f.t, len, days: days.map(({ d, s, e }) => ({ d, s, e })) };
  const ks = new Set(MT.slots(x).map((y) => MT.slotKey(y.d, y.s)));
  const gone = (x.off || []).some((k) => !ks.has(k));
  if (x.off) x.off = x.off.filter((k) => ks.has(k));
  if (old) {
    const lost = MT.board(old).slots.filter((y) => !ks.has(MT.slotKey(y.d, y.s))).flatMap((y) => y.stu);
    if (lost.length && !(await ask('枠が変わります', `${lost.map((v) => v.no).sort((a, b) => a - b).join('・')}番（${lost.length}人）の枠がなくなり、「まだ」に戻ります。前の時刻は番号の下に出ます。`, '変える'))) { openForm(); return false; }
  }
  await MT.saveSet(x);
  pick(x.id);
  ui.go = old ? '' : days[0].d;
  toast(old ? `直しました${gone ? '。「使わない枠」が変わったので、表で確かめてください' : ''}` : '枠を作りました。番号を入れていきます');
  return true;
}

// ---------- 操作 ----------
export async function onClick(act, b0) {
  const v = b0.dataset.v || '';
  const x = cur();
  const b = x ? MT.board(x) : null;
  switch (act) {
    case 'mt-new': if (!hrClass()) { toast('先に、担任の組を決めてください'); return false; } ui.f = formOf(null); openForm(); return false;
    case 'mt-edit': ui.f = formOf(x); openForm(); return false;
    case 'mt-fn': readForm(); ui.f.t = v; openForm(); return false;
    case 'mt-fl': readForm(); ui.f.len = v; openForm(); return false;
    case 'mt-fadd': {
      readForm();
      const l = ui.f.days.at(-1);
      ui.f.days.push({ d: nextWeekday(isDateK(l.d) ? l.d : todayK()), s: l.s, e: l.e });
      openForm(); return false;
    }
    case 'mt-fdel': readForm(); ui.f.days.splice(Number(v), 1); openForm(); return false;
    case 'mt-save': if (await save()) { closeModal(); return true; } return false;
    case 'mt-del': {
      const y = MT.get(ui.f?.id);
      if (!y) return false;
      const n = MT.board(y).placed;
      if (!(await ask('面談の日程を消す', `「${y.t}」（${md(MT.firstDay(y))}〜）を消します。${n ? `入れた ${n}人の枠と` : ''}メモも消えて、戻せません。`, '消す', true))) { openForm(); return false; }
      await MT.removeSet(y);
      pick('');
      toast('消しました'); return true;
    }
    case 'mt-unsel': ui.sel = null; return true;
    case 'mt-slot': {
      const [d, s] = v.split('|');
      const y = slotAt(b, d, s);
      if (!y) return true;
      const key = ui.sel?.key;
      const mine = y.stu.findIndex((z) => z.key === key);
      if (mine >= 0) { ui.sel = y.stu[mine + 1] ? { key: y.stu[mine + 1].key } : null; return true; }   // 同じ枠をもう一度: 選ぶのをやめる（重なりなら次の人）
      if (key && !y.off) { await place(x, b, key, y); ui.sel = null; return true; }
      if (y.stu.length) ui.sel = { key: y.stu[0].key };
      else ui.sel = ui.sel?.d === d && ui.sel?.s === s ? null : { d, s };
      return true;
    }
    case 'mt-num': {
      const key = b0.dataset.k;
      const y = ui.sel?.d ? slotAt(b, ui.sel.d, ui.sel.s) : null;
      if (y && !y.off) { await place(x, b, key, y); ui.sel = nextFree(x, y); return true; }
      ui.sel = ui.sel?.key === key ? null : { key };
      return true;
    }
    case 'mt-ok': remember(await MT.change(x, [[ui.sel.key, (r) => { if (r.ok) delete r.ok; else r.ok = 1; }]])); return true;
    case 'mt-out': {
      await takeOut(x, ui.sel.key);
      ui.sel = null; return true;
    }
    case 'mt-off': {
      const { d, s } = ui.sel;
      await MT.setOff(x, d, s, !slotAt(b, d, s).off);
      ui.sel = null; return true;
    }
    case 'mt-auto': return auto(x, b);
    case 'mt-undo': { const p = ui.undo.pop(); if (p) await MT.restore(p); ui.sel = null; return true; }
    case 'mt-memo': openMemo(stuOf(b, ui.sel.key)); return false;
    case 'mt-nsave': {
      const t = $('#mt-note').value.trim();
      remember(await MT.change(x, [[ui.note, (r) => { if (t) r.note = t; else delete r.note; }]]));
      closeModal(); return true;
    }
  }
  return false;
}
// 日にちや時刻を変えたとき（ダイアログごと描き直すと、iPad の日付の選択が閉じるので、枠の数だけ直す）
export function onChange(t) {
  if (t.id === 'mt-pick') { pick(t.value); return true; }
  if (t.id !== 'mt-note' && ui.f && $('#mt-sum')) { readForm(); $('#mt-sum').textContent = sumText(); }
  return false;
}
