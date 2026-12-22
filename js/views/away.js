// views/away.js — 出張・年休の日の授業（自習課題の準備・休講・別の時間への移動）
// スケジュール帳・朝礼と終礼の予定・授業の画面から開くダイアログ。操作の名前は aw- で始まる。
// 一覧（その日の授業と、課題の準備ができたか）→ 授業をタップで、課題・進度・休講・移動を決める。

import * as M from '../model.js';
import * as C from '../calendar.js';
import * as R from '../lessonrec.js';
import * as S from '../syllabus.js';
import * as P from '../plans.js';
import * as AW from '../away.js';
import { $, esc, md, isDateK } from '../util.js';
import { modal, closeModal, toast, ask } from '../ui.js';

const ui = { days: null, f: null, mv: null };   // days: 一覧に出している日（授業の画面などから1つだけ開いたときは null）
const lname = (L) => `${L.label} ${L.subject}`;
const parse = (v) => { const [k, p, ...r] = v.split('|'); return { k, p: Number(p), L: r.join('|') }; };
const key = (x) => `${x.k}|${x.p}|${x.L.id}`;

// ---------- ほかの画面に出す部品 ----------
// 授業の名前に付ける印。long: 「課題まだ」まで書く（幅のあるところ）
export const badge = (self, long = false) => (self ? `<em class="sfb ${self.left ? 'ng' : self.ready ? 'ok' : ''}">自習${self.ready ? '✓' : self.left && long ? '・課題まだ' : ''}</em>` : '');
// いない予定の名前: 種類の印（年休は紫、出張・不在はオレンジ）＋内容。when は印と内容のあいだに入れる時刻
export const kind = (r, when = '') => `<b class="awk ${AW.isRest(r) ? 'rest' : ''}">${esc(r.away)}</b>${when}${esc(AW.note(r))}`;
export const cls = (r) => (r?.away ? (AW.isRest(r) ? 'aw rest' : 'aw') : '');
// 課題の準備がまだの日（1日1行）
export const pendRows = (list) => list.map(({ k, rs, left }) => `<button class="dl" data-act="aw-day" data-v="${k}"><span class="tm">${md(k)}</span><span class="tx" style="--col:var(--warn)">${esc(rs.map(AW.why).join('、'))}<em class="sfb ng">課題まだ ${left.length}</em><small>${left.map((x) => `${x.p}限 ${esc(lname(x.L))}`).join('・')}</small></span></button>`).join('');

// ---------- 一覧 ----------
export function openDays(days) { ui.days = days; list(); }
function movedTo(x) {
  if (!x.cancel?.to) return '';
  const [k, p] = x.cancel.to.split('|');
  return R.changesOn(k).some((c) => c.kind === 'add' && c.L === x.L.id && c.p === Number(p)) ? `${md(k)} ${p}限へ移した` : '';
}
function rowOf(x) {
  const name = `${x.p}限 ${esc(lname(x.L))}`;
  if (x.cancel) return `<div class="wtd aw0"><div class="wtx"><span class="cx">${name}</span><small>${movedTo(x) || '休講'}</small></div><button class="btn sm" data-act="aw-undo" data-v="${esc(key(x))}">戻す</button></div>`;
  if (!x.self) return `<div class="wtd aw0"><button class="wtx" data-act="aw-ls" data-v="${esc(key(x))}"><span>${name}</span><small>ふつうに授業する</small></button></div>`;
  const s = x.self;
  return `<div class="wtd"><button class="wck ${s.ready ? 'on' : ''}" data-act="aw-ready" data-v="${esc(key(x))}" aria-label="${name} の課題の準備${s.ready ? 'を、まだに戻す' : 'ができた'}"></button><button class="wtx" data-act="aw-ls" data-v="${esc(key(x))}"><span>${name}</span>${s.ready ? '<small class="okc">準備できた</small>' : s.left ? '<small class="over">課題まだ</small>' : ''}<small class="awt">${s.task ? esc(s.task) : 'タップして課題を書く'}</small></button></div>`;
}
function list() {
  const days = ui.days.map((k) => ({ k, rs: AW.awaysOn(k), ls: AW.lessonsOn(k) }));
  const rs = [...new Map(days.flatMap((d) => d.rs).map((r) => [r.id, r])).values()];
  const n = days.reduce((a, d) => a + d.ls.filter((x) => x.self?.left).length, 0);
  const body = days.filter((d) => d.ls.length).map((d) => `<p class="sub dh">${md(d.k)}　${d.rs.map((r) => `${esc(AW.why(r))}（${esc(AW.whenText(r))}）`).join('、')}</p>${d.ls.map(rowOf).join('')}`).join('');
  modal('学校にいない日の授業', `<p class="muted" style="margin:0;font-size:14px">${n ? `課題の準備がまだの授業が <b style="color:var(--danger)">${n}つ</b> あります。用意できたら□をタップします。` : days.some((d) => d.ls.some((x) => x.self?.ready)) ? '課題の準備がまだの授業はありません。' : ''}</p>
    <div>${body || '<p class="muted" style="margin:0">この時間に、なくなる授業はありません。</p>'}</div>`,
  rs.map((r) => `<button class="btn" data-act="w-pedit" data-v="${esc(r.id)}">予定${rs.length > 1 ? `「${esc(r.t)}」` : ''}を直す</button>`).join(''));
}
const back = () => { if (ui.days) list(); else closeModal(); };

