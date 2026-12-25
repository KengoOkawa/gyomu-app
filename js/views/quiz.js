// views/quiz.js — 小テストの画面（これまでの小テストの問題・正答・正答率の一覧と、集計速報のリンク）
// 問題と正答率はアビーが入れる。ここでは見るだけ。

import * as M from '../model.js';
import * as Q from '../quiz.js';
import { esc, md, pref, setPref } from '../util.js';
import { modal, toast } from '../ui.js';

const ui = { L: pref('qzL', ''), low: false };
const col = (L) => (/^[a-z]+$/.test(L?.color || '') ? `var(--c-${L.color})` : 'var(--line-strong)');
const lname = (L) => (L ? `${L.label} ${L.subject}` : '（担当授業なし）');
const pc = (v) => (v === null ? '' : `${Math.round(v * 100)}%`);
const isLow = (v) => v !== null && v < Q.LOW;
const when = (r) => `${md(r.date)} ${r.p}限`;

// Forms の集計画面を、別の画面で開く
export function liveBtn(r, sm = true) {
  const u = Q.liveUrl(r.live);
  return u ? `<a class="btn ${sm ? 'sm' : ''} livb" href="${esc(u)}" target="_blank" rel="noopener noreferrer">集計速報</a>` : '';
}
// 授業の画面に出す1行
export const lessonLine = (r) => `<div class="qzl"><button class="btn sm" data-act="qz-open" data-v="${esc(r.id)}">小テスト「${esc(r.t)}」<span class="muted">${r.qs.length}問</span></button>${liveBtn(r)}</div>`;

function sum(r) {
  const a = Q.average(r);
  return a === null ? (Q.started(r) ? '集計はまだ' : `${r.qs.length}問`) : `${r.n}人・平均 ${pc(a)}`;
}

function row(r, i) {
  const v = Q.rate(r, i);
  return `<button class="qr ${isLow(v) ? 'low' : ''}" data-act="qz-q" data-v="${esc(r.id)}" data-i="${i}"><span class="qn">問${i + 1}</span><span class="qq">${esc(r.qs[i].q)}</span><span class="qa">${esc(Q.answer(r.qs[i]))}</span><span class="qp n">${v === null ? '—' : pc(v)}</span></button>`;
}

function card(r) {
  const L = M.lesson(r.L);
  const open = Q.started(r);
  const idx = r.qs.map((_, i) => i).filter((i) => !ui.low || isLow(Q.rate(r, i)));
  return `<div class="card qc" style="--lc:${col(L)}"><div class="qh"><button class="qt" data-act="qz-open" data-v="${esc(r.id)}"><span class="muted n">${when(r)}　${esc(lname(L))}</span><b>${esc(r.t)}</b></button><span class="muted n qs">${sum(r)}</span>${liveBtn(r)}</div>
    ${open ? `<div class="qrs">${idx.map((i) => row(r, i)).join('')}</div>` : ''}</div>`;
}

export function render(el) {
  const all = Q.list();
  const Ls = M.lessons().filter((L) => all.some((r) => r.L === L.id));
  if (ui.L && !Ls.some((L) => L.id === ui.L)) ui.L = '';
  const mine = all.filter((r) => !ui.L || r.L === ui.L);
  const key = (r) => `${r.date}|${r.p}`;
  const past = mine.filter((r) => Q.started(r)).sort((a, b) => key(b).localeCompare(key(a)))
    .filter((r) => !ui.low || r.qs.some((_, i) => isLow(Q.rate(r, i))));
  const next = ui.low ? [] : mine.filter((r) => !Q.started(r)).sort((a, b) => key(a).localeCompare(key(b)));
  if (!all.length) {
    el.innerHTML = '<div class="page"><div class="empty">小テストはまだありません。<br>問題・正答・正答率は、アビーが受け取り箱から入れます。</div></div>';
    return;
  }
  el.innerHTML = `<div class="page qzp">
    <div class="chips"><button class="chip ${ui.L ? '' : 'on'}" data-act="qz-L" data-v="">すべて</button>${Ls.map((L) => `<button class="chip ${ui.L === L.id ? 'on' : ''}" data-act="qz-L" data-v="${esc(L.id)}">${esc(lname(L))}</button>`).join('')}<button class="chip lowc ${ui.low ? 'on' : ''}" data-act="qz-low" aria-pressed="${ui.low}">正答率${Q.LOW * 100}%未満だけ</button></div>
    <h3 class="qsec">これまでの小テスト</h3>
    ${past.map(card).join('') || `<p class="muted qno">${ui.low ? `正答率が${Q.LOW * 100}%未満の問題はありません` : 'まだありません'}</p>`}
    ${next.length ? `<h3 class="qsec">これからの小テスト<span class="muted">題をタップすると、問題と正答が出ます</span></h3>${next.map(card).join('')}` : ''}</div>`;
}

function qHTML(r, i) {
  const q = r.qs[i];
  const v = Q.rate(r, i);
  return `<section class="qd"><h3>問${i + 1}${v === null ? '' : `<span class="n ${isLow(v) ? 'low' : ''}">正答率 ${pc(v)}<small>（${r.ok[i]}／${r.n}人）</small></span>`}</h3>
    <p class="qdq">${esc(q.q)}</p>
    ${q.ch ? `<ul>${q.ch.map((c, j) => `<li class="${j === q.a ? 'ans' : ''}"><b>${Q.mark(j)}</b><span>${esc(c)}</span>${j === q.a ? '<em>正答</em>' : ''}</li>`).join('')}</ul>` : `<ul><li class="ans"><span>${esc(q.a)}</span><em>正答</em></li></ul>`}</section>`;
}
// i を渡すと、その問題だけ
function open(id, i = null) {
  const r = Q.get(id);
  if (!r) { toast('この小テストは見つかりません'); return; }
  const L = M.lesson(r.L);
  modal(`小テスト「${r.t}」`, `<p class="muted" style="margin:0;font-size:14px">${when(r)}　${esc(lname(L))}　${sum(r)}</p>${(i === null ? r.qs.map((_, j) => j) : [i]).map((j) => qHTML(r, j)).join('')}`,
    `${i === null ? '' : `<button class="btn" data-act="qz-open" data-v="${esc(r.id)}">全部の問題</button>`}${liveBtn(r, false)}`);
}

export function onClick(act, b) {
  const v = b.dataset.v;
  if (act === 'qz-open') { open(v); return false; }
  if (act === 'qz-q') { open(v, Number(b.dataset.i)); return false; }
  if (act === 'qz-L') { ui.L = v; setPref('qzL', v); return true; }
  if (act === 'qz-low') { ui.low = !ui.low; return true; }
  return false;
}
