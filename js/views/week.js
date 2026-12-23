// views/week.js — スケジュール帳（週）
// iPad・PC: 月〜金の表（朝・1〜7限・放課後）＋ 土日 ＋ やること。スマホの幅: 1日ずつ（曜日を選ぶ）。
// 授業は時間割どおり（休講・追加・行事で潰れる時間を反映）。予定は1回だけと毎週。やることは期限つき・なし。
// 出張・年休（いない予定）を入れると、その時間の授業が自習になり、授業の一覧（away.js）が開く。課題の準備がまだの授業は「やること」の上にも出す。
// 1〜7限は「◯限」、それ以外（8限・時刻指定）は時刻で出す。やることの完了は確認を挟む。
// 日付の見出しをタップすると、年間スケジュールのその日（行事・時程）を開く。

import * as store from '../store.js';
import * as M from '../model.js';
import * as C from '../calendar.js';
import * as P from '../plans.js';
import * as AW from '../away.js';
import * as av from './away.js';
import * as mt from './meetings.js';
import { $, esc, md, todayK, addDays, D, K, WD, isDateK } from '../util.js';
import { modal, closeModal, toast, backBtn, ask } from '../ui.js';
import * as yr from './year.js';

const ui = { mon: sessionStorage.getItem('g7.wkmon') || '', day: null, f: null, tf: null, done: false, back: null };   // back: 「その日」の画面から開いたとき、済んだら戻る日

export const col = (L) => (/^[a-z]+$/.test(L.color || '') ? `var(--c-${L.color})` : 'var(--line-strong)');
const firstMon = () => C.weekStart(M.yearStart());
const lastMon = () => C.weekStart(M.yearEnd());
const thisMon = () => C.weekStart(todayK());
const mon = () => (ui.mon && ui.mon >= firstMon() && ui.mon <= lastMon() ? ui.mon : thisMon() < firstMon() ? firstMon() : thisMon() > lastMon() ? lastMon() : thisMon());
const setMon = (v) => { ui.mon = v; sessionStorage.setItem('g7.wkmon', v); };
const short = (k) => md(k).replace(/\(.\)$/, '');
const days = () => [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(mon(), i));

// 年間スケジュールから、自分の年休・出張を入れる。calId: そこに書いてあった予定（足したら、そちらは消して移す）
export function openAway({ t = '', date, to = '', calId = null }) {
  ui.back = null;
  ui.f = { ...formOf(null, date, ''), t, away: '年休', to, calId };
  openForm();
}
// ほかの画面から、その日の週を開く
export const showDay = (k) => { setMon(C.weekStart(k)); ui.day = k; };

export const title = () => `${short(mon())}〜${short(addDays(mon(), 4))}`;
export function head() {
  return `<div class="dnav"><button class="btn sm" data-act="w-prev" aria-label="前の週">‹</button>${backBtn(mon() !== thisMon(), 'w-this', '今週')}<button class="btn sm" data-act="w-next" aria-label="次の週">›</button></div>
    <button class="btn sm" data-act="w-new">＋予定</button>`;
}

// ---------- 見出し（行事・祝日・締切） ----------
// all: その日に当たる期間の予定をすべて出す（1日ずつの画面）。false なら、期間の予定はその週の最初の日とはじまりの日にだけ出す
// noDue: 締切と、自習課題がまだの数を出さない（朝礼・終礼の予定では、そのまま並べるので）
export function tags(k, all, noDue = false) {
  const out = [];
  const hol = C.holidayName(k);
  if (hol) out.push(`<span class="wt hol">${esc(hol)}</span>`);
  for (const r of C.recsOn(k)) {
    if (r.kind === 'pk' && !r.name) continue;
    const span = r.to && r.to !== r.from;
    if (span && !all && k !== r.from && k !== mon()) continue;
    out.push(`<span class="wt ${esc(r.kind)}">${esc(r.name || C.KIND_LABEL[r.kind])}${r.g?.length ? `（高${r.g.join('・')}）` : ''}</span>`);
  }
  const n = noDue ? 0 : P.dueOn(k).length;
  if (n) out.push(`<span class="wt due">締切 ${n}</span>`);
  const sn = noDue || k < todayK() ? 0 : AW.leftOn(k).length;
  if (sn) out.push(`<span class="wt due">課題まだ ${sn}</span>`);
  return out.join('');
}
function dayHead(k, cls = '') {
  const w = D(k).getDay();
  return `<button class="wdh ${cls} ${k === todayK() ? 'td' : ''} ${P.anySchool(k) ? '' : 'off'} ${AW.restAllDay(k) ? 'rest' : ''}" data-act="w-day" data-v="${k}" aria-label="${md(k)}の行事と時程"><span class="d"><b>${D(k).getDate()}</b>${WD[w]}</span>${tags(k, false)}</button>`;
}

