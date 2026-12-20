/* sw.js — التطبيق يفتح من غير نت: كل الملفات بتتخزن بعد أول زيارة */
var VERSION = 'stars-v123';
var SHELL = [
  './',
  './index.html',
  './styles.css',
  './d1.css', './d2.css', './d3.css', './d4.css', './d5.css', './d6.css',
  './d8.css', './d9.css', './d10.css', './d11.css', './d12.css', './d13.css', './d14.css', './theme.css', './patient.css', './installments.css',
  './plan-math.js', './installments-feature.js', './feat-calendar.js', './feat-reports.js',
  './supa-config.js', './supa.js', './storage.js', './offline.js', './offline-queue.js', './core.js', './app.js', './views.js',
  './feat-book.js', './feat-settings.js',
  './feat-msg.js', './feat-followup.js', './feat-review.js', './feat-reply.js', './feat-clinical.js', './feat-money.js', './feat-cash.js', './feat-reminders.js', './feat-chart.js', './rx-pdf.js', './rx-library.js', './feat-rx.js', './wa-fix.js',
  './auth.js', './ofboot.js',
  './manifest.webmanifest',
  './icon.svg', './icon-maskable.svg', './mark-white.svg'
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

  /* ملفات القشرة: من الكاش الأول (أسرع وبتشتغل من غير نت)، والشبكة لو مش موجودة */
  /* ملفات الكود (js/css) بتيجي من الشبكة الأول عشان ?v يتحترم ومايتخلطش كود قديم مع HTML جديد،
     والكاش بيبقى احتياطي لو النت قطع. باقي الملفات (صور وأيقونات) من الكاش فورًا وبتتحدّث في الخلفية */
  if (/\.(js|css)$/.test(url.pathname)) {
    ev.respondWith(
      fetch(req).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(VERSION).then(function (c) { c.put(req, copy); }).catch(function () {});
        }
        return res;
      }).catch(function () {
        return caches.match(req, { ignoreSearch: true }).then(function (hit) {
          return hit || caches.match(req);
        });
      })
    );
    return;
  }

  /* من الكاش فورًا، وبنحدّث النسخة في الخلفية (stale-while-revalidate)
     عشان أي نشر جديد يوصل من غير ما نستنى تغيير رقم النسخة */
  ev.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (hit) {
      var net = fetch(req).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(VERSION).then(function (c) { c.put(req, copy); }).catch(function () {});
        }
        return res;
      });
      if (hit) { net.catch(function () {}); return hit; }
      return net;
    })
  );
});
