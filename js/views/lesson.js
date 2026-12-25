// views/lesson.js — 授業の画面（出欠・指名・授業内容と延期・進度・シラバス・授業メモ・過去の記録・この日の授業の変更）
// 上にその日の授業のタブ（今の時刻の授業が最初に開く）、帯（人数・欠課など）、生徒、下に授業内容（メモも）と指名。
// 生徒をタップすると、下の段の上にその生徒のシートが重なる（開いたまま次の生徒をタップできる）。

import * as M from '../model.js';
import * as R from '../lessonrec.js';
import * as A from '../attendance.js';
import * as grid from './grid.js';
import { $, esc, md, todayK, addDays, pref, setPref } from '../util.js';
import * as C from '../calendar.js';
import * as S from '../syllabus.js';
import * as AW from '../away.js';
import { at as quizAt } from '../quiz.js';
import { lessonLine } from './quiz.js';
import { modal, closeModal, toast, backBtn } from '../ui.js';

const SCOL = { ab: 'var(--danger)', la: 'var(--warn)', sus: 'var(--sus)', off: 'var(--off)' };
const ui = { day: null, cur: null, mode: pref('lsmode', 'list'), sel: null, flash: null, addP: null, prog: null, row: null };

export const day = () => ui.day || todayK();
export const setDay = (k) => { ui.day = k === todayK() ? null : k; ui.cur = null; ui.sel = null; };
// その日のその授業を開く（スケジュール帳から）
export const openAt = (k, p, Lid) => { setDay(k); ui.cur = { day: k, v: `${p}|${Lid}` }; };
const col = (L) => (/^[a-z]+$/.test(L.color || '') ? `var(--c-${L.color})` : 'var(--line-strong)');
const lname = (L) => `${L.label} ${L.subject}`;
const toMin = (s) => { const [h, m] = String(s || '').split(':').map(Number); return h * 60 + (m || 0); };

export function head() {
  const d = day();
  return `<div class="dnav"><button class="btn sm" data-act="l-prev" aria-label="前の日">‹</button>${backBtn(d !== todayK(), 'l-today', '今日')}<button class="btn sm" data-act="l-next" aria-label="次の日">›</button></div>
    <div class="seg"><button class="${ui.mode === 'list' ? 'on' : ''}" data-act="l-mode" data-v="list">一覧</button><button class="${ui.mode === 'seat' ? 'on' : ''}" data-act="l-mode" data-v="seat">座席</button></div>`;
}

// 開く授業: 選んだもの → 今日なら今の時刻の授業（終わる前のもの）→ 最初の授業
function current(d, list) {
  if (!list.length) return null;
  if (ui.cur && ui.cur.day === d) { const f = list.find((x) => `${x.p}|${x.L.id}` === ui.cur.v); if (f) return f; }
  if (d !== todayK()) return list[0];
  const times = C.periodTimes(d);
  if (!Object.keys(times).length) return list[0];
  const now = new Date().getHours() * 60 + new Date().getMinutes();
  return list.find((x) => times[x.p] && now <= toMin(times[x.p].e)) || list[list.length - 1];
}

function ctx() {
  const d = day();
  const all = R.dayLessons(d);
  const list = all.filter((x) => !x.cancel && !x.cut);
  const x = current(d, list);
  if (!x) return { d, all, list, x: null };
  const L = x.L;
  const stus = M.lessonStudents(L, d);
  return { d, all, list, x, L, p: x.p, stus, act: M.active(stus), mixed: M.isMixed(L) };
}
const who = (c, s) => M.stuLabel(s, c.mixed);

// ---------- 画面 ----------
// hit: いま指名している生徒（この時間の最後の指名）。次に指名するか取り消すまで、塗りつぶしておく
function cell(c, s, hours, done, hit) {
  if (s.st !== 'in') return `<button class="st gone" disabled>${c.mixed ? `<span class="cl">${esc(M.clsName(s.cls))}</span>` : ''}<span class="no">${s.no}</span><span class="in">${esc(M.STATUS_TAG[s.st] || '在籍外')}</span></button>`;
  const r = R.rec(c.d, c.p, c.L.id, s.key) || {};
  const k = r.m ? R.CLS[r.m] : '';
  const lv = R.level(hours.get(s.key) || 0, c.L.units);
  const picked = done.has(s.key);
  return `<button class="st ${k ? 's-' + k : ''} ${ui.sel === s.key ? 'sel' : ''} ${picked ? 'picked' : ''} ${hit === s.key ? 'hit' : ''} ${ui.flash === s.key ? 'flash' : ''}" data-act="l-stu" data-k="${s.key}" aria-label="${esc(who(c, s))}番 ${esc(s.ini)} ${esc(R.summary(r) || '出席')}${hit === s.key ? ' いま指名' : picked ? ' 当たり済み' : ''}">${c.mixed ? `<span class="cl">${esc(M.clsName(s.cls))}</span>` : ''}${lv ? `<span class="bd ${lv > 5 ? 'dg' : ''}">×${lv}</span>` : ''}<span class="no">${s.no}</span><span class="in">${esc(s.ini)}</span>${r.m ? `<span class="tg" style="--sc:${SCOL[R.CLS[r.m]]}">${r.m}</span>` : ''}</button>`;
}

