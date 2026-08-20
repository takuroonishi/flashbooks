/* FlashBooks Service Worker
   - アプリ本体（app shell）を事前キャッシュ → オフライン起動
   - 外部アセットに依存せず完全自己完結（オフライン）
   - IndexedDB のデータには一切触れない（更新でデータは消えない）           */
const VERSION = 'fb-v10';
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

  // ナビゲーション：オンライン時は no-store で最新HTMLを優先（HTTPキャッシュの古い index.html を再利用しない）。
  // 取得できたらシェルの index.html も更新。失敗（オフライン）時のみキャッシュへフォールバック。
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req, { cache: 'no-store' }).then((res) => {
        const copy = res.clone();
        caches.open(SHELL).then((c) => { c.put('./index.html', copy.clone()); c.put('./', copy); }).catch(() => {});
        return res;
      }).catch(() => caches.match('./index.html').then((r) => r || caches.match('./')))
    );
    return;
  }

  // demo-data.json：ネット優先 + no-store（更新した新JSONが長期間キャッシュされないように）。
  // オフライン時のみキャッシュ済みコピーへフォールバック。
  if (sameOrigin && url.pathname.endsWith('/demo-data.json')) {
    e.respondWith(
      fetch(new Request(url.pathname, { cache: 'no-store' })).then((res) => {
        const copy = res.clone();
        caches.open(RUNTIME).then((c) => c.put('./demo-data.json', copy)).catch(() => {});
        return res;
      }).catch(() => caches.match('./demo-data.json'))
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
    // 外部資産：取得できたらランタイムキャッシュ（現状この経路は基本使われない＝完全オフライン）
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
