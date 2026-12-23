// views/homeroom.js — 朝礼・終礼の画面（担任の組の出欠・連絡事項・回収物と生徒タスク）
// 縦向き: 上に帯（人数・欠席者・要記入）、真ん中に生徒、下に情報の段。横向き: 左に生徒、右に情報。
// 情報の段: 連絡事項・回収物と生徒タスク・予定（朝礼はこの日、終礼は明日の準備）・時間割と変更
// 生徒をタップすると、情報の段の上にその生徒のシートが重なる（開いたまま次の生徒をタップできる）。

import * as store from '../store.js';
import * as M from '../model.js';
import * as A from '../attendance.js';
import * as grid from './grid.js';
import { $, esc, md, todayK, addDays, hm, stamp, uid, isDateK, pref, setPref } from '../util.js';
import * as C from '../calendar.js';
import * as TT from '../timetable.js';
import * as P from '../plans.js';
import * as S from '../syllabus.js';
import * as AW from '../away.js';
import * as wk from './week.js';
import * as av from './away.js';
import * as MT from '../meetings.js';
import * as mt from './meetings.js';
import { modal, closeModal, toast, backBtn, ask, modalOpen } from '../ui.js';

const P7 = [1, 2, 3, 4, 5, 6, 7];
const SCOL = { ab: 'var(--danger)', la: 'var(--warn)', el: 'var(--warn)', sus: 'var(--sus)', off: 'var(--off)', sp: 'var(--sp)', un: 'var(--un)' };
const ui = { day: null, ses: null, mode: pref('hrmode', 'list'), sel: null, cum: 'week', item: null, noteW: '朝', noteId: null, itemK: '回収', itemId: null };

// ---------- 今見ている日と、朝礼か終礼か ----------
export const day = () => ui.day || todayK();
export const setDay = (k) => { ui.day = k === todayK() ? null : k; ui.ses = null; ui.sel = null; };
export function session() {
  const d = day();
  if (ui.ses && ui.ses.day === d) return ui.ses.v;
  const t = todayK();
  if (d < t) return '終';
  if (d > t) return '朝';
  return new Date().getHours() < 12 ? '朝' : '終';
}
const hrClass = () => M.hrClasses()[0] || null;
const hrScope = () => C.scopeOfClass(hrClass());
const label = (s) => `${s.no} ${s.ini}`.trim();

export function head() {
  const d = day();
  const ses = session();
  return `<div class="dnav"><button class="btn sm" data-act="h-prev" aria-label="前の日">‹</button>${backBtn(d !== todayK(), 'h-today', '今日')}<button class="btn sm" data-act="h-next" aria-label="次の日">›</button></div>
    <div class="seg"><button class="${ses === '朝' ? 'on' : ''}" data-act="h-ses" data-v="朝">朝礼</button><button class="${ses === '終' ? 'on' : ''}" data-act="h-ses" data-v="終">終礼</button></div>
    <div class="seg"><button class="${ui.mode === 'list' ? 'on' : ''}" data-act="h-mode" data-v="list">一覧</button><button class="${ui.mode === 'seat' ? 'on' : ''}" data-act="h-mode" data-v="seat">座席</button></div>`;
}

// ---------- 画面 ----------
function cells(list, d, ses) {
  return list.map((s) => {
    if (s.st !== 'in') return `<button class="st gone" disabled><span class="no">${s.no}</span><span class="in">${esc(M.STATUS_TAG[s.st] || '在籍外')}</span></button>`;
    const r = A.rec(s.key, d) || {};
    const c = r.m ? A.CLS[r.m] : r.e ? 'el' : '';
    const tags = [r.m, r.e ? '早退' : ''].filter(Boolean).map((x) => `<span class="tg" style="--sc:${SCOL[A.CLS[x]]}">${x}</span>`).join('');
    const bd = A.needFill(r.m ? r : null, ses) ? '<span class="bd">要記入</span>' : '';
    return `<button class="st ${c ? 's-' + c : ''} ${ui.sel === s.key ? 'sel' : ''}" data-act="h-stu" data-k="${s.key}" aria-label="${s.no}番 ${esc(s.ini)} ${esc(A.summary(r) || '出席')}">${s.grp ? `<span class="cl">${s.grp}</span>` : ''}${bd}<span class="no">${s.no}</span><span class="in">${esc(s.ini)}</span>${tags}</button>`;
  }).join('');
}

const seatGrid = (c, list, d, ses) => grid.seatGrid(c.id, list, d, (s) => cells([s], d, ses), 'この組');

function absLine(act, d) {
  const g = {};
  for (const s of act) {
    const r = A.rec(s.key, d);
    if (!r) continue;
    if (r.m) (g[r.m] = g[r.m] || []).push(s);
    if (r.e) (g['早退'] = g['早退'] || []).push(s);
  }
  const parts = A.ALL.filter((k) => g[k]).map((k) => `<span class="g ${A.CLS[k]}"><b>${k}</b>${g[k].map((s) => esc(label(s))).join('・')}</span>`);
  return parts.length ? parts.join('') : '<span class="muted">欠席・遅刻はいません</span>';
}