function absLine(c) {
  const g = {};
  for (const s of c.act) { const r = R.rec(c.d, c.p, c.L.id, s.key); if (r?.m) (g[r.m] = g[r.m] || []).push(s); }
  const parts = R.KINDS.filter((k) => g[k]).map((k) => `<span class="g ${R.CLS[k]}"><b>${k}</b>${g[k].map((s) => esc(`${who(c, s)} ${s.ini}`.trim())).join('・')}</span>`);
  return parts.length ? parts.join('') : '<span class="muted">欠課・遅刻はいません</span>';
}

function tabs(c) {
  const t = C.periodTimes(c.d);
  const changed = c.all.some((x) => x.cancel || x.add);
  const cut = c.all.some((x) => x.cut);
  return `<div class="ltabs">${c.list.map((x) => `<button class="ltab ${c.x && x === c.x ? 'on' : ''}" style="--lc:${col(x.L)}" data-act="l-tab" data-v="${x.p}|${esc(x.L.id)}"><b>${x.p}限${t[x.p] ? ' ' + esc(t[x.p].s) : ''}${x.add ? '・追加' : ''}${AW.selfAt(c.d, x.p, x.L.id) ? '・自習' : ''}</b>${esc(lname(x.L))}</button>`).join('')}
    <button class="ltab chg ${changed || cut ? 'warn' : ''}" data-act="l-chg"><b>${changed ? '変更あり' : cut ? '行事あり' : '時間割'}</b>この日の授業</button></div>`;
}

// 授業が無い理由（行事で潰れた・登校日でない）
function noneWhy(c) {
  const cut = [...new Set(c.all.filter((x) => x.cut).map((x) => x.cut))];
  if (cut.length) return `（${esc(cut.join('・'))}）`;
  const info = C.dayFor(c.d, null);
  return info.school ? '' : `（${esc(info.off || '登校日ではありません')}）`;
}
// 担当授業のどれかの学年が登校する日
const teachDay = (n) => M.lessons().some((L) => C.isSchoolDay(n, C.scopeOfLesson(L))) || R.dayLessons(n).some((x) => x.add);

export function render(el) {
  if (!M.lessons().length) {
    el.classList.add('v-ls0');
    el.innerHTML = '<div class="stu"><div class="empty">担当授業がまだありません。<br>担当授業はアビーが受け取り箱から入れます（「設定」で確かめられます）。</div></div>';
    return;
  }
  const c = ctx();
  if (!c.x) {
    el.classList.add('v-ls0');
    el.innerHTML = `${tabs(c)}<div class="stu"><div class="empty"><div>この日の授業はありません${noneWhy(c)}。<br><button class="btn" data-act="l-nextls" style="margin-top:10px">次の授業の日へ</button> <button class="btn" data-act="l-prog-any" style="margin-top:10px">進度・シラバス</button></div></div></div>`;
    return;
  }
  const L = c.L;
  if (ui.sel && !c.act.some((s) => s.key === ui.sel)) ui.sel = null;
  const out = c.act.filter((s) => R.isOut(R.rec(c.d, c.p, L.id, s.key))).length;
  const hours = R.absHours(L.id, M.yearStart(), c.d);
  const { done } = R.cycle(L.id);
  const t = C.periodTimes(c.d)[c.p];
  const hit = R.sessionPicks(c.d, c.p, L.id).at(-1)?.key;
  const one = (s) => cell(c, s, hours, done, hit);
  const stu = ui.mode === 'seat' ? grid.seatGrid(L.id, c.stus, c.d, one, 'この授業') : `<div class="grid list">${c.stus.map(one).join('')}</div>`;
  el.innerHTML = `${tabs(c)}
  <div class="strip">
    <div class="r1"><span class="cnt">${c.p}限${t ? ` ${esc(t.s)}–${esc(t.e)}` : ''}　<b class="lname" style="--lc:${col(L)}">${esc(lname(L))}</b>　在籍 <b class="n">${c.act.length}</b>　出席 <b class="n">${c.act.length - out}</b></span>${c.mixed ? `<span class="muted" style="font-size:13px">${esc(M.membersLabel(L))}</span>` : ''}</div>
    <div class="abs">${absLine(c)}</div>
  </div>
  <div class="stu">${stu}</div>
  <div class="zone">${contentCard(c)}${pickCard(c, done, hit && !stu.includes(`data-k="${hit}"`))}</div>`;
}

// ---------- 授業内容（シラバスと進度）・メモ ----------
function progOf(c) {
  const T = S.termOf(c.d);
  if (!T) return { T: null, pl: null, e: null };
  const pl = S.plan(c.L, T);
  return { T, pl, e: pl.out.find((o) => o.k === c.d && o.p === c.p) || null };
}
const partHTML = (list, pt) => (pt.carry
  ? `<p class="lline carry">前回の残り: 第${pt.i + 1}回 ${esc(S.partText(list, pt.i))}</p>`
  : `<p class="lt"><span class="ln">第${pt.i + 1}回</span>${esc(S.partText(list, pt.i))}</p>${pt.again ? '<p class="lline carry">前回の続き（延期で後ろにずらした回）</p>' : ''}`);
const shortLine = (pl) => (pl.short > 0 ? `<p class="lline warn">シラバスが${pl.short}回分収まりません</p>` : pl.short < 0 ? `<p class="lline muted">予備の授業が${-pl.short}回あります</p>` : '');

