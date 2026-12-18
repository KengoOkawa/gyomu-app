// views/roster.js — 名簿の設定（組・人数・イニシャル・在籍異動）

import * as store from '../store.js';
import * as M from '../model.js';
import { $, esc, md, todayK, isDateK } from '../util.js';
import { modal, closeModal, toast, ask } from '../ui.js';

const ui = { cls: null, sel: null, kind: '転出', date: '' };

const curCls = () => {
  const cs = M.classes();
  const c = cs.find((x) => x.id === ui.cls) || cs.find((x) => x.hr) || cs[0] || null;
  ui.cls = c ? c.id : null;
  return c;
};

export function render(el) {
  const day = todayK();
  const cs = M.classes();
  const c = curCls();
  if (!c) {
    el.innerHTML = `<div class="sform"><button class="btn sm" data-act="r-addcls">＋組を足す</button></div>
      <div class="stu"><div class="empty">まだ組がありません。<br>「＋組を足す」で入れるか、アビーに受け取り箱から入れてもらえます。</div></div>`;
    return;
  }
  const list = M.students(c.id, day);
  const nIn = M.active(list).length;
  const cells = list.map((s) => {
    const tag = s.st === 'out' ? M.movesOf(s.key).filter((m) => m.kind === '転出' || m.kind === '退学').pop()?.kind || '転出' : M.STATUS_TAG[s.st] || '';
    return `<button class="st ${s.st === 'in' ? '' : s.st === 'leave' ? 's-un' : 'gone'} ${ui.sel === s.key ? 'sel' : ''}" data-act="r-stu" data-k="${s.key}">
      ${s.grp ? `<span class="cl">${s.grp}</span>` : ''}<span class="no">${s.no}</span><span class="in">${esc(s.ini) || '—'}</span>${tag ? `<span class="tg">${tag}</span>` : ''}</button>`;
  }).join('');
  el.innerHTML = `
  <div class="sform">
    <label>組 <select id="r-cls">${cs.map((x) => `<option value="${x.id}" ${x.id === c.id ? 'selected' : ''}>${esc(x.name)}${x.hr ? '（担任）' : ''}</option>`).join('')}</select></label>
    <span class="muted n" style="font-size:14px">${c.n ? `${c.n}人（いま在籍 ${nIn}人）` : '人数は未設定'}${c.groupA ? `・A は ${c.groupA}番まで` : ''}</span>
    <span class="sp"></span>
    <button class="btn sm" data-act="r-bulk">イニシャルをまとめて入れる</button>
    <button class="btn sm" data-act="r-editcls">組の設定</button>
    <button class="btn sm" data-act="r-addcls">＋組</button>
  </div>
  <div class="stu">${c.n ? `<div class="grid list">${cells}</div>` : '<div class="empty">この組は人数が入っていません（選択の生徒だけを授業で使う組）。<br>名簿として使うときは「組の設定」で人数を入れてください。</div>'}</div>
  <div class="card edit">${ui.sel ? editor(ui.sel, c, day) : `<div class="body"><p class="muted" style="margin:6px 0">番号をタップすると、イニシャルと在籍異動（転入・転出・休学・復学・退学）を入れられます。</p>
    <p class="muted" style="margin:6px 0;font-size:13px">イニシャルは英字2文字（例 田中花子 → TH）。アプリの中だけで使い、アビーには渡しません。</p></div>`}</div>`;
}

function editor(key, c, day) {
  const no = Number(key.slice(c.id.length + 1));
  const ms = M.movesOf(key);
  const st = M.status(key, day);
  const date = ui.date || day;
  return `<h3>${esc(c.name)} の ${no}番 <span class="muted">${st === 'in' ? '在籍' : st === 'leave' ? '休学中' : st === 'notyet' ? '転入前' : '在籍していない'}</span>
      <span class="sp"></span><button class="btn sm" data-act="r-prev" ${no <= 1 ? 'disabled' : ''}>← 前</button><button class="btn sm" data-act="r-next" ${no >= c.n ? 'disabled' : ''}>次 →</button><button class="btn sm" data-act="r-close">閉じる</button></h3>
    <div class="body form">
      <label class="row">イニシャル <input id="r-ini" class="inp ini" value="${esc(M.initial(key))}" maxlength="2" autocomplete="off" autocapitalize="characters" spellcheck="false" inputmode="latin" placeholder="例 TH" aria-label="${no}番のイニシャル">
        <span class="muted" style="font-size:13px">2文字入れると保存して次の番号へ</span></label>
      <div class="sub">在籍異動</div>
      ${ms.length ? `<ul class="plain">${ms.map((m) => `<li>${md(m.date)} ${esc(m.kind)}${m.note ? `（${esc(m.note)}）` : ''} <button class="linkb" data-act="r-delmove" data-id="${m.id}">取り消す</button></li>`).join('')}</ul>` : '<p class="muted" style="margin:0;font-size:14px">なし</p>'}
      <div class="chips">${M.MOVE_KINDS.map((k) => `<button class="chip ${ui.kind === k ? 'on' : ''}" data-act="r-kind" data-v="${k}">${k}</button>`).join('')}
        <input id="r-date" type="date" class="inp" style="flex:none;min-width:0;width:11em" value="${date}" aria-label="異動の日付">
        <button class="btn sm pri" data-act="r-addmove">記録する</button></div>
      <p class="muted" style="margin:0;font-size:12px">転出・退学はその日から名簿で灰色になり、出欠・くじの対象から外れます。番号は欠番のまま残ります。</p>
    </div>`;
}