export function render(el) {
  const c = hrClass();
  if (!c) {
    el.innerHTML = '<div class="stu"><div class="empty">担任の組がまだ決まっていません。<br>「名簿・座席」→「組の設定」で「担任の組」に印を付けてください。</div></div>';
    return;
  }
  const d = day();
  const ses = session();
  const list = M.students(c.id, d);
  const act = M.active(list);
  if (ui.sel && !act.some((s) => s.key === ui.sel)) ui.sel = null;
  const out = act.filter((s) => A.isOut(A.rec(s.key, d))).length;
  const dn = A.done(d, ses);
  const fills = act.filter((s) => A.needFill(A.rec(s.key, d), ses));
  const unk = ses === '終' ? act.filter((s) => A.rec(s.key, d)?.m === '不明') : [];
  const sname = ses === '朝' ? '朝礼' : '終礼';
  el.innerHTML = `
  <div class="strip">
    <div class="r1">
      <span class="cnt">${esc(c.name)}　在籍 <b class="n">${act.length}</b>　出席 <b class="n">${act.length - out}</b></span>
      ${dayTags(c, d)}
      <span class="acts">
        <button class="btn sm" data-act="h-cum">累計</button>
        <button class="btn sm ${dn ? 'done' : ''}" data-act="h-done">${dn ? `${sname}の記録 完了 ${hm(dn.at)}` : `${sname}の記録を完了`}</button>
      </span>
    </div>
    <div class="abs">${absLine(act, d)}</div>
    ${fills.length ? `<button class="alert" data-act="h-stu" data-k="${fills[0].key}">要記入: ${fills.map((s) => `${esc(label(s))} ${esc(A.fillLabel(A.rec(s.key, d)))}`).join('、')}</button>` : ''}
    ${unk.length ? `<div class="alert">不明のまま: ${unk.map((s) => esc(label(s))).join('、')}（連絡がついたら変える）</div>` : ''}
  </div>
  <div class="stu">${ui.mode === 'seat' ? seatGrid(c, list, d, ses) : `<div class="grid list">${cells(list, d, ses)}</div>`}</div>
  <div class="zone">${noteCard(d, ses)}${itemCard(c, d)}${planCard(d, ses)}${ttCard(c, d, ses)}</div>`;
}

// その日の行事（登校日でなければ、その理由）
function dayTags(c, d) {
  const info = C.dayFor(d, C.scopeOfClass(c));
  if (!info.school) return `<span class="tagw">${esc(info.off ? info.off + '・' : '')}登校日ではありません</span>`;
  const ev = info.rs.filter((r) => ['school', 'exam', 'event'].includes(r.kind) && r.name).map((r) => r.name);
  return ev.length ? `<span class="evt">${esc(ev.join('・'))}</span>` : '';
}

// ---------- 時間割と変更 ----------
function ttCell(x) {
  if (x.cut) return `<span class="cut" title="${esc(x.cut)}"><i>${x.p}</i>—</span>`;
  const whole = x.chg.find((y) => !y.grp);
  if (whole) return `<span class="chg"><i>${x.p}</i>${esc(whole.to || '変更')}</span>`;
  const ab = x.s && typeof x.s === 'object' ? x.s : null;
  if (ab || x.chg.length) {
    const part = (g) => { const y = x.chg.find((z) => z.grp === g); const v = y ? y.to : ab ? ab[g] : x.s; return `<em class="${y ? 'c' : ''}">${g} ${esc(v || '—')}</em>`; };
    return `<span class="ab ${x.chg.length ? 'chg' : ''}"><i>${x.p}</i>${part('A')}${part('B')}</span>`;
  }
  return `<span><i>${x.p}</i>${esc(x.s || '—')}</span>`;
}
function ttBlock(c, k, title) {
  const sc = C.scopeOfClass(c);
  const row = TT.dayRow(c, k);
  if (!row) return `<p class="sub">${title}</p><div class="chgl muted">${esc(C.dayFor(k, sc).off || '登校日ではありません')}</div>`;
  const info = C.dayFor(k, sc);
  const lines = TT.changesOn(c.id, k).map((x) => `<div class="chgl">${x.p}限${x.grp || ''}　${esc(x.t || `→ ${x.to}`)}</div>`);
  if (info.cut) lines.unshift(`<div class="chgl cutl">${esc(C.cutText(info.cut))}（${esc(info.why.join('・'))}）</div>`);
  return `<p class="sub">${title}</p>${row.length ? `<div class="ttrow">${row.map(ttCell).join('')}</div>` : ''}${lines.join('') || '<div class="chgl muted">変更なし</div>'}`;
}
function ttCard(c, d, ses) {
  const nx = C.nextSchoolDay(d, 1, C.scopeOfClass(c));
  const empty = !TT.hasTimetable(c.id) && !TT.changesOn(c.id, d).length && !TT.changesOn(c.id, nx).length;
  // 登校日でない日は「次の登校日」だけ
  const a = C.isSchoolDay(d, C.scopeOfClass(c)) ? ttBlock(c, d, `この日 ${md(d)}`) : `<p class="sub">この日 ${md(d)}</p><div class="chgl muted">${esc(C.dayFor(d, C.scopeOfClass(c)).off || '登校日ではありません')}</div>`;
  const b = ttBlock(c, nx, `次の登校日 ${md(nx)}`);
  return `<div class="card c-tt"><h3>時間割と変更<span class="muted">${esc(c.name)}</span></h3><div class="body">
    ${empty ? '<p class="muted" style="margin:0 0 4px;font-size:13px">時間割はまだありません（アビーが受け取り箱から入れます）</p>' : ''}
    ${ses === '終' ? b + a : a + b}
  </div></div>`;
}