// ---------- 1件 ----------
// showWhen: 限の行の中では限を書かない（表の行でわかる）。時刻の予定と、朝・放課後・土日では書く
function chip(k, it, showWhen) {
  // 表では、時刻ははじめだけ（名前が切れないように）。終日の行では書かない
  const w = it.row === 'all' ? (showWhen ? '終日' : '') : it.r?.ps ? it.when : it.s ? it.s : showWhen || typeof it.row !== 'number' ? it.when : '';
  const when = w ? `<small>${esc(w)}</small>` : '';
  if (it.type === 'lesson') {
    return `<button class="wi ${it.cancel ? 'cx' : ''}" style="--col:${col(it.L)}" data-act="w-ls" data-v="${k}|${it.p}|${esc(it.L.id)}">${when}${av.badge(it.self)}${esc(it.L.label)} ${esc(it.L.subject)}${it.cancel ? '<i>休講</i>' : it.add ? '<i>追加</i>' : ''}</button>`;
  }
  if (it.type === 'mt') return `<button class="wi mt ${it.v?.ok ? 'ok' : ''}" data-act="mt-go" data-v="${mt.goTo(it, k)}">${when}${mt.itemOne(it)}</button>`;
  return `<button class="wi pl ${av.cls(it.r)}" data-act="w-pl" data-v="${k}|${esc(it.r.id)}">${it.r.away ? av.kind(it.r, when) : when + esc(it.r.t)}${it.r.rep === 'w' ? '<i>毎週</i>' : ''}</button>`;
}
function row(k, it) {
  if (it.type === 'mt') return `<button class="wrow mt ${it.v?.ok ? 'ok' : ''}" data-act="mt-go" data-v="${mt.goTo(it, k)}"><span class="tm">${esc(it.when)}</span><span class="tx">${mt.itemOne(it)}</span></button>`;
  const text = it.type === 'lesson' ? `${esc(it.L.label)} ${esc(it.L.subject)}${it.cancel ? '（休講）' : it.add ? '（追加）' : ''}${av.badge(it.self, true)}` : `${it.r.away ? av.kind(it.r) : esc(it.r.t)}${it.r.rep === 'w' ? ' <i>毎週</i>' : ''}`;
  const act = it.type === 'lesson' ? `data-act="w-ls" data-v="${k}|${it.p}|${esc(it.L.id)}"` : `data-act="w-pl" data-v="${k}|${esc(it.r.id)}"`;
  return `<button class="wrow ${it.type === 'plan' ? 'pl' : ''} ${av.cls(it.r)} ${it.cancel ? 'cx' : ''}" ${act} ${it.type === 'lesson' ? `style="--col:${col(it.L)}"` : ''}><span class="tm">${esc(it.when)}</span><span class="tx">${text}</span></button>`;
}

