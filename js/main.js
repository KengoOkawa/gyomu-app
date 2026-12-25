// main.js — 起動と画面の切り替え
// 起動の順: 端末の中のデータを読む → サインインの確認（切れていたら自動で一度だけ切り替え）→ パスコード → 画面 → 同期

import * as store from './store.js';
import * as M from './model.js';
import * as auth from './auth.js';
import * as sync from './sync.js';
import * as lock from './lock.js';
import * as inbox from './inbox.js';
import * as demo from './demo.js';
import * as roster from './views/roster.js';
import * as seats from './views/seats.js';
import * as settings from './views/settings.js';
import * as hr from './views/homeroom.js';
import * as ls from './views/lesson.js';
import * as qz from './views/quiz.js';
import * as yr from './views/year.js';
import * as wk from './views/week.js';
import * as aw from './views/away.js';
import * as mt from './views/meetings.js';
import { $, $$, md, todayK, fiscalYear, hm } from './util.js';
import { toast, closeModal, ask, modalOpen, watchKeyboard, watchRotate, screenInfo } from './ui.js';
import * as drag from './drag.js';
import * as upd from './update.js';

const DEMO = new URLSearchParams(location.search).has('demo');
const P = DEMO ? 'g7d.' : 'g7.';

const ui = { view: sessionStorage.getItem(P + 'view') || 'hr', sub: sessionStorage.getItem(P + 'sub') || 'roster', ysub: sessionStorage.getItem(P + 'ysub') || 'week' };
const YSUB = { week: { v: wk, t: 'スケジュール帳' }, year: { v: yr, t: '年間スケジュール' }, meet: { v: mt, t: '面談の日程' } };
if (!YSUB[ui.ysub]) ui.ysub = 'week';
const VIEWS = { hr: '朝礼・終礼', ls: '授業', qz: '小テスト', yr: '予定', roster: '名簿・座席', set: '設定' };

// ---------- 描画 ----------
function renderHead() {
  const d = ui.view === 'hr' ? hr.day() : ui.view === 'ls' ? ls.day() : todayK();
  // 題名の幅は、いちばん長い日付に合わせて決めておく（日付の文字数で、となりのボタンがずれないように。見えない見本 .gh を重ねる）
  const fix = (now, wide) => `<span class="fx"><span>${now}</span><span class="gh" aria-hidden="true">${wide}</span></span>`;
  $('#h-date').innerHTML = ui.view === 'yr' ? fix(`${YSUB[ui.ysub].v.title()}<small>${YSUB[ui.ysub].t}</small>`, '00/00〜00/00<small>年間スケジュール</small>') : fix(`${md(d)}<small>${VIEWS[ui.view]}</small>`, `00/00(水)<small>${VIEWS[ui.view]}</small>`);
  $('#h-date').classList.toggle('yr', ui.view === 'yr');
  $('#h-mid').innerHTML = ui.view === 'roster'
    ? `<div class="seg"><button class="${ui.sub === 'roster' ? 'on' : ''}" data-act="sub" data-v="roster">名簿</button><button class="${ui.sub === 'seats' ? 'on' : ''}" data-act="sub" data-v="seats">座席</button></div>`
    : ui.view === 'hr' ? hr.head() : ui.view === 'ls' ? ls.head()
    : ui.view === 'yr' ? `<div class="seg"><button class="${ui.ysub === 'week' ? 'on' : ''}" data-act="ysub" data-v="week">週</button><button class="${ui.ysub === 'year' ? 'on' : ''}" data-act="ysub" data-v="year">年間</button><button class="${ui.ysub === 'meet' ? 'on' : ''}" data-act="ysub" data-v="meet">面談</button></div>${YSUB[ui.ysub].v.head()}` : '';
  renderPill();
  $$('nav.tabs button[data-v]').forEach((b) => b.classList.toggle('on', b.dataset.v === ui.view));
}

// 新しい版のお知らせ（右上）。幅の狭い画面では同期の印と入れ替える（app.css）
function renderNew() {
  const b = $('#newver');
  b.hidden = !upd.state.latest;
  b.disabled = upd.state.busy;
  b.innerHTML = upd.state.busy ? '更新中…' : '<span class="l">新しい版があります</span><span class="m">新しい版</span>';
}

