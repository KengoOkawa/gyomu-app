// db.js — 端末の中の保存（IndexedDB）
// rec: すべての記録（キー＝「ファイル|id」）。meta: 同期の控え（OneDriveの版の印など）

let dbp = null;

export function openDB(name) {
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      const rec = db.createObjectStore('rec', { keyPath: 'k' });
      rec.createIndex('f', 'f');
      db.createObjectStore('meta');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('端末の保存場所が別のタブで使われています。ほかのタブを閉じてください'));
  });
  return dbp;
}

const done = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

function write(store, fn) {
  return dbp.then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(store, 'readwrite');
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('保存が中断されました'));
    fn(t.objectStore(store));
  }));
}

export const idb = {
  allRecords: () => dbp.then((db) => done(db.transaction('rec').objectStore('rec').getAll())),
  putRecords: (recs) => write('rec', (s) => { for (const r of recs) s.put(r); }),
  clearRecords: () => write('rec', (s) => { s.clear(); }),
  getMeta: (key) => dbp.then((db) => done(db.transaction('meta').objectStore('meta').get(key))),
  setMeta: (key, val) => write('meta', (s) => { s.put(val, key); }),
  clearMeta: () => write('meta', (s) => { s.clear(); }),
};
