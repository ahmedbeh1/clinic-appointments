/* ofboot.js — تشغيل التطبيق من غير نت:
   ١) دخول على الجهاز برمز الموظف (تحقق PBKDF2 محفوظ محليًا) لما النت مقطوع.
   ٢) جلسة محلية مقفولة المدة تفضل شغالة من غير توكن سيرفر.
   ٣) علامة اختبار بتقفل الشبكة خالص (بتتحط من الاختبار بس).
   ملاحظة: الرمز نفسه مايتخزنش أبدًا — بيتخزن بصمة مشتقة بس. */
(function (global) {
  'use strict';
  var VKEY = 'eyada_offver_v1';
  var FLAG_CACHE = 'of-flags';
  var ITER = 120000;

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function isOffline() { try { return navigator.onLine === false; } catch (e) { return false; } }
  function b64(buf) { var a = new Uint8Array(buf), s = ''; for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s); }
  function unb64(s) { var bin = atob(s), a = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a; }

  function derive(pass, saltB64) {
    var enc = new TextEncoder();
    return crypto.subtle.importKey('raw', enc.encode(String(pass)), 'PBKDF2', false, ['deriveBits'])
      .then(function (k) {
        return crypto.subtle.deriveBits({ name: 'PBKDF2', salt: unb64(saltB64), iterations: ITER, hash: 'SHA-256' }, k, 256);
      }).then(b64);
  }
  function recs() { try { return JSON.parse(lsGet(VKEY) || '{}') || {}; } catch (e) { return {}; } }
  function writeRecs(o) { lsSet(VKEY, JSON.stringify(o)); }
  function saveVerifier(user, pass) {
    var u = String(user || '').trim().toLowerCase();
    if (!u || !pass || !crypto.subtle) return Promise.resolve(false);
    var all = recs();
    var salt = b64(crypto.getRandomValues(new Uint8Array(16)));
    return derive(pass, salt).then(function (ver) {
      var sub = '';
      try {
        var t = String(global.SUPA && SUPA.token ? SUPA.token() : '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
        sub = JSON.parse(atob(t)).sub || '';
      } catch (e) {}
      all[u] = { salt: salt, ver: ver, sub: sub || (all[u] && all[u].sub) || '',
        role: (all[u] && all[u].role) || 'reception', name: (all[u] && all[u].name) || '', at: Date.now() };
      writeRecs(all);
      return true;
    }).catch(function () { return false; });
  }
  function checkVerifier(user, pass) {
    var u = String(user || '').trim().toLowerCase();
    var r = recs()[u];
    if (!r || !r.ver) return Promise.resolve(null);
    return derive(pass, r.salt).then(function (v) { return v === r.ver ? r : null; }).catch(function () { return null; });
  }
  function sessionRec() { try { return JSON.parse(lsGet('eyada_session_v1') || 'null'); } catch (e) { return null; } }
  /* الجلسة المحلية شغالة لو فيه جلسة صالحة + علامة إنها اتفتحت من غير نت.
     العلامة في مفتاح لوحده عشان auth.js بيكتب الجلسة من جديد بعد الدخول وبيمسح أي حقل زيادة. */
  function offlineActive() {
    var s = sessionRec();
    if (!s || !s.exp || s.exp < Date.now()) return false;
    return lsGet('eyada_offline_login') === '1' || !!s.off;
  }
  function currentUser() {
    var s = sessionRec();
    if (s && s.id) return String(s.id).toLowerCase();
    var e = '';
    try { e = localStorage.getItem('eyada_supa_email') || ''; } catch (x) {}
    return e ? String(e).split('@')[0].toLowerCase() : '';
  }

  /* ---------- علامة الاختبار: قفل الشبكة ---------- */
  function setNetkillCache(on) {
    try {
      if (!global.caches) return;
      var key = new URL('__netkill', location.href).href;
      caches.open(FLAG_CACHE).then(function (c) { return c.put(key, new Response(on ? '1' : '0')); }).catch(function () {});
    } catch (e) {}
  }
  function killNetwork() {
    try { Object.defineProperty(Navigator.prototype, 'onLine', { get: function () { return false; }, configurable: true }); } catch (e) {}
    try {
      global.fetch = function () { return Promise.reject(new TypeError('Failed to fetch')); };
    } catch (e) {}
    try {
      var open = XMLHttpRequest.prototype.open;
      XMLHttpRequest.prototype.open = function () { this.__dead = true; return open.apply(this, arguments); };
      var send = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.send = function () {
        var self = this;
        if (self.__dead) { setTimeout(function () { try { self.dispatchEvent(new Event('error')); } catch (e) {} }, 0); return; }
        return send.apply(self, arguments);
      };
    } catch (e) {}
    global.__OF_NETKILL = true;
  }

  /* ---------- لف SUPA ---------- */
  function patch() {
    var S = global.SUPA;
    if (!S || S.__ofboot) return false;
    S.__ofboot = true;
    var origToken = S.token.bind(S);
    var origEnsure = S.ensureToken.bind(S);
    var origRest = S.rest.bind(S);
    var origSignIn = S.signIn.bind(S);
    var origExpired = S.sessionExpired.bind(S);

    S.token = function () {
      var t = origToken();
      if (t) { if (lsGet('eyada_offline_login') === '1') lsSet('eyada_offline_login', null); return t; }
      return offlineActive() ? 'offline-local' : '';
    };
    S.ensureToken = function () {
      if (origToken()) return origEnsure();
      if (offlineActive()) return Promise.resolve('offline-local');
      return origEnsure();
    };
    S.sessionExpired = function () {
      /* من غير نت مفيش «جلسة مرفوضة» — القفل بيتفتح بالرمز على الجهاز */
      if (isOffline()) return;
      return origExpired();
    };
    /* قراءة الطاقم وقت الأوفلاين تيجي من السجل المحلي — عشان الدور ما ينزلش لاستقبال */
    S.rest = function (path, opts) {
      var p = String(path || '');
      if (isOffline() && p.indexOf('staff?') === 0) {
        var r = recs()[currentUser()];
        if (r) return Promise.resolve([{ role: r.role || 'reception', name: r.name || '', doctor_name: r.name || '' }]);
      }
      return origRest.apply(null, arguments);
    };
    S.signIn = function (user, pass) {
      return origSignIn(user, pass).then(function (res) {
        lsSet('eyada_offline_login', null);
        return saveVerifier(user, pass).then(function () { return res; });
      }, function (e) {
        /* خطأ دخول من السيرفر (زي «بيانات الدخول غلط») مش معناه إن النت مقطوع */
        var msg = String((e && e.message) || '');
        var looksNetwork = /failed to fetch|networkerror|network request failed|load failed|offline|fetch/i.test(msg);
        var network = isOffline() || (!(e && e.status) && looksNetwork);
        if (!network) throw e;
        return checkVerifier(user, pass).then(function (rec) {
          if (!rec) throw new Error('مفيش نت — والجهاز ده مش محفوظ عليه رمز للحساب ده. لازم تدخل مرة والنت شغال.');
          lsSet('eyada_offline_login', '1');
          var u = String(user || '').trim().toLowerCase();
          var sess = { id: u, name: rec.name || '', role: rec.role || 'reception', doctorName: '', exp: Date.now() + 12 * 3600 * 1000, off: true };
          lsSet('eyada_session_v1', JSON.stringify(sess));
          lsSet('eyada_role', sess.role);
          return { email: u + '@' + S.domain, token: 'offline-local', offline: true };
        });
      });
    };
    return true;
  }

  function syncRecFromSession() {
    var s = sessionRec();
    if (!s || !s.id) return;
    var all = recs(), u = String(s.id).toLowerCase();
    if (!all[u]) return;
    if (all[u].role !== s.role || (s.name && all[u].name !== s.name)) {
      all[u].role = s.role || all[u].role;
      all[u].name = s.name || all[u].name;
      writeRecs(all);
    }
  }

  function start() {
    var kill = lsGet('of_netkill') === '1';
    setNetkillCache(kill);
    if (kill) killNetwork();
    patch();
    syncRecFromSession();
    try {
      if (global.navigator.serviceWorker && navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({ type: 'netkill', on: kill });
      }
    } catch (e) {}
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();

  global.OFBOOT = {
    offlineActive: offlineActive,
    hasVerifier: function (u) { return !!recs()[String(u || '').trim().toLowerCase()]; },
    setNetkill: function (on) { lsSet('of_netkill', on ? '1' : '0'); setNetkillCache(!!on); },
    isOffline: isOffline,
    patch: patch
  };
})(window);