function renderPill() {
  const s = sync.state;
  const pill = $('#pill');
  const map = {
    demo: ['お試し', 'demo'], idle: ['確認中', ''], syncing: ['同期中…', ''], ok: [`<span class="pl">同期 </span>${s.at ? hm(s.at) : ''}`, 'ok'],
    offline: ['オフライン', 'warn'], signin: ['要サインイン', 'warn'], error: ['同期できません', 'ng'],
  };
  const [t, c] = map[s.mode] || [s.mode, ''];
  pill.innerHTML = t;   // 決まった言葉と時刻だけ（小さい画面では「同期」を省いて、帯が2段にならないように）
  pill.className = `pill ${c}`;
  $('#newver').classList.toggle('low', c === 'warn' || c === 'ng');
}

let shown = '';
function view() {
  const el = $('#view');
  const at = [ui.view, ui.sub, ui.ysub].join();
  if (shown !== at) { shown = at; el.scrollTop = 0; }   // 別の画面に移ったら上から（スマホは画面ごと縦に送るため）
  el.className = `view on v-${ui.view === 'roster' ? ui.sub : ui.view === 'yr' && ui.ysub !== 'year' ? ui.ysub : ui.view}`;
  if (ui.view === 'roster') (ui.sub === 'seats' ? seats : roster).render(el);
  else if (ui.view === 'set') settings.render(el);
  else if (ui.view === 'yr') YSUB[ui.ysub].v.render(el);
  else if (ui.view === 'hr') hr.render(el);
  else if (ui.view === 'qz') qz.render(el);
  else ls.render(el);
  if (ui.view === 'ls') ls.renderPanel(true);
  else hr.renderPanel(ui.view === 'hr');
}

function render() {
  const a = document.activeElement;
  const keepId = a && a.id && el().contains(a) ? a.id : null;
  renderHead();
  view();
  fit();
  if (keepId) { const n = document.getElementById(keepId); if (n && n !== document.activeElement) n.focus(); }
}
const el = () => $('#view');