// ---------- 予定（朝礼: この日の予定とやること／終礼: 明日の準備） ----------
// 授業・予定・やることはスケジュール帳と同じもの。タップの動きもスケジュール帳と同じ（授業へ移る・予定を直す・やることを完了）
// full: 授業の内容（シラバスの回）まで出す（終礼）。朝礼は小テストだけ。出張・年休の時間の授業は、自習の印と課題
function planRows(k, full) {
  return P.itemsOn(k, true).map((it) => {
    if (it.type === 'lesson') {
      const ct = it.cancel ? null : S.contentAt(it.L, k, it.p);
      const sm = it.self ? it.self.task : full && ct ? ct.text : '';
      return `<button class="dl" style="--col:${wk.col(it.L)}" data-act="w-ls" data-v="${k}|${it.p}|${esc(it.L.id)}"><span class="tm">${esc(it.when)}</span><span class="tx ${it.cancel ? 'cx' : ''}">${esc(it.L.label)} ${esc(it.L.subject)}${it.cancel ? '<i>休講</i>' : it.add ? '<i>追加</i>' : ''}${av.badge(it.self, true)}${ct?.quiz && !it.self ? `<em>${esc(ct.quiz)}</em>` : ''}${sm ? `<small>${esc(sm)}</small>` : ''}</span></button>`;
    }
    if (it.type === 'mt') return `<button class="dl pl" data-act="mt-go" data-v="${esc(it.x.id)}|${k}"><span class="tm">${esc(it.when)}</span><span class="tx">${esc(mt.itemName(it))}${mt.itemList(it)}</span></button>`;
    return `<button class="dl pl ${av.cls(it.r)}" data-act="w-pl" data-v="${k}|${esc(it.r.id)}"><span class="tm">${esc(it.when)}</span><span class="tx">${it.r.away ? av.kind(it.r) : esc(it.r.t)}${it.r.rep === 'w' ? '<i>毎週</i>' : ''}</span></button>`;
  }).join('');
}
// やること（チェックで完了。確認を挟む）。k: その日（期限の書き方を決める）
function todoRows(list, k) {
  return list.map((t) => {
    const lb = t.due < todayK() ? `<small class="over">期限切れ ${md(t.due)}</small>` : t.due === todayK() ? '<small class="today">今日まで</small>' : t.due === k ? '<small>締切</small>' : `<small>${md(t.due)}まで</small>`;
    return `<div class="dl tdo"><button class="wck" data-act="w-tdone" data-v="${esc(t.id)}" aria-label="「${esc(t.t)}」を完了にする"></button><button class="tt" data-act="w-tedit" data-v="${esc(t.id)}">${esc(t.t)}${lb}</button></div>`;
  }).join('');
}
function planCard(d, ses) {
  const t = todayK();
  const none = (s) => `<p class="muted" style="font-size:13px;margin:2px 0">${s}</p>`;
  let title;
  let body;
  let to = d;
  if (ses === '朝') {
    title = d === t ? '今日の予定' : 'この日の予定';
    // 今日なら期限切れも出す
    const due = P.openTodos().filter((x) => x.due && (x.due === d || (d === t && x.due < d)));
    const rows = planRows(d, false);
    body = (rows || none('予定はありません')) + (due.length ? `<p class="sub">やること</p>${todoRows(due, d)}` : '');
  } else {
    title = '明日の準備';
    const left = d === t ? P.openTodos().filter((x) => x.due && x.due <= d) : [];
    const nds = P.nextDays(d);
    if (nds.length) to = nds[nds.length - 1].k;
    body = (left.length ? `<p class="sub" style="color:var(--danger)">まだのやること（今日まで）</p>${todoRows(left, d)}` : '')
      + (nds.map(({ k }) => {
        const due = P.dueOn(k);
        return `<p class="sub dh">${md(k)}<span class="wtags">${wk.tags(k, true, true)}</span></p>${planRows(k, true) || (due.length ? '' : none('予定はありません'))}${todoRows(due, k)}`;
      }).join('') || none('7日先まで、登校日も予定もありません'));
  }
  // 近いうち（登校日で10日先まで）の出張・年休で、自習課題の準備がまだの授業。カードは低くて下まで見えないので、見出しに出す
  const pend = d === t ? P.awaySoon().filter((x) => ses === '朝' || x.k > t) : [];
  const n = pend.reduce((a, x) => a + x.left.length, 0);
  return `<div class="card c-plan ${ses === '朝' ? '' : 'next'}"><h3>${title}${n ? `<button class="btn sm ngb" data-act="aw-pend" data-v="${pend.map((x) => x.k).join(',')}">自習課題まだ ${n}</button>` : ''}<button class="btn sm sp" data-act="h-wk" data-v="${to}">スケジュール帳</button></h3><div class="body">${body}</div></div>`;
}

