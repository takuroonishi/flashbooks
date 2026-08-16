/* FlashBooks Service Worker
   - アプリ本体（app shell）を事前キャッシュ → オフライン起動
   - Tesseract等の外部アセットは初回取得後にランタイムキャッシュ
   - IndexedDB のデータには一切触れない（更新でデータは消えない）           */
const VERSION = 'fb-v1';
const SHELL = VERSION + '-shell';
const RUNTIME = VERSION + '-runtime';

// 同一オリジンの最小シェル。パスは index.html からの相対。
const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-180.png',
  './icons/favicon-64.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(SHELL).then((c) => c.addAll(SHELL_ASSETS)).catch(() => {}).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== SHELL && k !== RUNTIME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.req || e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;

  // ナビゲーション：ネット優先、失敗時は index.html にフォールバック（オフライン起動）
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).catch(() => caches.match('./index.html').then((r) => r || caches.match('./')))
    );
    return;
  }

  if (sameOrigin) {
    // 自オリジン資産：キャッシュ優先、無ければ取得してキャッシュ
    e.respondWith(
      caches.match(req).then((hit) =>
        hit || fetch(req).then((res) => {
          const copy = res.clone();
          caches.open(SHELL).then((c) => c.put(req, copy)).catch(() => {});
          return res;
        }).catch(() => hit)
      )
    );
  } else {
    // 外部資産（Tesseract CDN・言語データ等）：取得できたらランタイムキャッシュ、次回以降オフライン可
    e.respondWith(
      caches.match(req).then((hit) =>
        hit || fetch(req).then((res) => {
          const copy = res.clone();
          caches.open(RUNTIME).then((c) => c.put(req, copy)).catch(() => {});
          return res;
        }).catch(() => hit)
      )
    );
  }
});
