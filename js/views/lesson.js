// views/lesson.js — 授業の画面（出欠・指名・授業メモ・過去の記録・この日の授業の変更）
// 上にその日の授業のタブ（今の時刻の授業が最初に開く）、帯（人数・欠課など）、生徒、下に授業メモと指名。
// 生徒をタップすると、下の段の上にその生徒のシートが重なる（開いたまま次の生徒をタップできる）。

import * as M from '../model.js';
import * as R from '../lessonrec.js';
import * as A from '../attendance.js';
import * as grid from './grid.js';
import { $, esc, md, todayK, addDays } from '../util.js';
import * as C from '../calendar.js';
import { modal, closeModal, toast } from '../ui.js';

const SCOL = { ab: 'var(--danger)', la: 'var(--warn)', sus: 'var(--sus)', off: 'var(--off)' };
const ui = { day: null, cur: null, mode: sessionStorage.getItem('g7.lsmode') || 'list', sel: null, flash: null, addP: null };

export const day = () => ui.day || todayK();
export const setDay = (k) => { ui.day = k === todayK() ? null : k; ui.cur = null; ui.sel = null; };
const col = (L) => (/^[a-z]+$/.test(L.color || '') ? `var(--c-${L.color})` : 'var(--line-strong)');
const lname = (L) => `${L.label} ${L.subject}`;
const toMin = (s) => { const [h, m] = String(s || '').split(':').map(Number); return h * 60 + (m || 0); };

export function head() {
  const d = day();
  return `<div class="dnav"><button class="btn sm" data-act="l-prev" aria-label="前の日">‹</button>${d !== todayK() ? '<button class="btn sm warnb" data-act="l-today">今日に戻る</button>' : ''}<button class="btn sm" data-act="l-next" aria-label="次の日">›</button></div>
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
function cell(c, s, hours, done) {
  if (s.st !== 'in') return `<button class="st gone" disabled>${c.mixed ? `<span class="cl">${esc(M.clsName(s.cls))}</span>` : ''}<span class="no">${s.no}</span><span class="in">${esc(M.STATUS_TAG[s.st] || '在籍外')}</span></button>`;
  const r = R.rec(c.d, c.p, c.L.id, s.key) || {};
  const k = r.m ? R.CLS[r.m] : '';
  const lv = R.level(hours.get(s.key) || 0, c.L.units);
  const picked = done.has(s.key);
  return `<button class="st ${k ? 's-' + k : ''} ${ui.sel === s.key ? 'sel' : ''} ${picked ? 'picked' : ''} ${ui.flash === s.key ? 'flash' : ''}" data-act="l-stu" data-k="${s.key}" aria-label="${esc(who(c, s))}番 ${esc(s.ini)} ${esc(R.summary(r) || '出席')}${picked ? ' 当たり済み' : ''}">${c.mixed ? `<span class="cl">${esc(M.clsName(s.cls))}</span>` : ''}${lv ? `<span class="bd ${lv > 5 ? 'dg' : ''}">×${lv}</span>` : ''}<span class="no">${s.no}</span><span class="in">${esc(s.ini)}</span>${r.m ? `<span class="tg" style="--sc:${SCOL[R.CLS[r.m]]}">${r.m}</span>` : ''}</button>`;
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
  return `<div class="ltabs">${c.list.map((x) => `<button class="ltab ${c.x && x === c.x ? 'on' : ''}" style="--lc:${col(x.L)}" data-act="l-tab" data-v="${x.p}|${esc(x.L.id)}"><b>${x.p}限${t[x.p] ? ' ' + esc(t[x.p].s) : ''}${x.add ? '・追加' : ''}</b>${esc(lname(x.L))}</button>`).join('')}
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
    el.innerHTML = `${tabs(c)}<div class="stu"><div class="empty"><div>この日の授業はありません${noneWhy(c)}。<br><button class="btn" data-act="l-nextls" style="margin-top:10px">次の授業の日へ</button></div></div></div>`;
    return;
  }
  const L = c.L;
  if (ui.sel && !c.act.some((s) => s.key === ui.sel)) ui.sel = null;
  const out = c.act.filter((s) => R.isOut(R.rec(c.d, c.p, L.id, s.key))).length;
  const hours = R.absHours(L.id, M.yearStart(), c.d);
  const { done } = R.cycle(L.id);
  const t = C.periodTimes(c.d)[c.p];
  el.innerHTML = `${tabs(c)}
  <div class="strip">
    <div class="r1"><span class="cnt">${c.p}限${t ? ` ${esc(t.s)}–${esc(t.e)}` : ''}　<b class="lname" style="--lc:${col(L)}">${esc(lname(L))}</b>　在籍 <b class="n">${c.act.length}</b>　出席 <b class="n">${c.act.length - out}</b></span>${c.mixed ? `<span class="muted" style="font-size:13px">${esc(M.membersLabel(L))}</span>` : ''}</div>
    <div class="abs">${absLine(c)}</div>
  </div>
  <div class="stu">${ui.mode === 'seat' ? grid.seatGrid(L.id, c.stus, c.d, (s) => cell(c, s, hours, done), 'この授業') : `<div class="grid list">${c.stus.map((s) => cell(c, s, hours, done)).join('')}</div>`}</div>
  <div class="zone">${memoCard(c)}${pickCard(c, done)}</div>`;
}