function contentCard(c) {
  const n = R.note(c.d, c.p, c.L.id);
  const pv = R.prevNote(c.d, c.p, c.L.id);
  const { T, pl, e } = progOf(c);
  let sub = '';
  let main = '';
  const qz = quizAt(c.d, c.p, c.L.id);   // この時間の小テスト
  const self = AW.selfAt(c.d, c.p, c.L.id);   // 出張・年休の時間
  const away = AW.awayAt(c.d, c.p);
  if (c.L.nosyl) main = '';
  else if (!T) main = '<p class="lline muted">この日はターム（シラバスの区切り）の外です。タームの期間は「設定」で決めます。</p>';
  else if (!pl.list.length) main = `<p class="lline muted">「${esc(pl.syl)}」の${esc(T.name)}のシラバスはまだありません。</p>`;
  else if (e) {
    sub = `${esc(T.name)} ${e.n}回目／全${pl.list.length}回`;
    const ex = S.examOf(c.L, T);
    const left = pl.out.filter((o) => o.k > c.d || (o.k === c.d && o.p >= c.p)).length;
    const rest = Math.max(0, pl.list.length - e.parts[e.parts.length - 1].i);
    const q = S.quizOf(pl.list, e);
    main = e.parts.map((pt) => partHTML(pl.list, pt)).join('')
      + (q && !qz ? `<p class="lline qz">${esc(S.quizLabel(q))}</p>` : '')
      + `<p class="lline">${esc(ex.name)}${ex.from ? `（${md(ex.from)}〜）` : ''}まで　授業あと<b>${left}</b>回・シラバスあと<b>${rest}</b>回</p>`
      + shortLine(pl)
      + (e.post ? `<p class="lline carry">延期: ${e.post === 'shift' ? '次回以降を1回ずつ後ろへ' : '次回にまとめてやる'}</p>` : '')
      + (e.set ? `<p class="lline muted">この時間から第${e.set}回として数えています</p>` : '');
  }
  if (self) {
    sub = '自習';
    main = `<p class="lline ${self.left ? 'warn' : 'muted'}">自習（${esc(self.why)}）${self.left ? '・課題の準備がまだです' : self.ready ? '・課題の準備はできています' : ''}</p>${self.task ? `<p class="lmemo">${esc(self.task)}</p>` : ''}`
      + (self.adv ? main : c.L.nosyl || !pl?.list.length ? '' : '<p class="lline muted">シラバスの回は、次の授業に回ります</p>');
  } else if (c.L.nosyl && !n && !pv) main = '<p class="lline muted">この授業はシラバスを使いません。メモは下の「メモ」から書けます。</p>';
  return `<div class="card c-memo"><h3>${c.L.nosyl ? '授業メモ' : '授業内容'}${sub ? `<span class="muted">${sub}</span>` : ''}</h3>
  <div class="body">${qz ? lessonLine(qz) : ''}${main}
    ${n ? `<p class="sub">この時間のメモ</p><p class="lmemo">${esc(n.text)}</p>` : ''}
    ${pv ? `<p class="sub">前回のメモ ${md(pv.date)} ${pv.p}限</p><p class="lmemo pv">${esc(pv.text)}</p>` : ''}</div>
  <div class="acts3 a4">${away ? `<button class="btn ${self?.left ? 'warnb' : ''}" data-act="aw-one" data-v="${c.d}|${c.p}|${esc(c.L.id)}">自習課題</button>` : ''}${self && !self.adv ? '' : `<button class="btn" data-act="l-post" ${!c.L.nosyl && e && pl.list.length ? '' : 'disabled'}>次回に延期</button>`}<button class="btn" data-act="l-memo">${n ? 'メモを直す' : 'メモ'}</button><button class="btn" data-act="l-prog-open">進度</button><button class="btn" data-act="l-past">過去の記録</button></div></div>`;
}

// away: 指名した生徒が、座席の並びに出ていない（席に座らせていない）
function pickCard(c, done, away) {
  const h = R.sessionPicks(c.d, c.p, c.L.id);
  const by = new Map(c.stus.map((s) => [s.key, s]));
  const last = h.length ? by.get(h[h.length - 1].key) : null;
  const rest = c.act.filter((s) => !done.has(s.key));
  const restOut = rest.filter((s) => R.isOut(R.rec(c.d, c.p, c.L.id, s.key))).length;
  return `<div class="card c-pick"><h3>指名<span class="muted">${esc(lname(c.L))}のくじ</span></h3>
  <div class="pick">
    <div class="pk-no n">${last ? esc(who(c, last)) : '—'}</div>
    <div class="pk-in">${last ? esc(last.ini) : 'まだ指名していません'}</div>
    ${last && away ? '<div class="pk-meta ng">この生徒は、座席配置で席に座っていません</div>' : ''}
    <div class="pk-btns"><button class="btn pri" data-act="l-pick">指名する</button><button class="btn" data-act="l-unpick" ${h.length ? '' : 'disabled'}>取り消し</button></div>
    <div class="pk-meta">全員が一巡するまで: 当たり済み ${c.act.length - rest.length}／${c.act.length}人・残り ${rest.length}人${restOut ? `（うち この時間いない ${restOut}人）` : ''}</div>
    ${h.length ? `<div class="pk-meta">この時間: ${h.map((x) => { const s = by.get(x.key); return s ? esc(who(c, s)) : '?'; }).join('、')}</div>` : ''}
  </div></div>`;
}