// ---------- その日の予定（大きく） ----------
// 予定を足す・直す画面と、年間スケジュールの「その日」のダイアログに並べる。朝・1〜7限・放課後の順で、空いている限も出す
// tap: 中身をタップして開けるようにする（予定を書いている途中は、誤って閉じないように開かない）
export function dayPane(k, tap = false) {
  if (!isDateK(k)) return '<p class="muted" style="margin:0">日付を選んでください</p>';
  const items = P.itemsOn(k);
  const school = P.anySchool(k);
  const times = C.periodTimes(k);
  const one = (it) => {
    const tm = it.type === 'mt' || it.s ? `<small>${esc(it.when)}</small>` : it.r?.ps ? `<small>${esc(it.when)}</small>` : '';
    const text = it.type === 'lesson' ? `${esc(it.L.label)} ${esc(it.L.subject)}${it.cancel ? '（休講）' : it.add ? '（追加）' : ''}${av.badge(it.self, true)}`
      : it.type === 'mt' ? mt.itemOne(it) : `${it.r.away ? av.kind(it.r) : esc(it.r.t)}${it.r.rep === 'w' ? '<i>毎週</i>' : ''}`;
    const act = it.type === 'lesson' ? `data-act="w-ls" data-v="${k}|${it.p}|${esc(it.L.id)}"` : it.type === 'mt' ? `data-act="mt-go" data-v="${mt.goTo(it, k)}"` : `data-act="w-pl" data-v="${k}|${esc(it.r.id)}"`;
    const c = `dvi ${it.type === 'lesson' ? '' : 'pl'} ${av.cls(it.r)} ${it.cancel ? 'cx' : ''} ${it.v?.ok ? 'ok' : ''}`;
    const st = it.type === 'lesson' ? `style="--col:${col(it.L)}"` : '';
    return tap ? `<button class="${c}" ${st} ${act}>${tm}<span>${text}</span></button>` : `<div class="${c}" ${st}>${tm}<span>${text}</span></div>`;
  };
  const rows = ['all', ...P.ROWS].map((r) => {
    const its = items.filter((it) => it.row === r);
    if (!its.length && (!school || typeof r !== 'number')) return '';
    const lab = typeof r === 'number' ? `<b>${r}限</b>${times[r] ? `<small>${esc(times[r].s)}</small>` : ''}` : P.ROW_LABEL[r];
    return `<div class="dvr"><div class="dvl">${lab}</div><div class="dvc">${its.map(one).join('') || '<span class="dve">空き</span>'}</div></div>`;
  }).join('');
  const due = P.dueOn(k);
  return `<div class="dvh"><b>${md(k)}</b>${k === todayK() ? '<span class="dvt">今日</span>' : ''}<span class="wtags">${tags(k, true)}</span></div>
    ${rows || '<p class="muted" style="margin:10px 0;font-size:16px">予定はありません</p>'}
    ${due.length ? `<div class="dvr"><div class="dvl">締切</div><div class="dvc">${due.map((t) => `<div class="dvi due"><span>${esc(t.t)}</span></div>`).join('')}</div></div>` : ''}`;
}
// 書いている途中で日付を変えたら、並べている予定だけをその日に変える（全部描き直すと、iPad の日付の選択が閉じる）
export function onChange(t) {
  if (t.id !== 'w-d' && t.id !== 'y-from') return;
  const p = $('#modal .dayv');
  if (p && isDateK(t.value)) { p.innerHTML = dayPane(t.value); p.scrollTop = 0; }
}