function memoCard(c) {
  const n = R.note(c.d, c.p, c.L.id);
  const pv = R.prevNote(c.d, c.p, c.L.id);
  return `<div class="card c-memo"><h3>授業メモ<span class="muted">${md(c.d)} ${c.p}限</span><button class="btn sm sp" data-act="l-memo">${n ? '直す' : '＋書く'}</button></h3>
  <div class="body">${n ? `<p class="lmemo">${esc(n.text)}</p>` : '<p class="muted" style="margin:4px 0;font-size:14px">この時間のメモはまだありません（やったこと・次回への申し送りなど）</p>'}
  ${pv ? `<p class="sub">前回のメモ ${md(pv.date)} ${pv.p}限</p><p class="lmemo pv">${esc(pv.text)}</p>` : ''}</div>
  <div class="acts3"><button class="btn" data-act="l-past">過去の記録</button></div></div>`;
}

function pickCard(c, done) {
  const h = R.sessionPicks(c.d, c.p, c.L.id);
  const by = new Map(c.stus.map((s) => [s.key, s]));
  const last = h.length ? by.get(h[h.length - 1].key) : null;
  const rest = c.act.filter((s) => !done.has(s.key));
  const restOut = rest.filter((s) => R.isOut(R.rec(c.d, c.p, c.L.id, s.key))).length;
  return `<div class="card c-pick"><h3>指名<span class="muted">${esc(lname(c.L))}のくじ</span></h3>
  <div class="pick">
    <div class="pk-no n">${last ? esc(who(c, last)) : '—'}</div>
    <div class="pk-in">${last ? esc(last.ini) : 'まだ指名していません'}</div>
    <div class="pk-btns"><button class="btn pri" data-act="l-pick">指名する</button><button class="btn" data-act="l-unpick" ${h.length ? '' : 'disabled'}>取り消し</button></div>
    <div class="pk-meta">この周 当たり済み ${c.act.length - rest.length}／${c.act.length}人・残り ${rest.length}人${restOut ? `（うち この時間いない ${restOut}人）` : ''}</div>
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
    ${r.m ? `<div class="chips"><span class="lb">詳細</span>${R.DET.map((x) => `<button class="chip ${r.md === x ? 'on' : ''}" data-act="l-d" data-v="${x}">${x}</button>`).join('')}${r.md === 'その他' ? `<input class="inp" id="l-mt" placeholder="内容" value="${esc(r.mt || '')}" autocomplete="off">` : ''}</div>` : ''}
    <div class="info">
      <div class="${R.level(hy, u) ? 'w' : ''}">欠課 年度 ${hy}時間${T ? `・${esc(T.name)} ${ht}時間` : ''}${u ? `（${u}単位: 年度で ${th.join('・')}時間になったら知らせる${next ? `／次は${next}` : '／すべて超えました'}）` : ''}</div>
      <div>指名 年度 ${np}回</div>
      ${hr ? `<div class="muted">朝礼・終礼の記録: ${esc(A.summary(hr))}（授業の出欠には入れていません）</div>` : ''}
    </div>
  </div>`;
  p.classList.add('on');
}