// ---------- 生徒のシート ----------
export function renderPanel(show) {
  const p = $('#panel');
  const c = show && ui.sel ? ctx() : null;
  const s = c && c.x ? c.act.find((x) => x.key === ui.sel) : null;
  if (!s) { p.classList.remove('on'); p.innerHTML = ''; return; }
  const L = c.L;
  const r = R.rec(c.d, c.p, L.id, s.key) || {};
  const hy = R.absHours(L.id, M.yearStart(), c.d).get(s.key) || 0;
  const T = M.aterms().find((t) => t.from <= c.d && c.d <= t.to);
  const ht = T ? R.absHours(L.id, T.from, c.d).get(s.key) || 0 : null;
  const u = L.units || 0;
  const th = u ? [5, 7, 9].map((x) => x * u) : [];
  const next = th.find((x) => hy < x);
  const hr = M.cls(s.cls)?.hr ? A.rec(s.key, c.d) : null;
  const np = R.picksOf(L.id).filter((x) => x.key === s.key).length;
  p.innerHTML = `<div class="ph"><span class="who">${esc(who(c, s))}<small>${esc(s.ini)}・${esc(lname(L))}</small></span><span class="now">${esc(R.summary(r) || '出席')}</span><button class="btn sm" data-act="l-close">閉じる</button></div>
  <div class="pb">
    <div class="sbtns">${R.KINDS.map((m) => `<button class="sb ${r.m === m ? 'on' : ''}" style="--sc:${SCOL[R.CLS[m]]}" data-act="l-m" data-v="${m}">${m}</button>`).join('')}<button class="sb clr" data-act="l-clr">出席に戻す</button></div>
    <div class="log">遅刻は10分未満の遅れ。10分以上遅れたら欠課</div>
    ${r.m ? `<div class="chips"><span class="lb">${r.m}の詳細</span>${R.detOf(r).map((x) => `<button class="chip ${r.md === x ? 'on' : ''}" data-act="l-d" data-v="${x}">${x}</button>`).join('')}${r.md === 'その他' ? `<input class="inp" id="l-mt" placeholder="内容" value="${esc(r.mt || '')}" autocomplete="off">` : ''}</div>` : ''}
    <div class="info">
      <div class="${R.level(hy, u) ? 'w' : ''}">欠課 年度 ${hy}時間${T ? `・${esc(T.name)} ${ht}時間` : ''}${u ? `（${u}単位: 年度で ${th.join('・')}時間になったら知らせる${next ? `／次は${next}` : '／すべて超えました'}）` : ''}</div>
      <div>指名 年度 ${np}回</div>
      ${hr ? `<div class="muted">朝礼・終礼の記録: ${esc(A.summary(hr))}（授業の出欠には入れていません）</div>` : ''}
    </div>
  </div>`;
  p.classList.add('on');
}

export const closePanel = () => { if (!ui.sel) return false; ui.sel = null; return true; };

// ---------- 延期 ----------
function openPost(c) {
  const { T, pl, e } = progOf(c);
  if (!e || !pl.list.length) return;
  const ex = S.examOf(c.L, T);
  const prev = (post) => {
    const x = S.plan(c.L, T, { k: c.d, p: c.p, post });
    const i = x.out.findIndex((o) => o.k === c.d && o.p === c.p);
    return {
      list: x.out.slice(i + 1, i + 4).map((o) => `${md(o.k)} ${o.p}限: ${o.parts.map((pt) => (pt.carry ? `前回の残り（第${pt.i + 1}回）＋` : `第${pt.i + 1}回 ${S.partText(x.list, pt.i)}${pt.again ? '（続き）' : ''}`)).join('')}`),
      short: x.short,
    };
  };
  const show = (x) => (x.list.length ? x.list.map((t) => `<span>${esc(t)}</span>`).join('') : '<span>このタームの授業は、この時間が最後です</span>')
    + (x.short > 0 ? `<span class="ng">${esc(ex.name)}までに、シラバスが${x.short}回分収まらなくなります</span>` : `<span>${esc(ex.name)}までに収まります</span>`);
  const a = prev('shift');
  const b = prev('merge');
  modal(`次回に延期 ${md(c.d)} ${c.p}限`, `<p class="muted" style="margin:0;font-size:14px">この時間の内容が終わらなかったとき、次回以降をどうするか選んでください（あとで取り消せます）。</p>
    <button class="opt ${e.post === 'shift' ? 'on' : ''}" data-act="l-post-set" data-v="shift"><b>次回以降を1回ずつ後ろにずらす</b>${show(a)}</button>
    <button class="opt ${e.post === 'merge' ? 'on' : ''}" data-act="l-post-set" data-v="merge"><b>次回にまとめてやる（前回の残り＋次回分）</b>${show(b)}</button>`,
  e.post ? '<button class="btn" data-act="l-post-set" data-v="">延期を取り消す</button>' : '');
}

