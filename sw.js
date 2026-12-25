// sw.js — 電波がなくても開けるようにする仕組み（サービスワーカー）
// このアプリのファイルは「まずネットから最新を取り、取れなければ端末の控えを使う」。
// Microsoft のサインインや OneDrive との通信には関わらない（同じサイトのファイルだけを扱う）。

const CACHE = 'g7-app-28';
const CORE = [
  './', 'index.html', 'redirect.html', 'manifest.webmanifest', 'css/app.css',
  'js/main.js', 'js/util.js', 'js/db.js', 'js/store.js', 'js/model.js', 'js/ui.js', 'js/update.js', 'js/drag.js', 'js/lock.js',
  'js/auth.js', 'js/sync.js', 'js/inbox.js', 'js/demo.js', 'js/calendar.js', 'js/attendance.js', 'js/lessonrec.js', 'js/timetable.js', 'js/syllabus.js', 'js/quiz.js', 'js/plans.js', 'js/away.js', 'js/meetings.js', 'js/renumber.js',
  'js/views/roster.js', 'js/views/seats.js', 'js/views/settings.js', 'js/views/homeroom.js', 'js/views/lesson.js', 'js/views/quiz.js', 'js/views/grid.js', 'js/views/year.js', 'js/views/week.js', 'js/views/away.js', 'js/views/meetings.js',
  'vendor/msal-browser.min.js', 'vendor/msal-redirect-bridge.min.js',
  'icon-192.png', 'icon-512.png', 'apple-touch-icon.png',
];

self.addEventListener('install', (ev) => {
  ev.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE.map((u) => new Request(u, { cache: 'no-cache' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('g7-app-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || !url.pathname.startsWith(new URL('./', self.registration.scope).pathname)) return;
  if (url.pathname.endsWith('/version.json')) return;   // 新しい版があるかは、いつもネットで確かめる（控えを使わない）
  ev.respondWith(networkFirst(req, url));
});

async function networkFirst(req, url) {
  const cache = await caches.open(CACHE);
  const key = url.origin + url.pathname;              // ?v=… や ?demo を付けても同じ控えを使う
  const net = fetch(url.href, { cache: 'no-cache', credentials: 'same-origin' }).then(async (res) => {
    if (!res.ok) return res;
    // 転送された応答はそのままだと画面の読み込みに使えないことがあるので作り直す
    const clean = res.redirected ? new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: res.headers }) : res;
    cache.put(key, clean.clone());
    return clean;
  });
  // 学校の回線が遅いときは、3秒待って控えを出す（裏で最新を取って次回に使う）
  const timeout = new Promise((r) => setTimeout(r, 3000, null));
  try {
    const first = await Promise.race([net.catch(() => null), timeout]);
    if (first) return first;
  } catch { /* 下で控えを探す */ }
  const hit = (await cache.match(key)) || (req.mode === 'navigate' ? await cache.match(new URL('index.html', self.registration.scope).href) : null);
  if (hit) return hit;
  return net;
}