// ---------- 生徒のシート ----------
export function renderPanel(show) {
  const p = $('#panel');
  const c = hrClass();
  const s = show && c && ui.sel ? M.students(c.id, day()).find((x) => x.key === ui.sel) : null;
  if (!s) { p.classList.remove('on'); p.innerHTML = ''; return; }
  const d = day();
  const ses = session();
  const r = A.rec(s.key, d) || {};
  const per = A.periodOn(s.key, d);
  const det = r.m ? A.DET[r.m] : [];
  const pc = (v, t, cur, req) => `<button class="chip pn ${cur === v ? 'on' : ''} ${req && !cur ? 'req' : ''}" data-act="h-p" data-f="mp" data-v="${v}" aria-label="${v}">${t}</button>`;
  const arrive = (cur, req, allDay) => `<div class="chips"><span class="lb">${req && !cur ? '<b style="color:var(--warn)">要記入</b> ' : ''}登校・最初から</span>${allDay ? pc('1日', '1日公欠', cur, req) : ''}${P7.map((n) => pc(`${n}限から`, `${n}限`, cur, req)).join('')}</div>
    <div class="chips"><span class="lb">途中から（10分未満）</span>${P7.map((n) => pc(`${n}限途中から`, `${n}限`, cur, req)).join('')}</div>
    <div class="log">10分以上遅れた時間は欠課になるので、次の時間の「最初から」を選ぶ</div>`;
  const tchips = (lbl, f, cur, withDay) => `<div class="chips"><span class="lb">${lbl}</span>${(withDay ? ['1日', ...P7.map((n) => `${n}限から`)] : P7.map((n) => `${n}限から`)).map((v) => `<button class="chip ${cur === v ? 'on' : ''}" data-act="h-p" data-f="${f}" data-v="${v}">${v}</button>`).join('')}</div>`;
  const logs = (dayRecOrNull) => (dayRecOrNull?.log || []).map((l) => esc(`${new Date(l.at).toDateString() === new Date().toDateString() ? hm(l.at) : stamp(l.at)} ${l.s}`)).join(' → ');
  const dr = A.dayRec(d, s.key);
  const meet = MT.nextOf(s.key, d);
  p.innerHTML = `<div class="ph"><span class="who">${s.no}<small>${esc(s.ini)}${s.grp ? `・${s.grp}` : ''}</small></span><span class="now">${esc(A.summary(r) || '出席')}</span><button class="btn sm" data-act="h-close">閉じる</button></div>
  <div class="pb">
    <div class="sbtns">${A.KINDS.map((m) => `<button class="sb ${r.m === m ? 'on' : ''}" style="--sc:${SCOL[A.CLS[m]]}" data-act="h-m" data-v="${m}">${m}</button>`).join('')}<button class="sb ${r.e ? 'on' : ''}" style="--sc:${SCOL.el}" data-act="h-e">早退</button><button class="sb clr" data-act="h-clr">出席に戻す</button></div>
    ${r.m && det.length ? `<div class="chips"><span class="lb">${r.m}の詳細</span>${det.map((x) => `<button class="chip ${r.md === x ? 'on' : ''}" data-act="h-d" data-v="${x}">${x}</button>`).join('')}${r.md === 'その他' || r.md === '受験' ? `<input class="inp" id="h-mt" placeholder="${r.md === '受験' ? '学校名（任意）' : '内容'}" value="${esc(r.mt || '')}" autocomplete="off">` : ''}</div>` : ''}
    ${r.m === '遅刻' ? arrive(r.mp, ses === '終', false) : ''}
    ${r.m === '公欠' && r.md === '遅延' ? arrive(r.mp, true, false) : ''}
    ${r.m === '公欠' && r.md === '非常変災' ? arrive(r.mp, true, true) : ''}
    ${r.m === '公欠' && r.md && r.md !== '遅延' && r.md !== '非常変災' ? tchips('時間（任意）', 'mp', r.mp, true) : ''}
    ${A.PERIOD_KINDS.includes(r.m) ? (per ? `<div class="chips"><span class="lb">期間</span><span>${md(per.from)}〜${md(per.to)} を登録済み</span><button class="chip" data-act="h-perx">この日より後を取り消す</button></div>` : `<div class="chips"><span class="lb">何日も続くとき</span><input class="inp" type="date" id="h-to" value="${C.nextSchoolDay(C.nextSchoolDay(d, 1, hrScope()), 1, hrScope())}" min="${addDays(d, 1)}" style="flex:0 1 11em"><button class="chip" data-act="h-per">この日まで${r.m}で登録</button></div>`) : ''}
    ${r.e ? `<div class="chips"><span class="lb">早退の詳細</span>${A.DET['早退'].map((x) => `<button class="chip ${r.ed === x ? 'on' : ''}" data-act="h-ed" data-v="${x}">${x}</button>`).join('')}${r.ed === 'その他' ? `<input class="inp" id="h-et" placeholder="内容" value="${esc(r.et || '')}" autocomplete="off">` : ''}</div>${tchips('早退', 'ep', r.ep, false)}` : ''}
    ${meet ? `<div class="log">${esc(meet.x.t)}: ${meet.d === d ? 'この日' : md(meet.d)} ${meet.s}</div>` : ''}
    ${dr && dr.log?.length ? `<div class="log">経過: ${logs(dr)}</div>` : r.per ? '<div class="log">期間の登録から出ています</div>' : ''}
  </div>`;
  p.classList.add('on');
}