// ---------- 進度（タームの授業とシラバスの回の並び）・シラバス ----------
function progLesson() { return (ui.prog && M.lesson(ui.prog.L)) || null; }
function progTerm() {
  const ts = S.terms();
  return S.term(ui.prog?.T) || S.termOf(day()) || ts.find((t) => t.from > day()) || ts[ts.length - 1] || null;
}
function openProg() {
  const L = progLesson();
  if (!L) return;
  const T = progTerm();
  const lchips = `<div class="chips">${M.lessons().map((x) => `<button class="chip ${x.id === L.id ? 'on' : ''}" data-act="l-prog-L" data-v="${esc(x.id)}">${esc(lname(x))}</button>`).join('')}</div>`;
  if (!T) { modal('進度', `${lchips}<p style="margin:0">ターム（シラバスの区切り）の期間がまだ決まっていません。「設定」の「ターム」で決めてください。</p>`); return; }
  ui.prog.T = T.id;
  const tchips = `<div class="chips">${S.terms().map((t) => `<button class="chip ${t.id === T.id ? 'on' : ''}" data-act="l-prog-T" data-v="${t.id}">${esc(t.name)}</button>`).join('')}</div>`;
  const pl = S.plan(L, T);
  const ex = S.examOf(L, T);
  const others = S.usersOf(pl.syl).filter((x) => x.id !== L.id);
  const d = day();
  // 自習で回を使わない授業も、日付順に並べる（タップで課題を決める）
  const all = [...pl.out, ...pl.selfs.map((o) => ({ ...o, skip: true }))].sort((a, b) => a.k.localeCompare(b.k) || a.p - b.p);
  const rows = all.map((o) => {
    const cls = `pgi ${o.k < d ? 'past' : ''} ${o.k === d ? 'now' : ''}`;
    const when = `<span class="pgd"><b>${md(o.k)}</b> ${o.p}限${o.add ? '<br>追加' : ''}</span>`;
    if (o.skip) return `<button class="${cls}" data-act="aw-one" data-v="${o.k}|${o.p}|${esc(L.id)}">${when}<span><span class="carry">自習（${esc(o.self.why)}）</span>${o.self.task ? ` ${esc(o.self.task)}` : ''}${o.self.left ? ' <span class="qz">課題まだ</span>' : ''}</span></button>`;
    const q = pl.list.length ? S.quizOf(pl.list, o) : '';
    return `<button class="${cls}" data-act="l-row" data-v="${o.k}|${o.p}">${when}
      <span>${pl.list.length ? o.parts.map((pt) => `${pt.carry ? '<span class="carry">前回の残り: </span>' : ''}<span class="muted">第${pt.i + 1}回</span> ${esc(S.partText(pl.list, pt.i))}${pt.again ? '<span class="carry">（続き）</span>' : ''}`).join('<br>') : '<span class="muted">—</span>'}${q ? ` <span class="qz">${esc(S.quizLabel(q))}</span>` : ''}${o.post ? ` <span class="carry">延期: ${o.post === 'shift' ? '後ろにずらした' : '次回にまとめた'}</span>` : ''}${o.self ? ` <span class="carry">自習（${esc(o.self.why)}）でこの回をやる</span>` : ''}${o.set ? ` <span class="muted">ここから第${o.set}回として数える</span>` : ''}</span></button>`;
  }).join('');
  modal(`進度 ${lname(L)}`, `${lchips}${tchips}
    <p style="margin:0;font-size:15px">シラバス「${esc(pl.syl)}」${esc(T.name)} 全<b>${pl.list.length}</b>回／この授業 <b>${pl.out.length}</b>回${pl.selfs.length ? `・自習 ${pl.selfs.length}回` : ''}（${md(T.from)}〜${md(T.to)}${ex.from ? `。${esc(ex.name)} ${md(ex.from)}〜` : ''}）</p>
    ${pl.list.length ? shortLine(pl) || '<p class="lline muted">ちょうど収まります</p>' : '<p class="lline muted">このタームのシラバスはまだありません。下の「シラバスを書く」から書けます（ふだんはアビーが入れます）。</p>'}
    <div class="pgl">${rows || '<p class="lline muted">このタームの授業はありません</p>'}</div>
    <p class="muted" style="margin:0;font-size:13px">授業をタップすると、延期や回を合わせることができます。${others.length ? `同じシラバスを使う授業: ${others.map((x) => esc(lname(x))).join('・')}（シラバスを直すと、こちらも変わります。延期と回はこの授業だけ）` : ''}</p>`,
  `<button class="btn" data-act="l-syl">シラバスを${pl.list.length ? '直す' : '書く'}</button>`);
  $('#modal .dlg').classList.add('wide');
  fitProg();
}

// 進度の一覧を、スクロールなしで収める。読みやすい順（1列 → 列を増やす → 字と行間を詰める）に試し、初めて収まった形にする。
// どれでも収まらないとき（スマホなど）だけスクロールになるので、次の授業が見える所まで送っておく
function fitProg() {
  const g = document.querySelector('#modal .pgl');
  const b = g?.closest('.db');
  if (!b) return;
  const max = Math.max(1, Math.min(4, Math.floor(g.clientWidth / 300)));
  const fits = () => b.scrollHeight <= b.clientHeight;
  for (const t of ['', 't1', 't2']) {
    for (let n = 1; n <= max; n++) {
      g.className = `pgl ${t}`;
      g.style.columnCount = n;
      if (fits()) { b.scrollTop = 0; return; }
    }
  }
  if (max === 1) g.className = 'pgl t1';
  g.querySelector('.pgi:not(.past)')?.scrollIntoView({ block: 'center' });
}
window.addEventListener('resize', () => setTimeout(fitProg, 60));