// ---------- 画面 ----------
export function render(el) {
  const ds = days();
  const wkd = ds.slice(0, 5);
  const today = todayK();
  const aws = AW.awayPlans();
  const items = Object.fromEntries(ds.map((k) => [k, P.itemsOn(k)]));

  // 月〜金の表
  const rows = [...(wkd.some((k) => items[k].some((it) => it.row === 'all')) ? ['all'] : []), ...P.ROWS];
  let g = `<div class="wr w0 hd"></div>${wkd.map((k) => dayHead(k, 'hd')).join('')}`;
  for (const r of rows) {
    g += `<div class="wr w0">${typeof r === 'number' ? `<b>${r}</b>` : P.ROW_LABEL[r]}</div>`;
    for (const k of wkd) {
      const its = items[k].filter((it) => it.row === r);
      g += `<div class="wc ${k === today ? 'td' : ''} ${P.anySchool(k) ? '' : 'off'} ${AW.restAt(k, r, aws) ? 'rest' : ''}" data-act="w-add" data-v="${k}|${r}">${its.map((it) => chip(k, it, false)).join('')}</div>`;
    }
  }
  const weekend = ds.slice(5).map((k) => `<div class="wwe ${k === today ? 'td' : ''}">${dayHead(k)}<div class="wl">${items[k].map((it) => chip(k, it, true)).join('') || '<span class="muted" style="font-size:13px">予定なし</span>'}</div><button class="wadd" data-act="w-add" data-v="${k}|">＋予定</button></div>`).join('');

  // 1日ずつ（スマホの幅）
  const sel = ds.includes(ui.day) ? ui.day : ds.includes(today) ? today : ds[0];
  const pick = ds.map((k) => { const rest = AW.restAllDay(k, aws); return `<button class="${k === sel ? 'on' : ''} ${k === today ? 'td' : ''} ${P.anySchool(k) ? '' : 'off'} ${rest ? 'rest' : ''}" data-act="w-pick" data-v="${k}" aria-pressed="${k === sel}"><b>${D(k).getDate()}</b><span>${WD[D(k).getDay()]}${rest ? '・休' : ''}</span></button>`; }).join('');
  const dayList = items[sel].map((it) => row(sel, it)).join('') || `<p class="muted" style="margin:6px 0;font-size:14px">${P.anySchool(sel) ? '授業も予定もありません' : '休みの日です。予定はありません'}</p>`;

  // 今日の列だけ広く（倍率は app.css の --tw）。今日がこの週の月〜金に無ければ、5日とも同じ幅
  const cols = wkd.map((k) => `minmax(0, ${k === today ? 'var(--tw)' : '1fr'})`).join(' ');
  el.innerHTML = `<div class="page wkpage">
    <div class="wk" style="--cols:${cols}">${g}</div>
    <div class="wkend">${weekend}</div>
    <div class="wday"><div class="wpick" role="group" aria-label="曜日">${pick}</div>
      <section class="card"><h3><button class="linkb" data-act="w-day" data-v="${sel}">${md(sel)}</button><span class="wtags">${tags(sel, true)}</span></h3>
        <div class="body">${dayList}<button class="wadd" data-act="w-add" data-v="${sel}|">＋予定</button></div></section></div>
    ${todoCard()}
  </div>`;
}

function dueTag(t) {
  if (!t.due) return '';
  const k = todayK();
  if (t.due < k) return `<small class="over">期限切れ ${md(t.due)}</small>`;
  if (t.due === k) return '<small class="today">今日まで</small>';
  return `<small>${md(t.due)}まで</small>`;
}
function todoCard() {
  const open = P.openTodos();
  const done = P.doneTodos();
  const pend = AW.pending(todayK(), M.yearEnd());
  const over = open.filter((t) => t.due && t.due < todayK()).length;
  const rowsOpen = open.map((t) => `<div class="wtd"><button class="wck" data-act="w-tdone" data-v="${esc(t.id)}" aria-label="「${esc(t.t)}」を完了にする"></button><button class="wtx" data-act="w-tedit" data-v="${esc(t.id)}"><span>${esc(t.t)}</span>${dueTag(t)}</button></div>`).join('');
  const rowsDone = ui.done ? done.map((t) => `<div class="wtd dn"><button class="wck on" data-act="w-tundo" data-v="${esc(t.id)}" aria-label="「${esc(t.t)}」を未完了に戻す"></button><button class="wtx" data-act="w-tedit" data-v="${esc(t.id)}"><span>${esc(t.t)}</span><small>${md(K(new Date(t.done)))}に完了</small></button></div>`).join('') : '';
  return `<section class="card wtodo"><h3>やること<span class="muted">${open.length}件${over ? `（期限切れ ${over}）` : ''}</span><button class="btn sm" data-act="w-tnew" style="margin-left:auto">＋やること</button></h3>
    <div class="body">${pend.length ? `<p class="sub">自習課題の準備（出張・年休）</p>${av.pendRows(pend)}${rowsOpen ? '<p class="sub">やること</p>' : ''}` : ''}${rowsOpen || (pend.length ? '' : '<p class="muted" style="margin:4px 0;font-size:14px">やることはありません</p>')}
      ${done.length ? `<button class="linkb" data-act="w-tshow" style="margin-top:6px">完了したもの（2週間）${done.length}件を${ui.done ? '隠す' : '見る'}</button>${rowsDone}` : ''}</div></section>`;
}

