/* sw.js — التطبيق يفتح من غير نت: كل الملفات بتتخزن بعد أول زيارة */
var VERSION = 'stars-v1';
var SHELL = [
  './',
  './index.html',
  './styles.css',
  './d1.css', './d2.css', './d3.css', './d4.css', './d5.css', './d6.css', './d8.css',
  './storage.js', './core.js', './app.js', './views.js',
  './feat-book.js', './feat-settings.js', './auth.js',
  './manifest.webmanifest',
  './icon-192.png', './icon-512.png', './icon-maskable-512.png'
];

self.addEventListener('install', function (ev) {
  ev.waitUntil(
    caches.open(VERSION).then(function (c) {
      return Promise.all(SHELL.map(function (u) {
        return c.add(new Request(u, { cache: 'reload' })).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (ev) {
  ev.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) { if (k !== VERSION) return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function strip(url) {
  try { var u = new URL(url); return u.origin + u.pathname; } catch (e) { return url; }
}

self.addEventListener('fetch', function (ev) {
  var req = ev.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // الخطوط من جوجل تروح للشبكة زي ما هي

  // الصفحة نفسها: الشبكة الأول وبعدين الكاش
  if (req.mode === 'navigate') {
    ev.respondWith(
      fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(VERSION).then(function (c) { c.put('./index.html', copy); });
        return res;
      }).catch(function () {
        return caches.match('./index.html', { ignoreSearch: true }).then(function (r) {
          return r || caches.match('./', { ignoreSearch: true });
        });
      })
    );
    return;
  }

  // باقي الملفات: الشبكة الأول (عشان التحديثات توصل)، ولو مفيش نت نرجع من الكاش
  ev.respondWith(
    fetch(req).then(function (res) {
      var copy = res.clone();
      caches.open(VERSION).then(function (c) { c.put(req, copy); }).catch(function () {});
      return res;
    }).catch(function () {
      return caches.match(req, { ignoreSearch: true }).then(function (r) {
        return r || caches.match(strip(req.url), { ignoreSearch: true });
      });
    })
  );
});