// ---------- 1つの授業 ----------
function find(v) {
  const { k, p, L } = parse(v);
  return AW.lessonsOn(k).find((x) => x.p === p && x.L.id === L) || null;
}
function openOne(v) {
  const x = find(v);
  if (!x || x.cancel) { if (ui.days) list(); return; }
  const r = AW.rec(x.k, x.p, x.L.id) || {};
  ui.f = { v, teach: !!r.teach, task: r.task || '', ready: !!r.ready, adv: !!r.adv };
  one();
}
const readTask = () => { const n = $('#aw-task'); if (n && ui.f) ui.f.task = n.value.trim(); };
function one() {
  const f = ui.f;
  const x = find(f.v);
  if (!x) { back(); return; }
  const chip = (on, act, v, t) => `<button class="chip ${on ? 'on' : ''}" data-act="${act}" data-v="${v}" aria-pressed="${on}">${t}</button>`;
  const n = S.peek(x.L, x.k, x.p);
  const away = AW.awayAt(x.k, x.p);
  modal(`${md(x.k)} ${x.p}限 ${lname(x.L)}`, `<div class="form">
    <p class="muted" style="margin:0;font-size:14px">${esc(AW.why(away))}（${esc(AW.whenText(away))}）</p>
    <div class="chips"><span class="lb">この時間</span>${chip(!f.teach, 'aw-teach', '', '自習にする')}${chip(f.teach, 'aw-teach', '1', 'ふつうに授業する')}</div>
    ${f.teach ? '' : `<textarea id="aw-task" rows="3" placeholder="課題（例 問題集 p.40〜43。プリントは監督の先生の机）">${esc(f.task)}</textarea>
    <div class="chips"><span class="lb">課題の準備</span>${chip(!f.ready, 'aw-rdy', '', 'まだ')}${chip(f.ready, 'aw-rdy', '1', 'できた')}</div>
    ${n ? `<div class="chips"><span class="lb">進度</span>${chip(!f.adv, 'aw-adv', '', '次の授業に回す')}${chip(f.adv, 'aw-adv', '1', '自習でこの回をやる')}</div>
    <p class="muted" style="margin:0;font-size:13px">この時間の回: ${esc(n)}</p>` : ''}`}
    <div class="chips"><span class="lb">自習にしないとき</span><button class="btn sm" data-act="aw-move">別の時間に移す</button><button class="btn sm" data-act="aw-cancel">休講にする</button></div>
  </div>`, `${ui.days ? '<button class="btn" data-act="aw-back">戻る</button>' : ''}<button class="btn pri" data-act="aw-save">保存する</button>`);
}

