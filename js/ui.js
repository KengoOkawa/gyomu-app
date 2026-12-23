// ui.js — お知らせ・ダイアログなど、画面の共通部品

import { $, esc } from './util.js';

let toastTimer = 0;
// 「今日・今週・今月」に戻るボタン。いつも同じ場所に出し、もう戻っているときは押せないだけにする（出たり消えたりすると、となりの › の位置がずれるため）
export const backBtn = (away, act, label) => `<button class="btn sm back ${away ? 'warnb' : ''}" data-act="${act}" aria-label="${label}に戻る" ${away ? '' : 'disabled'}>${label}</button>`;

export function toast(msg, ms = 2800) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), ms);
}

// day: その日の予定（views/week.js の dayPane）。あれば大きいダイアログにして、横向きでは左、縦向きでは上に並べる
//   見るためでもある画面なので、指の端末では入力の欄を自動で選ばない（キーボードで予定が隠れるため）
export function modal(title, body, foot = '', day = '') {
  const m = $('#modal');
  const top = day ? m.querySelector('.dayv')?.scrollTop || 0 : 0;   // 種類などを選んで描き直しても、見ていた所のまま
  m.innerHTML = `<div class="dlg ${day ? 'day' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <h2>${esc(title)}<button class="btn sm x" data-act="close-modal">閉じる</button></h2>
    <div class="db">${day ? `<div class="dayv">${day}</div><div class="dayf">${body}</div>` : body}</div>${foot ? `<div class="df">${foot}</div>` : ''}</div>`;
  m.classList.add('on');
  if (top) m.querySelector('.dayv').scrollTop = top;
  const first = m.querySelector('input, textarea, select');
  if (first && !(day && window.matchMedia('(pointer: coarse)').matches)) setTimeout(() => first.focus(), 30);
}
export function closeModal() {
  const m = $('#modal');
  m.classList.remove('on');
  m.innerHTML = '';
}
export const modalOpen = () => $('#modal').classList.contains('on');

// キーボードが出たとき（iPad・スマホ）、ダイアログを「見えている部分」に収める。
// iPad（Safari・ホーム画面版）や Android の Chrome では、キーボードが出ても画面の大きさは変わらず
// 下が隠れるだけなので、何もしないとダイアログの下の「保存」がキーボードの裏に隠れる
export function fitModal(vv = window.visualViewport) {
  const m = $('#modal');
  if (!vv || !m) return;
  const full = document.documentElement.clientHeight;
  const zoomed = vv.scale > 1.05;   // 指で拡大しているときは何もしない
  const kb = !zoomed && full - vv.height > 60;
  m.classList.toggle('kb', kb);
  if (!kb) {
    m.style.removeProperty('top');
    m.style.removeProperty('height');
    m.style.removeProperty('--mh');
    if (!zoomed && window.scrollY) window.scrollTo(0, 0);   // キーボードが閉じたのに画面がずれたまま、を防ぐ
    return;
  }
  m.style.top = `${Math.max(0, vv.offsetTop)}px`;
  m.style.height = `${vv.height}px`;
  m.style.setProperty('--mh', `${Math.max(140, vv.height - 16)}px`);
  // 入力中の欄が、ダイアログの中で見えるように（ダイアログの中だけを動かす）
  const a = document.activeElement;
  const db = m.querySelector('.db');
  if (a && db && db.contains(a)) {
    const r = a.getBoundingClientRect();
    const b = db.getBoundingClientRect();
    if (r.bottom > b.bottom) db.scrollTop += r.bottom - b.bottom + 8;
    else if (r.top < b.top) db.scrollTop -= b.top - r.top + 8;
  }
}
export function watchKeyboard() {
  const vv = window.visualViewport;
  if (!vv) return;
  const f = () => fitModal(vv);
  vv.addEventListener('resize', f);
  vv.addEventListener('scroll', f);
}

// 確認を挟む（完了・削除など）
export function ask(title, text, okLabel = 'OK', danger = false, noLabel = 'やめる') {
  return new Promise((resolve) => {
    modal(title, `<p style="margin:0">${esc(text)}</p>`,
      `<button class="btn" data-act="ask-no">${esc(noLabel)}</button><button class="btn ${danger ? 'danger' : 'pri'}" data-act="ask-yes">${esc(okLabel)}</button>`);
    const m = $('#modal');
    const onClick = (ev) => {
      const b = ev.target.closest('[data-act]');
      if (!b) return;
      const a = b.dataset.act;
      if (a === 'ask-yes' || a === 'ask-no' || a === 'close-modal') {
        ev.stopPropagation();
        m.removeEventListener('click', onClick, true);
        closeModal();
        resolve(a === 'ask-yes');
      }
    };
    m.addEventListener('click', onClick, true);
  });
}