export function placePanel() {
  const p = $('#panel');
  if (!p.classList.contains('on')) return;
  const z = $('#view .zone');
  if (!z) return;
  const m = $('main').getBoundingClientRect();
  p.style.bottom = p.style.maxHeight = '';
  if (window.matchMedia('(max-width: 600px)').matches) {   // スマホは画面の下から、中身の高さだけ出す（画面ごと縦に送っても動かない）
    Object.assign(p.style, { left: '6px', width: `${m.width - 12}px`, top: 'auto', bottom: '6px', height: 'auto', maxHeight: `${Math.round(m.height * 0.72)}px` });
    return;
  }
  let r = z.getBoundingClientRect();
  if (!r.width) {   // 横向きは情報のカードが左右の列に分かれている（zone 自体は大きさを持たない）。右の列に重ねる
    const a = $('.c-note', z).getBoundingClientRect();
    const b = $('.c-plan', z).getBoundingClientRect();
    const e = $('.c-col', z).getBoundingClientRect();
    r = { left: a.left, top: a.top, bottom: b.bottom, width: e.right - a.left, height: b.bottom - a.top };
  }
  let h = Math.max(r.height, Math.min(360, m.height * 0.6));
  let top = r.bottom - m.top - h;
  p.style.left = `${r.left - m.left}px`;
  p.style.width = `${r.width}px`;
  // 朝礼・終礼は情報の段が広いので、シートは中身の高さだけにして、生徒のすぐ下（横向きは右上）から出す。残りの情報は見えたまま
  if ($('#view.v-hr') && r.height > 360) {
    p.style.height = 'auto';
    h = Math.min(r.height, Math.max(200, p.offsetHeight));
    top = r.top - m.top;
  }
  p.style.top = `${top}px`;
  p.style.height = `${h}px`;
}

export const closePanel = () => { if (!ui.sel) return false; ui.sel = null; return true; };

// ---------- 連絡事項 ----------
const notesOf = (d) => store.list(M.F.notes()).filter((n) => n.date === d);
function noteCard(d, ses) {
  const isDone = (n) => (ses === '朝' ? n.dm : n.de);
  const mine = notesOf(d).filter((n) => n.when === ses || n.when === '両').sort((a, b) => isDone(a) - isDone(b) || (a.u || 0) - (b.u || 0));
  // 終礼では、朝礼で伝えていない朝の連絡を出す（朝礼では、終礼の連絡を予告として出す）
  const other = notesOf(d).filter((n) => n.when !== ses && n.when !== '両' && !(ses === '終' && n.dm));
  return `<div class="card c-note"><h3>連絡事項<span class="muted">${ses === '朝' ? '朝礼' : '終礼'}</span><button class="btn sm sp" data-act="h-note-add">＋追加</button></h3>
  <div class="body">${mine.map((n) => `<div class="note ${isDone(n) ? 'dn' : ''}"><button class="chk" data-act="h-note" data-id="${n.id}" aria-label="${isDone(n) ? '連絡済みを取り消す' : '連絡済みにする'}">${isDone(n) ? '✓' : ''}</button><button class="tx" data-act="h-note-edit" data-id="${n.id}">${esc(n.text)}</button>${n.when === '両' ? '<span class="wh">朝・終</span>' : ''}</div>`).join('') || '<p class="muted" style="margin:4px 0">この日の連絡はありません</p>'}
  ${other.length ? `<p class="sub">${ses === '朝' ? '終礼の連絡' : '朝礼で伝えていない連絡'} ${other.length}件</p>${other.map((n) => `<button class="linkb" style="display:block;text-align:left;color:var(--muted);text-decoration:none" data-act="h-note-edit" data-id="${n.id}">・${esc(n.text)}</button>`).join('')}` : ''}</div></div>`;
}

