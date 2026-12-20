/* offline.js — التطبيق يشتغل من غير نت: آخر بيانات معروفة + طابور كتابة بيتأكد من السيرفر
   قواعد: مفيش حاجة بتتعلّم «اتحفظت» غير لما السيرفر يأكد. الطابور بيفضل بعد الريستارت. */
(function (global) {
  'use strict';
  /* ---------- IndexedDB: التخزين الدائم على الجهاز (أكبر من localStorage وبيفضل بعد الريستارت) ---------- */
  var IDB_NAME = 'clinic-of-v2', IDB_VER = 2, idbOpening = null;
  function idbOpen() {
    if (idbOpening) return idbOpening;
    idbOpening = new Promise(function (ok, bad) {
      var req;
      try { req = global.indexedDB.open(IDB_NAME, IDB_VER); } catch (e) { return bad(e); }
      req.onupgradeneeded = function () {
        var d = req.result;
        if (!d.objectStoreNames.contains('state')) d.createObjectStore('state', { keyPath: 'k' });
        if (!d.objectStoreNames.contains('blocks')) d.createObjectStore('blocks', { keyPath: 'k' });
      };
      req.onsuccess = function () { ok(req.result); };
      req.onerror = function () { bad(req.error || new Error('idb')); };
      req.onblocked = function () { bad(new Error('idb-blocked')); };
    }).catch(function (e) { idbOpening = null; throw e; });
    return idbOpening;
  }
  var OFDB = {
    available: function () { try { return !!global.indexedDB; } catch (e) { return false; } },
    get: function (store, k) {
      return idbOpen().then(function (d) {
        return new Promise(function (ok, bad) {
          var t = d.transaction(store, 'readonly');
          var r = t.objectStore(store).get(k);
          r.onsuccess = function () { ok(r.result || null); };
          r.onerror = function () { bad(r.error || new Error('idb-read')); };
        });
      });
    },
    put: function (store, obj) {
      return idbOpen().then(function (d) {
        return new Promise(function (ok, bad) {
          var t = d.transaction(store, 'readwrite');
          t.objectStore(store).put(obj);
          t.oncomplete = function () { ok(true); };
          t.onabort = function () { bad(t.error || new Error('idb-abort')); };
        });
      });
    }
  };
  var KEY = 'eyada_offline_v1';
  var MARK = 'eyada_pending_mark';
  var stateOwner = null;
  var state = null;
  var staleAt = 0;          /* آخر مرة عرضنا بيانات من الكاش */
  var flushing = false;
  var bookQFn = null;       /* طابور الحجز (IndexedDB) — بيتحط من init */
  var bookingPending = 0;
  var idbReady = false, idbDirty = false, idbTimer = 0, hydratedFor = null;
  /* ترتيب المزامنة: مرضى ← مواعيد ← علاج ← فلوس ← مخزون ← معمل */
  var KIND_GROUP = {
    patient: 1, appointment: 2, booking: 2, appt_status: 2,
    treatment: 3, treatment_plan: 3, tooth_chart: 3,
    invoice: 4, payment: 4, expense: 4,
    inventory: 5, lab: 6
  };
  function groupOf(kind) { return KIND_GROUP[kind] || 9; }

  /* ---------- كل حاجة على الجهاز مربوطة بالحساب اللي عملها ---------- */
  function tokenSub() {
    try {
      var t = String(SUPA.token()).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      var sub = JSON.parse(atob(t)).sub || '';
      return /^[0-9a-f-]{36}$/i.test(sub) ? sub : '';
    } catch (e) { return ''; }
  }
  function owner() {
    var sub = tokenSub();
    if (sub) return sub;
    try {
      var e = (global.SUPA && SUPA.email && SUPA.email()) || '';
      if (e) return String(e).trim().toLowerCase();
    } catch (x) {}
    return 'anon';
  }
  function keyFor(o) { return KEY + '::' + o; }
  function blank() {
    return { snap: { ts: 0, settings: null, doctors: null, patients: null }, cache: {}, queue: [] };
  }
  function norm(o) {
    o.snap = o.snap || { ts: 0, settings: null, doctors: null, patients: null };
    o.cache = o.cache || {};
    o.queue = o.queue || [];
    return o;
  }
  function loadFor(o) {
    try {
      var raw = global.localStorage.getItem(keyFor(o));
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return norm(parsed);
      }
      /* ترحيل مرة واحدة من النسخة القديمة اللي كانت من غير حساب:
         بننقل الطابور بس، وبنرمي كاش المرضى القديم لأنه مش مربوط بحساب */
      var legacyRaw = global.localStorage.getItem(KEY);
      if (legacyRaw) {
        var lg = null;
        try { lg = JSON.parse(legacyRaw); } catch (e2) { lg = null; }
        if (lg && (lg.queue || []).length) {
          lg.queue.forEach(function (x) { x.legacy = true; });
          lg.snap = { ts: 0, settings: null, doctors: null, patients: null };
          lg.cache = {};
          norm(lg);
          global.localStorage.setItem(keyFor(o), JSON.stringify(lg));
          global.localStorage.setItem(KEY + '.moved', String(Date.now()));
          global.localStorage.removeItem(KEY);
          return lg;
        }
        global.localStorage.removeItem(KEY);
      }
    } catch (e) {}
    return blank();
  }
  function syncOwner() {
    var o = owner();
    if (o !== stateOwner || !state) {
      stateOwner = o; state = loadFor(o); checkWipe();
      if (hydratedFor !== o) { hydratedFor = o; idbReady = false; hydrate(); }
    }
    return stateOwner;
  }
  function markCount() {
    return (state.queue || []).filter(function (x) { return x.state === 'pending' || x.state === 'conflict'; }).length;
  }
  function readMark() {
    try {
      var m = new RegExp('(?:^|; )' + MARK + '=([^;]*)').exec(global.document.cookie);
      return m ? decodeURIComponent(m[1]) : '';
    } catch (e) { return ''; }
  }
  /* علامة بره الستوراج: لو بيانات المتصفح اتمسحت والطابور ضاع، العلامة تفضل ونحذّر الموظف */
  function readMarks() {
    var out = {};
    try {
      var raw = readMark();
      if (!raw) return out;
      raw.split('~').forEach(function (seg) {
        var p = String(seg).split('|');
        if (p.length === 3 && p[0]) out[p[0]] = { n: Number(p[1]) || 0, at: Number(p[2]) || 0 };
      });
    } catch (e) {}
    return out;
  }
  function writeMarks(m) {
    try {
      var segs = [];
      for (var k in m) { if (m[k] && m[k].n > 0) segs.push(k + '|' + m[k].n + '|' + m[k].at); }
      if (!segs.length) { global.document.cookie = MARK + '=;path=/;max-age=0;SameSite=Lax'; return; }
      global.document.cookie = MARK + '=' + encodeURIComponent(segs.join('~')) + ';path=/;max-age=2592000;SameSite=Lax';
    } catch (e) {}
  }
  /* علامة لكل حساب لوحده — حساب مش بيمسح علامة حساب تاني */
  function markCookie() {
    try {
      var m = readMarks();
      if (markCount() > 0) m[stateOwner] = { n: markCount(), at: Date.now() };
      else delete m[stateOwner];
      writeMarks(m);
    } catch (e) {}
  }
  function checkWipe() {
    var m = readMarks();
    var mine = m[stateOwner];
    if (!mine || !mine.n || markCount()) return null;
    state.wipeWarn = { n: mine.n, at: mine.at || 0 };
    try { global.localStorage.setItem(keyFor(stateOwner), JSON.stringify(state)); } catch (e) {}
    delete m[stateOwner];
    writeMarks(m);
    return state.wipeWarn;
  }
  function saveLocal() {
    try { global.localStorage.setItem(keyFor(stateOwner || owner()), JSON.stringify(state)); } catch (e) {}
  }
  /* كل حفظ بيتكتب كمان في IndexedDB — عشان يفضل بعد الريستارت ولو localStorage اتملى أو اتمسح */
  function writeIdb() {
    if (!global.OFDB || !OFDB.available() || !state) return;
    idbDirty = false;
    var copy;
    try { copy = JSON.parse(JSON.stringify(state)); } catch (e) { return; }
    copy.k = stateOwner || owner();
    copy.savedAt = Date.now();
    state.savedAt = copy.savedAt;
    OFDB.put('state', copy).catch(function () { idbDirty = true; });
  }
  function scheduleIdb() {
    if (!global.OFDB || !OFDB.available()) return;
    idbDirty = true;
    if (!idbReady) return;
    if (idbTimer) return;
    idbTimer = setTimeout(function () { idbTimer = 0; if (idbDirty) writeIdb(); }, 150);
  }
  function save() {
    saveLocal();
    scheduleIdb();
    markCookie();
  }
  /* بنقرا نسخة الجهاز الدائمة: لو أحدث من اللي في الميموري (localStorage اتمسح أو اتملى) بناخدها */
  function hydrate() {
    if (!global.OFDB || !OFDB.available()) { idbReady = true; return Promise.resolve(); }
    var k = stateOwner || owner();
    return OFDB.get('state', k).then(function (rec) {
      if (rec && rec.k === k) {
        var mine = (state && state.savedAt) || 0;
        if ((rec.savedAt || 0) > mine) {
          delete rec.k;
          state = norm(rec);
          saveLocal();
          try { paintBanner(); } catch (e) {}
          try { if (global.App && App.render) App.render(); } catch (e) {}
        }
      }
      idbReady = true;
      writeIdb();
    }).catch(function () { idbReady = true; });
  }
  function online() { return global.navigator.onLine !== false; }
  function pending() { syncOwner(); return state.queue.filter(function (x) { return x.state === 'pending'; }); }
  function conflicts() { syncOwner(); return state.queue.filter(function (x) { return x.state === 'conflict'; }); }

  /* ---------- تغيير حالة موعد أوفلاين ---------- */
  var STATUS_AR = { arrived: 'وصل', done: 'خلص', no_show: 'مجاش', booked: 'محجوز', confirmed: 'مؤكد', cancelled: 'ملغي' };
  function patientNameOf(appt) {
    if (appt.patientName) return appt.patientName;
    try {
      var ps = (global.App && App.state && App.state.patients) || [];
      for (var i = 0; i < ps.length; i++) { if (ps[i] && ps[i].id === appt.patientId) return ps[i].name || ''; }
    } catch (e) {}
    return '';
  }
  function queueApptStatus(appt, status, reason) {
    if (!appt || !appt.id) return null;
    syncOwner();
    var log = (appt.statusLog || appt.status_log || []).concat([{ status: status, at: new Date().toISOString(), reason: reason || '' }]);
    /* شرط updated_at: لو حد عدّل الموعد من جهاز تاني، الـPATCH بيرجع فاضي ويبقى «محتاج مراجعة» بدل ما يمسح تعديله */
    var guard = appt.updatedAt || appt.updated_at || '';
    var path = 'appointments?id=eq.' + encodeURIComponent(appt.id) +
      (guard ? '&updated_at=eq.' + encodeURIComponent(guard) : '');
    var stamp = new Date().toISOString();
    var item = enqueue({
      kind: 'appt_status',
      path: path,
      method: 'PATCH',
      prefer: 'return=representation',
      body: { status: status, status_log: log, updated_at: stamp },
      label: 'حالة موعد: ' + (patientNameOf(appt) || appt.patientId || '') + ' → ' + (STATUS_AR[status] || status)
    });
    /* بنحدّث النسخة المحلية كمان: الحالة والسجل وupdated_at اللي السيرفر هيحطه،
       عشان تغيير تاني على نفس الموعد أوفلاين ياخد الشرط الصح بدل ما يتعارض مع نفسه */
    try {
      appt.status = status; appt.statusLog = log; appt.updatedAt = stamp;
      var cached = findCachedAppt(appt.id);
      if (cached) { cached.status = status; cached.statusLog = log; cached.updatedAt = stamp; }
    } catch (e) {}
    state.statusPending = state.statusPending || {};
    state.statusPending[appt.id] = status;
    save(); paintBanner();
    return item;
  }
  function findCachedAppt(id) {
    syncOwner();
    var c = state.cache || {};
    for (var k in c) {
      if (k.indexOf('listAppointments') !== 0) continue;
      var d = c[k] && c[k].data;
      if (Array.isArray(d)) for (var i = 0; i < d.length; i++) { if (d[i] && d[i].id === id) return d[i]; }
    }
    return null;
  }
  function statusPendingFor(id) {
    syncOwner();
    return (state.statusPending && state.statusPending[id]) || null;
  }

  /* ------------------------------ كاش القراءات ------------------------------ */
  function argKey(fn, args) {
    try { return fn + ':' + JSON.stringify([].slice.call(args || [])); } catch (e) { return fn + ':?'; }
  }
  function cachePut(fn, args, data) {
    state.cache[argKey(fn, args)] = { ts: Date.now(), data: data };
    /* منمسحش الكاش القديم كله؛ بس نحدد حجمه */
    var keys = Object.keys(state.cache);
    if (keys.length > 60) {
      keys.sort(function (a, b) { return (state.cache[a].ts || 0) - (state.cache[b].ts || 0); });
      for (var i = 0; i < keys.length - 60; i++) delete state.cache[keys[i]];
    }
    save();
  }
  function cachePutRaw(key, data) {
    state.cache[key] = { ts: Date.now(), data: data };
    var keys = Object.keys(state.cache);
    if (keys.length > 80) {
      keys.sort(function (a, b) { return (state.cache[a].ts || 0) - (state.cache[b].ts || 0); });
      for (var i = 0; i < keys.length - 80; i++) delete state.cache[keys[i]];
    }
    save();
  }
  /* آخر نسخة مخزّنة لجدول معيّن — بتستعملها الشاشات اللي بتسأل بفلتر مختلف كل مرة */
  function cachedTable(table) {
    syncOwner();
    var best = null, bestScore = -1;
    for (var k in state.cache) {
      if (k.indexOf('rest:' + table) !== 0 && k.indexOf(table + ':') !== 0) continue;
      var c = state.cache[k];
      if (!c || !Array.isArray(c.data) || !c.data.length) continue;
      /* بنفضّل النسخة الأكمل (أكتر حقول) — مش مجرد الأحدث، عشان استعلام فيه select=id ميشوّش الشاشة */
      var score = 0;
      try { score = Object.keys(c.data[0] || {}).length * 1000000 + (c.ts || 0) / 1e6; } catch (e) { score = c.ts || 0; }
      if (score > bestScore) { bestScore = score; best = c.data; }
    }
    return best;
  }
  function cacheGet(fn, args) {
    var hit = state.cache[argKey(fn, args)];
    return hit && hit.data !== undefined ? hit : null;
  }

  /* بيلف قراءات SUPA.rest نفسها: أي شاشة اتفتحت والنت شغال بتفضل شغالة والنت مقطوع */
  function wrapRest() {
    if (!global.SUPA || !SUPA.rest || SUPA.__ofWrapped) return;
    var orig = SUPA.rest;
    SUPA.rest = function (path, opts) {
      var method = (opts && opts.method) || 'GET';
      var p = String(path || '');
      if (method !== 'GET' || p.indexOf('rpc/') === 0 || p.indexOf('auth/') === 0) {
        /* الكتابة: الفواتير بس بتتحفظ على الجهاز لو النت قطع — الباقي بيتعامل مع نفسه في مكانه */
        var queuedTable = /^invoices(\?|$)/.test(p) ? 'invoice'
          : (/^payments(\?|$)/.test(p) ? 'payment'
          : (/^patients(\?|$)/.test(p) ? 'patient' : ''));
        if (method !== 'POST' || !queuedTable) return orig.apply(SUPA, arguments);
        return orig.apply(SUPA, arguments).catch(function (e) {
          var network = (!global.navigator || navigator.onLine === false || !e || !e.status);
          if (!network) throw e;
          return queueWriteOffline(queuedTable, p, opts);
        });
      }
      var key = 'rest:' + p;
      return orig.apply(SUPA, arguments).then(function (r) {
        syncOwner();
        cachePutRaw(key, r);
        if (staleAt) { staleAt = 0; paintBanner(); }
        return withEcho(p, r);
      }).catch(function (e) {
        if (e && (e.status === 401 || e.status === 403)) throw e;
        syncOwner();
        var hit = state.cache[key];
        if (hit && hit.data !== undefined) { staleAt = hit.ts; paintBanner(); return withEcho(p, hit.data); }
        throw e;
      });
    };
    SUPA.__ofWrapped = true;
  }

  /* بيلف دوال المتجر: كل قراءة ناجحة بتتخزن، ولو النت قطع بنرجع آخر نسخة ونعلّم إنها قديمة */
  function wrapStore(store) {
    if (!store || store.__ofWrapped) return;
    store.__ofWrapped = true;
    ['listPatients', 'listDoctors', 'listAppointments', 'listPayments', 'listInvoices', 'listExpenses', 'listMessages', 'patientsByPhone']
      .forEach(function (name) {
        var orig = store[name];
        if (typeof orig !== 'function') return;
        store[name] = function () {
          var args = arguments, self = this;
          return orig.apply(self, args).then(function (r) {
            cachePut(name, args, r);
            if (staleAt) { staleAt = 0; paintBanner(); }
            return r;
          }).catch(function (e) {
            /* 401/403 معناها الجلسة خلصت — مش نت ضعيف، فمينفعش نعرض كاش قديم */
            if (e && (e.status === 401 || e.status === 403)) throw e;
            var hit = cacheGet(name, args);
            if (hit) { staleAt = hit.ts; paintBanner(); return hit.data; }
            throw e;
          });
        };
      });
  }

  /* ------------------------------ لقطة البداية ------------------------------ */
  function snapshot(st) {
    if (!st) return;
    syncOwner();
    state.snap = {
      ts: Date.now(),
      settings: st.settings || null,
      doctors: st.doctors || null,
      patients: st.patients || null,
      settingsOk: !!st.settingsOk
    };
    save();
  }
  function restore() {
    syncOwner();
    var s = state.snap;
    if (!s || !s.ts) return null;
    return s;
  }

  /* ------------------------------ الطابور ------------------------------ */
  function uid(p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function enqueue(op) {
    syncOwner();
    state.seq = (state.seq || 0) + 1;
    var item = {
      id: op.id || uid('op_'), kind: op.kind || 'write', path: op.path, method: op.method || 'POST',
      body: op.body, prefer: op.prefer, at: Date.now(), state: 'pending', label: op.label || '', tries: 0, nextAt: 0, lastError: '',
      owner: stateOwner,
      group: groupOf(op.kind || 'write'), seq: state.seq, dedupe: op.dedupe || ''
    };
    state.queue.push(item);
    save(); paintBanner();
    return item;
  }
  function drop(id) {
    state.queue = state.queue.filter(function (x) { return x.id !== id; });
    save(); paintBanner();
  }
  var MAX_TRIES = 5;
  /* تاب واحد بس يزامن في نفس الوقت — من غير كده تابات مفتوحة بتعمل نفس العملية مرتين */
  function flush() {
    var locks = global.navigator && navigator.locks;
    if (!locks || !locks.request) return flushInner();
    return locks.request('eyada-of-flush', { ifAvailable: true }, function (lock) {
      if (!lock) return { done: 0, left: pending().length, busy: true };
      return flushInner();
    });
  }
  function flushInner() {
    syncOwner();
    if (flushing || !online() || !global.SUPA || !SUPA.rest) return Promise.resolve({ done: 0, left: pending().length });
    flushing = true;
    var done = 0;
    /* الترتيب مهم: المريض قبل الموعد، والموعد قبل العلاج، والعلاج قبل الدفعة */
    var list = pending().slice().sort(function (a, b) {
      return (a.group || 9) - (b.group || 9) || (a.seq || 0) - (b.seq || 0);
    });
    function step(i) {
      if (i >= list.length) { flushing = false; paintBanner(); return Promise.resolve({ done: done, left: pending().length }); }
      var it = list[i];
      if (!online()) { flushing = false; return Promise.resolve({ done: done, left: pending().length }); }
      /* محاولة فشلت قبل كده: بنستنى الـbackoff بدل ما نضرب السيرفر كل مرة */
      if (it.nextAt && it.nextAt > Date.now()) { return step(i + 1); }
      return SUPA.rest(it.path, { method: it.method, body: it.body, prefer: it.prefer }).then(function (res) {
        /* PATCH بيرجع [] لو مفيش صف اتغير — يعني حاجة اتعدلت على السيرفر */
        var emptyPatch = it.method === 'PATCH' && Array.isArray(res) && res.length === 0;
        if (emptyPatch) {
          it.state = 'conflict'; it.lastError = 'اتغيّر على السيرفر قبل كده';
        } else {
          state.queue = state.queue.filter(function (x) { return x.id !== it.id; });
          state.lastSyncAt = Date.now();
          if (it.kind === 'appt_status' && state.statusPending) {
            var m = /id=eq\.([^&]+)/.exec(String(it.path || ''));
            if (m) delete state.statusPending[decodeURIComponent(m[1])];
          }
          done++;
        }
        save();
        return step(i + 1);
      }).catch(function (e) {
        var msg = String((e && e.message) || '');
        it.tries = (it.tries || 0) + 1;
        it.lastError = msg;
        if (e && e.status === 409) { it.state = 'conflict'; }
        else if (e && e.status && e.status < 500 && e.status !== 429) { it.state = 'conflict'; }
        else {
          /* مشكلة سيرفر/نت: بنستنى أطول في كل محاولة، وبعد سقف المحاولات بنوقف
             ونعرضها للمراجعة بدل ما تفضل تحاول للأبد */
          it.nextAt = Date.now() + Math.min(30 * 60 * 1000, 20000 * Math.pow(2, it.tries - 1));
          if (it.tries >= MAX_TRIES) {
            it.state = 'conflict';
            it.lastError = 'السيرفر مش مستجيب بعد ' + it.tries + ' محاولات — راجع العنصر';
            it.nextAt = 0;
          }
        }
        save();
        return step(i + 1);
      });
    }
    return step(0);
  }

  /* ------------------------------ اللافتة ------------------------------ */
  function fmtTime(ts) {
    try {
      return new Intl.DateTimeFormat('ar-EG-u-nu-latn', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' }).format(new Date(ts));
    } catch (e) { return ''; }
  }
  function refreshBookingCount() {
    if (!bookQFn) return;
    try {
      var q = bookQFn();
      if (!q || !q.personal) return;
      q.personal().then(function (list) {
        var n = (list || []).filter(function (x) { return x.state === 'pending'; }).length;
        if (n !== bookingPending) { bookingPending = n; paintBanner(); }
      }).catch(function () {});
    } catch (e) {}
  }
  function paintBanner() {
    refreshBookingCount();
    var el = global.document.getElementById('of-banner');
    if (!el) {
      el = global.document.createElement('div');
      el.id = 'of-banner';
      el.className = 'of-banner';
      el.setAttribute('role', 'status');
      global.document.body.insertBefore(el, global.document.body.firstChild);
    }
    syncOwner();
    var wait = pending().length, conf = conflicts().length;
    var parts = [];
    if (state.wipeWarn && !state.wipeDismissed) parts.push('⚠ ' + state.wipeWarn.n + ' عملية كانت على الجهاز ومش موجودة');
    if (!online()) parts.push('بدون نت');
    else if (staleAt) parts.push('النت ضعيف — بيانات آخر تحديث ' + fmtTime(staleAt));
    if (wait) parts.push(wait + ' في انتظار المزامنة' + (state.lastSyncAt ? ' · آخر مزامنة ' + fmtTime(state.lastSyncAt) : ''));
    if (conf) parts.push(conf + ' محتاجة مراجعة');
    if (bookingPending) parts.push(bookingPending + ' حجز على الجهاز');
    if (!parts.length) { el.classList.add('hidden'); el.innerHTML = ''; return; }
    el.classList.remove('hidden');
    el.innerHTML = '<span class="of-dot"></span><span>' + parts.join(' · ') + '</span>' +
      (conf ? '<button class="of-btn" data-action="of.review">راجع</button>' : '') +
      (wait && online() ? '<button class="of-btn" data-action="of.sync">زامن</button>' : '') +
      ((wait || conf || bookingPending) ? '<button class="of-btn" data-action="of.queue">كل العمليات</button>' : '') +
      ((state.wipeWarn && !state.wipeDismissed) ? '<button class="of-btn" data-action="of.wipe">اعرف</button>' : '');
  }

  function style() {
    if (global.document.getElementById('of-css')) return;
    var st = global.document.createElement('style');
    st.id = 'of-css';
    st.textContent = '.of-banner{position:sticky;top:0;z-index:60;display:flex;gap:8px;align-items:center;justify-content:center;' +
      'padding:8px 12px;background:#B45309;color:#fff;font-size:.85rem;font-weight:600;text-align:center}' +
      '.of-banner.hidden{display:none}' +
      '.of-dot{width:8px;height:8px;border-radius:50%;background:#fff;opacity:.85;flex:none}' +
      '.of-btn{background:#fff;color:#B45309;border:0;border-radius:999px;padding:4px 12px;font-weight:700;font-size:.8rem}';
    global.document.head.appendChild(st);
  }

  /* ------------------------------ الربط ------------------------------ */
  function init() {
    style();
    var App = global.App;
    if (!App) return;
    wrapRest();
    if (App.store) wrapStore(App.store);
    syncOwner();
    ensureBlock();
    var prevAR = App.afterRender;
    App.afterRender = function () {
      if (prevAR) prevAR.apply(this, arguments);
      wrapRest();
      if (App.store && !App.store.__ofWrapped) wrapStore(App.store);
      paintBanner();
    };
    App.actions['of.sync'] = function (el) {
      if (el) el.disabled = true;
      flush().then(function (r) {
        paintBanner();
        if (App.toast) App.toast(r.left ? ('اتزامن ' + r.done + ' · فاضل ' + r.left) : ('اتزامن ' + r.done + ' عنصر'), r.left ? 'bad' : '');
        if (App.render) App.render();
      });
    };
    App.actions['of.review'] = function () {
      var list = conflicts();
      if (!list.length) return App.toast('مفيش حاجة محتاجة مراجعة');
      var html = '<h3 class="sec">عناصر محتاجة مراجعة</h3>' +
        '<p class="hint">السجل اتغيّر على السيرفر قبل ما تعديلك يتزامن. «صحّح» بيعيد تعديلك على النسخة الجديدة اللي على السيرفر، و«استبعد» بيسيب السيرفر زي ما هو ويلغي تعديلك.</p>' +
        list.map(function (it) {
          /* العنوان وسطر الخطأ ياخدوا العرض كله فوق، والزراير تحتهم — عشان النص مايتزنقش في عمود ضيق */
          return '<div class="pay-row" style="flex-wrap:wrap;row-gap:6px">' +
            '<div style="flex:1 1 100%;min-width:0"><span>' + (it.label || it.kind) + '</span>' +
            '<small style="display:block;margin-top:2px">' + (it.lastError || '') + '</small></div>' +
            '<button class="mini" data-action="of.fix" data-id="' + it.id + '">صحّح</button>' +
            '<button class="mini" data-action="of.keep" data-id="' + it.id + '">استبعد</button></div>';
        }).join('');
      App.openSheet('مراجعة', html);
    };
    App.actions['of.keep'] = function (el) {
      drop(el.getAttribute('data-id'));
      App.closeSheet();
      paintBanner();
      App.toast('اتشال — التعديل ده مش هيتطبق على السيرفر');
    };
    /* صحّح: بنقرأ النسخة الحالية من السيرفر ونعيد تطبيق التعديل عليها */
    App.actions['of.fix'] = function (el) {
      if (el && el.disabled) return;
      var id = el.getAttribute('data-id');
      var it = state.queue.filter(function (x) { return x.id === id; })[0];
      if (!it) return App.toast('العنصر مش موجود');
      if (el) el.disabled = true;
      var fresh = Promise.resolve(null);
      if (it.method === 'PATCH' && it.path) {
        /* القراءة لازم تكون من غير شرط updated_at القديم، وإلا الصف مش هيرجع أبدًا
           والتصحيح هيفضل يفشل بنفس الشرط القديم */
        var getPath = it.path.replace(/[&?]updated_at=eq\.[^&]*/, '');
        if (/[?&]$/.test(getPath)) getPath = getPath.slice(0, -1);
        fresh = SUPA.rest(getPath).catch(function () { return null; });
      }
      fresh.then(function (rows) {
        var row = Array.isArray(rows) && rows[0] ? rows[0] : null;
        /* السجل اللي على السيرفر بيفضل، وبنضيف عليه تعديلنا بس — مش بنستبدله */
        if (row && it.body && Array.isArray(it.body.status_log)) {
          var srvLog = Array.isArray(row.status_log) ? row.status_log : [];
          var mine = it.body.status_log[it.body.status_log.length - 1];
          it.body.status_log = srvLog.concat(mine ? [mine] : []);
        }
        if (row && it.body && it.body.updated_at && row.updated_at) {
          it.body.updated_at = row.updated_at;
          /* بنحدّث شرط updated_at في المسار كمان، وإلا التصحيح هيفضل يرجع فاضي */
          if (it.path && it.path.indexOf('updated_at=eq.') >= 0) {
            it.path = it.path.replace(/updated_at=eq\.[^&]*/, 'updated_at=eq.' + encodeURIComponent(row.updated_at));
          }
        }
        it.state = 'pending';
        it.tries = 0;
        it.nextAt = 0;
        it.lastError = '';
        save(); paintBanner();
        return flush();
      }).then(function (r) {
        var still = conflicts().length;
        App.closeSheet();
        if (still) App.toast('لسه فيه عناصر محتاجة مراجعة — السيرفر رفض التعديل تاني', 'bad');
        else App.toast('اتظبط — التعديل اتحفظ على السيرفر');
        if (App.render) App.render();
      }).catch(function (e) {
        App.toast(App.friendlyErr ? App.friendlyErr(e, 'مش قادر أظبط العنصر ده') : (e && e.message) || 'مش قادر أظبط العنصر ده', 'bad');
        if (el) el.disabled = false;
      });
    };
    /* ---------- شاشة واحدة لكل العمليات اللي على الجهاز ---------- */
    function bookingQueue() {
      try {
        if (!global.ClinicOutbox) return null;
        var t = '';
        try {
          var part = String(SUPA.token()).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
          t = JSON.parse(atob(part)).sub || '';
        } catch (e) { t = ''; }
        if (!/^[0-9a-f-]{36}$/i.test(t)) return null;
        return global.ClinicOutbox.queue('clinic-booking', t);
      } catch (e) { return null; }
    }
    bookQFn = bookingQueue;
    var STATE_AR = { pending: 'مستني النت', conflict: 'محتاج مراجعة', review: 'محتاج مراجعة' };
    function esc(v) {
      return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
      });
    }
    App.actions['of.queue'] = function () {
      var rows = [];
      var list = pending().concat(conflicts());
      list.forEach(function (it) {
        rows.push('<div class="pay-row"><span>' + esc(it.label || it.kind) + '</span>' +
          '<small>' + esc(STATE_AR[it.state] || it.state) + (it.lastError ? ' · ' + esc(it.lastError) : '') + '</small>' +
          (it.state === 'pending' ? '' : '<button class="mini" data-action="of.fix" data-id="' + esc(it.id) + '">صحّح</button>') +
          '<button class="mini" data-action="of.keep" data-id="' + esc(it.id) + '">استبعد</button></div>');
      });
      var q = bookingQueue();
      var p2 = q ? q.personal().catch(function () { return []; }) : Promise.resolve([]);
      p2.then(function (b) {
        (b || []).forEach(function (it) {
          var lab = 'حجز · ' + (it.payload.date || '') + ' ' + (it.payload.time || '');
          rows.push('<div class="pay-row"><span>' + esc(lab) + '</span>' +
            '<small>' + esc(STATE_AR[it.state] || it.state) + '</small>' +
            '<button class="mini" data-action="book.retryOp" data-op="' + esc(it.op) + '">جرّب تاني</button>' +
            '<button class="mini" data-action="book.dropOp" data-op="' + esc(it.op) + '">استبعد</button></div>');
        });
        App.openSheet('العمليات على الجهاز',
          (rows.length ? rows.join('') : '<p class="hint">مفيش حاجة على الجهاز — كله متزامن.</p>') +
          '<p class="hint">«مستني النت» بيتزامن لوحده أول ما النت يرجع. «محتاج مراجعة» محتاج قرار منك.</p>' +
          (rows.length ? '<p class="hint" style="color:#B45309"><b>متسحش بيانات المتصفح ولا تعمل «مسح كاش» للتطبيق قبل ما العمليات دي تتزامن.</b> لو اتمسحت هتضيع ومش هترجع.</p>' : ''));
      });
    };

    App.actions['of.wipe'] = function () {
      var w = state.wipeWarn || {};
      App.openSheet('عمليات ضاعت من الجهاز',
        '<p class="hint">الجهاز كان فيه <b>' + esc(w.n || 0) + '</b> عملية مستنية النت، وبيانات المتصفح اتمسحت فمبقوش موجودين.</p>' +
        '<p class="hint">يعني مش هيتزامنوا لوحدهم. راجع المواعيد/الدفعات/الروشتات اللي اتسجلت في الوقت ده وقول للمسؤول يراجعها.</p>' +
        '<p class="hint"><b>عشان ميحصلش تاني:</b> متعملش «مسح بيانات الموقع» ولا «مسح كاش» في المتصفح والتطبيق فيه عمليات لسه ما اتزامنتش — اللافتة البرتقالية فوق بتقولك العدد.</p>',
        { footer: '<button class="btn btn-primary btn-block" data-action="of.wipeOk">فهمت</button>' });
    };
    App.actions['of.wipeOk'] = function () {
      state.wipeDismissed = true; save(); App.closeSheet(); paintBanner();
    };
    global.addEventListener('online', function () { paintBanner(); flush(); });
    global.addEventListener('offline', function () { paintBanner(); });
    paintBanner();
    if (online() && pending().length) setTimeout(flush, 2500);
  }

  /* فاتورة والنت مقطوع: رقم من البلوك المحجوز + العملية على الطابور + نرجّع الصف زي ما السيرفر كان هيرجّعه */
  function queueWriteOffline(kind, path, opts) {
    syncOwner();
    var rows = (opts && opts.body) || [];
    if (!Array.isArray(rows)) rows = [rows];
    if (kind === 'patient') {
      enqueue({
        kind: 'patient', path: path, method: 'POST', body: rows,
        prefer: (opts && opts.prefer) || 'resolution=merge-duplicates,return=representation',
        label: 'مريض جديد · ' + ((rows[0] && rows[0].name) || '')
      });
      try { if (global.App && App.toast) App.toast('النت مقطوع — المريض اتسجل على الجهاز وهيتزامن لوحده'); } catch (e) {}
      return rows;
    }
    if (kind !== 'invoice') {
      /* الدفعة معرّفها من العميل، فإعادة إرسالها مستحيل تكررها */
      enqueue({
        kind: 'payment', path: path, method: 'POST', body: rows,
        prefer: (opts && opts.prefer) || 'resolution=ignore-duplicates,return=minimal',
        label: 'دفعة ' + ((rows[0] && rows[0].amount) || '') + ' ج'
      });
      try { if (global.App && App.toast) App.toast('النت مقطوع — الدفعة اتسجلت على الجهاز وهتتزامن لوحدها'); } catch (e) {}
      return rows;
    }
    return nextInvoiceNo().then(function (n) {
      return n;
    }).catch(function () { return null; }).then(function (n) {
      var sent = rows.map(function (r) {
        var c = {};
        for (var k in r) c[k] = r[k];
        if (n && !c.number) c.number = n;
        return c;
      });
      enqueue({
        kind: 'invoice', path: path, method: 'POST', body: sent,
        prefer: (opts && opts.prefer) || 'resolution=merge-duplicates,return=representation',
        label: 'فاتورة' + (n ? ' #' + n : '') + ' · ' + (sent[0] && sent[0].patient_id ? sent[0].patient_id : '')
      });
      try {
        if (global.App && App.toast) {
          App.toast(n ? ('النت مقطوع — الفاتورة اتحفظت على الجهاز برقم #' + n + ' وهتتزامن لوحدها')
                     : 'النت مقطوع — الفاتورة اتحفظت على الجهاز وهتاخد رقمها وقت المزامنة');
        }
      } catch (e) {}
      return sent;
    });
  }

  /* ---------- دمج العمليات اللي لسه ما اتزامنتش في اللي بيقراه الشاشة ---------- */
  function withEcho(path, data) {
    if (!Array.isArray(data)) return data;
    var table = String(path || '').split('?')[0].replace(/^\/+/, '');
    if (!table) return data;
    syncOwner();
    var extra = [];
    (state.queue || []).forEach(function (it) {
      if (!it || it.state !== 'pending' || it.method !== 'POST') return;
      var t = String(it.path || '').split('?')[0];
      if (t !== table) return;
      (it.body || []).forEach(function (row) { if (row && row.id) extra.push(row); });
    });
    if (!extra.length) return data;
    var have = {};
    data.forEach(function (r) { if (r && r.id) have[r.id] = 1; });
    return data.concat(extra.filter(function (r) { return !have[r.id]; }));
  }

  /* ---------- واجهة متوافقة مع الشاشات اللي بتكتب صف كامل (مريض/فاتورة) ---------- */
  function queueRow(kind, table, row, label) {
    if (!row || !row.id) return null;
    var sep = String(table).indexOf('?') >= 0 ? '&' : '?';
    return enqueue({
      kind: kind || 'write',
      path: table + sep + 'on_conflict=id',
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=representation',
      body: [row],
      label: label || kind || ''
    });
  }
  /* تحديث الكاش في الميموري بعد كتابة محلية، عشان الشاشة تشوف الصف فورًا */
  function patchCacheRow(fnKey, row, mode) {
    syncOwner();
    if (!row || !row.id) return false;
    var changed = false;
    Object.keys(state.cache || {}).forEach(function (k) {
      if (k.indexOf(fnKey) !== 0) return;
      var c = state.cache[k];
      if (!c || !Array.isArray(c.data)) return;
      var i = -1;
      for (var j = 0; j < c.data.length; j++) { if (c.data[j] && c.data[j].id === row.id) { i = j; break; } }
      if (mode === 'del') {
        if (i >= 0) { c.data.splice(i, 1); changed = true; }
      } else if (i >= 0) {
        c.data[i] = Object.assign({}, c.data[i], row); changed = true;
      } else {
        c.data.push(row); changed = true;
      }
    });
    if (changed) save();
    return changed;
  }

  /* ---------- هوية الجهاز + بلوك أرقام الفواتير المحجوز من السيرفر ---------- */
  function deviceId() {
    var k = 'eyada_device_id', v = '';
    try { v = global.localStorage.getItem(k) || ''; } catch (e) {}
    if (!v) {
      v = 'dev_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      try { global.localStorage.setItem(k, v); } catch (e) {}
    }
    return v;
  }
  function blockKey() { return 'invblock::' + (stateOwner || owner()) + '::' + deviceId(); }
  /* البلوك بيتخزن في IndexedDB، ولو المتصفح رفضه بنحتفظ بيه في localStorage — عشان الرقم ما يضيعش */
  function readBlock() {
    var k = blockKey();
    if (!global.OFDB || !OFDB.available()) return Promise.resolve(lsBlock(k));
    return OFDB.get('blocks', k).then(function (r) { return r || lsBlock(k); }).catch(function () { return lsBlock(k); });
  }
  function putBlock(rec) {
    try { global.localStorage.setItem(rec.k, JSON.stringify(rec)); } catch (e) {}
    if (!global.OFDB || !OFDB.available()) return Promise.resolve(rec);
    return OFDB.put('blocks', rec).then(function () { return rec; }).catch(function () { return rec; });
  }
  function lsBlock(k) {
    try {
      var raw = global.localStorage.getItem(k);
      if (!raw) return null;
      var b = JSON.parse(raw);
      return b && b.end ? b : null;
    } catch (e) { return null; }
  }
  /* حجز بلوك جديد من السيرفر — بيتنادى وقت الدخول وفاضي البلوك */
  function reserveBlock(size) {
    if (!online() || !global.SUPA || !SUPA.rest) return Promise.reject(new Error('محتاج نت عشان أحجز أرقام فواتير'));
    return SUPA.rest('rpc/reserve_invoice_block', { method: 'POST', body: { p_device: deviceId(), p_size: size || 50 } })
      .then(function (r) {
        var b = Array.isArray(r) ? r[0] : r;
        if (!b || !b.start_no || !b.end_no) throw new Error('السيرفر مرجّعش بلوك أرقام');
        return putBlock({ k: blockKey(), start: Number(b.start_no), end: Number(b.end_no), next: Number(b.start_no), at: Date.now() });
      });
  }
  function blockLeft() {
    return readBlock().then(function (b) { return b ? Math.max(0, b.end - b.next + 1) : 0; });
  }
  /* الرقم اللي الفاتورة الجديدة هتاخده — من البلوك المحلي، ولو خلص بنحجز غيره */
  function nextInvoiceNo() {
    return readBlock().then(function (b) {
      if (b && b.next <= b.end) {
        var use = b.next;
        b.next = b.next + 1;
        return putBlock(b).then(function () { return use; });
      }
      return reserveBlock(50).then(function (nb) {
        var use2 = nb.next;
        nb.next = nb.next + 1;
        return putBlock(nb).then(function () { return use2; });
      });
    });
  }
  function ensureBlock() {
    if (!online()) return Promise.resolve(0);
    return blockLeft().then(function (n) {
      if (n > 5) return n;
      return reserveBlock(50).then(function () { return blockLeft(); }).catch(function () { return n; });
    }).catch(function () { return 0; });
  }

  /* ---------- فاتورة بتتعمل والنت مقطوع: بتتحفظ على الجهاز برقم من البلوك ---------- */
  function queueInvoice(row) {
    syncOwner();
    var item = enqueue({
      kind: 'invoice',
      path: 'invoices?on_conflict=id',
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=representation',
      body: [row],
      dedupe: row && row.id ? ('inv:' + row.id) : ''
    });
    return item;
  }

  /* عمليات لازم نت (حذف، استرجاع، أي حاجة السيرفر لازم يقررها) */
  function needsServer(what) {
    if (online()) return false;
    try { if (global.App && App.toast) App.toast((what || 'العملية دي') + ' محتاجة نت — مش هتتعمل على الجهاز', 'bad'); } catch (e) {}
    return true;
  }

  /* ------------------------- رسالة واحدة لما نبقى أوفلاين -------------------------
     لو الجهاز أوفلاين ولسه معندوش بيانات محفوظة (أول تثبيت، أو أول فتح من غير نت)،
     الشاشات ماينفعش تقول «مش من صلاحياتك» ولا تفضل واقفة على «بيتحمّل…» —
     رسالة واحدة صريحة بدل كده. */
  function offNow() {
    try { if (global.OFBOOT && OFBOOT.netDown && OFBOOT.netDown()) return true; } catch (e) {}
    try { if (global.navigator && global.navigator.onLine === false) return true; } catch (e) {}
    return false;
  }
  global.OFFLINE_MSG = {
    on: offNow,
    text: function () { return 'محتاج نت أول مرة — افتح التطبيق والنت شغال مرة واحدة.'; },
    card: function (title) {
      return '<section class="card"><h2 class="sec">' + (title || '') + '</h2>' +
        '<p class="hint">محتاج نت أول مرة.</p>' +
        '<p class="hint">افتح التطبيق والنت شغال مرة واحدة وسجّل دخول، وبعد كده هيشتغل من غير نت.</p></section>';
    },
    cardIf: function (title) { return offNow() ? global.OFFLINE_MSG.card(title) : ''; }
  };

  global.OF = {
    init: init, snapshot: snapshot, restore: restore, enqueue: enqueue, flush: flush,
    pending: pending, conflicts: conflicts, drop: drop, paintBanner: paintBanner,
    queueApptStatus: queueApptStatus, statusPendingFor: statusPendingFor,
    online: online, owner: owner, syncOwner: syncOwner, findCachedAppt: findCachedAppt, cachedTable: cachedTable,
    markStale: function (ts) { staleAt = ts || Date.now(); paintBanner(); },
    deviceId: deviceId, nextInvoiceNo: nextInvoiceNo, reserveBlock: reserveBlock, blockLeft: blockLeft,
    queueRow: queueRow, patchCacheRow: patchCacheRow,
    queueInvoice: queueInvoice, needsServer: needsServer, lastSyncAt: function () { syncOwner(); return state.lastSyncAt || 0; }
  };
})(window);