export const closePanel = () => { if (!ui.sel) return false; ui.sel = null; return true; };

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
  const nm = (key) => { const s = stus.get(key); return s ? `${who(c, s)} ${s.ini}`.trim() : key; };
  const body = rows.map(({ k, p }) => {
    const recs = R.sessionRecs(k, p, L.id);
    const of = (...ms) => recs.filter((r) => ms.includes(r.m)).map((r) => esc(nm(r.key) + (r.md ? `（${r.md}）` : ''))).join('、') || '<span class="muted">—</span>';
    const n = R.note(k, p, L.id);
    const pk = R.sessionPicks(k, p, L.id).map((x) => esc(nm(x.key))).join('、');
    return `<tr><td style="white-space:nowrap">${md(k)}<br><span class="muted">${p}限</span></td><td style="font-size:13px">${n ? `<span class="lmemo">${esc(n.text)}</span>` : '<span class="muted">—</span>'}</td><td style="font-size:13px">${of('欠課')}</td><td style="font-size:13px">${of('遅刻')}</td><td style="font-size:13px">${of('公欠', '出停')}</td><td style="font-size:13px">${pk || '<span class="muted">—</span>'}</td></tr>`;
  }).join('');
  modal(`過去の授業記録 ${lname(L)}`, `<p class="muted" style="margin:0;font-size:13px">${md(start)} から（このアプリで記録を始めた日から）。何も記録していない時間は全員出席です。</p>
    <div class="tbl"><table><thead><tr><th>日付</th><th>メモ</th><th>欠課</th><th>遅刻</th><th>公欠・出停</th><th>指名</th></tr></thead><tbody>${body}</tbody></table></div>`);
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
    ${base.map((x) => x.cut ? `<div class="chrow cx"><span>${x.p}限 ${esc(lname(x.L))}（${esc(x.cut)}）</span><span class="muted" style="font-size:13px">年間スケジュール</span></div>` : `<div class="chrow ${x.cancel ? 'cx' : ''}"><span>${x.p}限 ${esc(lname(x.L))}${x.cancel ? '（休講）' : ''}</span><button class="btn sm" data-act="l-cx" data-v="${x.p}|${esc(x.L.id)}">${x.cancel ? '休講を取り消す' : '休講にする'}</button></div>`).join('') || `<p class="muted" style="margin:0;font-size:14px">なし${(() => { const i = C.dayFor(d, null); return i.school ? '' : `（${esc(i.off || '登校日ではありません')}）`; })()}</p>`}
    ${added.length ? `<div class="sub">足した授業</div>${added.map((x) => `<div class="chrow"><span>${x.p}限 ${esc(lname(x.L))}</span><button class="btn sm" data-act="l-adx" data-v="${x.p}|${esc(x.L.id)}">消す</button></div>`).join('')}` : ''}
    <div class="sub">授業を足す（移動してきた授業・補講など）</div>
    <div class="chips"><select class="inp" id="l-addL" style="flex:1 1 12em">${M.lessons().map((L) => `<option value="${esc(L.id)}" ${lsel === L.id ? 'selected' : ''}>${esc(lname(L))}</option>`).join('')}</select></div>
    <div class="chips" id="l-addPs"><span class="lb">限</span>${ps.map((p) => `<button class="chip pn ${ui.addP === p ? 'on' : ''}" data-act="l-addp" data-v="${p}">${p}限</button>`).join('')}</div>`,
  `<button class="btn pri" data-act="l-add">この日に足す</button>`);
}

// ---------- 操作 ----------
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
    case 'l-mode': ui.mode = v; sessionStorage.setItem('g7.lsmode', v); return true;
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
      if (r.key) { ui.flash = r.key; setTimeout(() => { if (ui.flash === r.key) ui.flash = null; }, 1500); }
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