export async function onClick(act, b, rerender) {
  const c = curCls();
  switch (act) {
    case 'r-stu': ui.sel = ui.sel === b.dataset.k ? null : b.dataset.k; rerender(); focusIni(); return true;
    case 'r-close': ui.sel = null; rerender(); return true;
    case 'r-prev': case 'r-next': {
      const no = Number(ui.sel.slice(c.id.length + 1)) + (act === 'r-next' ? 1 : -1);
      if (no >= 1 && no <= c.n) ui.sel = M.skey(c.id, no);
      rerender(); focusIni(); return true;
    }
    case 'r-kind': ui.kind = b.dataset.v; rerender(); return true;
    case 'r-addmove': {
      const date = $('#r-date')?.value;
      if (!isDateK(date)) { toast('日付を入れてください'); return true; }
      ui.date = date;
      await store.put(M.F.moves(), { id: `${ui.sel}@${date}@${ui.kind}`, key: ui.sel, kind: ui.kind, date });
      toast(`${ui.kind}（${md(date)}）を記録しました`);
      return true;
    }
    case 'r-delmove': {
      if (await ask('異動の取り消し', 'この異動の記録を取り消しますか？', '取り消す', true)) await store.remove(M.F.moves(), b.dataset.id);
      return true;
    }
    case 'r-bulk': openBulk(c); return true;
    case 'r-bulk-save': await saveBulk(c); return true;
    case 'r-editcls': openClass(c); return true;
    case 'r-addcls': openClass(null); return true;
    case 'r-savecls': await saveClass(b.dataset.id); return true;
    case 'r-addnew': {
      // 転入生: 最後の番号の次を足して、転入の記録を付ける
      const date = $('#r-newdate')?.value;
      if (!isDateK(date)) { toast('転入の日付を入れてください'); return true; }
      const no = c.n + 1;
      await store.patch(M.F.classes(), c.id, { n: no });
      await store.put(M.F.moves(), { id: `${M.skey(c.id, no)}@${date}@転入`, key: M.skey(c.id, no), kind: '転入', date });
      closeModal(); ui.sel = M.skey(c.id, no); rerender(); toast(`${no}番を転入生として足しました`);
      return true;
    }
  }
  return false;
}

export async function onChange(t, rerender) {
  if (t.id === 'r-cls') { ui.cls = t.value; ui.sel = null; rerender(); return true; }
  return false;
}

export async function onInput(t) {
  if (t.id !== 'r-ini') return false;
  const v = t.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2);
  if (t.value !== v) t.value = v;
  if (v.length === 2) {
    // 先に次の番号へ移してから保存する（保存すると画面が描き直されるため）
    const key = ui.sel;
    const c = curCls();
    const no = Number(key.slice(c.id.length + 1));
    if (no < c.n) ui.sel = M.skey(c.id, no + 1);
    await store.put(M.F.initials(), { id: key, ini: v });
    focusIni();
  } else if (!v && M.initial(ui.sel)) {
    await store.remove(M.F.initials(), ui.sel);
  }
  return true;
}

// 入力欄に移して文字を選んでおく（そのまま打てば置き換わる）
function focusIni() {
  setTimeout(() => { const i = $('#r-ini'); if (i) { i.focus(); i.select(); } }, 0);
}

