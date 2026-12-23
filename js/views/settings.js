// views/settings.js — 設定（OneDrive・アビーが変えた点・組・担当授業・ターム・時程・パスコード・この端末）

import * as store from '../store.js';
import * as M from '../model.js';
import * as sync from '../sync.js';
import * as inbox from '../inbox.js';
import * as upd from '../update.js';
import * as S from '../syllabus.js';
import { $, esc, md, stamp, slotLabel, todayK } from '../util.js';
import { modal, closeModal, toast, screenInfo } from '../ui.js';

let env = { demo: false, version: '', persisted: null, signedIn: false };
export function setEnv(e) { env = { ...env, ...e }; }

const SYNC_TEXT = {
  idle: '確認中…', syncing: '同期しています…', ok: '同期しました', offline: 'オフライン（端末の中に保存しています）',
  signin: 'サインインが必要です', error: '同期できませんでした', demo: 'お試しモード（OneDriveには保存しません）',
};

export function render(el) {
  const s = sync.state;
  const log = inbox.log();
  const cs = M.classes();
  const ls = M.lessons();
  const per = store.get(M.F.year(), 'periods');
  const dirtyN = M.fileList().filter((f) => store.isDirty(f)).length;
  el.innerHTML = `<div class="page">
  <section class="card"><h3>OneDrive</h3><div class="body">
    <p class="kv"><b>${SYNC_TEXT[s.mode] || s.mode}</b>${s.mode === 'ok' && s.at ? `<span class="muted">（${stamp(s.at)}）</span>` : ''}${s.msg ? `<br><span class="muted">${esc(s.msg)}</span>` : ''}</p>
    ${env.demo ? '' : `<p class="muted" style="margin:4px 0">まだ送っていない変更: ${dirtyN ? `${dirtyN}つのファイル` : 'なし'}</p>
    <div class="chips"><button class="btn sm pri" data-act="g-sync" ${s.mode === 'syncing' ? 'disabled' : ''}>今すぐ同期</button>
    ${s.mode === 'signin' || !env.signedIn ? '<button class="btn sm" data-act="g-signin">サインイン</button>' : ''}</div>
    <p class="muted" style="margin:6px 0 0;font-size:13px">データは個人のOneDriveの「アプリ／業務アプリ」フォルダに保存します。この端末の中にも控えを持つので、電波がなくても入力できます。</p>`}
  </div></section>

  <section class="card"><h3>アビーが変えた点<span class="muted">受け取り箱から取り込んだもの</span></h3><div class="body">
    ${log.length ? log.slice(0, 20).map((r) => `<div class="logi ${r.error ? 'err' : ''}"><b>${esc(r.title)}</b> <span class="muted">${stamp(r.at)}</span>${r.note ? `<div class="muted">${esc(r.note)}</div>` : ''}<ul class="plain">${(r.lines || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`).join('') : '<p class="muted" style="margin:0">まだありません</p>'}
    ${env.demo ? '<div class="chips" style="margin-top:8px"><button class="btn sm" data-act="g-demoinbox">お試し: アビーの変更を1つ取り込む</button></div>' : ''}
  </div></section>

  <section class="card"><h3>組<span class="muted">名簿の画面で直せます</span></h3><div class="body">
    ${cs.length ? `<table><thead><tr><th>組</th><th class="c">人数</th><th>A・B</th><th>担任</th></tr></thead><tbody>${cs.map((c) => `<tr><td>${esc(c.name)}</td><td class="c">${c.n || '—'}${c.nos ? `<br><span class="muted" style="font-size:12px">${c.nos.join('・')}番</span>` : ''}</td><td>${!c.groupA ? '—' : c.nos ? `A は ${c.groupA}番まで` : `A 1〜${c.groupA}・B ${c.groupA + 1}〜${c.n || ''}`}</td><td>${c.hr ? '担任' : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="muted" style="margin:0">まだありません</p>'}
  </div></section>

  <section class="card"><h3>担当授業<span class="muted">今はアビーの受け取り箱から入れます</span></h3><div class="body">
    ${ls.length ? `<table><thead><tr><th>授業</th><th>科目</th><th class="c">単位</th><th>曜日-限</th><th>対象</th><th class="c">人数</th><th>シラバス</th></tr></thead><tbody>${ls.map((L) => `<tr><td>${esc(L.label)}</td><td>${esc(L.subject)}</td><td class="c">${L.units ?? ''}</td><td>${(L.slots || []).map(slotLabel).join('・')}</td><td>${esc(M.membersLabel(L))}</td><td class="c">${M.active(M.lessonStudents(L, todayK())).length}</td><td>${L.nosyl ? '<span class="muted">使わない</span>' : `${esc(S.sylId(L))}${S.sylTerms(S.sylId(L)).length ? '' : ' <span class="muted">（未）</span>'}`}</td></tr>`).join('')}</tbody></table>` : '<p class="muted" style="margin:0">まだありません</p>'}
  </div></section>

  <section class="card"><h3>ターム<span class="muted">シラバスの区切り（考査ごと）</span><button class="btn sm sp" data-act="g-terms">直す</button></h3><div class="body">
    ${S.terms().length ? `<table><thead><tr><th>ターム</th><th>期間</th></tr></thead><tbody>${S.terms().map((t) => `<tr><td>${esc(t.name)}</td><td>${md(t.from)}〜${md(t.to)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted" style="margin:0">まだ決まっていません（授業内容を出すには、タームの期間が要ります）</p>'}
  </div></section>

  <section class="card"><h3>時程</h3><div class="body">
    ${per && Array.isArray(per.kinds) ? periodsTable(per.kinds) : '<p class="muted" style="margin:0">まだありません</p>'}
  </div></section>

  <section class="card"><h3>パスコード</h3><div class="body">
    <p class="muted" style="margin:0 0 6px">開いたとき・別のアプリから戻ったときに求めます（最後の操作から30分以内なら求めません）。忘れたら、PCでアビーに再設定を頼めます。</p>
    <button class="btn sm" data-act="g-pin">パスコードを変える</button>
  </div></section>

  <section class="card"><h3>この端末</h3><div class="body">
    <p class="kv">版 ${esc(env.version)}${upd.state.latest ? `　<b>新しい版（${esc(upd.state.latest)}）があります</b>` : ''}　<button class="btn sm ${upd.state.latest ? 'pri' : ''}" data-act="g-reload" ${upd.state.busy ? 'disabled' : ''}>最新の版を読み込む</button></p>
    <p class="kv">画面の大きさ: <span id="scr">${esc(screenInfo())}</span></p>
    <p class="kv">端末の中の保存: ${env.persisted === true ? 'ブラウザに消さないよう頼んであります' : env.persisted === false ? 'ブラウザが容量不足のときに消すことがあります（データの元はOneDriveにあるので心配はいりません）' : '—'}
      ${env.persisted === false ? '<button class="btn sm" data-act="g-persist">消さないよう頼む</button>' : ''}</p>
    ${env.demo ? `<p class="kv">お試しモードです。架空のデータで、OneDriveには保存しません。<button class="btn sm" data-act="g-demoreset">お試しのデータを最初に戻す</button></p>` : '<p class="muted" style="margin:0;font-size:13px">お試しモード（架空のデータ）は、アドレスの最後に ?demo を付けて開きます。</p>'}
  </div></section>
  </div>`;
}

function periodsTable(kinds) {
  const ps = [...new Set(kinds.flatMap((k) => (k.rows || []).map((r) => r.p)))];
  const cell = (k, p) => { const r = (k.rows || []).find((x) => x.p === p); return r ? `${esc(r.s)}〜${esc(r.e)}` : ''; };
  return `<div class="tbl"><table><thead><tr><th></th>${kinds.map((k) => `<th>${esc(k.name)}</th>`).join('')}</tr></thead>
    <tbody>${ps.map((p) => `<tr><td>${typeof p === 'number' ? p + '限' : esc(p)}</td>${kinds.map((k) => `<td class="n">${cell(k, p)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

// ---------- ターム ----------
function openTerms() {
  const cur = new Map(S.terms().map((t) => [t.id, t]));
  modal('ターム（シラバスの区切り）', `<p class="muted" style="margin:0;font-size:14px">それぞれのタームの最初の日と、最後の日（考査の最終日）を入れます。授業はタームごとに、シラバスの1回目から数えます。</p>
    ${S.TERM_IDS.map((id, i) => { const t = cur.get(id) || {}; return `<div class="sub">${esc(t.name || S.TERM_NAMES[i])}</div><div class="chips"><input type="date" class="inp" id="tf-${id}" value="${esc(t.from || '')}" aria-label="最初の日"><span>〜</span><input type="date" class="inp" id="tt-${id}" value="${esc(t.to || '')}" aria-label="最後の日"></div>`; }).join('')}`,
  '<button class="btn pri" data-act="g-terms-save">保存する</button>');
}

export async function onClick(act) {
  if (act === 'g-terms') { openTerms(); return false; }
  if (act === 'g-terms-save') {
    const cur = new Map(S.terms().map((t) => [t.id, t]));
    const list = S.TERM_IDS.map((id, i) => ({ id, name: cur.get(id)?.name || S.TERM_NAMES[i], from: $(`#tf-${id}`)?.value || '', to: $(`#tt-${id}`)?.value || '' }));
    const bad = list.find((t) => (t.from || t.to) && (!t.from || !t.to || t.from > t.to));
    if (bad) { toast(`${bad.name}の期間を確かめてください`); return false; }
    const ok = list.filter((t) => t.from && t.to);
    const over = ok.find((t, i) => ok.slice(i + 1).some((u) => u.from <= t.to && t.from <= u.to));
    if (over) { toast(`${over.name}の期間が、ほかのタームと重なっています`); return false; }
    await S.setTerms(ok);
    closeModal();
    toast('タームの期間を保存しました');
    return true;
  }
  return false;
}
