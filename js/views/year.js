// views/year.js — 年間スケジュール（月ごとの一覧）
// 1日1行: 日付・その日の様子（休み・授業なし・◯限なし。学年で違えば学年ごと）・行事・時程・担当授業の数。
// 日付をタップすると、その日の予定を見る・確かめる（要確認を消す）・直す・足す。時程もその日だけ変えられる。
// 自分の年休・出張は、ここから入れても、スケジュール帳の予定（away）として残す（授業が自習になる）。その日の行には印で出す。
// 中身の多くは、アビーが教務の行事予定から受け取り箱に入れる。

import * as store from '../store.js';
import * as M from '../model.js';
import * as C from '../calendar.js';
import * as R from '../lessonrec.js';
import * as AW from '../away.js';
import * as av from './away.js';
import * as wk from './week.js';
import { $, esc, md, todayK, addDays, D, WD, uid, isDateK } from '../util.js';
import { modal, modalOpen, closeModal, toast, ask } from '../ui.js';

const KINDS = ['event', 'off', 'school', 'exam', 'staff'];
const ui = { ym: sessionStorage.getItem('g7.yrym') || '', day: null, form: null };

const thisYm = () => todayK().slice(0, 7);
const ym = () => (ui.ym && ui.ym >= M.yearStart().slice(0, 7) && ui.ym <= M.yearEnd().slice(0, 7) ? ui.ym : thisYm());
const setYm = (v) => { ui.ym = v; sessionStorage.setItem('g7.yrym', v); };
const shiftYm = (v, n) => { const [y, m] = v.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
export const title = () => { const [y, m] = ym().split('-').map(Number); return `${y}年${m}月`; };

// 学年（組の設定から。無ければ 1〜3）
const grades = () => { const g = [...new Set(M.classes().map((c) => c.grade).filter(Boolean))].sort((a, b) => a - b); return g.length ? g : [1, 2, 3]; };
const gText = (gs) => (gs?.length ? `高${gs.join('・')}` : '');
const range = (r) => (r.to && r.to !== r.from ? `${md(r.from)}〜${md(r.to)}` : md(r.from));
const chks = () => C.calList().filter((r) => r.chk && r.kind !== 'count').sort((a, b) => a.from.localeCompare(b.from));

export function head() {
  const v = ym();
  return `<div class="dnav"><button class="btn sm" data-act="y-prev" aria-label="前の月">‹</button>${v !== thisYm() ? '<button class="btn sm warnb" data-act="y-this">今月に戻る</button>' : ''}<button class="btn sm" data-act="y-next" aria-label="次の月">›</button></div>
    <button class="btn sm" data-act="y-add">＋予定</button>`;
}

// その日の様子を学年ごとに: 休み／考査／授業なし／◯限なし／''（ふつう）。同じものはまとめる
function statusChips(k) {
  const gs = grades();
  const lab = (g) => {
    const i = C.dayFor(k, C.scopeOfGrade(g));
    if (!i.school) return ['休み', 'off'];
    if (i.cut === true) return i.rs.some((r) => r.kind === 'exam') ? ['考査', 'ex'] : ['授業なし', 'cut'];
    if (i.cut) return [C.cutText(i.cut), 'cut'];
    const w = D(k).getDay();
    return w === 0 || w === 6 || C.isHoliday(k) ? ['登校日', 'sch'] : ['', ''];
  };
  const groups = new Map();
  for (const g of gs) { const [t, c] = lab(g); const key = `${t}|${c}`; if (!groups.has(key)) groups.set(key, { t, c, gs: [] }); groups.get(key).gs.push(g); }
  const list = [...groups.values()];
  const w = D(k).getDay();
  const weekend = w === 0 || w === 6 || C.isHoliday(k);
  if (list.length === 1) return list[0].t && !(weekend && list[0].c === 'off') ? `<span class="ys ${list[0].c}">${esc(list[0].t)}</span>` : '';
  return list.filter((x) => x.t && !(weekend && x.c === 'off')).map((x) => `<span class="ys ${x.c}">${gText(x.gs)} ${esc(x.t)}</span>`).join('');
}

function names(k) {
  const out = [];
  const hol = C.holidayName(k);
  if (hol) out.push(`<span class="yh">${esc(hol)}</span>`);
  for (const r of AW.awaysOn(k)) out.push(`<span class="ye self">${av.kind(r)}${AW.isAllDay(r) ? '' : `<small>${esc(AW.whenText(r))}</small>`}</span>`);
  for (const r of C.recsOn(k)) {
    if (r.kind === 'pk' && !r.name) continue;
    // 期間の予定は、その月で最初の日（〜おわりの日）と、おわりの日にだけ名前を出す（途中の日は様子の欄でわかる）
    const first = r.from >= `${k.slice(0, 7)}-01` ? r.from : `${k.slice(0, 7)}-01`;
    const span = r.to && r.to !== r.from ? (k === first ? '（' + (k === r.from ? '' : md(r.from)) + '〜' + md(r.to) + '）' : k === r.to ? '（おわり）' : null) : '';
    if (span === null) continue;
    out.push(`<span class="ye ${r.kind}">${esc(r.name || C.KIND_LABEL[r.kind])}${r.g?.length ? `<small>${gText(r.g)}</small>` : ''}${span ? `<small>${esc(span)}</small>` : ''}${r.kind === 'staff' ? '<small>教員</small>' : ''}${r.chk ? '<b class="ychk">要確認</b>' : ''}</span>`);
  }
  for (const t of M.aterms()) {
    if (t.from === k) out.push(`<span class="ye at">出欠記録上の${esc(t.name)} はじめ</span>`);
    if (t.to === k) out.push(`<span class="ye at">出欠記録上の${esc(t.name)} おわり</span>`);
  }
  return out.join('');
}

function pkTag(k) {
  const kinds = C.periodKinds();
  if (kinds.length < 2 || !grades().some((g) => C.isSchoolDay(k, C.scopeOfGrade(g)))) return '';
  const kd = C.periodKind(k);
  return kd && kd.id !== kinds[0].id ? `<span class="ypk">${esc(kd.name)}</span>` : '';
}

export function render(el) {
  const v = ym();
  const today = todayK();
  const rows = [];
  for (let k = `${v}-01`; k.slice(0, 7) === v; k = addDays(k, 1)) {
    const w = D(k).getDay();
    const anySchool = grades().some((g) => C.isSchoolDay(k, C.scopeOfGrade(g)));
    const n = R.held(k).length;
    const hasChk = C.recsOn(k).some((r) => r.chk);
    rows.push(`<button class="yd ${anySchool ? '' : 'off'} ${w === 0 || C.isHoliday(k) ? 'sun' : w === 6 ? 'sat' : ''} ${k === today ? 'today' : ''} ${hasChk ? 'chk' : ''}" data-act="y-day" data-v="${k}">
      <span class="dd"><b>${Number(k.slice(8))}</b>${WD[w]}</span>
      <span class="yc">${statusChips(k)}${names(k)}</span>
      <span class="yr">${pkTag(k)}${n ? `<span class="yn">授業 ${n}</span>` : ''}</span></button>`);
  }
  const cs = chks();
  const empty = !C.calList().some((r) => r.kind !== 'count');
  const cnt = C.counts().find((r) => r.ym === v);
  const mine = grades().map((g) => ({ g, n: C.schoolDays(v, C.scopeOfGrade(g)) }));
  const theirs = (g) => (cnt?.n ? cnt.n[g] ?? cnt.n[String(g)] : undefined);
  el.innerHTML = `<div class="page">
    ${cs.length ? `<button class="alert" data-act="y-chk">要確認 ${cs.length}件: アビーの読み取りに自信がないところです（最初は ${md(cs[0].from)}「${esc(cs[0].name || '')}」）。タップして確かめてください。</button>` : ''}
    ${empty ? '<section class="card"><div class="body"><p class="muted" style="margin:0">年間スケジュールはまだありません。アビーが教務の行事予定から受け取り箱に入れます。右上の「＋予定」から、ここで足すこともできます。</p></div></section>' : ''}
    <section class="card ycal"><h3>${esc(title())}<span class="muted">日付をタップすると、確かめる・直す・足す</span></h3>
      <div class="yl">${rows.join('')}</div>
      <div class="yfoot">登校日の数: ${mine.map((x) => { const t = theirs(x.g); const diff = t !== undefined && t !== x.n; return `<span class="${diff ? 'diff' : ''}">高${x.g} ${x.n}日${t !== undefined ? `（行事予定 ${t}日${diff ? '・違う' : ''}）` : ''}</span>`; }).join('')}</div>
    </section></div>`;
}

// ---------- その日 ----------
function dayLines(k) {
  const gs = grades();
  const lab = (g) => {
    const i = C.dayFor(k, C.scopeOfGrade(g));
    if (!i.school) return `休み${i.off ? `（${i.off}）` : ''}`;
    if (i.cut) return `登校日・${C.cutText(i.cut)}（${i.why.join('・')}）`;
    return '登校日・ふつうの授業';
  };
  const groups = new Map();
  for (const g of gs) { const t = lab(g); if (!groups.has(t)) groups.set(t, []); groups.get(t).push(g); }
  return [...groups.entries()].map(([t, g]) => `<div class="kv">${groups.size > 1 ? `<b>${gText(g)}</b>` : ''}${esc(t)}</div>`).join('');
}

function recRow(r) {
  const eff = r.kind === 'off' ? '登校しない' : r.kind === 'exam' ? '授業なし' : r.kind === 'event' || r.kind === 'school' ? (r.cut ? C.cutText(r.cut === true ? true : new Set(r.cut)) : '授業はふつう') : r.kind === 'staff' ? '生徒には関係なし' : '';
  return `<div class="yrec ${r.chk ? 'chk' : ''}"><div><b>${esc(r.name || C.KIND_LABEL[r.kind])}</b>${r.chk ? ' <b class="ychk">要確認</b>' : ''}
    <div class="muted" style="font-size:13px">${esc(C.KIND_LABEL[r.kind] || r.kind)}・${esc(range(r))}・${esc(gText(r.g) || '全学年')}${eff ? '・' + esc(eff) : ''}${r.by === 'アビー' ? '・アビー' : ''}</div></div>
    <div class="chips">${r.chk ? `<button class="btn sm pri" data-act="y-ok" data-v="${esc(r.id)}">確認した</button>` : ''}<button class="btn sm" data-act="y-edit" data-v="${esc(r.id)}">直す</button><button class="btn sm" data-act="y-del" data-v="${esc(r.id)}">消す</button></div></div>`;
}

export function openDay(k) {
  ui.day = k;
  ui.form = null;
  const recs = C.recsOn(k).filter((r) => r.kind !== 'pk');
  const mine = AW.awaysOn(k);
  const kinds = C.periodKinds();
  const cur = C.periodKind(k);
  const hol = C.holidayName(k);
  const anySchool = grades().some((g) => C.isSchoolDay(k, C.scopeOfGrade(g)));
  modal(`${md(k)}${hol ? ' ' + hol : ''}`, `${dayLines(k)}
    ${kinds.length > 1 && anySchool ? `<div class="chips"><span class="lb">時程</span>${kinds.map((x) => `<button class="chip ${cur?.id === x.id ? 'on' : ''}" data-act="y-pk" data-v="${esc(x.id)}">${esc(x.name)}</button>`).join('')}</div>` : ''}
    <div class="sub">この日の予定</div>
    ${mine.map((r) => `<div class="yrec"><div>${av.kind(r)}<div class="muted" style="font-size:13px">自分の予定・${esc(AW.whenText(r))}</div></div><div class="chips"><button class="btn sm" data-act="w-pedit" data-v="${esc(r.id)}">直す</button></div></div>`).join('')}
    ${recs.map(recRow).join('') || (mine.length ? '' : '<p class="muted" style="margin:0;font-size:14px">なし</p>')}
    <div class="chips" style="margin-top:6px"><button class="btn sm" data-act="y-open" data-v="hr|${k}">この日の朝礼・終礼</button><button class="btn sm" data-act="y-open" data-v="ls|${k}">この日の授業</button></div>`,
  `<button class="btn pri" data-act="y-new">この日に予定を足す</button>`);
}

// ---------- 足す・直す ----------
function readForm() {
  const f = ui.form;
  if (!f) return;
  const n = $('#y-n'); if (n) f.name = n.value.trim();
  const a = $('#y-from'); if (a) f.from = a.value;
  const b = $('#y-to'); if (b) f.to = b.value;
}
function openForm() {
  const f = ui.form;
  const ps = [1, 2, 3, 4, 5, 6, 7, 8];
  const cutOK = f.kind === 'event' || f.kind === 'school';
  modal(f.id ? '予定を直す' : '予定を足す', `<div class="form">
    <input class="inp" id="y-n" placeholder="名前（例 始業式・HR）" value="${esc(f.name)}">
    <div class="chips"><span class="lb">日付</span><input class="inp" type="date" id="y-from" value="${esc(f.from)}" style="flex:0 1 11em"><span>〜</span><input class="inp" type="date" id="y-to" value="${esc(f.to)}" style="flex:0 1 11em"></div>
    <div class="chips"><span class="lb">種類</span>${KINDS.map((x) => `<button class="chip ${f.kind === x ? 'on' : ''}" data-act="y-fk" data-v="${x}">${C.KIND_LABEL[x]}</button>`).join('')}<button class="chip" data-act="y-self">自分の年休・出張</button></div>
    <p class="muted" style="margin:0;font-size:13px">${{ event: '行事: 授業が潰れる時間を選べます', off: '休み: 生徒は登校しない（長期休業・休校）', school: '登校日: 土曜や休みの期間の中の登校日', exam: '考査: 登校日で、授業なし', staff: '教員の予定: 会議・研修など。生徒の登校・授業には関係しない（自分が休む日は「自分の年休・出張」）' }[f.kind]}</p>
    ${f.kind === 'staff' ? '' : `<div class="chips"><span class="lb">対象</span><button class="chip ${f.g.length ? '' : 'on'}" data-act="y-fg" data-v="all">全学年</button>${grades().map((g) => `<button class="chip ${f.g.includes(g) ? 'on' : ''}" data-act="y-fg" data-v="${g}">高${g}</button>`).join('')}</div>`}
    ${cutOK ? `<div class="chips"><span class="lb">授業</span>${[['none', '潰れない'], ['all', 'その日はなし'], ['ps', '限を選ぶ']].map(([v, t]) => `<button class="chip ${f.cut === v ? 'on' : ''}" data-act="y-fc" data-v="${v}">${t}</button>`).join('')}</div>
    ${f.cut === 'ps' ? `<div class="chips"><span class="lb">なくなる限</span>${ps.map((p) => `<button class="chip pn ${f.ps.includes(p) ? 'on' : ''}" data-act="y-fp" data-v="${p}">${p}限</button>`).join('')}</div>` : ''}` : ''}
  </div>`, `<button class="btn" data-act="y-back">もどる</button><button class="btn pri" data-act="y-save">${f.id ? '保存する' : '足す'}</button>`);
}
function formOf(r, k) {
  if (!r) return { id: null, name: '', from: k, to: k, kind: 'event', g: [], cut: 'none', ps: [] };
  return { id: r.id, name: r.name || '', from: r.from, to: r.to || r.from, kind: KINDS.includes(r.kind) ? r.kind : 'event', g: (r.g || []).map(Number),
    cut: r.cut === true ? 'all' : Array.isArray(r.cut) && r.cut.length ? 'ps' : 'none', ps: Array.isArray(r.cut) ? r.cut.map(Number) : [], chk: r.chk, pk: r.pk };
}

// 自分の年休・出張として入れる画面へ。直しているのが自分用に書いた予定なら、足したときにこちらから移す（行事や休校は消さない）
function toSelf() {
  const f = ui.form;
  const old = f.id ? store.get(M.F.cal(), f.id) : null;
  wk.openAway({ t: f.name, date: isDateK(f.from) ? f.from : ui.day, to: isDateK(f.to) && f.to > f.from ? f.to : '', calId: old && (old.kind === 'staff' || AW.looksRest(old.name || '')) ? old.id : null });
}
async function save() {
  readForm();
  const f = ui.form;
  if (!f.name) { toast('名前を入れてください'); return false; }
  if (!isDateK(f.from)) { toast('日付を入れてください'); return false; }
  const to = isDateK(f.to) && f.to > f.from ? f.to : f.from;
  if (f.from < M.yearStart() || to > M.yearEnd()) { toast('この年度（4月〜3月）の日付にしてください'); return false; }
  if (f.cut === 'ps' && !f.ps.length && (f.kind === 'event' || f.kind === 'school')) { toast('なくなる限を選んでください'); return false; }
  const old = f.id ? store.get(M.F.cal(), f.id) : null;
  const rec = { id: f.id || `u-${uid()}`, from: f.from, ...(to !== f.from ? { to } : {}), name: f.name, kind: f.kind };
  if (f.kind !== 'staff' && f.g.length) rec.g = [...f.g].sort((a, b) => a - b);
  if (old?.cls) rec.cls = old.cls;
  if (f.kind === 'event' || f.kind === 'school') { if (f.cut === 'all') rec.cut = true; else if (f.cut === 'ps') rec.cut = [...f.ps].sort((a, b) => a - b); }
  if (old?.pk) rec.pk = old.pk;
  await store.put(M.F.cal(), rec);   // 直したら、要確認の印は消える（確かめたことになる）
  toast(f.id ? '直しました' : '足しました');
  return true;
}

// その日だけ時程を変える（曜日の既定と同じにしたら、その日の記録を消す）
async function setPk(k, id) {
  const per = store.get(M.F.year(), 'periods');
  const kinds = C.periodKinds();
  const def = kinds.find((x) => x.id === per?.days?.[D(k).getDay()]) || kinds[0];
  const mine = C.recsOn(k).filter((r) => r.kind === 'pk' && r.from === k && (!r.to || r.to === k));
  const other = C.recsOn(k).find((r) => r.kind !== 'pk' && r.pk);
  if (other) { await store.put(M.F.cal(), { ...other, pk: id === def.id ? undefined : id }); }
  for (const r of mine) await store.remove(M.F.cal(), r.id);
  if (!other && id !== def.id) await store.put(M.F.cal(), { id: `pk|${k}`, from: k, kind: 'pk', pk: id, name: '' });
}

// ---------- 操作 ----------
export async function onClick(act, b, go) {
  const v = b.dataset.v;
  switch (act) {
    case 'y-prev': case 'y-next': {
      const n = shiftYm(ym(), act === 'y-next' ? 1 : -1);
      if (n < M.yearStart().slice(0, 7) || n > M.yearEnd().slice(0, 7)) { toast('この年度（4月〜3月）の中だけ見られます'); return true; }
      setYm(n); return true;
    }
    case 'y-this': setYm(thisYm()); return true;
    case 'y-chk': { const r = chks()[0]; if (r) { setYm(r.from.slice(0, 7)); go(); openDay(r.from); } return false; }
    case 'y-day': openDay(v); return false;
    case 'y-add': ui.day = todayK() >= M.yearStart() && todayK() <= M.yearEnd() ? todayK() : M.yearStart(); ui.form = formOf(null, ui.day); openForm(); return false;
    case 'y-new': ui.form = formOf(null, ui.day); openForm(); return false;
    case 'y-edit': { const r = store.get(M.F.cal(), v); if (r) { ui.form = formOf(r, ui.day); openForm(); } return false; }
    case 'y-back': if (ui.day) openDay(ui.day); else closeModal(); return false;
    case 'y-fk': readForm(); ui.form.kind = v; openForm(); return false;
    case 'y-fg': readForm(); if (v === 'all') ui.form.g = []; else { const g = Number(v); ui.form.g = ui.form.g.includes(g) ? ui.form.g.filter((x) => x !== g) : [...ui.form.g, g]; } openForm(); return false;
    case 'y-fc': readForm(); ui.form.cut = v; openForm(); return false;
    case 'y-fp': { readForm(); const p = Number(v); ui.form.ps = ui.form.ps.includes(p) ? ui.form.ps.filter((x) => x !== p) : [...ui.form.ps, p]; openForm(); return false; }
    case 'y-self': readForm(); toSelf(); return false;
    case 'y-save': {
      readForm();
      if (AW.looksRest(ui.form.name) && await ask('自分の年休として入れますか', `「${ui.form.name}」を自分の年休にすると、休みの印が付き、その時間の授業は自習になります。生徒の登校には関係しません。`, '年休にする', false, 'このまま足す')) { toSelf(); return false; }
      if (!(await save())) { if (!modalOpen()) openForm(); return false; }
      const k = ui.day && ui.day >= ui.form.from && ui.day <= (ui.form.to || ui.form.from) ? ui.day : ui.form.from;
      setYm(k.slice(0, 7)); go(); openDay(k); return false;
    }
    case 'y-ok': {
      const r = store.get(M.F.cal(), v);
      if (r) { const { chk, ...rest } = r; await store.put(M.F.cal(), rest); }
      go(); openDay(ui.day); return false;
    }
    case 'y-del': {
      const r = store.get(M.F.cal(), v);
      if (!r) return false;
      const k = ui.day;
      if (!(await ask('予定を消す', `「${r.name || C.KIND_LABEL[r.kind]}」（${range(r)}）を消します。`, '消す', true))) { openDay(k); return false; }
      await store.remove(M.F.cal(), v);
      go(); openDay(k); return false;
    }
    case 'y-pk': await setPk(ui.day, v); go(); openDay(ui.day); return false;
  }
  return false;
}