// ---------- 予定を足す・直す ----------
function formOf(r, k, rowKey) {
  if (r) {
    return { id: r.id, t: r.t || '', away: r.away || '', date: r.rep === 'w' ? r.from : r.date, at: r.p || r.ps?.length ? 'p' : P.isTime(r.s) ? 'time' : 'all', p: r.p || r.ps?.[0] || 1, ps: [...(r.ps || (r.p ? [r.p] : []))], s: r.s || '', e: r.e || '',
      rep: r.rep === 'w', to: r.to || '', off: !!r.off, skip: [...(r.skip || [])] };
  }
  const f = { id: null, t: '', away: '', date: k, at: 'all', p: 1, ps: [], s: '', e: '', rep: false, to: '', off: false, skip: [] };
  if (typeof rowKey === 'number') { f.at = 'p'; f.p = rowKey; f.ps = [rowKey]; }
  else if (rowKey === 'am') f.at = 'time';
  else if (rowKey === 'pm') {
    f.at = 'time';
    const times = C.periodTimes(k);
    const ps = Object.keys(times).map(Number).filter((p) => p <= P.LAST_P).sort((a, b) => a - b);
    if (ps.length) f.s = times[ps[ps.length - 1]].e || '';
  }
  return f;
}
function readForm() {
  const f = ui.f;
  if (!f) return;
  const v = (id) => { const n = $(id); return n ? n.value : null; };
  if (v('#w-t') !== null) f.t = v('#w-t').trim();
  if (v('#w-d') !== null) f.date = v('#w-d');
  if (v('#w-s') !== null) f.s = v('#w-s');
  if (v('#w-e') !== null) f.e = v('#w-e');
  if (v('#w-to') !== null) f.to = v('#w-to');
}
function openForm() {
  const f = ui.f;
  const wd = isDateK(f.date) ? WD[D(f.date).getDay()] : '';
  modal(f.id ? '予定を直す' : '予定を足す', `<div class="form">${f.calId ? '<p class="muted" style="margin:0;font-size:13px">足すと、年間スケジュールに書いてあった分は消えて、こちらに移ります。</p>' : ''}
    <div class="chips"><span class="lb">種類</span>${['', ...AW.KINDS].map((x) => `<button class="chip ${f.away === x ? 'on' : ''}" data-act="w-fk" data-v="${x}" aria-pressed="${f.away === x}">${x === '不在' ? 'ほかの不在' : x === '年休' ? '年休（有休）' : x || 'ふつうの予定'}</button>`).join('')}</div>
    <input class="inp" id="w-t" placeholder="${f.away ? '内容（例 研究会・引率。空でもよい）' : '内容（例 学年会・部活・面談）'}" value="${esc(f.t)}">
    <div class="chips"><span class="lb">${f.rep ? 'はじめの日' : '日付'}</span><input class="inp" type="date" id="w-d" value="${esc(f.date)}" style="flex:0 1 11em">${f.away ? `<span>〜</span><input class="inp" type="date" id="w-to" value="${esc(f.to)}" style="flex:0 1 11em" aria-label="最後の日"><span class="muted" style="font-size:13px">1日だけなら空</span>` : ''}</div>
    <div class="chips"><span class="lb">${f.away ? 'いない時間' : 'いつ'}</span><button class="chip ${f.at === 'all' ? 'on' : ''}" data-act="w-fat" data-v="all">${f.away ? '1日' : '終日'}</button><button class="chip ${f.at === 'time' ? 'on' : ''}" data-act="w-fat" data-v="time">時刻</button>${[1, 2, 3, 4, 5, 6, 7].map((p) => `<button class="chip pn ${f.at === 'p' && (f.away ? f.ps.includes(p) : f.p === p) ? 'on' : ''}" data-act="w-fp" data-v="${p}">${p}限</button>`).join('')}</div>
    ${f.at === 'time' ? `<div class="chips"><span class="lb">時刻</span><input class="inp" type="time" id="w-s" value="${esc(f.s)}" style="flex:0 1 8em"><span>〜</span><input class="inp" type="time" id="w-e" value="${esc(f.e)}" style="flex:0 1 8em"><span class="muted" style="font-size:13px">${f.away ? '学校を出る時刻〜戻る時刻（戻らなければ空）' : 'おわりは空でもよい'}</span></div>` : ''}
    ${f.away ? '<p class="muted" style="margin:0;font-size:13px">この時間の授業は自習になります。足したあとに、授業の一覧で課題の準備・休講・別の時間への移動を決められます。</p>' : `<div class="chips"><span class="lb">くり返し</span><button class="chip ${f.rep ? '' : 'on'}" data-act="w-frep" data-v="0">1回だけ</button><button class="chip ${f.rep ? 'on' : ''}" data-act="w-frep" data-v="1">毎週${wd ? `（${wd}曜）` : ''}</button></div>`}
    ${f.rep ? `<div class="chips"><span class="lb">いつまで</span><input class="inp" type="date" id="w-to" value="${esc(f.to)}" style="flex:0 1 11em"><span class="muted" style="font-size:13px">空なら年度末まで</span></div>
      <div class="chips"><button class="chip ${f.off ? 'on' : ''}" data-act="w-foff">休みの日にも出す</button><span class="muted" style="font-size:13px">ふつうは、どの学年も登校しない日には出しません</span></div>
      ${f.skip.length ? `<div class="chips"><span class="lb">出さない日</span>${f.skip.map((k) => `<button class="chip" data-act="w-funskip" data-v="${k}" aria-label="${md(k)}を出す日に戻す">${md(k)} ×</button>`).join('')}</div>` : ''}` : ''}
  </div>`, `${f.id ? '<button class="btn" data-act="w-del" style="color:var(--danger)">消す</button>' : ''}${ui.back ? '<button class="btn" data-act="y-back">もどる</button>' : '<button class="btn" data-act="close-modal">やめる</button>'}<button class="btn pri" data-act="w-save">${f.id ? '保存する' : '足す'}</button>`, dayPane(f.date));
}
function toKind(f, v) {   // 種類を変えるときに、いつの選び方をそろえる
  if (f.away && !v) { f.p = f.ps[0] || 1; f.to = ''; }
  if (!f.away && v) { f.ps = f.at === 'p' ? [f.p] : []; f.to = ''; f.rep = false; }
  f.away = v;
}
async function save() {
  readForm();
  const f = ui.f;
  if (!f.t && !f.away) { toast('内容を入れてください'); return false; }
  if (!isDateK(f.date)) { toast('日付を入れてください'); return false; }
  if (f.date < M.yearStart() || f.date > M.yearEnd()) { toast('この年度（4月〜3月）の日付にしてください'); return false; }
  if (f.at === 'time' && !P.isTime(f.s)) { toast('はじめの時刻を入れてください'); return false; }
  if (f.at === 'time' && P.isTime(f.e) && f.e <= f.s) { toast('おわりの時刻は、はじめより後にしてください'); return false; }
  // 「有休」とだけ書いて、種類が「ふつうの予定」のまま: 年休にするか聞く（年休にしないと、授業が自習にならず、見た目も予定と同じになる）
  if (!f.away && !f.rep && AW.looksRest(f.t) && await ask('年休として入れますか', `「${f.t}」を年休にすると、休みの印が付き、その時間の授業は自習になります。`, '年休にする', false, 'ふつうの予定のまま')) toKind(f, '年休');
  const r = { id: f.id || P.newId(), t: f.t || f.away };
  if (f.away) {
    r.away = f.away;
    if (isDateK(f.to) && f.to !== f.date) {
      if (f.to < f.date) { toast('最後の日は、はじめの日より後にしてください'); return false; }
      if (f.to > M.yearEnd()) { toast('この年度（4月〜3月）の日付にしてください'); return false; }
      if (f.at !== 'all') { toast('2日以上のときは「1日」だけ選べます。時間が違う日は、分けて入れてください', 4500); return false; }
      r.to = f.to;
    }
  }
  if (f.at === 'p' && f.away) r.ps = [...f.ps].sort((a, b) => a - b);
  else if (f.at === 'p') r.p = f.p;
  else if (f.at === 'time') { r.s = f.s; if (P.isTime(f.e)) r.e = f.e; }
  if (f.rep) {
    if (isDateK(f.to) && f.to < f.date) { toast('「いつまで」は、はじめの日より後にしてください'); return false; }
    Object.assign(r, { rep: 'w', w: D(f.date).getDay(), from: f.date });
    if (isDateK(f.to)) r.to = f.to;
    if (f.off) r.off = 1;
    const sk = f.skip.filter((k) => k >= f.date && (!r.to || k <= r.to) && D(k).getDay() === r.w);
    if (sk.length) r.skip = sk;
  } else r.date = f.date;
  await P.savePlan(r);
  if (f.calId) await store.remove(M.F.cal(), f.calId);
  toast(f.id ? '直しました' : '足しました');
  return r;
}

