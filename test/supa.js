/* =========================================================================
   supa.js — طبقة السيرفر (Supabase): تسجيل دخول الموظفين + قراءة/كتابة البيانات
   المفتاح المستخدم هو publishable (بيتوزع في الصفحة عادي)، والحماية على RLS:
   مفيش قراءة ولا كتابة غير لمستخدم مسجّل دخول.
   ========================================================================= */
(function (global) {
  'use strict';

  var CFG = global.EYADA_SUPA || {};
  var TOKEN_KEY = 'eyada_supa_token';
  var REFRESH_KEY = 'eyada_supa_refresh';
  var EXP_KEY = 'eyada_supa_exp';
  var CACHE_PREFIX = 'eyada_cache_';
  var RF_LOCK = 'eyada_rf_lock';

  function get(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function set(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) {} }

  function httpErr(msg, status) { var e = new Error(msg); e.status = status; return e; }

  /* كاش القراءة: بيتفضى مع الخروج، ومفتاحه بيوصف الطلب بالظبط */
  /* الأرقام والتنبيهات الطبية مش بتتخزن على الجهاز — الكاش للقراءة السريعة مش لبيانات حساسة */
  function stripSensitive(key, val) {
    if (!val) return val;
    if (key.indexOf('patients') === 0 && Array.isArray(val)) {
      return val.map(function (p) {
        var c = Object.assign({}, p);
        delete c.medical_alert; delete c.medicalAlert;
        if (c.phone) c.phone = '•••••';
        if (c.phoneKey) c.phoneKey = '';
        return c;
      });
    }
    return val;
  }
  /* المواعيد والإعدادات والأطباء ماتتخزنش على الجهاز خالص — كاش في الذاكرة بس،
     والمرضى بتتخزن من غير أرقام ولا تنبيهات طبية */
  var MEM_CACHE = {};
  function cachePut(key, val) {
    if (key.indexOf('patients') !== 0) { MEM_CACHE[key] = { at: Date.now(), val: val }; return; }
    try { localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ at: Date.now(), val: stripSensitive(key, val) })); } catch (e) {}
  }
  function cacheGet(key) {
    if (key.indexOf('patients') !== 0) {
      var m = MEM_CACHE[key];
      return m ? m.val : null;
    }
    try {
      var raw = localStorage.getItem(CACHE_PREFIX + key);
      if (!raw) return null;
      var o = JSON.parse(raw);
      return o ? o.val : null;
    } catch (e) { return null; }
  }
  function invalidate(prefix) {
    Object.keys(MEM_CACHE).forEach(function (k) { if (k.indexOf(prefix) === 0) delete MEM_CACHE[k]; });
  }
  function clearCache() {
    MEM_CACHE = {};
    try {
      Object.keys(localStorage).forEach(function (k) {
        if (k.indexOf(CACHE_PREFIX) === 0) localStorage.removeItem(k);
      });
    } catch (e) {}
  }

  var SUPA = {
    enabled: !!CFG.enabled && !!CFG.url && !!CFG.key,
    url: String(CFG.url || '').replace(/\/+$/, ''),
    key: String(CFG.key || ''),
    domain: CFG.emailDomain || 'starsdental.app',

    token: function () { return get(TOKEN_KEY); },
    email: function () { return get('eyada_supa_email'); },

    setTokens: function (j) {
      set(TOKEN_KEY, j.access_token);
      /* ممنوع نمسح refresh_token لو الرد مش فيه واحد — مسحه بيقتل الجلسة كلها */
      set(REFRESH_KEY, j.refresh_token || get(REFRESH_KEY) || '');
      var ttl = Number(j.expires_in) || 3600;
      set(EXP_KEY, String(Date.now() + Math.max(30, ttl - 120) * 1000));
    },

    signOut: function () {
      set(TOKEN_KEY, ''); set(REFRESH_KEY, ''); set(EXP_KEY, ''); set('eyada_supa_email', '');
      clearCache();
    },

    /* التوكن بيخلص بعد ساعة — بنجدده بالـ refresh_token قبل ما يخلص */
    refreshNow: function () {
      if (SUPA._refreshing) return SUPA._refreshing;
      /* قفل بين التابات: لو تاب تاني بيجدد دلوقت، نستنى التوكن الجديد بدل ما نحرق الـrefresh_token */
      var before = SUPA.token();
      var held = Number(get(RF_LOCK) || 0);
      if (held && (Date.now() - held) < 15000) {
        return new Promise(function (resolve) {
          var n = 0;
          var iv = setInterval(function () {
            n++;
            var t = SUPA.token();
            if (t && t !== before) { clearInterval(iv); resolve(t); return; }
            if (n > 40) { clearInterval(iv); set(RF_LOCK, '0'); resolve(SUPA.refreshNow()); }
          }, 400);
        });
      }
      set(RF_LOCK, String(Date.now()));
      var r = get(REFRESH_KEY);
      /* مفيش refresh_token = الجلسة ميتة: نرجع لشاشة الدخول، مش لشاشة خطأ */
      if (!r) { set(RF_LOCK, '0'); SUPA.sessionExpired(); return Promise.reject(httpErr('no_refresh', 401)); }
      SUPA._refreshing = fetch(SUPA.url + '/auth/v1/token?grant_type=refresh_token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: SUPA.key },
        body: JSON.stringify({ refresh_token: r })
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (j) {
          if (res.ok && j && j.access_token) {
            SUPA.setTokens(j);
            if (j.user && j.user.email) set('eyada_supa_email', j.user.email);
            return j.access_token;
          }
          /* 400/401/403 = السيرفر رفض الـrefresh token نفسه.
             أي رد تاني (5xx، رد مش مفهوم) مش معناه إن الجلسة خلصت */
          var st = Number(res.status) || 0;
          throw httpErr('refresh_failed', (st === 400 || st === 401 || st === 403) ? st : 0);
        });
      }).then(function (t) { SUPA._refreshing = null; SUPA._rfail = 0; set(RF_LOCK, '0'); return t; }, function (e) {
        SUPA._refreshing = null;
        set(RF_LOCK, '0');
        SUPA._rfail = (SUPA._rfail || 0) + 1;
        /* الجلسة تنتهي بس لما السيرفر يرفض صريح. فشل شبكة = نكمل من الكاش ونحاول تاني */
        if (e && (e.status === 400 || e.status === 401 || e.status === 403)) SUPA.sessionExpired();
        throw e;
      });
      return SUPA._refreshing;
    },

    invalidate: invalidate,
    ensureToken: function () {
      var t = get(TOKEN_KEY);
      if (!t) return Promise.reject(httpErr('no_session', 401));
      var exp = Number(get(EXP_KEY) || 0);
      if (!exp || exp - Date.now() > 60000) return Promise.resolve(t);
      return SUPA.refreshNow();
    },

    /* الجلسة خلصت فعلاً: بنطرد لشاشة الدخول، وده مش «مفيش نت» */
    sessionExpired: function () {
      SUPA.signOut();
      /* كل كاش التطبيق بيتشال مع الجلسة — زي الخروج بالظبط */
      try {
        for (var i = localStorage.length - 1; i >= 0; i--) {
          var k = localStorage.key(i);
          if (k && k.indexOf('eyada_cache_') === 0) localStorage.removeItem(k);
        }
      } catch (e) {}
      /* جلسة التطبيق نفسها بتتشال كمان — وإلا الصفحة تفتح تاني على نفس الجلسة الميتة */
      try { localStorage.removeItem('eyada_session_v1'); localStorage.removeItem('eyada_role'); } catch (e) {}
      try { sessionStorage.setItem('eyada_signed_out', '1'); } catch (e) {}
      if (!SUPA._leaving) { SUPA._leaving = true; location.reload(); }
    },

    /* دخول: اسم المستخدم + كلمة السر → توكن من Supabase Auth */
    signIn: function (username, password) {
      var email = String(username || '').trim().toLowerCase();
      if (email.indexOf('@') < 0) email = email + '@' + SUPA.domain;
      return fetch(SUPA.url + '/auth/v1/token?grant_type=password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: SUPA.key },
        body: JSON.stringify({ email: email, password: password })
      }).then(function (r) {
        return r.json().then(function (j) {
          if (!r.ok) {
            var msg = (j && (j.error_description || j.msg || j.error)) || '';
            throw new Error(/invalid/i.test(msg) ? 'بيانات الدخول غلط' : (msg || 'مش عارف أدخل'));
          }
          SUPA.setTokens(j);
          set('eyada_supa_email', email);
          return { email: email, token: j.access_token };
        });
      });
    },

    /* تغيير كلمة السر للحساب الحالي */
    changePassword: function (newPass) {
      return SUPA.ensureToken().then(function () {
      return fetch(SUPA.url + '/auth/v1/user', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          apikey: SUPA.key,
          Authorization: 'Bearer ' + SUPA.token()
        },
        body: JSON.stringify({ password: newPass })
      }).then(function (r) {
        return r.text().then(function (t) {
          var j = null;
          try { j = t ? JSON.parse(t) : null; } catch (e) { j = null; }
          if (!r.ok) {
            var m = (j && (j.msg || j.message || j.error_description)) || '';
            if (/should be different/i.test(m)) throw new Error('كلمة السر الجديدة لازم تكون مختلفة عن القديمة');
            if (/weak|password/i.test(m) && r.status === 422) throw new Error('كلمة السر ضعيفة — جرّب واحدة أقوى');
            throw new Error(m || 'مش عارف أغير كلمة السر');
          }
          return true;
        });
      });
      });
    },

    /* ======================= ملفات (Supabase Storage) =======================
       البكت خاص (private): مفيش لينك عام. الرفع والتنزيل بالتوكن، والقراءة
       متاحة للمدير والدكتور بس — نفس صلاحية الملاحظات السريرية. */
    uploadObject: function (bucket, path, blob, contentType) {
      return SUPA.ensureToken().then(function (tok) {
        return fetch(SUPA.url + '/storage/v1/object/' + bucket + '/' + path, {
          method: 'POST',
          headers: {
            apikey: SUPA.key,
            Authorization: 'Bearer ' + tok,
            'Content-Type': contentType || 'application/octet-stream',
            'x-upsert': 'true'
          },
          body: blob
        }).then(function (r) {
          if (r.ok) return true;
          return r.text().then(function (t) {
            var m = 'HTTP ' + r.status;
            try { var j = JSON.parse(t); m = j.message || j.error || m; } catch (e) {}
            throw httpErr(m, r.status);
          });
        });
      });
    },

    deleteObject: function (bucket, path) {
      return SUPA.ensureToken().then(function (tok) {
        return fetch(SUPA.url + '/storage/v1/object/' + bucket + '/' + path, {
          method: 'DELETE',
          headers: { apikey: SUPA.key, Authorization: 'Bearer ' + tok }
        }).then(function (r) {
          if (r.ok || r.status === 404) return true;
          return r.text().then(function (t) { throw httpErr('HTTP ' + r.status, r.status); });
        });
      });
    },

    /* الصورة بترجع كـ blob URL على الجهاز — مفيش لينك بيتخزن ولا بيتشارك */
    objectUrl: function (bucket, path) {
      return SUPA.ensureToken().then(function (tok) {
        return fetch(SUPA.url + '/storage/v1/object/' + bucket + '/' + path, {
          headers: { apikey: SUPA.key, Authorization: 'Bearer ' + tok }
        }).then(function (r) {
          if (!r.ok) throw httpErr('HTTP ' + r.status, r.status);
          return r.blob();
        });
      }).then(function (blob) {
        return URL.createObjectURL(blob);
      });
    },

    /* REST على PostgREST — بيجدد التوكن لو 401 وبيحاول تاني مرة واحدة */
    rest: function (path, opts) {
      opts = opts || {};
      function attempt(token) {
        var headers = {
          apikey: SUPA.key,
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json'
        };
        if (opts.headers) Object.assign(headers, opts.headers);
        if (opts.prefer) headers.Prefer = opts.prefer;
        return fetch(SUPA.url + '/rest/v1/' + path, {
          method: opts.method || 'GET',
          headers: headers,
          body: opts.body ? JSON.stringify(opts.body) : undefined
        }).then(function (r) {
          if (r.status === 204) return null;
          return r.text().then(function (t) {
            var data = null;
            try { data = t ? JSON.parse(t) : null; } catch (e) { data = t; }
            if (!r.ok) {
              var m = (data && (data.message || data.hint)) || ('HTTP ' + r.status);
              throw httpErr(m, r.status);
            }
            return data;
          });
        });
      }
      return SUPA.ensureToken().then(function (tok) {
        return attempt(tok).catch(function (e) {
          if (e && e.status === 401) {
            /* ممكن تاب تاني جدّد التوكن قبلنا — بنجرّب التوكن المحفوظ دلوقتي قبل ما نجدّد */
            var cur = get(TOKEN_KEY);
            var retrySame = (cur && cur !== tok)
              ? attempt(cur).then(function (v) { return { v: v }; }, function () { return null; })
              : Promise.resolve(null);
            return retrySame.then(function (hit) {
              if (hit) return hit.v;
              return SUPA.refreshNow().then(function (tok2) { return attempt(tok2); })
                .catch(function (re) {
                  /* بنطرد بس لو السيرفر قال إن الجلسة خلصت — مش لو النت قطع */
   supa.js — طبقة السيرفر (Supabase): تسجيل دخول الموظفين + قراءة/كتابة البيانات
   المفتاح المستخدم هو publishable (بيتوزع في الصفحة عادي)، والحماية على RLS:
   مفيش قراءة ولا كتابة غير لمستخدم مسجّل دخول.
   ========================================================================= */
(function (global) {
  'use strict';

  var CFG = global.EYADA_SUPA || {};
  var TOKEN_KEY = 'eyada_supa_token';
  var REFRESH_KEY = 'eyada_supa_refresh';
  var EXP_KEY = 'eyada_supa_exp';
  var CACHE_PREFIX = 'eyada_cache_';
  var RF_LOCK = 'eyada_rf_lock';

  function get(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function set(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) {} }

  function httpErr(msg, status) { var e = new Error(msg); e.status = status; return e; }

  /* كاش القراءة: بيتفضى مع الخروج، ومفتاحه بيوصف الطلب بالظبط */
  /* الأرقام والتنبيهات الطبية مش بتتخزن على الجهاز — الكاش للقراءة السريعة مش لبيانات حساسة */
  function stripSensitive(key, val) {
    if (!val) return val;
    if (key.indexOf('patients') === 0 && Array.isArray(val)) {
      return val.map(function (p) {
        var c = Object.assign({}, p);
        delete c.medical_alert; delete c.medicalAlert;
        if (c.phone) c.phone = '•••••';
        if (c.phoneKey) c.phoneKey = '';
        return c;
      });
    }
    return val;
  }
  /* المواعيد والإعدادات والأطباء ماتتخزنش على الجهاز خالص — كاش في الذاكرة بس،
     والمرضى بتتخزن من غير أرقام ولا تنبيهات طبية */
  var MEM_CACHE = {};
  function cachePut(key, val) {
    if (key.indexOf('patients') !== 0) { MEM_CACHE[key] = { at: Date.now(), val: val }; return; }
    try { localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ at: Date.now(), val: stripSensitive(key, val) })); } catch (e) {}
  }
  function cacheGet(key) {
    if (key.indexOf('patients') !== 0) {
      var m = MEM_CACHE[key];
      return m ? m.val : null;
    }
    try {
      var raw = localStorage.getItem(CACHE_PREFIX + key);
      if (!raw) return null;
      var o = JSON.parse(raw);
      return o ? o.val : null;
    } catch (e) { return null; }
  }
  function invalidate(prefix) {
    Object.keys(MEM_CACHE).forEach(function (k) { if (k.indexOf(prefix) === 0) delete MEM_CACHE[k]; });
  }
  function clearCache() {
    MEM_CACHE = {};
    try {
      Object.keys(localStorage).forEach(function (k) {
        if (k.indexOf(CACHE_PREFIX) === 0) localStorage.removeItem(k);
      });
    } catch (e) {}
  }

  var SUPA = {
    enabled: !!CFG.enabled && !!CFG.url && !!CFG.key,
    url: String(CFG.url || '').replace(/\/+$/, ''),
    key: String(CFG.key || ''),
    domain: CFG.emailDomain || 'starsdental.app',

    token: function () { return get(TOKEN_KEY); },
    email: function () { return get('eyada_supa_email'); },

    setTokens: function (j) {
      set(TOKEN_KEY, j.access_token);
      /* ممنوع نمسح refresh_token لو الرد مش فيه واحد — مسحه بيقتل الجلسة كلها */
      set(REFRESH_KEY, j.refresh_token || get(REFRESH_KEY) || '');
      var ttl = Number(j.expires_in) || 3600;
      set(EXP_KEY, String(Date.now() + Math.max(30, ttl - 120) * 1000));
    },

    signOut: function () {
      var tok = SUPA.token(), rt = get(REFRESH_KEY);
      var done = Promise.resolve(false);
      try {
        if (tok && SUPA.url) {
          done = Promise.race([
            fetch(SUPA.url + '/auth/v1/logout', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', apikey: SUPA.key, Authorization: 'Bearer ' + tok },
              body: JSON.stringify({ refresh_token: rt || undefined }),
              keepalive: true
            }).then(function (r) { return r.ok; }).catch(function () { return false; }),
            new Promise(function (res) { setTimeout(function () { res(false); }, 2500); })
          ]);
        }
      } catch (e) {}
      set(TOKEN_KEY, ''); set(REFRESH_KEY, ''); set(EXP_KEY, ''); set('eyada_supa_email', '');
      clearCache();
      return done;
    },

    /* التوكن بيخلص بعد ساعة — بنجدده بالـ refresh_token قبل ما يخلص */
    refreshNow: function () {
      if (SUPA._refreshing) return SUPA._refreshing;
      /* قفل بين التابات: لو تاب تاني بيجدد دلوقت، نستنى التوكن الجديد بدل ما نحرق الـrefresh_token */
      var before = SUPA.token();
      var held = Number(get(RF_LOCK) || 0);
      if (held && (Date.now() - held) < 15000) {
        return new Promise(function (resolve) {
          var n = 0;
          var iv = setInterval(function () {
            n++;
            var t = SUPA.token();
            if (t && t !== before) { clearInterval(iv); resolve(t); return; }
            if (n > 40) { clearInterval(iv); set(RF_LOCK, '0'); resolve(SUPA.refreshNow()); }
          }, 400);
        });
      }
      set(RF_LOCK, String(Date.now()));
      var r = get(REFRESH_KEY);
      /* مفيش refresh_token = الجلسة ميتة: نرجع لشاشة الدخول، مش لشاشة خطأ */
      if (!r) { set(RF_LOCK, '0'); SUPA.sessionExpired(); return Promise.reject(httpErr('no_refresh', 401)); }
      SUPA._refreshing = fetch(SUPA.url + '/auth/v1/token?grant_type=refresh_token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: SUPA.key },
        body: JSON.stringify({ refresh_token: r })
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (j) {
          if (res.ok && j && j.access_token) {
            SUPA.setTokens(j);
            if (j.user && j.user.email) set('eyada_supa_email', j.user.email);
            return j.access_token;
          }
          /* 400/401/403 = السيرفر رفض الـrefresh token نفسه.
             أي رد تاني (5xx، رد مش مفهوم) مش معناه إن الجلسة خلصت */
          var st = Number(res.status) || 0;
          throw httpErr('refresh_failed', (st === 400 || st === 401 || st === 403) ? st : 0);
        });
      }).then(function (t) { SUPA._refreshing = null; SUPA._rfail = 0; set(RF_LOCK, '0'); return t; }, function (e) {
        SUPA._refreshing = null;
        set(RF_LOCK, '0');
        SUPA._rfail = (SUPA._rfail || 0) + 1;
        /* الجلسة تنتهي بس لما السيرفر يرفض صريح. فشل شبكة = نكمل من الكاش ونحاول تاني */
        if (e && (e.status === 400 || e.status === 401 || e.status === 403)) SUPA.sessionExpired();
        throw e;
      });
      return SUPA._refreshing;
    },

    invalidate: invalidate,
    ensureToken: function () {
      var t = get(TOKEN_KEY);
      if (!t) return Promise.reject(httpErr('no_session', 401));
      var exp = Number(get(EXP_KEY) || 0);
      if (!exp || exp - Date.now() > 60000) return Promise.resolve(t);
      return SUPA.refreshNow();
    },

    /* الجلسة خلصت فعلاً: بنطرد لشاشة الدخول، وده مش «مفيش نت» */
    sessionExpired: function () {
      SUPA.signOut();
      /* كل كاش التطبيق بيتشال مع الجلسة — زي الخروج بالظبط */
      try {
        for (var i = localStorage.length - 1; i >= 0; i--) {
          var k = localStorage.key(i);
          if (k && k.indexOf('eyada_cache_') === 0) localStorage.removeItem(k);
        }
      } catch (e) {}
      /* جلسة التطبيق نفسها بتتشال كمان — وإلا الصفحة تفتح تاني على نفس الجلسة الميتة */
      try { localStorage.removeItem('eyada_session_v1'); localStorage.removeItem('eyada_role'); } catch (e) {}
      try { sessionStorage.setItem('eyada_signed_out', '1'); } catch (e) {}
      if (!SUPA._leaving) { SUPA._leaving = true; location.reload(); }
    },

    /* دخول: اسم المستخدم + كلمة السر → توكن من Supabase Auth */
    signIn: function (username, password) {
      var email = String(username || '').trim().toLowerCase();
      if (email.indexOf('@') < 0) email = email + '@' + SUPA.domain;
      return fetch(SUPA.url + '/auth/v1/token?grant_type=password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: SUPA.key },
        body: JSON.stringify({ email: email, password: password })
      }).then(function (r) {
        return r.json().then(function (j) {
          if (!r.ok) {
            var msg = (j && (j.error_description || j.msg || j.error)) || '';
            throw new Error(/invalid/i.test(msg) ? 'بيانات الدخول غلط' : (msg || 'مش عارف أدخل'));
          }
          SUPA.setTokens(j);
          set('eyada_supa_email', email);
          return { email: email, token: j.access_token };
        });
      });
    },

    /* تغيير كلمة السر للحساب الحالي */
    changePassword: function (newPass) {
      return SUPA.ensureToken().then(function () {
      return fetch(SUPA.url + '/auth/v1/user', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          apikey: SUPA.key,
          Authorization: 'Bearer ' + SUPA.token()
        },
        body: JSON.stringify({ password: newPass })
      }).then(function (r) {
        return r.text().then(function (t) {
          var j = null;
          try { j = t ? JSON.parse(t) : null; } catch (e) { j = null; }
          if (!r.ok) {
            var m = (j && (j.msg || j.message || j.error_description)) || '';
            if (/should be different/i.test(m)) throw new Error('كلمة السر الجديدة لازم تكون مختلفة عن القديمة');
            if (/weak|password/i.test(m) && r.status === 422) throw new Error('كلمة السر ضعيفة — جرّب واحدة أقوى');
            throw new Error(m || 'مش عارف أغير كلمة السر');
          }
          return true;
        });
      });
      });
    },

    /* ======================= ملفات (Supabase Storage) =======================
       البكت خاص (private): مفيش لينك عام. الرفع والتنزيل بالتوكن، والقراءة
       متاحة للمدير والدكتور بس — نفس صلاحية الملاحظات السريرية. */
    uploadObject: function (bucket, path, blob, contentType) {
      return SUPA.ensureToken().then(function (tok) {
        return fetch(SUPA.url + '/storage/v1/object/' + bucket + '/' + path, {
          method: 'POST',
          headers: {
            apikey: SUPA.key,
            Authorization: 'Bearer ' + tok,
            'Content-Type': contentType || 'application/octet-stream',
            'x-upsert': 'true'
          },
          body: blob
        }).then(function (r) {
          if (r.ok) return true;
          return r.text().then(function (t) {
            var m = 'HTTP ' + r.status;
            try { var j = JSON.parse(t); m = j.message || j.error || m; } catch (e) {}
            throw httpErr(m, r.status);
          });
        });
      });
    },

    deleteObject: function (bucket, path) {
      return SUPA.ensureToken().then(function (tok) {
        return fetch(SUPA.url + '/storage/v1/object/' + bucket + '/' + path, {
          method: 'DELETE',
          headers: { apikey: SUPA.key, Authorization: 'Bearer ' + tok }
        }).then(function (r) {
          if (r.ok || r.status === 404) return true;
          return r.text().then(function (t) { throw httpErr('HTTP ' + r.status, r.status); });
        });
      });
    },

    /* الصورة بترجع كـ blob URL على الجهاز — مفيش لينك بيتخزن ولا بيتشارك */
    objectUrl: function (bucket, path) {
      return SUPA.ensureToken().then(function (tok) {
        return fetch(SUPA.url + '/storage/v1/object/' + bucket + '/' + path, {
          headers: { apikey: SUPA.key, Authorization: 'Bearer ' + tok }
        }).then(function (r) {
          if (!r.ok) throw httpErr('HTTP ' + r.status, r.status);
          return r.blob();
        });
      }).then(function (blob) {
        return URL.createObjectURL(blob);
      });
    },

    /* REST على PostgREST — بيجدد التوكن لو 401 وبيحاول تاني مرة واحدة */
    rest: function (path, opts) {
      opts = opts || {};
      function attempt(token) {
        var headers = {
          apikey: SUPA.key,
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json'
        };
        if (opts.headers) Object.assign(headers, opts.headers);
        if (opts.prefer) headers.Prefer = opts.prefer;
        return fetch(SUPA.url + '/rest/v1/' + path, {
          method: opts.method || 'GET',
          headers: headers,
          body: opts.body ? JSON.stringify(opts.body) : undefined
        }).then(function (r) {
          if (r.status === 204) return null;
          return r.text().then(function (t) {
            var data = null;
            try { data = t ? JSON.parse(t) : null; } catch (e) { data = t; }
            if (!r.ok) {
              var m = (data && (data.message || data.hint)) || ('HTTP ' + r.status);
              throw httpErr(m, r.status);
            }
            return data;
          });
        });
      }
      return SUPA.ensureToken().then(function (tok) {
        return attempt(tok).catch(function (e) {
          if (e && e.status === 401) {
            /* ممكن تاب تاني جدّد التوكن قبلنا — بنجرّب التوكن المحفوظ دلوقتي قبل ما نجدّد */
            var cur = get(TOKEN_KEY);
            var retrySame = (cur && cur !== tok)
              ? attempt(cur).then(function (v) { return { v: v }; }, function () { return null; })
              : Promise.resolve(null);
            return retrySame.then(function (hit) {
              if (hit) return hit.v;
              return SUPA.refreshNow().then(function (tok2) { return attempt(tok2); })
                .catch(function (re) {
                  /* بنطرد بس لو السيرفر قال إن الجلسة خلصت — مش لو النت قطع */
                  if (re && (re.status === 401 || re.status === 403)) SUPA.sessionExpired();
                  throw re;
                });
            });
          }
          throw e;
        });
      });
    }
  };

  function showOfflineBar() {
    if (!document.body || document.getElementById('offline-bar')) return;
    var d = document.createElement('div');
    d.id = 'offline-bar';
    d.className = 'offline-bar';
    d.textContent = 'مفيش اتصال — اللي بتشوفه آخر بيانات محفوظة على الجهاز. أي تعديل دلوقتي بيتسجل على الجهاز وهيتزامن أول ما النت يرجع.';
    document.body.insertBefore(d, document.body.firstChild);
  }
  function hideOfflineBar() {
    var d = document.getElementById('offline-bar');
    if (d) d.remove();
  }
  /* بيقرا من السيرفر وبيحفظ آخر نتيجة بمفتاح بيوصف الطلب؛ الكاش بيتقدم بس لما النت يقطع.
     أي خطأ من السيرفر (401/403/500) بيظهر كخطأ — مش بيتغطى ببيانات قديمة. */
  function withCache(key, run) {
    return run().then(function (data) {
      cachePut(key, data);
      SUPA.offline = false;
      hideOfflineBar();
      return data;
    }).catch(function (e) {
      var network = !(e && e.status);
      if (network) {
        var cached = cacheGet(key);
        if (cached !== null && cached !== undefined) {
          SUPA.offline = true;
          showOfflineBar();
          return cached;
        }
      }
      throw e;
    });
  }

  /* =========================================================================
     SupaStore — نفس واجهة LocalStore بالظبط، بس على السيرفر
     ========================================================================= */
  function mapPatient(r) {
    /* seq = الرقم المسلسل اللي السيرفر بيديه؛ لو العمود لسه مش موجود بيفضل null والواجهة بتعرض «—» */
    var sq = (r.seq === null || r.seq === undefined || r.seq === '') ? null : Number(r.seq);
    return { id: r.id, name: r.name || '', phone: r.phone || '', phoneKey: r.phone_key || '',
      seq: (sq !== null && isFinite(sq)) ? sq : null,
      medicalAlert: r.medical_alert || '', notes: r.notes || '', createdAt: r.created_at || '' };
  }
  function unmapPatient(p) {
    return { id: p.id, name: p.name || '', phone: p.phone || '', phone_key: p.phoneKey || '',
      medical_alert: p.medicalAlert || '', notes: p.notes || '' };
  }
  function mapDoctor(r) {
    return { id: r.id, name: r.name || '', title: r.title || '', color: r.color || '',
      active: r.active !== false, hours: r.hours || {}, leave: r.leave || [] };
  }
  function unmapDoctor(d) {
    return { id: d.id, name: d.name || '', title: d.title || '', color: d.color || '',
      active: d.active !== false, hours: d.hours || {}, leave: d.leave || [] };
  }
  function mapAppt(r) {
    return { id: r.id, patientId: r.patient_id || '', doctorId: r.doctor_id || '', date: r.date || '',
      time: r.time || '', typeId: r.type_id || '', durationMin: r.duration_min || 30,
      price: Number(r.price) || 0, status: r.status || 'booked', note: r.note || '',
      paid: !!r.paid, walkin: !!r.walkin, rating: r.rating || 0, ratingNote: r.rating_note || '',
      ratingAt: r.rating_at || '', needsAttention: !!r.needs_attention,
      statusLog: r.status_log || [], createdBy: r.created_by || '', createdAt: r.created_at || '', updatedAt: r.updated_at || '' };
  }
  function unmapAppt(a) {
    return { id: a.id, patient_id: a.patientId || '', doctor_id: a.doctorId || '', date: a.date || null,
      time: a.time || '', type_id: a.typeId || '', duration_min: a.durationMin || 30,
      price: a.price || 0, status: a.status || 'booked', note: a.note || '',
      paid: !!a.paid, walkin: !!a.walkin, rating: a.rating || null, rating_note: a.ratingNote || '',
      rating_at: a.ratingAt || null, needs_attention: !!a.needsAttention,
      status_log: a.statusLog || [], created_by: a.createdBy || '' };
  }
  function mapMsg(r) {
    return { id: r.id, patientId: r.patient_id || '', appointmentId: r.appointment_id || '',
      kind: r.kind || '', channel: r.channel || 'whatsapp', text: r.text || '', by: r.by || '',
      sentAt: r.sent_at || '', state: r.state || 'sent', openedAt: r.opened_at || '',
      replyAt: r.reply_at || '', replySource: r.reply_source || '' };
  }
  function unmapMsg(m) {
    return { id: m.id, patient_id: m.patientId || '', appointment_id: m.appointmentId || '',
      kind: m.kind || '', channel: m.channel || 'whatsapp', text: m.text || '', by: m.by || '',
      sent_at: m.sentAt || new Date().toISOString(), state: m.state || 'sent',
      opened_at: m.openedAt || null, reply_at: m.replyAt || null, reply_source: m.replySource || '' };
  }
  function uid(prefix) {
    return prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function SupaStore() { this.mode = 'supa'; }

  SupaStore.prototype.init = function () { return Promise.resolve(); };

  SupaStore.prototype.listPatients = function () {
    if (!SUPA.token()) return Promise.resolve([]);
    return withCache('patients|all', function () {
      return SUPA.rest('patients?select=*&order=name.asc').then(function (rows) {
        return (rows || []).map(mapPatient);
      });
    });
  };
  SupaStore.prototype.getPatient = function (id) {
    if (!SUPA.token()) return Promise.resolve(null);
    return SUPA.rest('patients?select=*&id=eq.' + encodeURIComponent(id)).then(function (rows) {
      return rows && rows[0] ? mapPatient(rows[0]) : null;
    });
  };
  SupaStore.prototype.patientsByPhone = function (key) {
    if (!SUPA.token()) return Promise.resolve([]);
    return SUPA.rest('patients?select=*&phone_key=eq.' + encodeURIComponent(key)).then(function (rows) {
      return (rows || []).map(mapPatient);
    });
  };
  SupaStore.prototype.savePatient = function (p) {
    var row = unmapPatient(p);
    if (!row.id) row.id = uid('pat');
    return SUPA.rest('patients?on_conflict=id', {
      method: 'POST', body: [row], prefer: 'resolution=merge-duplicates,return=representation'
    }).then(function (rows) {
      return rows && rows[0] ? mapPatient(rows[0]) : Object.assign({}, p, { id: row.id });
    });
  };
  SupaStore.prototype.deletePatient = function (id) {
    /* الحذف المباشر مرفوض من السيرفر — بيمر على الدالة اللي بتتأكد إن اللي بيحذف مدير */
    return SUPA.rest('rpc/delete_patient', { method: 'POST', body: { p_id: id } });
  };

  SupaStore.prototype.listDoctors = function () {
    if (!SUPA.token()) return Promise.resolve([]);
    return withCache('doctors', function () {
      return SUPA.rest('doctors?select=*&order=name.asc').then(function (rows) { return (rows || []).map(mapDoctor); });
    });
  };
  SupaStore.prototype.saveDoctor = function (d) {
    var row = unmapDoctor(d);
    if (!row.id) row.id = uid('doc');
    return SUPA.rest('doctors?on_conflict=id', {
      method: 'POST', body: [row], prefer: 'resolution=merge-duplicates,return=representation'
    }).then(function (rows) { return rows && rows[0] ? mapDoctor(rows[0]) : d; });
  };
  SupaStore.prototype.deleteDoctor = function (id) {
    return SUPA.rest('doctors?id=eq.' + encodeURIComponent(id), { method: 'DELETE' });
  };

  SupaStore.prototype.listAppointments = function (q) {
    q = q || {};
    if (!SUPA.token()) return Promise.resolve([]);
    var qs = ['select=*'];
    if (q.date) qs.push('date=eq.' + q.date);
    if (q.doctorId) qs.push('doctor_id=eq.' + encodeURIComponent(q.doctorId));
    if (q.patientId) qs.push('patient_id=eq.' + encodeURIComponent(q.patientId));
    if (q.from) qs.push('date=gte.' + encodeURIComponent(q.from));
    if (q.to) qs.push('date=lt.' + encodeURIComponent(q.to));
    if (q.status) qs.push('status=eq.' + encodeURIComponent(q.status));
    if (q.statuses && q.statuses.length) qs.push('status=in.(' + q.statuses.join(',') + ')');
    qs.push('order=date.asc,time.asc');
    return withCache('appointments|' + [q.date || '', q.doctorId || '', q.patientId || '', q.status || '', (q.statuses || []).join(',')].join('|'), function () {
      return SUPA.rest('appointments?' + qs.join('&')).then(function (rows) { return (rows || []).map(mapAppt); });
    });
  };
  SupaStore.prototype.getAppointment = function (id) {
    if (!SUPA.token()) return Promise.resolve(null);
    return SUPA.rest('appointments?select=*&id=eq.' + encodeURIComponent(id)).then(function (rows) {
      return rows && rows[0] ? mapAppt(rows[0]) : null;
    });
  };
  SupaStore.prototype.saveAppointment = function (a) {
    var row = unmapAppt(a);
    if (!row.id) row.id = uid('apt');
    return SUPA.rest('appointments?on_conflict=id', {
      method: 'POST', body: [row], prefer: 'resolution=merge-duplicates,return=representation'
    }).then(function (rows) { return rows && rows[0] ? mapAppt(rows[0]) : a; });
  };
  /* تغيير حالة الموعد بـPATCH مشروط: لو حد تاني عدّل الموعد بعد ما قريناه، بنرفض بدل ما نمسح شغله */
  SupaStore.prototype.setAppointmentStatus = function (id, status, reason) {
    var self = this;
    return self.getAppointment(id).then(function (a) {
      if (!a) return null;
      var log = (a.statusLog || []).concat([{ status: status, at: new Date().toISOString(), reason: reason || '' }]);
      var q = 'appointments?id=eq.' + encodeURIComponent(id) +
        (a.updatedAt ? '&updated_at=eq.' + encodeURIComponent(a.updatedAt) : '');
      return SUPA.rest(q, {
        method: 'PATCH',
        prefer: 'return=representation',
        body: { status: status, status_log: log, updated_at: new Date().toISOString() }
      }).then(function (rows) {
        if (!rows || !rows.length) {
          throw new Error('الموعد اتغيّر من جهاز تاني — افتحه تاني وجرّب');
        }
        if (SUPA.invalidate) SUPA.invalidate('appointments');
        return mapAppt(rows[0]);
      });
    });
  };
  SupaStore.prototype.deleteAppointment = function (id) {
    return SUPA.rest('appointments?id=eq.' + encodeURIComponent(id), { method: 'DELETE' });
  };

  SupaStore.prototype.listMessages = function (q) {
    q = q || {};
    if (!SUPA.token()) return Promise.resolve([]);
    var qs = ['select=*'];
    if (q.patientId) qs.push('patient_id=eq.' + encodeURIComponent(q.patientId));
    if (q.appointmentId) qs.push('appointment_id=eq.' + encodeURIComponent(q.appointmentId));
    qs.push('order=sent_at.desc');
    /* رسايل المرضى مش بتتحفظ على الجهاز — بتتقري من السيرفر بس */
    return SUPA.rest('messages?' + qs.join('&')).then(function (rows) { return (rows || []).map(mapMsg); });
  };
  SupaStore.prototype.addMessage = function (m) {
    var row = unmapMsg(m);
    if (!row.id) row.id = uid('msg');
    return SUPA.rest('messages?on_conflict=id', {
      method: 'POST', body: [row], prefer: 'resolution=merge-duplicates,return=representation'
    }).then(function (rows) { return rows && rows[0] ? mapMsg(rows[0]) : m; });
  };
  SupaStore.prototype.deleteMessage = function (id) {
    return SUPA.rest('messages?id=eq.' + encodeURIComponent(id), { method: 'DELETE' });
  };


  /* ---------- الملاحظات السريرية (مدير/دكتور بس — RLS على السيرفر) ---------- */
  function mapNote(r) {
    return { id: r.id, patientId: r.patient_id || '', appointmentId: r.appointment_id || '',
      complaint: r.complaint || '', diagnosis: r.diagnosis || '', treatment: r.treatment || '',
      notes: r.notes || '', teeth: r.teeth || '', createdBy: r.created_by || '',
      createdAt: r.created_at || '', updatedAt: r.updated_at || '' };
  }
  function unmapNote(n) {
    return { id: n.id, patient_id: n.patientId, appointment_id: n.appointmentId || null,
      complaint: n.complaint || '', diagnosis: n.diagnosis || '', treatment: n.treatment || '',
      notes: n.notes || '', teeth: n.teeth || '', created_by: n.createdBy || '' };
  }
  SupaStore.prototype.listClinicalNotes = function (q) {
    q = q || {};
    if (!SUPA.token()) return Promise.resolve([]);
    var qs = ['select=*'];
    if (q.patientId) qs.push('patient_id=eq.' + encodeURIComponent(q.patientId));
    if (q.appointmentId) qs.push('appointment_id=eq.' + encodeURIComponent(q.appointmentId));
    qs.push('order=created_at.desc');
    return SUPA.rest('clinical_notes?' + qs.join('&')).then(function (rows) {
      return (rows || []).map(mapNote);
    });
  };
  SupaStore.prototype.saveClinicalNote = function (n) {
    var row = unmapNote(n);
    if (!row.id) row.id = uid('cn');
    row.updated_at = new Date().toISOString();
    return SUPA.rest('clinical_notes?on_conflict=id', {
      method: 'POST', body: [row], prefer: 'resolution=merge-duplicates,return=representation'
    }).then(function (rows) { return rows && rows[0] ? mapNote(rows[0]) : n; });
  };
  SupaStore.prototype.deleteClinicalNote = function (id) {
    return SUPA.rest('clinical_notes?id=eq.' + encodeURIComponent(id), { method: 'DELETE' });
  };

  /* ---------- الصور والأشعة ---------- */
  function mapMedia(r) {
    return { id: r.id, patientId: r.patient_id || '', appointmentId: r.appointment_id || '',
      path: r.path || '', thumbPath: r.thumb_path || '', kind: r.kind || 'photo',
      caption: r.caption || '', mimeType: r.mime_type || '', byteSize: Number(r.byte_size) || 0,
      createdBy: r.created_by || '', createdAt: r.created_at || '' };
  }
  function unmapMedia(m) {
    return { id: m.id, patient_id: m.patientId, appointment_id: m.appointmentId || null,
      path: m.path, thumb_path: m.thumbPath || '', kind: m.kind || 'photo',
      caption: m.caption || '', mime_type: m.mimeType || '', byte_size: m.byteSize || 0,
      created_by: m.createdBy || '' };
  }
  SupaStore.prototype.listMedia = function (q) {
    q = q || {};
    if (!SUPA.token()) return Promise.resolve([]);
    var qs = ['select=*'];
    if (q.patientId) qs.push('patient_id=eq.' + encodeURIComponent(q.patientId));
    if (q.appointmentId) qs.push('appointment_id=eq.' + encodeURIComponent(q.appointmentId));
    qs.push('order=created_at.desc');
    return SUPA.rest('patient_media?' + qs.join('&')).then(function (rows) {
      return (rows || []).map(mapMedia);
    });
  };
  SupaStore.prototype.addMedia = function (m) {
    var row = unmapMedia(m);
    if (!row.id) row.id = uid('med');
    return SUPA.rest('patient_media?on_conflict=id', {
      method: 'POST', body: [row], prefer: 'resolution=merge-duplicates,return=representation'
    }).then(function (rows) { return rows && rows[0] ? mapMedia(rows[0]) : m; });
  };
  SupaStore.prototype.deleteMedia = function (id) {
    return SUPA.rest('patient_media?id=eq.' + encodeURIComponent(id), { method: 'DELETE' });
  };

  /* ---------- دور الحساب من السيرفر (مصدر الحقيقة للصلاحيات) ---------- */
  SupaStore.prototype.myRole = function () {
    if (!SUPA.token()) return Promise.resolve(null);
    return SUPA.rest('staff?select=role,name').then(function (rows) {
      return rows && rows[0] ? rows[0] : null;
    }).catch(function () { return null; });
  };

  /* قراءة الإعدادات. opts.fresh = اقرا من السيرفر واتخطى الكاش المحلي */
  SupaStore.prototype.getSettings = function (opts) {
    if (!SUPA.token()) return Promise.resolve({});
    function run() {
      return SUPA.rest('settings?select=*&id=eq.app').then(function (rows) {
        var row = rows && rows[0];
        var d = (row && row.data) || {};
        var out = Object.assign({ id: 'app' }, d);
        /* __ok = فيه صف حقيقي واسم عيادة حقيقي. مفيش أي بديل من الكود */
        out.__ok = !!(row && String(d.clinicName || '').trim());
        out.__missing = !out.__ok;
        return out;
      });
    }
    function ok(v) { cachePut('settings', v); SUPA.offline = false; hideOfflineBar(); return v; }
    if (opts && opts.fresh) return run().then(ok);
    return run().then(ok).catch(function (e) {
      /* كاش قديم فاضي مش إعدادات: بنستخدمه بس لو فيه اسم عيادة حقيقي */
      if (!(e && e.status)) {
        var cached = cacheGet('settings');
        if (cached && cached.__ok) { SUPA.offline = true; showOfflineBar(); return cached; }
      }
      throw e;
    });
  };
  /* الحفظ بقى دمج على السيرفر نفسه: جهازين بيحفظوا حقول مختلفة مش بيمسحوا شغل بعض */
  SupaStore.prototype.saveSettings = function (patch) {
    var clean = Object.assign({}, patch);
    delete clean.id;
    return SUPA.rest('rpc/merge_settings', { method: 'POST', body: { p_patch: clean } }).then(function (data) {
      var d = data || {};
      return Object.assign({ id: 'app' }, d);
    });
  };

  /* تصدير شامل: كل الجداول، مش المرضى والمواعيد بس. اللي فشل بيتسجل في missing */
  var EXPORT_TABLES = ['invoices','payments','expenses','clinical_notes','patient_media','message_queue',
                       'tooth_records','visit_ratings','reminder_config','message_templates'];
  SupaStore.prototype.exportAll = function () {
    var role = '';
    try { role = (JSON.parse(localStorage.getItem('eyada_session_v1') || 'null') || {}).role || ''; } catch (e) {}
    if (role !== 'manager') return Promise.reject(new Error('تصدير كل البيانات للمدير بس'));
    var self = this;
    var extra = EXPORT_TABLES.map(function (t) {
      return SUPA.rest(t + '?select=*').catch(function () { return null; });
    });
    return Promise.all([self.listPatients(), self.listDoctors(), self.listAppointments({}), self.listMessages({}), self.getSettings()].concat(extra))
      .then(function (r) {
        var out = { app: 'eyada-app', version: 2, exportedAt: new Date().toISOString(),
          patients: r[0], doctors: r[1], appointments: r[2], messages: r[3], settings: r[4], missing: [] };
        EXPORT_TABLES.forEach(function (t, i) {
          var v = r[5 + i];
          if (v === null) out.missing.push(t); else out[t] = v;
        });
        return out;
      });
  };
  /* الاسترجاع بقى دالة واحدة على السيرفر: مدير بس، وفي معاملة واحدة (يا كله يا مفيش) */
  SupaStore.prototype.importAll = function (data) {
    /* الاسترجاع مقفول: بيستبدل المرضى والمواعيد وبيمسح معاهم الفلوس عن طريق CASCADE */
    return Promise.reject(new Error('الاسترجاع من التطبيق مقفول — القاعدة فيها بيانات حقيقية. الاسترجاع من لوحة Supabase فقط.'));
    /* eslint-disable no-unreachable */
    if (!data || data.app !== 'eyada-app') return Promise.reject(new Error('ملف غير معروف'));
    var counts = { patients: (data.patients || []).length, doctors: (data.doctors || []).length,
      appointments: (data.appointments || []).length, messages: (data.messages || []).length };
    return SUPA.rest('rpc/replace_clinic', { method: 'POST', body: { p_data: data } })
      .then(function () { clearCache(); return counts; });
  };

  global.SUPA = SUPA;
  global.SupaStore = SupaStore;
})(typeof window !== 'undefined' ? window : globalThis);