// 朝礼・終礼の縦向き: 生徒のマスは押せる大きさにとどめて、残りの高さを下の情報の段に回す
// （生徒は押して種別を選ぶだけなので。横向きの大きさは app.css の段の割合で決まる）
const WIDE = window.matchMedia('(min-aspect-ratio: 5/4) and (min-width: 820px)');   // app.css の横向きの条件と同じ
function small(g) {
  const w = g.getBoundingClientRect().width;
  if (!w) return;
  const seat = g.classList.contains('seat');
  const c = seat ? +g.dataset.c : w >= 560 ? 10 : Math.max(5, Math.floor((w + 6) / 58));   // 一覧は10人ずつ（1〜10・11〜20…）
  const rows = seat ? +g.dataset.r : Math.ceil(g.children.length / c);
  const h = Math.min(44, ($('main').clientHeight * 0.42) / rows);
  if (!seat) {
    g.style.gridTemplateColumns = `repeat(${c},minmax(0,1fr))`;
    g.style.gridTemplateRows = `repeat(${rows},minmax(0,1fr))`;
  }
  g.style.flex = 'none';
  g.style.height = `${rows * h + (rows - 1) * (seat ? 5 : 6)}px`;
  g.style.setProperty('--fs', `${Math.max(14, Math.min(20, h * 0.46, (w / c) * 0.32))}px`);
}
// スマホの幅の朝礼・終礼と授業: 生徒は番号だけの小さなマスにして、情報に場所をゆずる（見た目は app.css の最後）
const PHONE = window.matchMedia('(max-width: 600px)');   // app.css のスマホの条件と同じ
function tiny(g) {
  const seat = g.classList.contains('seat');
  const c = seat ? +g.dataset.c : 10;   // 一覧は10人ずつ
  const rows = seat ? +g.dataset.r : Math.ceil(g.children.length / c);
  const h = g.closest('.v-ls') && g.querySelector('.cl') ? 36 : seat ? 26 : 32;   // 組が混ざる授業は、番号の上に組を出す
  g.style.gridTemplateColumns = `repeat(${c},minmax(0,1fr))`;
  g.style.gridTemplateRows = `repeat(${rows},${h}px)`;
  g.style.flex = 'none';
  g.style.height = 'auto';
}
// 生徒のマスの大きさを、画面に収まるように決める（試作と同じ）
function fit() {
  if ($('#scr')) $('#scr').textContent = screenInfo();   // 設定の「この端末」
  const hrv = ui.view === 'hr';
  const lsv = ui.view === 'ls';
  if (PHONE.matches && (hrv || lsv)) { $$('#view .grid').forEach(tiny); hr.placePanel(); return; }
  if (hrv || lsv) {   // スマホの幅から広げたときは、小さなマスの指定を外す
    for (const g of $$('#view .grid')) {
      if (lsv) { g.style.flex = ''; g.style.height = ''; }
      if (g.classList.contains('seat')) g.style.gridTemplateRows = `repeat(${g.dataset.r},minmax(0,1fr))`;
    }
  }
  if (hrv && !WIDE.matches) { $$('#view .grid').forEach(small); hr.placePanel(); return; }
  const hg = hrv && $('#view .grid');
  if (hg) $('#view').classList.toggle('many', (hg.classList.contains('seat') ? +hg.dataset.r : hg.children.length / 5) > 6);   // 7行以上は左の列を全部生徒に使う（app.css）
  for (const g of $$('#view .grid.list')) {
    const n = g.children.length;
    if (hrv) { g.style.flex = ''; g.style.height = ''; }
    const r = g.getBoundingClientRect();
    if (!r.width || !r.height || !n) continue;
    let best = null;
    for (let c = hrv ? 5 : 4; c <= (hrv ? 5 : 10); c++) {   // 朝礼・終礼の横向きは5人ずつ
      const rows = Math.ceil(n / c);
      const cw = (r.width - (c - 1) * 6) / c;
      const ch = (r.height - (rows - 1) * 6) / rows;
      const s = Math.min(cw * 0.78, ch);
      if (!best || s > best.s) best = { c, rows, s };
    }
    g.style.gridTemplateColumns = `repeat(${best.c},minmax(0,1fr))`;
    g.style.gridTemplateRows = `repeat(${best.rows},minmax(0,1fr))`;
    const ch = (r.height - (best.rows - 1) * 6) / best.rows;
    g.style.setProperty('--fs', (hrv ? Math.max(14, Math.min(22, ch * 0.46, (r.width / best.c) * 0.3)) : Math.max(14, Math.min(28, best.s * 0.34))) + 'px');
  }
  for (const g of $$('#view .grid.seat')) {
    if (hrv) { g.style.flex = ''; g.style.height = ''; }
    const r = g.getBoundingClientRect();
    const s = Math.min(r.width / +g.dataset.c, r.height / +g.dataset.r);
    g.style.setProperty('--fs', (hrv ? Math.max(13, Math.min(22, (r.height / +g.dataset.r) * 0.42, (r.width / +g.dataset.c) * 0.28)) : Math.max(12, Math.min(24, s * 0.32))) + 'px');
  }
  hr.placePanel();
}

