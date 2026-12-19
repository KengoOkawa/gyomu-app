// util.js — どの画面でも使う小さな道具（日付・文字の書き出し）

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export const WD = ['日', '月', '火', '水', '木', '金', '土'];
export const pad = (n) => String(n).padStart(2, '0');

// 日付は 'YYYY-MM-DD' の文字で持つ（端末の時刻帯で数える）
export const K = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const D = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (k, n) => { const d = D(k); d.setDate(d.getDate() + n); return K(d); };
export const md = (k) => { const d = D(k); return `${d.getMonth() + 1}/${d.getDate()}(${WD[d.getDay()]})`; };
export const todayK = () => K(new Date());
export const isDateK = (k) => /^\d{4}-\d{2}-\d{2}$/.test(k || '');
// 年度は4月始まり
export const fiscalYear = (k) => { const d = D(k); return d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; };

export const hm = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const stamp = (ms) => { const d = new Date(ms); return `${d.getMonth() + 1}/${d.getDate()} ${hm(ms)}`; };

export const uid = () => {
  const s = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
  return s.replace(/-/g, '').slice(0, 12);
};
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 時刻 'HH:MM'
export const toMin = (s) => { const [h, m] = String(s || '').split(':').map(Number); return Number.isFinite(h) ? h * 60 + (m || 0) : null; };
export const fromMin = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
export const isTime = (s) => /^\d{1,2}:\d{2}$/.test(s || '');

// 曜日-限（[1,3] → 月3）
export const slotLabel = ([w, p]) => `${WD[w]}${p}`;
