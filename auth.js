/* =========================================================================
   auth.js — تسجيل دخول الموظفين + الصلاحيات حسب الحساب
   قفل محلي (client-side): بيمنع أي حد يفتح اللينك ويشوف المواعيد،
   لكنه مش بديل عن تسجيل دخول بسيرفر لحماية بيانات مرضى حقيقية.
   ========================================================================= */
(function (global) {
  'use strict';
  var E = global.Eyada || (global.Eyada = {});

  var ACCOUNTS_KEY = 'eyada_accounts_v1';
  var SESSION_KEY = 'eyada_session_v1';
  var TRIES_KEY = 'eyada_tries_v1';
  var SESSION_HOURS = 12;
  var IDLE_MINUTES = 45;
  var MAX_TRIES = 5;
  var LOCK_MS = 60000;

  /* ------------------------------ الأدوار ------------------------------ */
  if (E.ROLES) {
    /* نفس صلاحيات core.js بالظبط — ممنوع أي نسخة تانية تختلف عنها */
    E.ROLES.manager = {
      id: 'manager', label: 'مدير',
      can: { book: true, editPatients: true, changeStatus: true, message: true,
        settings: true, clinicalNotes: true, delete: true, deletePatient: true }
    };
  }

  /* مفيش حسابات تجريبية على الجهاز: الدخول بس بحساب على السيرفر.
     (كان هنا admin/reception بكلمة سر 1234 — اتشالوا) */
  var SEED = [];

  /* ------------------------------ تشفير الرمز ------------------------------ */
  function toHex(buf) {
    var out = '', arr = new Uint8Array(buf);
    for (var i = 0; i < arr.length; i++) out += ('0' + arr[i].toString(16)).slice(-2);
    return out;
  }
  function salt() {
    var a = new Uint8Array(8);
    if (global.crypto && global.crypto.getRandomValues) global.crypto.getRandomValues(a);
    else for (var i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256);
    return toHex(a.buffer);
  }
  function hashPass(pass, s) {
    var text = s + ':' + pass;
    if (global.crypto && global.crypto.subtle && global.crypto.subtle.digest) {
      return global.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)).then(toHex);
    }
    // احتياطي لو الصفحة مش على https
    var h = 5381;
    for (var i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
    return Promise.resolve('weak' + h.toString(16));
  }

  /* ------------------------------ الحسابات ------------------------------ */
  function readAccounts() {
    try { return JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || 'null'); } catch (e) { return null; }
  }
  function writeAccounts(list) {
    try { localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(list)); } catch (e) {}
  }
  function ensureAccounts() {
    if (!SEED.length) {
      try { localStorage.removeItem(ACCOUNTS_KEY); } catch (e) {}
      return Promise.resolve([]);
    }
    var list = readAccounts();
    if (list && list.length) return Promise.resolve(list);
    return Promise.all(SEED.map(function (a) {
      var s = salt();
      return hashPass(a.pass, s).then(function (hash) {
        return { id: a.id, name: a.name, username: a.username, role: a.role, salt: s, hash: hash };
      });
    })).then(function (seeded) { writeAccounts(seeded); return seeded; });
  }

  /* ------------------------------ الدور من السيرفر ------------------------------
     الدور الحقيقي محفوظ في جدول staff على السيرفر، ومتفرض بـ RLS.
     لو الجدول مش متاح (مفيش نت) بنرجع لاسم المستخدم زي الأول. */
  function roleFromUser(user) {
    user = String(user || '');
    if (user.indexOf('manager') === 0 || user.indexOf('admin') === 0) return 'manager';
    if (user.indexOf('doctor') === 0) return 'doctor';
    return 'reception';
  }
  function defaultName(role) {
    return role === 'manager' ? 'مدير العيادة' : (role === 'doctor' ? 'دكتور' : 'موظف استقبال');
  }
  function roleFor(email, user) {
    if (!(global.SUPA && SUPA.enabled) || !SUPA.rest) {
      return Promise.resolve({ role: roleFromUser(user), name: '' });
    }
    /* عمود doctor_name ممكن ميكونش موجود على السيرفر لسه: نقرأ بدونه،
       ونعلّم الجلسة إن العمود مش موجود عشان التوقيع يرجع للاسم في الإعدادات مش يتقفل */
    var q = 'staff?select=role,name,doctor_name&email=eq.' + encodeURIComponent(email);
    return SUPA.rest(q).then(function (rows) {
      var r = rows && rows[0];
      return { role: (r && r.role) || roleFromUser(user), name: (r && r.name) || '', doctorName: (r && r.doctor_name) || '', doctorColMissing: false };
    }).catch(function () {
      return SUPA.rest('staff?select=role,name&email=eq.' + encodeURIComponent(email)).then(function (rows) {
        var r = rows && rows[0];
        return { role: (r && r.role) || roleFromUser(user), name: (r && r.name) || '', doctorName: '', doctorColMissing: true };
      }).catch(function () {
        /* قراءة الطاقم فشلت خالص: أقل صلاحية — استقبال */
        return { role: 'reception', name: '', doctorName: '', doctorColMissing: true };
      });
    });
  }

  /* ------------------------------ الجلسة ------------------------------ */
  function readSession() {
    try {
      /* مع السيرفر: الجلسة المحلية لوحدها مش كفاية — لازم توكن Supabase كمان */
      if (global.SUPA && SUPA.enabled && !SUPA.token()) return null;
      var s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
      if (!s || !s.exp || s.exp < Date.now()) return null;
      return s;
    } catch (e) { return null; }
  }
  function writeSession(user) {
    var s = { id: user.id, name: user.name, role: user.role, doctorName: user.doctorName || '', doctorColMissing: !!user.doctorColMissing, exp: Date.now() + SESSION_HOURS * 3600 * 1000 };
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(s)); } catch (e) {}
    return s;
  }
  function clearSession() { try { localStorage.removeItem(SESSION_KEY); } catch (e) {} }

  function readTries() {
    try { return JSON.parse(localStorage.getItem(TRIES_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function writeTries(t) { try { localStorage.setItem(TRIES_KEY, JSON.stringify(t)); } catch (e) {} }

  /* ------------------------------ شاشة القفل ------------------------------ */
  var lockEl = null;

  function lockMarkup() {
    return '' +
      '<div class="lock-card">' +
        '<div class="lock-brand">' +
          '<span class="lock-mark" aria-hidden="true">' +
            '<img src="mark-white.svg" alt="" width="28" height="28">' +
          '</span>' +
          '<div><strong>عيادة د. صلاح الجمال</strong><span>مواعيد العيادة</span></div>' +
        '</div>' +
        '<h1 class="lock-h1">تسجيل الدخول</h1>' +
        '<p class="lock-sub">ادخل بحسابك عشان تشوف مواعيد العيادة وبيانات المرضى.</p>' +
        '<form class="lock-form" id="lockForm" novalidate>' +
          '<label class="field"><span>اسم المستخدم</span>' +
            '<input type="text" id="lockUser" name="username" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="اسم المستخدم">' +
          '</label>' +
          '<label class="field"><span>الرمز السري</span>' +
            '<input type="password" id="lockPass" name="password" inputmode="text" autocomplete="current-password" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="الرمز">' +
          '</label>' +
          '<p class="lock-err" id="lockErr" role="alert" hidden></p>' +
          '<button class="btn btn-primary btn-block lock-btn" type="submit" id="lockBtn">دخول</button>' +
        '</form>' +
        '<p class="lock-fine">ادخل بحساب العيادة. مفيش حسابات تجريبية على الشاشة — ' +
          'الحساب بيتعمل من إعدادات السيرفر وبكلمة سر حقيقية.</p>' +
      '</div>';
  }

  function buildLock() {
    if (lockEl) return lockEl;
    lockEl = document.createElement('div');
    lockEl.className = 'lock';
    lockEl.id = 'lock';
    lockEl.setAttribute('role', 'dialog');
    lockEl.setAttribute('aria-modal', 'true');
    lockEl.setAttribute('aria-label', 'تسجيل الدخول');
    lockEl.innerHTML = lockMarkup();
    document.body.appendChild(lockEl);

    lockEl.querySelector('#lockForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      attempt();
    });
    return lockEl;
  }

  function showLock(msg) {
    try {
      if (sessionStorage.getItem('eyada_signed_out') === '1') {
        sessionStorage.removeItem('eyada_signed_out');
        msg = 'الجلسة خلصت — ادخل تاني بنفس الحساب.';
      }
      if (sessionStorage.getItem('eyada_kicked') === 'other_tab') {
        sessionStorage.removeItem('eyada_kicked');
        msg = 'اتعمل خروج من تاب تاني على نفس الجهاز — ادخل تاني.';
      }
    } catch (e) {}
    buildLock();
    lockEl.hidden = false;
    document.documentElement.classList.add('locked');
    var err = lockEl.querySelector('#lockErr');
    if (msg) { err.textContent = msg; err.hidden = false; } else { err.hidden = true; err.textContent = ''; }
    /* بنفتكر اسم الحساب على الجهاز ده — الرمز السري بس هو اللي بيتكتب كل مرة */
    try {
      var last = localStorage.getItem('eyada_last_user') || '';
      var u0 = lockEl.querySelector('#lockUser');
      if (u0 && last && !u0.value) u0.value = last;
    } catch (e) {}
    setTimeout(function () {
      var u = lockEl.querySelector('#lockUser');
      var p = lockEl.querySelector('#lockPass');
      if (u && u.value && p) p.focus();
      else if (u && !u.value) u.focus();
    }, 120);
  }

  function hideLock() {
    if (lockEl) lockEl.hidden = true;
    document.documentElement.classList.remove('locked');
  }

  function fail(msg) {
    var err = lockEl.querySelector('#lockErr');
    err.textContent = msg;
    err.hidden = false;
    var pass = lockEl.querySelector('#lockPass');
    if (pass) pass.value = '';
    lockEl.classList.remove('shake');
    void lockEl.offsetWidth;
    lockEl.classList.add('shake');
  }

  /* ------------------------------ الدخول ------------------------------ */
  var busy = false;

  function attempt() {
    if (busy) return;
    var uEl = lockEl.querySelector('#lockUser');
    var pEl = lockEl.querySelector('#lockPass');
    var btn = lockEl.querySelector('#lockBtn');
    /* الموبايل بيكبّر أول حرف وبيسيب مسافة في الآخر — بننضّف الاتنين قبل ما نبعت */
    var user = (uEl.value || '').trim().toLowerCase();
    var pass = (pEl.value || '').trim();

    if (!user || !pass) return fail('اكتب اسم المستخدم والرمز السري.');

    var tries = readTries();
    var rec = tries[user] || { n: 0, until: 0 };
    if (rec.until && rec.until > Date.now()) {
      var secs = Math.ceil((rec.until - Date.now()) / 1000);
      var wait = secs >= 90 ? Math.ceil(secs / 60) + ' دقيقة' : secs + ' ثانية';
      return fail('محاولات كتير غلط. الحساب مقفول مؤقتًا — استنى ' + wait + ' وجرّب تاني، أو كلّم المدير.');
    }

    busy = true;
    btn.disabled = true;
    btn.textContent = 'بيدخل…';

    function badPass(msg) {
      var t2 = readTries();
      var r = t2[user] || { n: 0, until: 0 };
      r.n = (r.n || 0) + 1;
      if (r.n >= MAX_TRIES) {
        /* القفل بيطول مع كل ٥ محاولات غلط: دقيقة → ٥ → ١٥ (أقصى حاجة) */
        r.locks = (r.locks || 0) + 1;
        r.until = Date.now() + Math.min(LOCK_MS * Math.pow(5, r.locks - 1), 900000);
        r.n = 0;
      }
      t2[user] = r;
      writeTries(t2);
      fail(msg);
      return 'bad';
    }

    /* مع السيرفر: الدخول بيتم على Supabase Auth بنفس اسم المستخدم والرمز */
    var login;
    if (global.SUPA && SUPA.enabled) {
      login = SUPA.signIn(user, pass).then(function () {
        var email = user.indexOf('@') < 0 ? user + '@' + SUPA.domain : user;
        return roleFor(email, user).then(function (info) {
          var t = readTries(); delete t[user]; writeTries(t);
          try { localStorage.setItem('eyada_last_user', user); } catch (e) {}
          var session = writeSession({
            id: user, name: info.name || defaultName(info.role), role: info.role, doctorName: info.doctorName || '', doctorColMissing: !!info.doctorColMissing
          });
          hideLock();
          applyUser(session);
          /* إعادة تحميل عشان البيانات تتحمّل بالتوكن الجديد */
          setTimeout(function () { location.reload(); }, 250);
          return 'ok';
        });
      }).catch(function (e) {
        return badPass(e && e.message ? e.message : 'الرمز السري غلط. جرّب تاني.');
      });
    } else {
      login = ensureAccounts().then(function (list) {
        var acc = null;
        for (var i = 0; i < list.length; i++) if (list[i].username === user) { acc = list[i]; break; }
        var check = acc ? hashPass(pass, acc.salt) : Promise.resolve('no-account');
        return check.then(function (h) {
          if (acc && h === acc.hash) {
            var t = readTries(); delete t[user]; writeTries(t);
            var session = writeSession(acc);
            hideLock();
            applyUser(session);
            return 'ok';
          }
          return badPass(acc ? 'الرمز السري غلط. جرّب تاني.' : 'اسم المستخدم مش موجود. راجع الاسم.');
        });
      }).catch(function () {
        fail('حصلت مشكلة. جرّب تاني.');
      });
    }
    login.then(function () {
      busy = false;
      btn.disabled = false;
      btn.textContent = 'دخول';
    });
  }

  /* ------------------------------ تطبيق الحساب ------------------------------ */
  function waitForApp(cb) {
    var tries = 0;
    (function tick() {
      if (global.App && global.App.store && global.App.state) return cb();
      if (++tries > 120) return;
      setTimeout(tick, 100);
    })();
  }

  function applyUser(session) {
    waitForApp(function () {
      var App = global.App;
      App.state.role = session.role;
      if (App.state.settings) App.state.settings.role = session.role;
      /* الدور بقى في الجلسة على الجهاز، مش في صف الإعدادات المشترك */
      try { localStorage.setItem('eyada_role', session.role); } catch (e) {}
      updateHeader(session);
      if (App.render) App.render();
      if (App.afterRender) App.afterRender();
    });
  }

  function roleLabel(role) {
    return (E.ROLES && E.ROLES[role] && E.ROLES[role].label) || role;
  }

  var LOGOUT_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>';

  function updateHeader(session) {
    var bar = document.querySelector('.topbar');
    if (!bar) return;
    var old = bar.querySelector('.who');
    var box = bar.querySelector('.userbar');
    if (!box) {
      box = document.createElement('div');
      box.className = 'userbar';
      if (old) old.parentNode.replaceChild(box, old);
      else bar.appendChild(box);
    }
    box.innerHTML = '<span class="who who-user" title="' + E.escapeHtml(session.name) + '">' +
      '<span class="who-name">' + E.escapeHtml(session.name) + '</span>' +
      '<span class="who-role">' + E.escapeHtml(roleLabel(session.role)) + '</span></span>' +
      '<button class="lock-out" type="button" aria-label="خروج" title="خروج">' + LOGOUT_SVG + '</button>';
    box.querySelector('.lock-out').addEventListener('click', function () {
      var n = 0;
      try { n = (global.OF && OF.pending) ? OF.pending().length : 0; } catch (e) {}
      var msg = n
        ? ('فيه ' + n + ' عملية لسه ما اتزامنتش على السيرفر.\n' +
           'هتفضل محفوظة على الجهاز ومش هتظهر لحساب تاني — بترجع لما تدخل بنفس الحساب (' + session.name + ') في نفس المتصفح.\n\nتخرج؟')
        : 'تخرج من الحساب؟';
      if (global.confirm(msg)) logout();
    });
  }

  function purgeCaches() {
    try {
      for (var i = localStorage.length - 1; i >= 0; i--) {
        var k = localStorage.key(i);
        if (k && k.indexOf('eyada_cache_') === 0) localStorage.removeItem(k);
      }
    } catch (e) {}
  }

  function logout() {
    /* بنلغي الجلسة على السيرفر الأول، وبعدين نمسح ونعمل ريفريش —
       لو عملنا الريفريش بدري الطلب بيتقطع والتوكن يفضل شغال */
    var out = null;
    try { if (global.SUPA && SUPA.signOut) out = SUPA.signOut(); } catch (e) {}
    clearSession();
    try { localStorage.removeItem(ACCOUNTS_KEY); } catch (e) {}
    try {
      for (var i = localStorage.length - 1; i >= 0; i--) {
        var k = localStorage.key(i);
        if (k && k.indexOf('eyada_cache_') === 0) localStorage.removeItem(k);
      }
    } catch (e) {}
    var go = function () { global.location.hash = '#/today'; global.location.reload(); };
    if (out && out.then) { Promise.race([out, new Promise(function (r) { setTimeout(r, 2600); })]).then(go).catch(go); }
    else go();
  }

  /* ------------------------------ الدور من الحساب بس ------------------------------ */
  function guardRoleSwitcher() {
    var App = global.App;
    if (!App || !App.actions || App.actions._roleGuarded) return;
    App.actions['role.set'] = function () {
      if (App.toast) App.toast('الدور بيتحدد من الحساب اللي داخل بيه.');
      else if (global.alert) global.alert('الدور بيتحدد من الحساب اللي داخل بيه.');
    };
    App.actions._roleGuarded = true;
  }

  /* ------------------------------ القفل بعد فترة سكون ------------------------------ */
  function idleWatch(session) {
    var last = Date.now();
    var reset = function () { last = Date.now(); };
    ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) {
      document.addEventListener(ev, reset, { passive: true });
    });
    setInterval(function () {
      if (!readSession()) return;
      if (Date.now() - last > IDLE_MINUTES * 60000) logout();
    }, 30000);
  }

  /* ------------------------------ التشغيل ------------------------------ */
  function boot() {
    var session = readSession();
    ensureAccounts();
    /* من غير جلسة: مفيش أي بيانات مرضى تتسيب على الجهاز */
    if (!session) { purgeCaches(); showLock(); return; }
    hideLock();
    applyUser(session);
    refreshSessionRole(session);
    idleWatch(session);
    setInterval(guardRoleSwitcher, 400);
    guardRoleSwitcher();
   auth.js — تسجيل دخول الموظفين + الصلاحيات حسب الحساب
   قفل محلي (client-side): بيمنع أي حد يفتح اللينك ويشوف المواعيد،
   لكنه مش بديل عن تسجيل دخول بسيرفر لحماية بيانات مرضى حقيقية.
   ========================================================================= */
(function (global) {
  'use strict';
  var E = global.Eyada || (global.Eyada = {});

  var ACCOUNTS_KEY = 'eyada_accounts_v1';
  var SESSION_KEY = 'eyada_session_v1';
  var TRIES_KEY = 'eyada_tries_v1';
  var SESSION_HOURS = 12;
  var IDLE_MINUTES = 45;
  var MAX_TRIES = 5;
  var LOCK_MS = 60000;

  /* ------------------------------ الأدوار ------------------------------ */
  if (E.ROLES) {
    /* نفس صلاحيات core.js بالظبط — ممنوع أي نسخة تانية تختلف عنها */
    E.ROLES.manager = {
      id: 'manager', label: 'مدير',
      can: { book: true, editPatients: true, changeStatus: true, message: true,
        settings: true, clinicalNotes: true, delete: true, deletePatient: true }
    };
  }

  /* مفيش حسابات تجريبية على الجهاز: الدخول بس بحساب على السيرفر.
     (كان هنا admin/reception بكلمة سر 1234 — اتشالوا) */
  var SEED = [];

  /* ------------------------------ تشفير الرمز ------------------------------ */
  function toHex(buf) {
    var out = '', arr = new Uint8Array(buf);
    for (var i = 0; i < arr.length; i++) out += ('0' + arr[i].toString(16)).slice(-2);
    return out;
  }
  function salt() {
    var a = new Uint8Array(8);
    if (global.crypto && global.crypto.getRandomValues) global.crypto.getRandomValues(a);
    else for (var i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256);
    return toHex(a.buffer);
  }
  function hashPass(pass, s) {
    var text = s + ':' + pass;
    if (global.crypto && global.crypto.subtle && global.crypto.subtle.digest) {
      return global.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)).then(toHex);
    }
    // احتياطي لو الصفحة مش على https
    var h = 5381;
    for (var i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
    return Promise.resolve('weak' + h.toString(16));
  }

  /* ------------------------------ الحسابات ------------------------------ */
  function readAccounts() {
    try { return JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || 'null'); } catch (e) { return null; }
  }
  function writeAccounts(list) {
    try { localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(list)); } catch (e) {}
  }
  function ensureAccounts() {
    if (!SEED.length) {
      try { localStorage.removeItem(ACCOUNTS_KEY); } catch (e) {}
      return Promise.resolve([]);
    }
    var list = readAccounts();
    if (list && list.length) return Promise.resolve(list);
    return Promise.all(SEED.map(function (a) {
      var s = salt();
      return hashPass(a.pass, s).then(function (hash) {
        return { id: a.id, name: a.name, username: a.username, role: a.role, salt: s, hash: hash };
      });
    })).then(function (seeded) { writeAccounts(seeded); return seeded; });
  }

  /* ------------------------------ الدور من السيرفر ------------------------------
     الدور الحقيقي محفوظ في جدول staff على السيرفر، ومتفرض بـ RLS.
     لو الجدول مش متاح (مفيش نت) بنرجع لاسم المستخدم زي الأول. */
  function roleFromUser(user) {
    user = String(user || '');
    if (user.indexOf('manager') === 0 || user.indexOf('admin') === 0) return 'manager';
    if (user.indexOf('doctor') === 0) return 'doctor';
    return 'reception';
  }
  function defaultName(role) {
    return role === 'manager' ? 'مدير العيادة' : (role === 'doctor' ? 'دكتور' : 'موظف استقبال');
  }
  function roleFor(email, user) {
    if (!(global.SUPA && SUPA.enabled) || !SUPA.rest) {
      return Promise.resolve({ role: roleFromUser(user), name: '' });
    }
    /* عمود doctor_name ممكن ميكونش موجود على السيرفر لسه: نقرأ بدونه،
       ونعلّم الجلسة إن العمود مش موجود عشان التوقيع يرجع للاسم في الإعدادات مش يتقفل */
    var q = 'staff?select=role,name,doctor_name&email=eq.' + encodeURIComponent(email);
    return SUPA.rest(q).then(function (rows) {
      var r = rows && rows[0];
      return { role: (r && r.role) || roleFromUser(user), name: (r && r.name) || '', doctorName: (r && r.doctor_name) || '', doctorColMissing: false };
    }).catch(function () {
      return SUPA.rest('staff?select=role,name&email=eq.' + encodeURIComponent(email)).then(function (rows) {
        var r = rows && rows[0];
        return { role: (r && r.role) || roleFromUser(user), name: (r && r.name) || '', doctorName: '', doctorColMissing: true };
      }).catch(function () {
        /* قراءة الطاقم فشلت خالص: أقل صلاحية — استقبال */
        return { role: 'reception', name: '', doctorName: '', doctorColMissing: true };
      });
    });
  }

  /* ------------------------------ الجلسة ------------------------------ */
  function readSession() {
    try {
      /* مع السيرفر: الجلسة المحلية لوحدها مش كفاية — لازم توكن Supabase كمان */
      if (global.SUPA && SUPA.enabled && !SUPA.token()) return null;
      var s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
      if (!s || !s.exp || s.exp < Date.now()) return null;
      return s;
    } catch (e) { return null; }
  }
  function writeSession(user) {
    var s = { id: user.id, name: user.name, role: user.role, doctorName: user.doctorName || '', doctorColMissing: !!user.doctorColMissing, exp: Date.now() + SESSION_HOURS * 3600 * 1000 };
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(s)); } catch (e) {}
    return s;
  }
  function clearSession() { try { localStorage.removeItem(SESSION_KEY); } catch (e) {} }

  function readTries() {
    try { return JSON.parse(localStorage.getItem(TRIES_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function writeTries(t) { try { localStorage.setItem(TRIES_KEY, JSON.stringify(t)); } catch (e) {} }

  /* ------------------------------ شاشة القفل ------------------------------ */
  var lockEl = null;

  function lockMarkup() {
    return '' +
      '<div class="lock-card">' +
        '<div class="lock-brand">' +
          '<span class="lock-mark" aria-hidden="true">' +
            '<img src="mark-white.svg" alt="" width="28" height="28">' +
          '</span>' +
          '<div><strong>عيادة د. صلاح الجمال</strong><span>مواعيد العيادة</span></div>' +
        '</div>' +
        '<h1 class="lock-h1">تسجيل الدخول</h1>' +
        '<p class="lock-sub">ادخل بحسابك عشان تشوف مواعيد العيادة وبيانات المرضى.</p>' +
        '<form class="lock-form" id="lockForm" novalidate>' +
          '<label class="field"><span>اسم المستخدم</span>' +
            '<input type="text" id="lockUser" name="username" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="اسم المستخدم">' +
          '</label>' +
          '<label class="field"><span>الرمز السري</span>' +
            '<input type="password" id="lockPass" name="password" inputmode="text" autocomplete="current-password" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="الرمز">' +
          '</label>' +
          '<p class="lock-err" id="lockErr" role="alert" hidden></p>' +
          '<button class="btn btn-primary btn-block lock-btn" type="submit" id="lockBtn">دخول</button>' +
        '</form>' +
        '<p class="lock-fine">ادخل بحساب العيادة. مفيش حسابات تجريبية على الشاشة — ' +
          'الحساب بيتعمل من إعدادات السيرفر وبكلمة سر حقيقية.</p>' +
      '</div>';
  }

  function buildLock() {
    if (lockEl) return lockEl;
    lockEl = document.createElement('div');
    lockEl.className = 'lock';
    lockEl.id = 'lock';
    lockEl.setAttribute('role', 'dialog');
    lockEl.setAttribute('aria-modal', 'true');
    lockEl.setAttribute('aria-label', 'تسجيل الدخول');
    lockEl.innerHTML = lockMarkup();
    document.body.appendChild(lockEl);

    lockEl.querySelector('#lockForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      attempt();
    });
    return lockEl;
  }

  function showLock(msg) {
    try {
      if (sessionStorage.getItem('eyada_signed_out') === '1') {
        sessionStorage.removeItem('eyada_signed_out');
        msg = 'الجلسة خلصت — ادخل تاني بنفس الحساب.';
      }
      if (sessionStorage.getItem('eyada_kicked') === 'other_tab') {
        sessionStorage.removeItem('eyada_kicked');
        msg = 'اتعمل خروج من تاب تاني على نفس الجهاز — ادخل تاني.';
      }
    } catch (e) {}
    buildLock();
    lockEl.hidden = false;
    document.documentElement.classList.add('locked');
    var err = lockEl.querySelector('#lockErr');
    if (msg) { err.textContent = msg; err.hidden = false; } else { err.hidden = true; err.textContent = ''; }
    /* بنفتكر اسم الحساب على الجهاز ده — الرمز السري بس هو اللي بيتكتب كل مرة */
    try {
      var last = localStorage.getItem('eyada_last_user') || '';
      var u0 = lockEl.querySelector('#lockUser');
      if (u0 && last && !u0.value) u0.value = last;
    } catch (e) {}
    setTimeout(function () {
      var u = lockEl.querySelector('#lockUser');
      var p = lockEl.querySelector('#lockPass');
      if (u && u.value && p) p.focus();
      else if (u && !u.value) u.focus();
    }, 120);
  }

  function hideLock() {
    if (lockEl) lockEl.hidden = true;
    document.documentElement.classList.remove('locked');
  }

  function fail(msg) {
    var err = lockEl.querySelector('#lockErr');
    err.textContent = msg;
    err.hidden = false;
    var pass = lockEl.querySelector('#lockPass');
    if (pass) pass.value = '';
    lockEl.classList.remove('shake');
    void lockEl.offsetWidth;
    lockEl.classList.add('shake');
  }

  /* ------------------------------ الدخول ------------------------------ */
  var busy = false;

  function attempt() {
    if (busy) return;
    var uEl = lockEl.querySelector('#lockUser');
    var pEl = lockEl.querySelector('#lockPass');
    var btn = lockEl.querySelector('#lockBtn');
    /* الموبايل بيكبّر أول حرف وبيسيب مسافة في الآخر — بننضّف الاتنين قبل ما نبعت */
    var user = (uEl.value || '').trim().toLowerCase();
    var pass = (pEl.value || '').trim();

    if (!user || !pass) return fail('اكتب اسم المستخدم والرمز السري.');

    var tries = readTries();
    var rec = tries[user] || { n: 0, until: 0 };
    if (rec.until && rec.until > Date.now()) {
      var secs = Math.ceil((rec.until - Date.now()) / 1000);
      var wait = secs >= 90 ? Math.ceil(secs / 60) + ' دقيقة' : secs + ' ثانية';
      return fail('محاولات كتير غلط. الحساب مقفول مؤقتًا — استنى ' + wait + ' وجرّب تاني، أو كلّم المدير.');
    }

    busy = true;
    btn.disabled = true;
    btn.textContent = 'بيدخل…';

    function badPass(msg) {
      var t2 = readTries();
      var r = t2[user] || { n: 0, until: 0 };
      r.n = (r.n || 0) + 1;
      if (r.n >= MAX_TRIES) {
        /* القفل بيطول مع كل ٥ محاولات غلط: دقيقة → ٥ → ١٥ (أقصى حاجة) */
        r.locks = (r.locks || 0) + 1;
        r.until = Date.now() + Math.min(LOCK_MS * Math.pow(5, r.locks - 1), 900000);
        r.n = 0;
      }
      t2[user] = r;
      writeTries(t2);
      fail(msg);
      return 'bad';
    }

    /* مع السيرفر: الدخول بيتم على Supabase Auth بنفس اسم المستخدم والرمز */
    var login;
    if (global.SUPA && SUPA.enabled) {
      login = SUPA.signIn(user, pass).then(function () {
        var email = user.indexOf('@') < 0 ? user + '@' + SUPA.domain : user;
        return roleFor(email, user).then(function (info) {
          var t = readTries(); delete t[user]; writeTries(t);
          try { localStorage.setItem('eyada_last_user', user); } catch (e) {}
          var session = writeSession({
            id: user, name: info.name || defaultName(info.role), role: info.role, doctorName: info.doctorName || '', doctorColMissing: !!info.doctorColMissing
          });
          hideLock();
          applyUser(session);
          /* إعادة تحميل عشان البيانات تتحمّل بالتوكن الجديد */
          setTimeout(function () { location.reload(); }, 250);
          return 'ok';
        });
      }).catch(function (e) {
        return badPass(e && e.message ? e.message : 'الرمز السري غلط. جرّب تاني.');
      });
    } else {
      login = ensureAccounts().then(function (list) {
        var acc = null;
        for (var i = 0; i < list.length; i++) if (list[i].username === user) { acc = list[i]; break; }
        var check = acc ? hashPass(pass, acc.salt) : Promise.resolve('no-account');
        return check.then(function (h) {
          if (acc && h === acc.hash) {
            var t = readTries(); delete t[user]; writeTries(t);
            var session = writeSession(acc);
            hideLock();
            applyUser(session);
            return 'ok';
          }
          return badPass(acc ? 'الرمز السري غلط. جرّب تاني.' : 'اسم المستخدم مش موجود. راجع الاسم.');
        });
      }).catch(function () {
        fail('حصلت مشكلة. جرّب تاني.');
      });
    }
    login.then(function () {
      busy = false;
      btn.disabled = false;
      btn.textContent = 'دخول';
    });
  }

  /* ------------------------------ تطبيق الحساب ------------------------------ */
  function waitForApp(cb) {
    var tries = 0;
    (function tick() {
      if (global.App && global.App.store && global.App.state) return cb();
      if (++tries > 120) return;
      setTimeout(tick, 100);
    })();
  }

  function applyUser(session) {
    waitForApp(function () {
      var App = global.App;
      App.state.role = session.role;
      if (App.state.settings) App.state.settings.role = session.role;
      /* الدور بقى في الجلسة على الجهاز، مش في صف الإعدادات المشترك */
      try { localStorage.setItem('eyada_role', session.role); } catch (e) {}
      updateHeader(session);
      if (App.render) App.render();
      if (App.afterRender) App.afterRender();
    });
  }

  function roleLabel(role) {
    return (E.ROLES && E.ROLES[role] && E.ROLES[role].label) || role;
  }

  var LOGOUT_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>';

  function updateHeader(session) {
    var bar = document.querySelector('.topbar');
    if (!bar) return;
    var old = bar.querySelector('.who');
    var box = bar.querySelector('.userbar');
    if (!box) {
      box = document.createElement('div');
      box.className = 'userbar';
      if (old) old.parentNode.replaceChild(box, old);
      else bar.appendChild(box);
    }
    box.innerHTML = '<span class="who who-user" title="' + E.escapeHtml(session.name) + '">' +
      '<span class="who-name">' + E.escapeHtml(session.name) + '</span>' +
      '<span class="who-role">' + E.escapeHtml(roleLabel(session.role)) + '</span></span>' +
      '<button class="lock-out" type="button" aria-label="خروج" title="خروج">' + LOGOUT_SVG + '</button>';
    box.querySelector('.lock-out').addEventListener('click', function () {
      var n = 0;
      try { n = (global.OF && OF.pending) ? OF.pending().length : 0; } catch (e) {}
      var msg = n
        ? ('فيه ' + n + ' عملية لسه ما اتزامنتش على السيرفر.\n' +
           'هتفضل محفوظة على الجهاز ومش هتظهر لحساب تاني — بترجع لما تدخل بنفس الحساب (' + session.name + ') في نفس المتصفح.\n\nتخرج؟')
        : 'تخرج من الحساب؟';
      if (global.confirm(msg)) logout();
    });
  }

  function purgeCaches() {
    try {
      for (var i = localStorage.length - 1; i >= 0; i--) {
        var k = localStorage.key(i);
        if (k && k.indexOf('eyada_cache_') === 0) localStorage.removeItem(k);
      }
    } catch (e) {}
  }

  function logout() {
    /* بنلغي الجلسة على السيرفر الأول، وبعدين نمسح ونعمل ريفريش —
       لو عملنا الريفريش بدري الطلب بيتقطع والتوكن يفضل شغال */
    var out = null;
    try { if (global.SUPA && SUPA.signOut) out = SUPA.signOut(); } catch (e) {}
    clearSession();
    try { localStorage.removeItem(ACCOUNTS_KEY); } catch (e) {}
    try {
      for (var i = localStorage.length - 1; i >= 0; i--) {
        var k = localStorage.key(i);
        if (k && k.indexOf('eyada_cache_') === 0) localStorage.removeItem(k);
      }
    } catch (e) {}
    var go = function () { global.location.hash = '#/today'; global.location.reload(); };
    if (out && out.then) { Promise.race([out, new Promise(function (r) { setTimeout(r, 2600); })]).then(go).catch(go); }
    else go();
  }

  /* ------------------------------ الدور من الحساب بس ------------------------------ */
  function guardRoleSwitcher() {
    var App = global.App;
    if (!App || !App.actions || App.actions._roleGuarded) return;
    App.actions['role.set'] = function () {
      if (App.toast) App.toast('الدور بيتحدد من الحساب اللي داخل بيه.');
      else if (global.alert) global.alert('الدور بيتحدد من الحساب اللي داخل بيه.');
    };
    App.actions._roleGuarded = true;
  }

  /* ------------------------------ القفل بعد فترة سكون ------------------------------ */
  function idleWatch(session) {
    var last = Date.now();
    var reset = function () { last = Date.now(); };
    ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) {
      document.addEventListener(ev, reset, { passive: true });
    });
    setInterval(function () {
      if (!readSession()) return;
      if (Date.now() - last > IDLE_MINUTES * 60000) logout();
    }, 30000);
  }

  /* ------------------------------ التشغيل ------------------------------ */
  function boot() {
    var session = readSession();
    ensureAccounts();
    /* من غير جلسة: مفيش أي بيانات مرضى تتسيب على الجهاز */
    if (!session) { purgeCaches(); showLock(); return; }
    hideLock();
    applyUser(session);
    refreshSessionRole(session);
    idleWatch(session);
    setInterval(guardRoleSwitcher, 400);
    guardRoleSwitcher();
    // لو الجلسة خلصت والتطبيق مفتوح
    setInterval(function () {
      if (!readSession() && !busy) showLock('الجلسة خلصت. ادخل تاني.');
    }, 30000);
  }

  /* الدور ممكن يتغيّر من السيرفر (المدير بيدّي حد دور دكتور) — بنقراه كل فتحة */
  /* بنتأكد من صف الطاقم في كل فتحة: الاسم والدور من السيرفر، ولو الحساب اتشال بنقفل */
  function refreshSessionRole(session) {
    if (!(global.SUPA && SUPA.enabled)) return;
    var email = '';
    try { email = localStorage.getItem('eyada_supa_email') || ''; } catch (e) {}
    if (!email) return;
    roleFor(email, session.id).then(function (info) {
      if (!info || !info.role) {
        try { localStorage.removeItem('eyada_session_v1'); } catch (e) {}
        showLock('حسابك مش موجود في طاقم العيادة — ادخل تاني');
        return;
      }
      if (info.role === session.role && (info.name || '') === (session.name || '')) return;
      var s2 = writeSession({ id: session.id, name: info.name || session.name, role: info.role, doctorName: info.doctorName || '', doctorColMissing: !!info.doctorColMissing });
      applyUser(s2);
    }).catch(function () {});
  }

  global.Auth = {
    logout: logout,
    current: readSession,
    accounts: ensureAccounts,
    show: showLock
  };

  /* تاب تاني عمل خروج أو دخل بحساب تاني → التاب ده يقفل كمان */
  function watchOtherTabs() {
    try {
      global.addEventListener('storage', function (ev) {
        if (!ev || ev.key !== SESSION_KEY) return;
        try { sessionStorage.setItem(ev.newValue ? 'eyada_signed_out' : 'eyada_kicked', ev.newValue ? '1' : 'other_tab'); } catch (e) {}
        try { location.reload(); } catch (e) {}
      });
    } catch (e) {}
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  watchOtherTabs();
})(typeof window !== 'undefined' ? window : globalThis);
