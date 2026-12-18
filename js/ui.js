// ui.js — お知らせ・ダイアログなど、画面の共通部品

import { $, esc } from './util.js';

let toastTimer = 0;
export function toast(msg, ms = 2800) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), ms);
}

export function modal(title, body, foot = '') {
  const m = $('#modal');
  m.innerHTML = `<div class="dlg" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <h2>${esc(title)}<button class="btn sm x" data-act="close-modal">閉じる</button></h2>
    <div class="db">${body}</div>${foot ? `<div class="df">${foot}</div>` : ''}</div>`;
  m.classList.add('on');
  const first = m.querySelector('input, textarea, select');
  if (first) setTimeout(() => first.focus(), 30);
}
export function closeModal() {
  const m = $('#modal');
  m.classList.remove('on');
  m.innerHTML = '';
}
export const modalOpen = () => $('#modal').classList.contains('on');

// 確認を挟む（完了・削除など）
export function ask(title, text, okLabel = 'OK', danger = false) {
  return new Promise((resolve) => {
    modal(title, `<p style="margin:0">${esc(text)}</p>`,
      `<button class="btn" data-act="ask-no">やめる</button><button class="btn ${danger ? 'danger' : 'pri'}" data-act="ask-yes">${esc(okLabel)}</button>`);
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