// 毎週の予定をタップしたとき: この日だけ出さない／直す
function openOcc(k, r) {
  const it = P.itemsOn(k).find((x) => x.type === 'plan' && x.r.id === r.id);
  modal(r.t, `<div class="kv">${md(k)}・${esc(it?.when || '')}</div>
    <p class="muted" style="margin:4px 0 0;font-size:14px">毎週${WD[r.w]}曜（${md(r.from)}${r.to ? `〜${md(r.to)}` : 'から'}）の予定です</p>`,
  `<button class="btn" data-act="w-skip" data-v="${k}|${esc(r.id)}">この日だけ出さない</button><button class="btn pri" data-act="w-pedit" data-v="${esc(r.id)}">毎週の予定を直す</button>`);
}

// ---------- やることを足す・直す ----------
function friday() { const k = todayK(); const f = addDays(C.weekStart(k), 4); return f >= k ? f : addDays(f, 7); }
function openTodo() {
  const t = ui.tf;
  const k = todayK();
  modal(t.id ? 'やることを直す' : 'やることを足す', `<div class="form">
    <input class="inp" id="w-tt" placeholder="内容（例 成績の入力・プリントの印刷）" value="${esc(t.t)}">
    <div class="chips"><span class="lb">期限</span><input class="inp" type="date" id="w-tdue" value="${esc(t.due)}" style="flex:0 1 11em"></div>
    <div class="chips"><span class="lb"></span>${[[k, '今日'], [addDays(k, 1), '明日'], [friday(), `金曜（${short(friday())}）`], ['', 'なし']].map(([v, l]) => `<button class="chip" data-act="w-tq" data-v="${v}">${l}</button>`).join('')}</div>
  </div>`, `${t.id ? '<button class="btn" data-act="w-tdel" style="color:var(--danger)">消す</button>' : ''}<button class="btn" data-act="close-modal">やめる</button><button class="btn pri" data-act="w-tsave">${t.id ? '保存する' : '足す'}</button>`);
}
async function saveTodo() {
  const t = ui.tf;
  t.t = ($('#w-tt')?.value || '').trim();
  t.due = $('#w-tdue')?.value || '';
  if (!t.t) { toast('内容を入れてください'); return false; }
  const old = t.id ? P.todo(t.id) : null;
  const rec = { id: t.id || `t-${P.newId().slice(2)}`, t: t.t, at: old?.at || Date.now() };
  if (isDateK(t.due)) rec.due = t.due;
  if (old?.done) rec.done = old.done;
  await P.saveTodo(rec);
  toast(t.id ? '直しました' : '足しました');
  return true;
}