function openNote(id) {
  const n = id ? store.get(M.F.notes(), id) : null;
  ui.noteId = id || null;
  ui.noteW = n ? n.when : session();
  modal(n ? '連絡事項を直す' : '連絡事項を追加', `<textarea id="n-t" placeholder="生徒に伝えること">${esc(n?.text || '')}</textarea>
    <div class="chips"><span class="lb">いつ伝える</span><div class="seg" id="n-w">${[['朝', '朝礼'], ['終', '終礼'], ['両', '両方']].map(([v, t]) => `<button class="${ui.noteW === v ? 'on' : ''}" data-act="h-nw" data-v="${v}">${t}</button>`).join('')}</div></div>
    <div class="chips"><span class="lb">日付</span><input class="inp" type="date" id="n-d" value="${n?.date || day()}" style="flex:0 1 11em"></div>`,
  `${n ? '<button class="btn" data-act="h-note-del">消す</button>' : ''}<button class="btn pri" data-act="h-note-save">${n ? '保存する' : '追加する'}</button>`);
}

// ---------- 回収物・生徒タスク ----------
const items = (c) => store.list(M.F.items()).filter((i) => i.cls === c.id);
function itemCard(c, d) {
  const act = M.active(M.students(c.id, d));
  const un = (it) => act.filter((s) => !(it.sub || {})[s.no]);
  const all = items(c);
  const today = all.filter((i) => i.due === d);
  const late = all.filter((i) => i.due < d && un(i).length);
  const next = all.filter((i) => i.due > d).sort((a, b) => a.due.localeCompare(b.due));
  const row = (i, nums) => {
    const u = un(i);
    const w = i.kind === 'タスク' ? '未完了' : '未提出';
    return `<button class="it" data-act="h-item" data-id="${i.id}"><span><span class="k">${i.kind === 'タスク' ? '生徒タスク' : '回収物'}${i.due !== d ? '・' + md(i.due) : ''}</span><br>${esc(i.title)}</span><span class="c ${u.length ? '' : 'ok'}">${u.length ? `${w} ${u.length}` : 'そろった'}</span>${nums && u.length ? `<span class="un">${u.map((s) => s.no).join(' ')}</span>` : ''}</button>`;
  };
  return `<div class="card c-col"><h3>回収物・生徒タスク<button class="btn sm sp" data-act="h-item-add">＋追加</button></h3><div class="body">
  <p class="sub">この日</p>${today.map((i) => row(i, true)).join('') || '<p class="muted" style="font-size:13px;margin:0">なし</p>'}
  ${late.length ? `<p class="sub" style="color:var(--danger)">期限切れ</p>${late.map((i) => row(i, true)).join('')}` : ''}
  <p class="sub">これから</p>${next.map((i) => row(i, false)).join('') || '<p class="muted" style="font-size:13px;margin:0">なし</p>'}
  </div></div>`;
}

function openItem(id) {
  const c = hrClass();
  const it = store.get(M.F.items(), id);
  if (!it || !c) { closeModal(); return; }
  ui.item = id;
  const d = day();
  const act = M.active(M.students(c.id, d));
  const sub = it.sub || {};
  const w = it.kind === 'タスク' ? '済' : '提出';
  const nDone = act.filter((s) => sub[s.no]).length;
  modal(it.title, `<p class="muted" style="margin:0;font-size:14px">${it.kind === 'タスク' ? '生徒タスク' : '回収物'}・期限 ${md(it.due)}　${w}済み ${nDone}／${act.length}人。番号をタップすると${w}済み（もう一度で戻す）。</p>
    <div class="nums">${act.map((s) => { const x = sub[s.no]; const lt = x && x > it.due; return `<button class="nb ${x ? 'dn' : ''}" data-act="h-inum" data-n="${s.no}">${s.no}<small>${x ? (lt ? '遅れ ' : '') + md(x).replace(/\(.\)/, '') : esc(s.ini)}</small></button>`; }).join('')}</div>`,
  `<button class="btn" data-act="h-idel">消す</button><button class="btn" data-act="h-iedit">名前・期限を直す</button><button class="btn" data-act="h-iall" ${nDone === act.length ? 'disabled' : ''}>残りを全員${w}済みに</button>`);
}

function openItemForm(id) {
  const it = id ? store.get(M.F.items(), id) : null;
  ui.itemId = id || null;
  ui.itemK = it ? it.kind : '回収';
  modal(it ? '回収物・生徒タスクを直す' : '回収物・生徒タスクを追加', `<input class="inp" id="a-t" placeholder="名前（例: 進路希望調査票）" style="width:100%" value="${esc(it?.title || '')}" autocomplete="off">
    <div class="chips"><span class="lb">種類</span><div class="seg" id="a-k">${[['回収', '回収物'], ['タスク', '生徒タスク']].map(([v, t]) => `<button class="${ui.itemK === v ? 'on' : ''}" data-act="h-ak" data-v="${v}">${t}</button>`).join('')}</div></div>
    <div class="chips"><span class="lb">期限</span><input class="inp" type="date" id="a-d" value="${it?.due || C.nextSchoolDay(day(), 1, hrScope())}" style="flex:0 1 11em"></div>`,
  `<button class="btn pri" data-act="h-item-save">${it ? '保存する' : '追加する'}</button>`);
}

