/* sw.js — نسخة /test/: كل ملفات التطبيق والخطوط تتخزن على الجهاز، والتطبيق يفتح من غير نت.
   الملفات بتيجي من الكاش الأول، والتحديث في الخلفية. لما علامة الاختبار تتحط، الشبكة تتقفل خالص. */
var VERSION = 'stars-offline-v1';
var FLAG_CACHE = 'of-flags';

function abs(p) { return new URL(p, self.location.href).href; }
function flagUrl() { return abs('__netkill'); }

self.addEventListener('install', function (ev) {
  ev.waitUntil((async function () {
    var c = await caches.open(VERSION);
    var urls = [abs('./index.html'), abs('./'), abs('../icon.svg'), abs('../icon-maskable.svg'), abs('../apple-touch-icon.png'), abs('../manifest.webmanifest')];
    var fontCss = [];
    try {
      var res = await fetch(abs('./index.html'), { cache: 'reload' });
      var html = await res.text();
      var re = /(?:src|href)\s*=\s*"([^"]+)"/g, m;
      while ((m = re.exec(html))) {
        var u = m[1];
        if (/^data:|^#|^mailto:|^tel:/.test(u)) continue;
        if (/^https?:/.test(u)) { fontCss.push(u); continue; }
        urls.push(abs(u));
      }
      await c.put(abs('./index.html'), new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
    } catch (e) {}
    await Promise.all(Array.from(new Set(urls)).map(function (u) {
      return c.add(new Request(u, { cache: 'reload' })).catch(function () {});
    }));
    /* الخطوط: نقرا CSS بتاع جوجل وبنخزن ملفات الخط نفسها — عشان الشكل يفضل زي ما هو بدون نت */
    await Promise.all(fontCss.map(async function (cssUrl) {
      try {
        var r = await fetch(cssUrl, { mode: 'cors', cache: 'reload' });
        if (!r.ok) return;
        var css = await r.text();
        await c.put(cssUrl, new Response(css, { headers: { 'Content-Type': 'text/css; charset=utf-8' } }));
        var re2 = /url\((https:\/\/[^)]+)\)/g, m2;
        while ((m2 = re2.exec(css))) {
          await c.add(new Request(m2[1], { cache: 'reload' })).catch(function () {});
        }
      } catch (e) {}
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', function (ev) {
  ev.waitUntil((async function () {
    var keys = await caches.keys();
    await Promise.all(keys.map(function (k) { if (k !== VERSION && k !== FLAG_CACHE) return caches.delete(k); }));
    await self.clients.claim();
  })());
});

var killState = { v: null, at: 0 };
async function netkill() {
  if (killState.v !== null && Date.now() - killState.at < 1500) return killState.v;
  var v = false;
  try {
    var c = await caches.open(FLAG_CACHE);
    var r = await c.match(flagUrl());
    if (r) v = (await r.text()) === '1';
  } catch (e) {}
  killState = { v: v, at: Date.now() };
  return v;
}

async function refresh(req, cacheKey) {
  try {
    var r = await fetch(req, { cache: 'no-cache' });
    if (r && r.ok) {
      var c = await caches.open(VERSION);
      await c.put(cacheKey || req, r.clone());
    }
    return r;
  } catch (e) { return null; }
}

async function handle(req) {
  var url = new URL(req.url);
  var kill = await netkill();
  var sameOrigin = url.origin === self.location.origin;

  if (req.mode === 'navigate') {
    var idx = await caches.match(abs('./index.html'), { ignoreSearch: true });
    if (idx) {
      if (!kill) refresh(abs('./index.html')).catch(function () {});
      return idx;
    }
    try { return await fetch(req); } catch (e) { return new Response('offline', { status: 503, headers: { 'Content-Type': 'text/plain' } }); }
  }

  var hit = await caches.match(req, { ignoreSearch: true });
  if (hit) {
    if (!kill && (sameOrigin || /fonts\.(googleapis|gstatic)\.com/.test(url.host))) {
      refresh(req, sameOrigin ? req : url.href).catch(function () {});
    }
    return hit;
  }
  if (kill) return new Response('', { status: 504, statusText: 'offline' });
  try { return await fetch(req); } catch (e) { return new Response('', { status: 504, statusText: 'offline' }); }
}

self.addEventListener('fetch', function (ev) {
  if (ev.request.method !== 'GET') return;
  ev.respondWith(handle(ev.request));
});

self.addEventListener('message', function (ev) {
  if (ev.data && ev.data.type === 'netkill') killState = { v: !!ev.data.on, at: Date.now() };
});