function openRow(k, p) {
  const L = progLesson();
  const T = progTerm();
  if (!L || !T) return;
  const pl = S.plan(L, T);
  const o = pl.out.find((x) => x.k === k && x.p === p);
  if (!o) return;
  const r = S.planRec(k, p, L.id) || {};
  ui.row = { k, p, post: r.post || '' };
  modal(`${md(k)} ${p}限 ${lname(L)}`, `<div>${pl.list.length ? o.parts.map((pt) => partHTML(pl.list, pt)).join('') : '<p class="lline muted">シラバスがまだありません</p>'}</div>
    <div class="sub">この時間の回</div>
    <select class="inp" id="l-rown" style="width:100%"><option value="0">前の授業から続ける（ふつうはこれ）</option>${pl.list.map((x, i) => `<option value="${i + 1}" ${r.n === i + 1 ? 'selected' : ''}>第${i + 1}回 ${esc(x.t)}</option>`).join('')}</select>
    <p class="muted" style="margin:0;font-size:13px">シラバスより先に進んだ・タームの途中から使い始めた、などのときに選びます。この時間から、選んだ回として数え直します。</p>
    <div class="sub">次回に延期</div>
    <div class="chips" id="l-rowpost">${[['', 'しない'], ['shift', '後ろにずらす'], ['merge', 'まとめてやる']].map(([v, t]) => `<button class="chip ${ui.row.post === v ? 'on' : ''}" data-act="l-row-post" data-v="${v}">${t}</button>`).join('')}</div>`,
  '<button class="btn" data-act="l-prog">戻る</button><button class="btn pri" data-act="l-row-save">保存する</button>');
}

function openSyl() {
  const L = progLesson();
  const T = progTerm();
  if (!L || !T) return;
  const syl = S.sylId(L);
  modal(`シラバス ${syl}（${T.name}）`, `<p class="muted" style="margin:0;font-size:13px">1行に1回分の内容を書きます。小テストがある回は「｜」のあとに書きます（例: 物質量の計算｜小テスト3 物質量）。使う授業: ${S.usersOf(syl).map((x) => esc(lname(x))).join('・')}</p>
    <textarea id="l-sylt" rows="${Math.max(14, S.items(syl, T.id).length + 2)}" placeholder="1行に1回分">${esc(S.toLines(S.items(syl, T.id)))}</textarea>
    <p class="muted" style="margin:0;font-size:13px">行を入れ替えたり消したりすると、延期や「回を合わせる」で選んだ回の番号はそのまま残ります（中身がずれることがあります）。</p>`,
  '<button class="btn" data-act="l-prog">戻る</button><button class="btn pri" data-act="l-syl-save">保存する</button>');
  $('#modal .dlg').classList.add('wide');
}

// ---------- 授業メモ・過去の記録・この日の授業 ----------
function openMemo(c) {
  const n = R.note(c.d, c.p, c.L.id);
  modal(`授業メモ ${md(c.d)} ${c.p}限 ${lname(c.L)}`, `<textarea id="m-t" placeholder="やったこと・次回への申し送りなど">${esc(n?.text || '')}</textarea>
    <p class="muted" style="margin:0;font-size:13px">空にして保存すると、メモを消します。</p>`,
  '<button class="btn pri" data-act="l-memo-save">保存する</button>');
}

function openPast(c) {
  const L = c.L;
  const first = R.firstDate(L.id);
  const start = first && first < c.d ? (first > M.yearStart() ? first : M.yearStart()) : c.d;
  const rows = [];
  for (let k = c.d; k >= start; k = addDays(k, -1)) {
    for (const x of R.held(k).filter((y) => y.L.id === L.id && (k < c.d || y.p <= c.p)).reverse()) rows.push({ k, p: x.p });
  }
  const stus = new Map(M.lessonStudents(L, c.d).map((s) => [s.key, s]));
  const cm = S.contentMap(L, start, c.d);
  const nm = (key) => { const s = stus.get(key); return s ? `${who(c, s)} ${s.ini}`.trim() : key; };
  const body = rows.map(({ k, p }) => {
    const recs = R.sessionRecs(k, p, L.id);
    const of = (...ms) => recs.filter((r) => ms.includes(r.m)).map((r) => esc(nm(r.key) + (r.md ? `（${r.md}）` : ''))).join('、') || '<span class="muted">—</span>';
    const n = R.note(k, p, L.id);
    const ct = cm.get(`${k}|${p}`);
    const sf = AW.selfAt(k, p, L.id);
    const ctx2 = sf && !sf.adv ? `自習（${sf.why}）${sf.task ? `: ${sf.task}` : ''}` : ct ? ct.e.parts.map((pt) => `${pt.carry ? '前回の残り: ' : ''}第${pt.i + 1}回 ${S.partText(ct.list, pt.i)}${pt.again ? '（続き）' : ''}`).join('／') + (ct.e.post ? `（延期: ${ct.e.post === 'shift' ? '後ろにずらした' : '次回にまとめた'}）` : '') : '';
    const pk = R.sessionPicks(k, p, L.id).map((x) => esc(nm(x.key))).join('、');
    return `<tr><td style="white-space:nowrap">${md(k)}<br><span class="muted">${p}限</span></td><td style="font-size:13px">${ctx2 ? `<span>${esc(ctx2)}</span>` : ''}${ctx2 && n ? '<br>' : ''}${n ? `<span class="lmemo">${esc(n.text)}</span>` : ''}${!ctx2 && !n ? '<span class="muted">—</span>' : ''}</td><td style="font-size:13px">${of('欠課')}</td><td style="font-size:13px">${of('遅刻')}</td><td style="font-size:13px">${of('公欠', '出停')}</td><td style="font-size:13px">${pk || '<span class="muted">—</span>'}</td></tr>`;
  }).join('');
  modal(`過去の授業記録 ${lname(L)}`, `<p class="muted" style="margin:0;font-size:13px">${md(start)} から（このアプリで記録を始めた日から）。何も記録していない時間は全員出席です。</p>
    <div class="tbl"><table><thead><tr><th>日付</th><th>内容・メモ</th><th>欠課</th><th>遅刻</th><th>公欠・出停</th><th>指名</th></tr></thead><tbody>${body}</tbody></table></div>`);
}

