// Service Worker：离线缓存应用壳（改了前端文件后请把 VERSION 加 1）
const VERSION = 'tilian-v3';
const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/css/app.css',
  './assets/js/app.js',
  './assets/js/util.js',
  './assets/js/db.js',
  './assets/js/parser.js',
  './assets/js/search.js',
  './assets/js/store.js',
  './assets/js/ui.js',
  './assets/js/card.js',
  './assets/js/importer.js',
  './assets/js/views/home.js',
  './assets/js/views/banks.js',
  './assets/js/views/bank.js',
  './assets/js/views/detail.js',
  './assets/js/views/search.js',
  './assets/js/views/wrong.js',
  './assets/js/views/notes.js',
  './assets/js/views/practice.js',
  './assets/js/views/exam.js',
  './assets/icons/icon.svg',
  './assets/icons/maskable.svg',
  './sample/sample-bank.html',
  './sample/template.html',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) => cache.addAll(CORE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // 页面导航：网络优先，失败回退缓存的 index.html
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((cache) => cache.put('./index.html', copy));
          return res;
        })
        .catch(() => caches.match('./index.html').then((hit) => hit || caches.match('./')))
    );
    return;
  }

  // 静态资源：缓存优先，未命中再走网络并写入缓存
  event.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(VERSION).then((cache) => cache.put(req, copy));
        }
        return res;
      });
    })
  );
});