// ---------- 累計 ----------
function openCum() {
  const c = hrClass();
  if (!c) return;
  const d = day();
  const terms = M.aterms();
  const v = ui.cum;
  let from, to, desc;
  const T = terms.find((t) => t.name === v);
  if (T) { from = T.from; to = T.to < d ? T.to : d; desc = `${T.name}（出欠記録上） ${md(T.from)}〜${T.to < d ? md(T.to) : 'この日'}`; }
  else if (v === 'year') { from = M.yearStart(); to = d; desc = `年度の累計 ${md(from)}〜この日`; }
  else { from = C.weekStart(d); to = d; desc = `今週 ${md(from)}〜この日`; }
  const act = M.active(M.students(c.id, d));
  const cnt = A.counts(act.map((s) => s.key), from, to);
  const tot = Object.fromEntries(A.ALL.map((k) => [k, 0]));
  const rows = act.map((s) => {
    const x = cnt.get(s.key);
    A.ALL.forEach((k) => { tot[k] += x[k]; });
    return `<tr><td class="c">${s.no}</td><td>${esc(s.ini)}</td>${A.ALL.map((k) => `<td class="c ${x[k] ? 'hi' : 'z'}">${x[k] || '·'}</td>`).join('')}</tr>`;
  }).join('');
  const segs = [['week', '今週'], ...terms.map((t) => [t.name, t.name, t.from > d]), ['year', '年度の累計']];
  modal('出欠の累計', `<div class="seg" style="justify-self:start;max-width:100%;overflow-x:auto">${segs.map(([k, t, off]) => `<button class="${v === k ? 'on' : ''}" data-act="h-cumv" data-v="${esc(k)}" ${off ? 'disabled' : ''}>${esc(t)}</button>`).join('')}</div>
    <p class="muted" style="margin:0;font-size:13px">${desc}。このアプリで記録した分を数えます（使い始める前の分は入っていません）。早退は遅刻・欠席と重ねて数えます。${terms.length ? '' : '出欠記録上の学期は、年度の設定にまだ入っていません。'}</p>
    <div class="tbl"><table><thead><tr><th class="c">番号</th><th>イニ</th>${A.ALL.map((k) => `<th class="c">${k}</th>`).join('')}</tr></thead><tbody>${rows}<tr><td></td><td><b>計</b></td>${A.ALL.map((k) => `<td class="c"><b>${tot[k]}</b></td>`).join('')}</tr></tbody></table></div>`);
}