// ---------- 操作 ----------
export async function onClick(act, b) {
  const v = b.dataset.v || '';
  switch (act) {
    case 'w-prev': case 'w-next': {
      const n = addDays(mon(), act === 'w-next' ? 7 : -7);
      if (n < firstMon() || n > lastMon()) { toast('この年度（4月〜3月）の中だけ見られます'); return false; }
      setMon(n); ui.day = null; return true;
    }
    case 'w-this': setMon(thisMon()); ui.day = null; return true;
    case 'w-pick': ui.day = v; return true;
    case 'w-day': yr.openDay(v); return false;
    case 'w-new': { const ds = days(); const k = ds.includes(ui.day) ? ui.day : ds.includes(todayK()) ? todayK() : ds[0]; ui.back = null; ui.f = formOf(null, k, ''); openForm(); return false; }
    case 'w-newon': ui.back = v; ui.f = formOf(null, v, ''); openForm(); return false;   // 「その日」の画面から
    case 'w-add': {
      const [k, r] = v.split('|');
      ui.back = null;
      ui.f = formOf(null, k, /^\d+$/.test(r) ? Number(r) : r);
      openForm(); return false;
    }
    case 'w-pl': {
      const [k, id] = v.split('|');
      const r = P.plan(id);
      if (!r) return false;
      ui.back = b.closest('#modal') ? k : null;
      const ad = r.away ? AW.daysOf(r).filter((x) => AW.lessonsOn(x).length) : [];
      if (ad.length) av.openDays(ad);   // いない予定: その時間の授業の一覧（予定を直すのも、そこから）
      else if (r.rep === 'w') openOcc(k, r); else { ui.f = formOf(r); openForm(); }
      return false;
    }
    case 'w-pedit': { const r = P.plan(v); ui.back = null; if (r) { ui.f = formOf(r); openForm(); } return false; }
    case 'w-skip': {
      const [k, id] = v.split('|');
      await P.skipDay(id, k, true);
      closeModal(); toast(`${md(k)}だけ出さないようにしました（「毎週の予定を直す」から戻せます）`); return true;
    }
    case 'w-fat': readForm(); ui.f.at = v; openForm(); return false;
    case 'w-fk': {
      readForm();
      toKind(ui.f, v); openForm(); return false;
    }
    case 'w-fp': {
      readForm();
      const f = ui.f;
      const p = Number(v);
      if (f.away) {
        f.ps = f.at !== 'p' ? [p] : f.ps.includes(p) ? f.ps.filter((x) => x !== p) : [...f.ps, p];   // いない限は、いくつでも選べる
        f.at = f.ps.length ? 'p' : 'all';
      } else { f.at = 'p'; f.p = p; }
      openForm(); return false;
    }
    case 'w-frep': readForm(); ui.f.rep = v === '1'; openForm(); return false;
    case 'w-foff': readForm(); ui.f.off = !ui.f.off; openForm(); return false;
    case 'w-funskip': readForm(); ui.f.skip = ui.f.skip.filter((k) => k !== v); openForm(); return false;
    case 'w-save': {
      const r = await save();
      if (!r) return false;
      const ad = r.away ? AW.daysOf(r).filter((k) => AW.lessonsOn(k).length) : [];
      if (ad.length) av.openDays(ad);   // なくなる授業を、その場で知らせる
      else { if (ui.back) yr.openDay(r.date || ui.back); else closeModal(); if (r.away) toast('入れました。この時間に授業はありません'); }
      return true;
    }
    case 'w-del': {
      const f = ui.f;
      if (!f?.id) return false;
      const msg = f.rep ? `毎週の予定「${f.t}」を消します。これまでの日も含めて、すべての日から消えます（やめるだけなら「いつまで」に日付を入れてください）。` : `「${f.t || f.away}」（${md(f.date)}）を消します。${f.away ? '自習にしていた授業は、ふつうの授業に戻ります（休講にした・移した授業はそのまま）。' : ''}`;
      if (!(await ask('予定を消す', msg, '消す', true))) { openForm(); return false; }
      await P.removePlan(f.id);
      if (ui.back) yr.openDay(ui.back);
      toast('消しました'); return true;
    }
    // やること
    case 'w-tnew': ui.tf = { id: null, t: '', due: '' }; openTodo(); return false;
    case 'w-tedit': { const t = P.todo(v); if (t) { ui.tf = { id: t.id, t: t.t, due: t.due || '' }; openTodo(); } return false; }
    case 'w-tq': { const n = $('#w-tdue'); if (n) n.value = v; return false; }
    case 'w-tsave': if (await saveTodo()) { closeModal(); return true; } return false;
    case 'w-tdel': {
      const t = ui.tf;
      if (!t?.id) return false;
      if (!(await ask('やることを消す', `「${t.t}」を消します。`, '消す', true))) { openTodo(); return false; }
      await P.removeTodo(t.id);
      toast('消しました'); return true;
    }
    case 'w-tdone': {
      const t = P.todo(v);
      if (!t) return false;
      if (!(await ask('やることを完了にする', `「${t.t}」を完了にします。`, '完了にする'))) return false;
      await P.setDone(v, true);
      toast(`完了にしました（${b.closest('.c-plan') ? 'スケジュール帳' : '下'}の「完了したもの」から戻せます）`); return true;
    }
    case 'w-tundo': await P.setDone(v, false); toast('未完了に戻しました'); return true;
    case 'w-tshow': ui.done = !ui.done; return true;
  }
  return false;
}
