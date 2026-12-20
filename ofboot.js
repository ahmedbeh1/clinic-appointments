/* ofboot.js — فتح التطبيق والدخول من غير نت
   ١) بعد أول دخول بالنت بنحفظ على الجهاز بصمة PBKDF2 لكلمة السر — الرمز نفسه مايتخزنش أبدًا.
   ٢) لو النت مقطوع، شاشة الدخول بتتحقق من البصمة محليًا وتفتح جلسة ١٢ ساعة.
   ٣) سياسة الأمان زي ما هي: قفل بعد ٤٥ دقيقة سكون + جلسة ١٢ ساعة.
   ٤) علامة of_netkill للاختبار بس: بتقفل الشبكة على الجهاز ده عشان تجرب الأوفلاين. */
(function (global) {
  'use strict';
  var VKEY = 'eyada_offver_v1';      /* بصمات كلمات السر */
  var FLAG = 'eyada_offline_login';  /* ١ = الجلسة الحالية مفتوحة أوفلاين */
  var NET = 'eyada_net_state';       /* up / down — آخر نتيجة نداء شبكة */
  var ITER = 120000;

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function b64(buf) { var a = new Uint8Array(buf), s = ''; for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s); }
  function unb64(s) { var bin = atob(s), a = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a; }
  /* توكن محلي: الشكل بتاع JWT بس من غير توقيع. الغرض الوحيد إن كود التطبيق
     اللي بيقرا sub من التوكن (owner البيانات على الجهاز) يلاقي نفس الحساب. */
  function fakeToken(sub) {
    var seg = btoa(unescape(encodeURIComponent(JSON.stringify({ sub: sub || '', off: 1 }))))
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    while (seg.length % 4) seg += '=';
    return 'offline.' + seg + '.local';
  }

  function killed() { return lsGet('of_netkill') === '1'; }
  function netDown() {
    if (killed()) return true;
    try { if (global.navigator && global.navigator.onLine === false) return true; } catch (e) {}
    return lsGet(NET) === 'down';
  }

  function derive(pass, saltB64) {
    if (!global.crypto || !global.crypto.subtle) return Promise.reject(new Error('no-crypto'));
    var enc = new TextEncoder();
    return crypto.subtle.importKey('raw', enc.encode(String(pass)), 'PBKDF2', false, ['deriveBits'])
      .then(function (k) {
        return crypto.subtle.deriveBits({ name: 'PBKDF2', salt: unb64(saltB64), iterations: ITER, hash: 'SHA-256' }, k, 256);
      }).then(b64);
  }
  function recs() { try { return JSON.parse(lsGet(VKEY) || '{}') || {}; } catch (e) { return {}; } }
  function writeRecs(o) { lsSet(VKEY, JSON.stringify(o)); }
  function sessionRec() { try { return JSON.parse(lsGet('eyada_session_v1') || 'null'); } catch (e) { return null; } }

  function subFromToken() {
    try {
      var t = String(global.SUPA && SUPA.token ? SUPA.token() : '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      var sub = JSON.parse(atob(t)).sub || '';
      return /^[0-9a-f-]{36}$/i.test(sub) ? sub : '';
    } catch (e) { return ''; }
  }
  function currentUser() {
    var s = sessionRec();
    if (s && s.id) return String(s.id).toLowerCase();
    var e = '';
    try { e = localStorage.getItem('eyada_supa_email') || ''; } catch (x) {}
    return e ? String(e).split('@')[0].toLowerCase() : '';
  }
  function offlineActive() {
    var s = sessionRec();
    if (!s || !s.exp || s.exp < Date.now()) return false;
    return lsGet(FLAG) === '1' || !!s.off;
  }
  function offlineSub() {
    var r = recs()[currentUser()];
    return (r && r.sub) || '';
  }

  function saveVerifier(user, pass) {
    var u = String(user || '').trim().toLowerCase();
    if (!u || !pass) return Promise.resolve(false);
    var all = recs();
    var salt = b64(crypto.getRandomValues(new Uint8Array(16)));
    return derive(pass, salt).then(function (ver) {
      var sub = subFromToken();
      all[u] = {
        salt: salt, ver: ver,
        sub: sub || (all[u] && all[u].sub) || '',
        role: (all[u] && all[u].role) || '',
        name: (all[u] && all[u].name) || '',
        at: Date.now()
      };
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
  /* الدور والاسم بيتحدّثوا من الجلسة الحقيقية أول ما تتفتح — عشان الأوفلاين ما ينزلش صلاحية */
  function syncRecFromSession() {
    var s = sessionRec();
    if (!s || !s.id) return;
    var all = recs(), u = String(s.id).toLowerCase();
    if (!all[u]) return;
    if ((s.role && all[u].role !== s.role) || (s.name && all[u].name !== s.name)) {
      all[u].role = s.role || all[u].role;
      all[u].name = s.name || all[u].name;
      writeRecs(all);
    }
  }

  function watchNet() {
    if (global.__ofNetWatched) return;
    global.__ofNetWatched = true;
    var orig = global.fetch;
    if (typeof orig !== 'function') return;
    global.fetch = function () {
      if (killed()) return Promise.reject(new TypeError('Failed to fetch'));
      return orig.apply(this, arguments).then(function (r) { lsSet(NET, 'up'); return r; },
        function (e) { lsSet(NET, 'down'); throw e; });
    };
  }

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
      if (t) {
        /* توكن حقيقي لسه صالح = إحنا على النت، نخرج من وضع الأوفلاين */
        var exp = Number(lsGet('eyada_supa_exp') || 0);
        if (!exp || exp - Date.now() > 0) lsSet(FLAG, null);
        return t;
      }
      return offlineActive() ? fakeToken(offlineSub()) : '';
    };
    S.ensureToken = function () {
      if (origToken()) return origEnsure();
      if (offlineActive()) return Promise.resolve(fakeToken(offlineSub()));
      return origEnsure();
    };
    S.sessionExpired = function () {
      /* من غير نت مفيش «جلسة مرفوضة» — القفل بيتفتح بالرمز على الجهاز */
      if (netDown() || offlineActive()) return;
      return origExpired();
    };
    /* قراءة الطاقم وقت الأوفلاين من السجل المحلي — عشان الدور ما ينزلش لاستقبال */
    S.rest = function (path, opts) {
      var p = String(path || '');
      if (netDown() && p.indexOf('staff?') === 0) {
        var r = recs()[currentUser()];
        if (r && r.role) return Promise.resolve([{ role: r.role, name: r.name || '', doctor_name: r.name || '' }]);
      }
      return origRest.apply(S, arguments);
    };
    S.signIn = function (user, pass) {
      return origSignIn(user, pass).then(function (res) {
        lsSet(FLAG, null);
        return saveVerifier(user, pass).then(function () { return res; });
      }, function (e) {
        /* خطأ دخول من السيرفر («بيانات الدخول غلط») مش معناه إن النت مقطوع */
        var msg = String((e && e.message) || '');
        var looksNetwork = /failed to fetch|networkerror|network request failed|load failed|offline|fetch/i.test(msg);
        var network = netDown() || (!(e && e.status) && looksNetwork);
        if (!network) throw e;
        return checkVerifier(user, pass).then(function (rec) {
          if (!rec) {
            var known = !!recs()[String(user || '').trim().toLowerCase()];
            throw new Error(known
              ? 'الرمز السري غلط. جرّب تاني.'
              : 'مفيش نت — والجهاز ده مش محفوظ عليه رمز للحساب ده. لازم تدخل مرة والنت شغال.');
          }
          var u = String(user || '').trim().toLowerCase();
          lsSet(FLAG, '1');
          var sess = { id: u, name: rec.name || '', role: rec.role || 'reception', doctorName: '', exp: Date.now() + 12 * 3600 * 1000, off: true };
          lsSet('eyada_session_v1', JSON.stringify(sess));
          lsSet('eyada_role', sess.role);
          lsSet('eyada_supa_email', u + '@' + S.domain);
          return { email: u + '@' + S.domain, token: fakeToken(rec.sub || ''), offline: true };
        });
      });
    };
    return true;
  }

  function start() {
    watchNet();
    patch();
    syncRecFromSession();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();

  global.OFBOOT = {
    offlineActive: offlineActive,
    netDown: netDown,
    hasVerifier: function (u) { return !!recs()[String(u || '').trim().toLowerCase()]; },
    setNetkill: function (on) { lsSet('of_netkill', on ? '1' : '0'); },
    patch: patch
  };
})(window);