// ---------- 操作 ----------
async function onClick(ev) {
  const b = ev.target.closest('[data-act]');
  if (!b || b.disabled) return;
  const act = b.dataset.act;
  try {
    switch (act) {
      case 'tab': ui.view = b.dataset.v; sessionStorage.setItem(P + 'view', ui.view); hr.closePanel(); ls.closePanel(); render(); return;
      case 'sub': ui.sub = b.dataset.v; sessionStorage.setItem(P + 'sub', ui.sub); render(); return;
      case 'ysub': ui.ysub = b.dataset.v; sessionStorage.setItem(P + 'ysub', ui.ysub); render(); return;
      case 'close-modal': closeModal(); return;
      case 'lock': lock.show(); return;
      case 'pill': ui.view = 'set'; sessionStorage.setItem(P + 'view', ui.view); render(); if (!DEMO && sync.state.mode !== 'syncing') sync.request(); return;
      case 'g-sync': sync.request(); return;
      case 'g-signin': await auth.signIn(); return;
      case 'g-pin': lock.show({ change: true }); return;
      case 'update': case 'g-reload':
        if (!navigator.onLine) { toast('電波がないので、いまは更新できません'); return; }
        toast('新しい版を読み込んでいます…', 20000);
        await upd.apply(); return;
      case 'g-persist': {
        const ok = navigator.storage?.persist ? await navigator.storage.persist() : false;
        settings.setEnv({ persisted: ok });
        toast(ok ? '端末の中の控えを消さないよう、ブラウザに頼みました' : 'このブラウザでは頼めませんでした（データの元はOneDriveにあります）');
        render();
        return;
      }
      case 'g-demoinbox': {
        const r = await inbox.apply(demo.sampleInbox(M.Y), 'demo-' + Date.now(), 'お試し.json');
        toast(`アビーが変えた点: ${r.lines.join('、')}`);
        return;
      }
      case 'g-demoreset': {
        if (!(await ask('お試しのデータを戻す', 'お試しモードで入れたものを消して、最初の架空のデータに戻します。', '戻す'))) return;
        await store.wipe();
        await demo.seed(M.Y);
        toast('最初の架空のデータに戻しました');
        render();
        return;
      }
    }
    if (act === 'y-open') {
      const [w, k] = b.dataset.v.split('|');
      closeModal();
      (w === 'hr' ? hr : ls).setDay(k);
      ui.view = w; sessionStorage.setItem(P + 'view', w); hr.closePanel(); ls.closePanel(); render();
      return;
    }
    if (act === 'w-ls') {   // スケジュール帳から、その日のその授業へ
      const [k, p, L] = b.dataset.v.split('|');
      closeModal();
      ls.openAt(k, Number(p), L);
      ui.view = 'ls'; sessionStorage.setItem(P + 'view', 'ls'); hr.closePanel(); ls.closePanel(); render();
      return;
    }
    if (act === 'h-wk') {   // 朝礼・終礼から、スケジュール帳のその日の週へ
      wk.showDay(b.dataset.v);
      ui.view = 'yr'; ui.ysub = 'week'; sessionStorage.setItem(P + 'view', 'yr'); sessionStorage.setItem(P + 'ysub', 'week'); hr.closePanel(); ls.closePanel(); render();
      return;
    }
    if (act === 'mt-go') {   // スケジュール帳・朝礼と終礼の予定から、面談の日程へ
      closeModal();
      mt.show(b.dataset.v);
      ui.view = 'yr'; ui.ysub = 'meet'; sessionStorage.setItem(P + 'view', 'yr'); sessionStorage.setItem(P + 'ysub', 'meet'); hr.closePanel(); ls.closePanel(); render();
      return;
    }
    if (act.startsWith('mt-')) { if (await mt.onClick(act, b)) render(); return; }
    // 出張・年休の日の授業、予定・やることの操作（スケジュール帳・朝礼と終礼の予定・授業の画面から）
    if (act.startsWith('aw-')) { if (await aw.onClick(act, b)) render(); return; }
    if (act.startsWith('qz-')) { if (qz.onClick(act, b)) render(); return; }   // 小テスト（授業の画面からも）
    if (act.startsWith('w-')) { if (await wk.onClick(act, b)) render(); return; }
    if (ui.view === 'yr') { if (await yr.onClick(act, b, render)) render(); return; }
    if (ui.view === 'set') { if (await settings.onClick(act, b)) render(); return; }
    if (ui.view === 'hr') { if (await hr.onClick(act, b)) render(); return; }
    if (ui.view === 'ls') { if (await ls.onClick(act, b)) render(); return; }
    const v = ui.view === 'roster' ? (ui.sub === 'seats' ? seats : roster) : null;
    if (v && (await v.onClick(act, b, render))) render();   // 操作のあとは描き直す（保存より先に画面の状態が変わることがあるため）
  } catch (e) {
    console.error(e);
    toast(`うまくいきませんでした: ${e.message}`);
  }
}

async function onChange(ev) {
  if (ev.target.id === 'w-d' || ev.target.id === 'y-from') { wk.onChange(ev.target); return; }
  if (String(ev.target.id).startsWith('aw-')) { aw.onChange(ev.target); return; }
  if (String(ev.target.id).startsWith('mt-')) { if (mt.onChange(ev.target)) render(); return; }
  if (ui.view === 'hr' || ui.view === 'ls') { try { if (await (ui.view === 'hr' ? hr : ls).onChange(ev.target)) render(); } catch (e) { console.error(e); toast(`保存できませんでした: ${e.message}`); } return; }
  const v = ui.view === 'roster' ? (ui.sub === 'seats' ? seats : roster) : null;
  try { if (v && (await v.onChange(ev.target, render))) render(); } catch (e) { console.error(e); toast(`保存できませんでした: ${e.message}`); }
}
async function onInput(ev) {
  try { if (ui.view === 'roster' && ui.sub === 'roster') await roster.onInput(ev.target); } catch (e) { console.error(e); toast(`保存できませんでした: ${e.message}`); }
}