function openChange() {
  const d = day();
  const all = R.dayLessons(d);
  const base = all.filter((x) => !x.add);
  const added = all.filter((x) => x.add);
  const ps = [1, 2, 3, 4, 5, 6, 7, 8];
  const lsel = $('#l-addL')?.value;
  modal(`${md(d)} の授業`, `<p class="muted" style="margin:0;font-size:13px">時間割の変更（休講・別の時間への移動など）を、この日だけ反映します。休講にした時間は、欠課時数に数えません。</p>
    <div class="sub">時間割どおりの授業</div>
    ${base.map((x) => x.cut ? `<div class="chrow cx"><span>${x.p}限 ${esc(lname(x.L))}（${esc(x.cut)}）</span><span class="muted" style="font-size:13px">年間スケジュール</span></div>` : `<div class="chrow ${x.cancel ? 'cx' : ''}"><span>${x.p}限 ${esc(lname(x.L))}${x.cancel ? (x.cancel.to ? `（${md(x.cancel.to.split('|')[0])} ${x.cancel.to.split('|')[1]}限へ移した）` : '（休講）') : ''}</span><button class="btn sm" data-act="l-cx" data-v="${x.p}|${esc(x.L.id)}">${x.cancel ? (x.cancel.to ? 'もとに戻す' : '休講を取り消す') : '休講にする'}</button></div>`).join('') || `<p class="muted" style="margin:0;font-size:14px">なし${(() => { const i = C.dayFor(d, null); return i.school ? '' : `（${esc(i.off || '登校日ではありません')}）`; })()}</p>`}
    ${added.length ? `<div class="sub">足した授業</div>${added.map((x) => `<div class="chrow"><span>${x.p}限 ${esc(lname(x.L))}</span><button class="btn sm" data-act="l-adx" data-v="${x.p}|${esc(x.L.id)}">消す</button></div>`).join('')}` : ''}
    <div class="sub">授業を足す（移動してきた授業・補講など）</div>
    <div class="chips"><select class="inp" id="l-addL" style="flex:1 1 12em">${M.lessons().map((L) => `<option value="${esc(L.id)}" ${lsel === L.id ? 'selected' : ''}>${esc(lname(L))}</option>`).join('')}</select></div>
    <div class="chips" id="l-addPs"><span class="lb">限</span>${ps.map((p) => `<button class="chip pn ${ui.addP === p ? 'on' : ''}" data-act="l-addp" data-v="${p}">${p}限</button>`).join('')}</div>`,
  `<button class="btn pri" data-act="l-add">この日に足す</button>`);
}