// ---------- 別の時間に移す ----------
// その日の限ごとの、自分の予定（空きなら ''）。組の側の都合はアプリでは分からない
function busy(k, p) {
  if (AW.awayAt(k, p)) return '不在';
  const it = P.itemsOn(k).find((x) => x.row === p && !x.cancel);
  return it ? (it.type === 'lesson' ? it.L.label : it.type === 'mt' ? it.x.t : it.r.t) : '';
}
function mvChips() {
  const m = ui.mv;
  if (!isDateK(m.date)) return '<span class="muted" style="font-size:14px">日付を選んでください</span>';
  return [1, 2, 3, 4, 5, 6, 7].map((p) => { const b = busy(m.date, p); return `<button class="chip mvp ${m.p === p ? 'on' : ''}" data-act="aw-mvp" data-v="${p}" aria-pressed="${m.p === p}">${p}限<small class="${b ? 'bz' : ''}">${esc(b || '空き')}</small></button>`; }).join('');
}
function mvNote() {
  const m = ui.mv;
  if (!isDateK(m.date)) return '';
  const info = C.dayFor(m.date, C.scopeOfLesson(M.lesson(parse(m.v).L)));
  return info.school ? (info.cut ? `${C.cutText(info.cut)}（${info.why.join('・')}）` : '') : `${info.off ? info.off + '・' : ''}登校日ではありません`;
}
function openMove() {
  const x = find(ui.f.v);
  if (!x) return;
  ui.mv = { v: ui.f.v, date: C.nextSchoolDay(x.k, 1, C.scopeOfLesson(x.L)), p: null };
  modal(`${md(x.k)} ${x.p}限 ${lname(x.L)} を移す`, `<div class="form">
    <div class="chips"><span class="lb">移す日</span><input class="inp" type="date" id="aw-d" value="${ui.mv.date}" style="flex:0 1 11em"><span id="aw-dn" style="font-size:13px;color:var(--warn)">${esc(mvNote())}</span></div>
    <div class="chips" id="aw-ps">${mvChips()}</div>
    <p class="muted" style="margin:0;font-size:13px">空きは、ご本人の予定だけで見ています。組の側の都合は、アプリでは分かりません。</p>
  </div>`, '<button class="btn" data-act="aw-mvback">戻る</button><button class="btn pri" data-act="aw-mvsave">移す</button>');
}
function redrawMove() {
  const a = $('#aw-ps');
  const b = $('#aw-dn');
  if (a) a.innerHTML = mvChips();
  if (b) b.textContent = mvNote();
}
async function saveMove() {
  const m = ui.mv;
  const x = find(m.v);
  if (!x) return false;
  if (!isDateK(m.date) || !m.p) { toast('移す日と限を選んでください'); return false; }
  if (m.date < M.yearStart() || m.date > M.yearEnd()) { toast('この年度（4月〜3月）の日付にしてください'); return false; }
  if (R.dayLessons(m.date).some((y) => y.p === m.p && y.L.id === x.L.id)) { toast('その時間には、もうその授業があります'); return false; }
  const had = R.sessionRecs(x.k, x.p, x.L.id).length;
  await R.moveLesson(x, m.date, m.p);
  toast(`${md(m.date)} ${m.p}限に移しました${had ? '（元の時間の出欠の記録は、欠課時数に数えなくなります）' : ''}`, 4500);
  return true;
}

// ---------- 操作 ----------
export async function onClick(act, b) {
  const v = b.dataset.v || '';
  switch (act) {
    case 'aw-day': openDays([v]); return false;
    case 'aw-pend': openDays(v.split(',')); return false;       // 朝礼・終礼の見出しから
    case 'aw-ls': openOne(v); return false;                    // 一覧から
    case 'aw-one': ui.days = null; openOne(v); return false;   // 授業の画面・進度から
    case 'aw-back': list(); return false;
    case 'aw-ready': {
      const x = find(v);
      if (!x?.self) return false;
      const on = !x.self.ready;
      const { k, p, L } = parse(v);
      const ok = !on || await ask('課題の準備ができた', `${md(k)} ${p}限 ${lname(x.L)} の課題を「準備できた」にします。${x.self.task ? '' : '課題の内容はまだ書いていません。'}`, '準備できた');
      if (ok) { await AW.save(k, p, L, (r) => { r.ready = on; }); toast(on ? '準備できたことにしました' : 'まだに戻しました'); }
      if (ui.days) list();
      return ok;
    }
    case 'aw-teach': readTask(); ui.f.teach = v === '1'; one(); return false;
    case 'aw-rdy': readTask(); ui.f.ready = v === '1'; one(); return false;
    case 'aw-adv': readTask(); ui.f.adv = v === '1'; one(); return false;
    case 'aw-save': {
      readTask();
      const f = ui.f;
      const { k, p, L } = parse(f.v);
      await AW.save(k, p, L, (r) => { r.teach = f.teach; r.task = f.task; r.ready = f.ready; r.adv = f.adv; });
      toast('保存しました');
      back();
      return true;
    }
    case 'aw-cancel': {
      const x = find(ui.f.v);
      if (!x) return false;
      const had = R.sessionRecs(x.k, x.p, x.L.id).length;
      if (x.add) await R.removeAdded(x.add); else await R.setCancel(x.k, x.p, x.L.id, true);
      toast(x.add ? '足した授業を消しました' : `休講にしました${had ? '（この時間の出欠の記録は、欠課時数に数えなくなります）' : ''}`, 4500);
      back();
      return true;
    }
    case 'aw-undo': {
      const { k, p, L } = parse(v);
      await R.setCancel(k, p, L, false);
      toast('もとの時間に戻しました');
      list();
      return true;
    }
    case 'aw-move': readTask(); openMove(); return false;
    case 'aw-mvback': one(); return false;
    case 'aw-mvp': ui.mv.p = Number(v); redrawMove(); return false;
    case 'aw-mvsave': if (await saveMove()) { back(); return true; } return false;
  }
  return false;
}
// 日付を変えたとき（ダイアログごと描き直すと、iPad の日付の選択が閉じるので、限の並びだけ直す）
export function onChange(t) {
  if (t.id === 'aw-d' && ui.mv) { ui.mv.date = t.value; ui.mv.p = null; redrawMove(); }
}