// パスコードを新しく決めてよいか（OneDriveにすでに決めたものがあれば、それを使うため）
function lockGate() {
  if (DEMO) return null;
  if (!auth.hasAccount()) return { text: 'Microsoft（個人用アカウント）にサインインしてください。ほかの端末でパスコードを決めてあれば、同じものを使います。', signIn: true };
  const m = sync.state.mode;
  if (m === 'ok') return null;
  if (m === 'signin') return { text: 'サインインの有効期限が切れています。もう一度サインインしてください。', signIn: true };
  if (m === 'idle' || m === 'syncing') return { text: 'OneDriveに決めたパスコードがないか確かめています…' };
  return { text: `OneDriveに接続できないので、まだ決められません。電波を確かめてください${sync.state.msg ? `（${sync.state.msg}）` : ''}` };
}

// ---------- 起動 ----------
async function boot() {
  if (DEMO) document.body.classList.add('demo');
  const today = todayK();
  M.setYear(fiscalYear(today));
  await store.load(DEMO ? 'gyomu07-demo' : 'gyomu07', P + 'device');
  if (DEMO && !store.list(M.F.classes()).length && !store.list(M.COMMON.lock).length) await demo.seed(M.Y);

  sync.configure({ demo: DEMO, fileList: M.fileList });
  let signedIn = false;
  if (!DEMO) {
    try {
      await auth.init();
      signedIn = auth.hasAccount();
      // サインインが切れていたら、自動で一度だけ Microsoft の画面に切り替えて戻る（入力なし）
      if (signedIn && navigator.onLine) {
        try { await auth.token(); } catch (e) {
          if (e instanceof auth.NeedSignIn && auth.canAutoRedirect()) { $('#boot').textContent = 'サインインを更新しています…'; await auth.signIn(); return; }
        }
      }
    } catch (e) {
      console.error(e);
      toast(auth.explain(e) || e.message, 6000);
    }
    if (auth.lastError) toast(auth.explain(auth.lastError), 8000);
  }
  settings.setEnv({ demo: DEMO, version: `${upd.VERSION}（${upd.DATE}）`, signedIn, persisted: navigator.storage?.persisted ? await navigator.storage.persisted() : null });

  lock.init(P, { gate: lockGate, signIn: () => auth.signIn(), hint: DEMO ? `お試しの最初のパスコードは ${demo.DEMO_PIN}` : '', onUnlock: () => render() });
  $('#boot').remove();
  document.addEventListener('click', onClick);
  document.addEventListener('change', onChange);
  document.addEventListener('input', onInput);
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape') return;
    if (document.getElementById('modal').classList.contains('on')) closeModal();
    else if (hr.closePanel() || ls.closePanel()) render();
  });
  window.addEventListener('resize', () => requestAnimationFrame(fit));
  watchRotate(fit);
  watchKeyboard();   // キーボードで「保存」が隠れないように
  drag.watch(render, [seats.areaDrag, seats.stuDrag, mt.stuDrag]);   // 座席: まとめて席を作る・生徒を座らせる　面談: 番号を枠に入れる
  store.onChange(() => { render(); if (!DEMO && store.fileNames().some(store.isDirty)) sync.soon(); });
  sync.onState(() => { renderPill(); if (ui.view === 'set') render(); lock.refresh(); });
  window.addEventListener('online', () => sync.request());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { render(); sync.request(); } });   // 日付や朝・終が変わっていることがある
  setInterval(() => { if (document.visibilityState === 'visible') sync.request(); }, 2 * 60 * 1000);

  const was = upd.init({
    prefix: P,
    onChange: () => { renderNew(); if (ui.view === 'set' && !modalOpen()) render(); },
    // 自動で切り替えてよいか: 何か開いていたり、書いている途中だったりしたら切り替えない
    canAuto: () => !modalOpen() && !document.querySelector('#panel.on') && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || ''),
    isSyncing: () => sync.state.mode === 'syncing',
  });
  if (was === 'done') toast(`新しい版（${upd.VERSION}）に更新しました`, 4000);
  if (was === 'same') toast('新しい版をまだ読み込めませんでした。少し待ってから、もう一度試してください', 5000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') upd.check(true); });
  setInterval(() => { if (document.visibilityState === 'visible') upd.check(); }, 10 * 60 * 1000);

  render();
  if (lock.needed()) lock.show();
  sync.request();
  upd.check(true);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* 開けないときはネットから読むだけ */ });
}

boot().catch((e) => {
  console.error(e);
  const b = $('#boot');
  if (b) b.textContent = `起動できませんでした: ${e.message}`;
});