function openBulk(c) {
  const cur = M.students(c.id, todayK()).map((s) => s.ini || '--').join(' ');
  modal(`${c.name} のイニシャルをまとめて入れる`, `
    <p class="muted" style="margin:0;font-size:14px">1番から順に、英字2文字を空白か改行で区切って入れます。飛ばす番号は「--」。<br>「12 TH」のように番号を付けて書いた行は、その番号に入れます。</p>
    <textarea id="r-bulktext" spellcheck="false" autocapitalize="characters">${esc(cur)}</textarea>`,
    `<button class="btn" data-act="close-modal">やめる</button><button class="btn pri" data-act="r-bulk-save">保存する</button>`);
}

async function saveBulk(c) {
  const text = ($('#r-bulktext')?.value || '').toUpperCase();
  const recs = [];
  const dels = [];
  let no = 1;
  for (const line of text.split(/\n/)) {
    const m = line.trim().match(/^(\d+)[\s.:：、,]+([A-Z]{2}|--)$/);
    if (m) { push(Number(m[1]), m[2]); continue; }
    for (const tok of line.split(/[\s,、]+/).filter(Boolean)) push(no, tok);
  }
  function push(n, tok) {
    no = n + 1;
    if (n < 1 || n > c.n) return;
    const key = M.skey(c.id, n);
    if (/^[A-Z]{2}$/.test(tok)) { if (M.initial(key) !== tok) recs.push({ id: key, ini: tok }); }
    else if (tok === '--' && M.initial(key)) dels.push(key);
  }
  await store.putMany(M.F.initials(), recs);
  for (const k of dels) await store.remove(M.F.initials(), k);
  closeModal();
  toast(`${recs.length}人分を入れました${dels.length ? `・${dels.length}人分を消しました` : ''}`);
}

function openClass(c) {
  const isNew = !c;
  const x = c ? { ...c, n: c.n || '' } : { id: '', name: '', grade: 1, n: 30, hr: false, groupA: 0 };
  modal(isNew ? '組を足す' : `${x.name} の設定`, `
    <div class="form">
      ${isNew ? `<label class="row">組の名前 <input id="c-name" class="inp" placeholder="例 1-2" value=""></label>` : ''}
      <label class="row">学年 <select id="c-grade" class="inp" style="flex:none;width:6em">${[1, 2, 3].map((g) => `<option ${x.grade === g ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
      <label class="row">人数（最後の出席番号） <input id="c-n" class="inp" type="number" min="1" max="60" style="flex:none;width:6em" value="${x.n}"></label>
      <label class="row">A・B に分かれる組は、A が何番まで <input id="c-ga" class="inp" type="number" min="0" max="60" style="flex:none;width:6em" value="${x.groupA || ''}" placeholder="分かれない"></label>
      <label class="row"><input id="c-hr" type="checkbox" ${x.hr ? 'checked' : ''}> 担任の組</label>
      ${isNew || !x.n ? '' : `<div class="sub">転入生</div><div class="chips"><input id="r-newdate" type="date" class="inp" style="flex:none;width:11em" value="${todayK()}" aria-label="転入の日付"><button class="btn sm" data-act="r-addnew">${x.n + 1}番を転入生として足す</button></div>`}
    </div>`,
    `<button class="btn" data-act="close-modal">やめる</button><button class="btn pri" data-act="r-savecls" data-id="${esc(x.id)}">保存する</button>`);
}

async function saveClass(id) {
  const n = Number($('#c-n').value);
  const ga = Number($('#c-ga').value) || 0;
  const grade = Number($('#c-grade').value);
  const hr = $('#c-hr').checked;
  if (!(n >= 1 && n <= 60)) { toast('人数は 1〜60 で入れてください'); return; }
  if (ga && ga >= n) { toast('A の最後の番号は、人数より小さくしてください'); return; }
  if (id) {
    const c = M.cls(id);
    if (c.n && n < c.n && !(await ask('人数を減らす', `${n + 1}番〜${c.n}番が名簿から消えます。転出した生徒は、人数を減らさずに「転出」で記録してください。減らしますか？`, '減らす', true))) return;
    await store.patch(M.F.classes(), id, { n, groupA: ga || null, grade, hr });
    closeModal();
    toast('保存しました');
  } else {
    const name = $('#c-name').value.trim().replace(/^H/i, '');
    if (!/^\d-[0-9A-Za-z]{1,3}$/.test(name)) { toast('組の名前は「1-2」「2-A」のように入れてください'); return; }
    const cid = 'H' + name;
    if (M.cls(cid)) { toast('その組はもうあります'); return; }
    ui.cls = cid;
    await store.put(M.F.classes(), { id: cid, name, grade, n, groupA: ga || null, hr });
    closeModal();
    toast(`${name} を足しました`);
  }
}