// ---------- 操作 ----------
const R_setPost = (c, v) => S.setPlan(c.d, c.p, c.L.id, (r) => { r.post = v; });
export async function onClick(act, b) {
  const v = b.dataset.v;
  const d = day();
  switch (act) {
    case 'l-nextls': {
      const n = C.nextSchoolDay(d, 1, null, (x) => R.held(x).length > 0);
      if (n > M.yearEnd()) { toast('この年度には、この先の授業がありません'); return true; }
      ui.day = n === todayK() ? null : n; ui.sel = null; return true;
    }
    case 'l-prev': case 'l-next': {
      const n = C.nextSchoolDay(d, act === 'l-next' ? 1 : -1, null, teachDay);
      if (n < M.yearStart() || n > M.yearEnd()) { toast('ほかの年度の日には移れません'); return true; }
      ui.day = n === todayK() ? null : n; ui.sel = null; return true;
    }
    case 'l-today': ui.day = null; ui.sel = null; return true;
    case 'l-mode': ui.mode = v; setPref('lsmode', v); return true;
    case 'l-tab': ui.cur = { day: d, v }; ui.sel = null; return true;
    case 'l-stu': ui.sel = b.dataset.k; return true;
    case 'l-close': ui.sel = null; return true;
    case 'l-chg': ui.addP = null; openChange(); return true;
    case 'l-cx': {
      const [p, L] = [Number(v.split('|')[0]), v.slice(v.indexOf('|') + 1)];
      const x = R.dayLessons(d).find((y) => y.p === p && y.L.id === L);
      if (!x) return true;
      await R.setCancel(d, p, L, !x.cancel);
      if (!x.cancel && R.sessionRecs(d, p, L).length) toast('この時間の出欠の記録は、欠課時数に数えなくなります（休講を取り消せば戻ります）', 4500);
      openChange();
      return true;
    }
    case 'l-adx': {
      const [p, L] = [Number(v.split('|')[0]), v.slice(v.indexOf('|') + 1)];
      const x = R.dayLessons(d).find((y) => y.p === p && y.L.id === L && y.add);
      if (x) await R.removeAdded(x.add);
      openChange();
      return true;
    }
    case 'l-prog': openProg(); return true;
    case 'l-prog-any': ui.prog = { L: progLesson()?.id || M.lessons()[0]?.id, T: null }; openProg(); return true;
    case 'l-prog-L': ui.prog = { ...(ui.prog || {}), L: v }; openProg(); return true;
    case 'l-prog-T': ui.prog = { ...(ui.prog || {}), T: v }; openProg(); return true;
    case 'l-row': { const [k, p] = v.split('|'); openRow(k, Number(p)); return true; }
    case 'l-row-post': ui.row.post = v; for (const x of document.querySelectorAll('#l-rowpost .chip')) x.classList.toggle('on', x.dataset.v === v); return true;
    case 'l-row-save': {
      const L = progLesson();
      if (!L || !ui.row) return true;
      const n = Number($('#l-rown')?.value || 0);
      await S.setPlan(ui.row.k, ui.row.p, L.id, (r) => { r.post = ui.row.post; r.n = n; });
      toast('保存しました');
      openProg();
      return true;
    }
    case 'l-syl': openSyl(); return true;
    case 'l-syl-save': {
      const L = progLesson();
      const T = progTerm();
      if (!L || !T) return true;
      const list = S.fromLines($('#l-sylt')?.value);
      await S.setItems(S.sylId(L), T.id, list);
      toast(list.length ? `シラバスを保存しました（${list.length}回）` : 'このタームのシラバスを消しました');
      openProg();
      return true;
    }
    case 'l-addp': ui.addP = Number(v); for (const x of document.querySelectorAll('#l-addPs .chip')) x.classList.toggle('on', x.dataset.v === v); return true;
    case 'l-add': {
      const L = $('#l-addL')?.value;
      if (!L || !ui.addP) { toast('授業と限を選んでください'); return true; }
      if (R.dayLessons(d).some((y) => y.p === ui.addP && y.L.id === L)) { toast('その時間には、もうその授業があります'); return true; }
      await R.addLesson(d, ui.addP, L);
      ui.cur = { day: d, v: `${ui.addP}|${L}` };
      ui.addP = null;
      closeModal();
      toast('この日に授業を足しました');
      return true;
    }
  }
  const c = ctx();
  if (!c.x) return false;
  const L = c.L;
  const key = ui.sel;
  switch (act) {
    case 'l-m': {
      const before = R.rec(c.d, c.p, L.id, key)?.m;
      await R.set(c.d, c.p, L.id, key, (r) => { if (r.m !== v) { r.m = v; delete r.md; delete r.mt; } });
      if (v === '欠課' && before !== '欠課' && L.units) {
        const h = R.absHours(L.id, M.yearStart(), c.d).get(key) || 0;
        const x = [5, 7, 9].find((n) => h === L.units * n);
        const s = c.act.find((y) => y.key === key);
        if (x && s) toast(`${who(c, s)}番の欠課が、年度で${h}時間になりました（${L.units}単位×${x}）`, 6000);
      }
      return true;
    }
    case 'l-clr': await R.set(c.d, c.p, L.id, key, (r) => { delete r.m; }); return true;
    case 'l-d': await R.set(c.d, c.p, L.id, key, (r) => { r.md = r.md === v ? undefined : v; delete r.mt; }); return true;
    case 'l-pick': {
      const r = await R.pick(c.d, c.p, L.id, c.act);
      if (r.key) { ui.flash = r.key; setTimeout(() => { if (ui.flash === r.key) ui.flash = null; }, 2000); }
      if (r.note) toast(r.note, 4500);
      return true;
    }
    case 'l-unpick': {
      const h = await R.unpick(c.d, c.p, L.id);
      const s = h && c.stus.find((y) => y.key === h.key);
      if (s) toast(`${who(c, s)}番の指名を取り消しました`);
      return true;
    }
    case 'l-memo': openMemo(c); return true;
    case 'l-memo-save': {
      const text = ($('#m-t')?.value || '').trim();
      await R.setNote(c.d, c.p, L.id, text);
      closeModal();
      toast(text ? 'メモを保存しました' : 'メモを消しました');
      return true;
    }
    case 'l-past': openPast(c); return true;
    case 'l-post': openPost(c); return true;
    case 'l-post-set': {
      await R_setPost(c, v);
      closeModal();
      toast(v === 'shift' ? '次回以降を1回ずつ後ろにずらしました' : v === 'merge' ? '次回に「前回の残り」を並べました' : '延期を取り消しました');
      return true;
    }
    case 'l-prog-open': ui.prog = { L: L.id, T: S.termOf(c.d)?.id || null }; openProg(); return true;
  }
  return false;
}

export async function onChange(t) {
  if (t.id !== 'l-mt' || !ui.sel) return false;
  const c = ctx();
  if (!c.x) return false;
  await R.set(c.d, c.p, c.L.id, ui.sel, (r) => { r.mt = t.value.trim(); });
  return true;
}