// ---------- 操作 ----------
export async function onClick(act, b) {
  const d = day();
  const key = ui.sel;
  const v = b.dataset.v;
  switch (act) {
    case 'h-prev': case 'h-next': {
      const n = C.nextSchoolDay(d, act === 'h-next' ? 1 : -1, hrScope());
      if (n < M.yearStart() || n > M.yearEnd()) { toast('ほかの年度の日には移れません'); return true; }
      ui.day = n === todayK() ? null : n; ui.sel = null; return true;
    }
    case 'h-today': ui.day = null; ui.sel = null; return true;
    case 'h-ses': ui.ses = { day: d, v }; return true;
    case 'h-mode': ui.mode = v; setPref('hrmode', v); return true;
    case 'h-stu': ui.sel = b.dataset.k; return true;
    case 'h-close': ui.sel = null; return true;
    case 'h-m': await A.set(key, d, (r) => { if (r.m !== v) { r.m = v; delete r.md; delete r.mt; delete r.mp; } }); return true;
    case 'h-e': await A.set(key, d, (r) => { r.e = !r.e; if (!r.e) { delete r.ed; delete r.et; delete r.ep; } }); return true;
    case 'h-clr': await A.set(key, d, (r) => { for (const f of ['m', 'md', 'mt', 'mp', 'e', 'ed', 'et', 'ep']) delete r[f]; }); return true;
    case 'h-d': await A.set(key, d, (r) => { r.md = r.md === v ? undefined : v; delete r.mt; }); return true;
    case 'h-ed': await A.set(key, d, (r) => { r.ed = r.ed === v ? undefined : v; delete r.et; }); return true;
    case 'h-p': await A.set(key, d, (r) => { const f = b.dataset.f; r[f] = r[f] === v ? undefined : v; }); return true;
    case 'h-per': {
      const to = $('#h-to')?.value;
      if (!isDateK(to) || to <= d) { toast('終わりの日を、この日より後にしてください'); return true; }
      if (to > M.yearEnd()) { toast('年度の終わりより後にはできません'); return true; }
      const p = await A.addPeriod(key, d, to);
      if (p) toast(`${md(to)} まで「${p.m}」で登録しました。次の日からも最初から入った状態で出ます`);
      return true;
    }
    case 'h-perx': {
      if (!(await ask('期間の取り消し', 'この日より後の登録を取り消します（この日の記録はそのまま）。', '取り消す'))) return true;
      await A.cutPeriod(key, d);
      toast('この日より後の期間の登録を取り消しました');
      return true;
    }
    case 'h-done': {
      const ses = session();
      const name = ses === '朝' ? '朝礼' : '終礼';
      const dn = A.done(d, ses);
      if (dn) { if (await ask(`${name}の記録`, `${name}の記録の「完了」を取り消しますか？`, '取り消す')) await A.setDone(d, ses, false); return true; }
      const c = hrClass();
      const fills = c ? M.active(M.students(c.id, d)).filter((s) => A.needFill(A.rec(s.key, d), ses)) : [];
      if (await ask(`${name}の記録を完了`, `${md(d)} の${name}の出欠を「完了」にしますか？${fills.length ? `（要記入が ${fills.length}人 残っています）` : ''}`, '完了にする')) await A.setDone(d, ses, true);
      return true;
    }
    case 'h-cum': ui.cum = 'week'; openCum(); return true;
    case 'h-cumv': ui.cum = v; openCum(); return true;
    case 'h-note': {
      const n = store.get(M.F.notes(), b.dataset.id);
      if (n) await store.patch(M.F.notes(), n.id, session() === '朝' ? { dm: !n.dm } : { de: !n.de });
      return true;
    }
    case 'h-note-add': openNote(null); return true;
    case 'h-note-edit': openNote(b.dataset.id); return true;
    case 'h-nw': ui.noteW = v; for (const x of document.querySelectorAll('#n-w button')) x.classList.toggle('on', x.dataset.v === v); return true;
    case 'h-note-save': {
      const text = $('#n-t').value.trim();
      const date = $('#n-d').value;
      if (!text) { toast('内容を入れてください'); return true; }
      if (!isDateK(date)) { toast('日付を入れてください'); return true; }
      const old = ui.noteId ? store.get(M.F.notes(), ui.noteId) : null;
      await store.put(M.F.notes(), { ...(old || { dm: false, de: false }), id: old ? old.id : uid(), date, when: ui.noteW, text });
      closeModal();
      toast(old ? '連絡事項を直しました' : `連絡事項を追加しました${date !== d ? `（${md(date)}）` : ''}`);
      return true;
    }
    case 'h-note-del': {
      const id = ui.noteId;
      closeModal();
      if (id && (await ask('連絡事項を消す', 'この連絡事項を消しますか？', '消す', true))) await store.remove(M.F.notes(), id);
      return true;
    }
    case 'h-item': openItem(b.dataset.id); return true;
    case 'h-inum': {
      const it = store.get(M.F.items(), ui.item);
      if (!it) return true;
      const sub = { ...(it.sub || {}) };
      const n = b.dataset.n;
      if (sub[n]) delete sub[n]; else sub[n] = d;
      await store.put(M.F.items(), { ...it, sub });
      openItem(it.id);
      return true;
    }
    case 'h-iall': {
      const it = store.get(M.F.items(), ui.item);
      const c = hrClass();
      if (!it || !c) return true;
      const rest = M.active(M.students(c.id, d)).filter((s) => !(it.sub || {})[s.no]);
      const w = it.kind === 'タスク' ? '済' : '提出';
      closeModal();
      if (await ask(it.title, `残りの ${rest.length}人（${rest.map((s) => s.no).join('・')}）を${w}済みにしますか？`, `${w}済みにする`)) {
        const sub = { ...(it.sub || {}) };
        for (const s of rest) sub[s.no] = d;
        await store.put(M.F.items(), { ...it, sub });
      }
      openItem(it.id);
      return true;
    }
    case 'h-idel': {
      const it = store.get(M.F.items(), ui.item);
      closeModal();
      if (it && (await ask('消す', `「${it.title}」を消しますか？ 提出の記録も消えます。`, '消す', true))) await store.remove(M.F.items(), it.id);
      return true;
    }
    case 'h-iedit': openItemForm(ui.item); return true;
    case 'h-item-add': openItemForm(null); return true;
    case 'h-ak': ui.itemK = v; for (const x of document.querySelectorAll('#a-k button')) x.classList.toggle('on', x.dataset.v === v); return true;
    case 'h-item-save': {
      const c = hrClass();
      const title = $('#a-t').value.trim();
      const due = $('#a-d').value;
      if (!title) { toast('名前を入れてください'); return true; }
      if (!isDateK(due)) { toast('期限を入れてください'); return true; }
      const old = ui.itemId ? store.get(M.F.items(), ui.itemId) : null;
      await store.put(M.F.items(), { ...(old || { sub: {} }), id: old ? old.id : uid(), cls: old ? old.cls : c.id, kind: ui.itemK, title, due });
      closeModal();
      toast(old ? '直しました' : '追加しました');
      if (old) openItem(old.id);
      return true;
    }
  }
  return false;
}

export async function onChange(t) {
  const d = day();
  if (t.id === 'h-mt' && ui.sel) { await A.set(ui.sel, d, (r) => { r.mt = t.value.trim(); }); return true; }
  if (t.id === 'h-et' && ui.sel) { await A.set(ui.sel, d, (r) => { r.et = t.value.trim(); }); return true; }
  return false;
}

export const isModalOpen = modalOpen;
