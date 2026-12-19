// inbox.js — アビーの受け取り箱から届いた変更を取り込む
// アビーはアプリのデータファイルを直接書き換えず、OneDrive のアプリ専用フォルダの inbox/ に変更のファイルを置く。
// 形式: { "format": 1, "title": "…", "note": "…",
//         "changes": [ { "file": "2026/classes", "put": [ {"id": "…", …} ], "delete": ["id", …] } ],
//         "passcodeReset": false }
// put は記録を丸ごと置き換える。イニシャルのファイルと common/ のファイルには書けない（パスコードは passcodeReset だけ）。

import * as store from './store.js';
import { COMMON } from './model.js';

const ALLOWED = /^\d{4}\/(year|classes|moves|lessons|seats|ttchanges|cal|hrtt|hrttchg|syllabus)$/;
const LABEL = { year: '時程・期間', classes: '組', moves: '在籍異動', lessons: '担当授業', seats: '座席配置', ttchanges: '時間割の変更', cal: '年間スケジュール', hrtt: '担任の組の時間割', hrttchg: '担任の組の時間割の変更', syllabus: 'シラバス' };
export const BY = 'アビー';

export async function apply(data, logId, fileName) {
  if (!data || data.format !== 1 || !Array.isArray(data.changes)) throw new Error('受け取り箱のファイルの形が違います');
  const lines = [];
  for (const ch of data.changes) {
    const f = String(ch.file || '');
    if (!ALLOWED.test(f)) { lines.push(`「${f}」は取り込めない場所なので飛ばしました`); continue; }
    const puts = (ch.put || []).filter((r) => r && typeof r === 'object' && typeof r.id === 'string' && r.id);
    await store.putMany(f, puts, BY);
    let removed = 0;
    for (const id of ch.delete || []) {
      if (store.get(f, id)) { await store.remove(f, id, BY); removed++; }
    }
    const kind = LABEL[f.split('/')[1]];
    if (puts.length || removed) lines.push(`${kind}: ${puts.length ? `${puts.length}件を入れました` : ''}${puts.length && removed ? '・' : ''}${removed ? `${removed}件を消しました` : ''}`);
  }
  if (data.passcodeReset) {
    await store.remove(COMMON.lock, 'pin', BY);
    lines.push('パスコードを消しました（次に開いたときに新しく決めます）');
  }
  const rec = { id: logId, file: fileName || logId, title: String(data.title || fileName || '受け取り箱'), note: String(data.note || ''), lines, at: Date.now() };
  await store.put(COMMON.inboxlog, rec, BY);
  return rec;
}

export async function logError(logId, fileName, message) {
  await store.put(COMMON.inboxlog, { id: logId, file: fileName, title: fileName, note: '', lines: [`取り込めませんでした: ${message}`], at: Date.now(), error: true }, BY);
}

// 受け取り箱のファイルを inbox-done/ に移せなかったとき、理由を記録に残す（アビーが原因を調べるため。同じ理由なら書き直さない）
export async function noteMove(logId, text) {
  const r = store.get(COMMON.inboxlog, logId);
  if (!r || r.moveErr === text) return;
  const { u, by, ...rest } = r;
  await store.put(COMMON.inboxlog, { ...rest, moveErr: String(text).slice(0, 200), moveAt: Date.now() }, BY);
}

export const log = () => store.list(COMMON.inboxlog).sort((a, b) => (b.at || 0) - (a.at || 0));
