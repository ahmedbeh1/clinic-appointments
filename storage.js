/* =========================================================================
   storage.js — طبقة التخزين (Data layer)
   -------------------------------------------------------------------------
   كل الشاشات بتتكلم مع الـ Store بس. مفيش أي كود في الواجهة بيعرف
   البيانات محفوظة فين. لو جبنا سيرفر وداتابيز بعدين، بنكتب RemoteStore
   بنفس الشكل ده وبنغيّر سطر واحد في آخر الملف.
   ========================================================================= */

(function (global) {
  'use strict';

  var DB_NAME = 'eyada_app';
  var DB_VERSION = 1;
  var COLLECTIONS = ['patients', 'doctors', 'appointments', 'messages'];

  /* ---------- أدوات مساعدة ---------- */
  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' +
      Math.random().toString(36).slice(2, 8);
  }

  function nowISO() {
    // التخزين دايماً UTC، والعرض بس هو اللي بيتحول لتوقيت مصر.
    return new Date().toISOString();
  }

  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }

  /* ---------- IndexedDB ---------- */
  function openIDB() {
    return new Promise(function (resolve, reject) {
      if (!global.indexedDB) return reject(new Error('no-indexeddb'));
      var req = global.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function () {
        var db = req.result;
        COLLECTIONS.forEach(function (name) {
          if (!db.objectStoreNames.contains(name)) {
            db.createObjectStore(name, { keyPath: 'id' });
          }
        });
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'id' });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('idb-error')); };
      req.onblocked = function () { reject(new Error('idb-blocked')); };
    });
  }

  function idbTx(db, name, mode) {
    return db.transaction(name, mode).objectStore(name);
  }

  function idbReq(request) {
    return new Promise(function (resolve, reject) {
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { reject(request.error); };
    });
  }

  /* ---------- LocalStore: IndexedDB + fallback على localStorage ---------- */
  function LocalStore() {
    this.db = null;
    this.mode = 'idb';
    this.cache = null; // بيستخدم بس لو IndexedDB مش متاح
  }

  LocalStore.prototype.init = function () {
    var self = this;
    return openIDB().then(function (db) {
      self.db = db;
      self.mode = 'idb';
    }).catch(function () {
      self.mode = 'localstorage';
      self.cache = readLS();
    });
  };

  LocalStore.prototype._getAll = function (coll) {
    if (this.mode === 'idb') {
      return idbReq(idbTx(this.db, coll, 'readonly').getAll());
    }
    return Promise.resolve(clone((this.cache[coll] || [])));
  };

  LocalStore.prototype._put = function (coll, row) {
    if (this.mode === 'idb') {
      return idbReq(idbTx(this.db, coll, 'readwrite').put(row)).then(function () {
        return clone(row);
      });
    }
    var list = this.cache[coll] || [];
    var i = list.findIndex(function (r) { return r.id === row.id; });
    if (i >= 0) list[i] = clone(row); else list.push(clone(row));
    this.cache[coll] = list;
    writeLS(this.cache);
    return Promise.resolve(clone(row));
  };

  LocalStore.prototype._delete = function (coll, id) {
    if (this.mode === 'idb') {
      return idbReq(idbTx(this.db, coll, 'readwrite').delete(id));
    }
    this.cache[coll] = (this.cache[coll] || []).filter(function (r) { return r.id !== id; });
    writeLS(this.cache);
    return Promise.resolve();
  };

  LocalStore.prototype._get = function (coll, id) {
    if (this.mode === 'idb') {
      return idbReq(idbTx(this.db, coll, 'readonly').get(id));
    }
    var found = (this.cache[coll] || []).filter(function (r) { return r.id === id; })[0];
    return Promise.resolve(found ? clone(found) : undefined);
  };

  function readLS() {
    var data = {};
    COLLECTIONS.concat(['settings']).forEach(function (c) {
      data[c] = [];
      try {
        var raw = global.localStorage.getItem(DB_NAME + ':' + c);
        if (raw) data[c] = JSON.parse(raw);
      } catch (e) { data[c] = []; }
    });
    return data;
  }

  function writeLS(cache) {
    try {
      COLLECTIONS.concat(['settings']).forEach(function (c) {
        global.localStorage.setItem(DB_NAME + ':' + c, JSON.stringify(cache[c] || []));
      });
    } catch (e) { /* المتصفح ممنوع يكتب — بنكمل في الذاكرة */ }
  }

  /* ---------- المرضى ---------- */
  LocalStore.prototype.listPatients = function () {
    return this._getAll('patients').then(function (rows) {
      return rows.sort(function (a, b) {
        return (a.name || '').localeCompare(b.name || '', 'ar');
      });
    });
  };

  LocalStore.prototype.getPatient = function (id) { return this._get('patients', id); };

  LocalStore.prototype.savePatient = function (patient) {
    var row = clone(patient);
    if (!row.id) row.id = uid('pat');
    row.updatedAt = nowISO();
    if (!row.createdAt) row.createdAt = row.updatedAt;
    row.phone = row.phone || '';
    row.phoneKey = row.phoneKey || row.phone;
    return this._put('patients', row);
  };

  LocalStore.prototype.deletePatient = function (id) { return this._delete('patients', id); };

  // نفس الرقم ممكن يبقى عليه أكتر من فرد في العيلة.
  LocalStore.prototype.patientsByPhone = function (phoneKey) {
    return this.listPatients().then(function (rows) {
      return rows.filter(function (p) { return p.phoneKey === phoneKey; });
    });
  };

  /* ---------- الدكاترة ---------- */
  LocalStore.prototype.listDoctors = function () {
    return this._getAll('doctors').then(function (rows) {
      return rows.filter(function (d) { return d.active !== false; });
    });
  };

  LocalStore.prototype.saveDoctor = function (doctor) {
    var row = clone(doctor);
    if (!row.id) row.id = uid('doc');
    return this._put('doctors', row);
  };

  LocalStore.prototype.deleteDoctor = function (id) { return this._delete('doctors', id); };

  /* ---------- المواعيد ---------- */
  LocalStore.prototype.listAppointments = function (filter) {
    filter = filter || {};
    return this._getAll('appointments').then(function (rows) {
      var out = rows.filter(function (a) {
        if (filter.date && a.date !== filter.date) return false;
        if (filter.from && a.date < filter.from) return false;
        if (filter.to && a.date > filter.to) return false;
        if (filter.doctorId && a.doctorId !== filter.doctorId) return false;
        if (filter.patientId && a.patientId !== filter.patientId) return false;
        if (filter.statuses && filter.statuses.indexOf(a.status) === -1) return false;
        return true;
      });
      return out.sort(function (a, b) {
        if (a.date !== b.date) return a.date < b.date ? -1 : 1;
        if (a.time !== b.time) return a.time < b.time ? -1 : 1;
        return 0;
      });
    });
  };

  LocalStore.prototype.getAppointment = function (id) { return this._get('appointments', id); };

  LocalStore.prototype.saveAppointment = function (appt) {
    var row = clone(appt);
    if (!row.id) row.id = uid('apt');
    row.updatedAt = nowISO();
    if (!row.createdAt) row.createdAt = row.updatedAt;
    if (!row.status) row.status = 'booked';
    if (!row.statusLog) {
      row.statusLog = [{ status: row.status, at: row.updatedAt, reason: '' }];
    }
    return this._put('appointments', row);
  };

  LocalStore.prototype.setAppointmentStatus = function (id, status, reason) {
    var self = this;
    return this.getAppointment(id).then(function (appt) {
      if (!appt) throw new Error('appointment-not-found');
      appt.status = status;
      appt.statusLog = appt.statusLog || [];
      appt.statusLog.push({ status: status, at: nowISO(), reason: reason || '' });
      if (status === 'no_show') appt.noShowReason = reason || '';
      return self._put('appointments', appt);
    });
  };

  LocalStore.prototype.deleteAppointment = function (id) { return this._delete('appointments', id); };

  /* ---------- سجل الرسايل ---------- */
  LocalStore.prototype.listMessages = function (filter) {
    filter = filter || {};
    return this._getAll('messages').then(function (rows) {
      var out = rows.filter(function (m) {
        if (filter.patientId && m.patientId !== filter.patientId) return false;
        if (filter.appointmentId && m.appointmentId !== filter.appointmentId) return false;
        return true;
      });
      return out.sort(function (a, b) { return (a.sentAt || '') < (b.sentAt || '') ? 1 : -1; });
    });
  };

  LocalStore.prototype.addMessage = function (msg) {
    var row = clone(msg);
    if (!row.id) row.id = uid('msg');
    if (!row.sentAt) row.sentAt = nowISO();
    return this._put('messages', row);
  };

  LocalStore.prototype.deleteMessage = function (id) {
    return this._delete('messages', id);
  };

  /* ---------- الإعدادات ---------- */
  LocalStore.prototype.getSettings = function () {
    var self = this;
    return this._get('settings', 'app').then(function (row) {
      return row || {};
    });
  };

  LocalStore.prototype.saveSettings = function (patch) {
    var self = this;
    return this.getSettings().then(function (cur) {
      var next = Object.assign({}, cur, patch, { id: 'app' });
      return self._put('settings', next);
    });
  };

  /* ---------- نسخة احتياطية ---------- */
  LocalStore.prototype.exportAll = function () {
    var self = this;
    var jobs = COLLECTIONS.map(function (c) { return self._getAll(c); });
    jobs.push(this.getSettings());
    return Promise.all(jobs).then(function (res) {
      var out = { app: 'eyada-app', version: 1, exportedAt: nowISO() };
      COLLECTIONS.forEach(function (c, i) { out[c] = res[i]; });
      out.settings = res[res.length - 1];
      return out;
    });
  };

  LocalStore.prototype._clear = function (coll) {
    if (this.mode === 'idb') {
      return idbReq(idbTx(this.db, coll, 'readwrite').clear());
    }
    this.cache[coll] = [];
    writeLS(this.cache);
    return Promise.resolve();
  };

  /* الاسترجاع بيستبدل البيانات مش بيدمجها: كل مجموعة بتتفضى الأول وبعدين تتحط */
  LocalStore.prototype.importAll = function (data) {
    var self = this;
    if (!data || data.app !== 'eyada-app') {
      return Promise.reject(new Error('ملف غير معروف'));
    }
    var counts = {};
    return self.getSettings().then(function (cur) {
      var jobs = [];
      COLLECTIONS.forEach(function (c) {
        var rows = data[c] || [];
        counts[c] = rows.length;
        jobs.push(self._clear(c).then(function () {
          return Promise.all(rows.map(function (row) { return self._put(c, row); }));
        }));
      });
      var merged = Object.assign({}, data.settings || {}, { id: 'app', seeded: true });
      merged.role = (cur && cur.role) || merged.role;
      jobs.push(self._put('settings', merged));
      return Promise.all(jobs).then(function () { return counts; });
    });
  };

  /* =========================================================================
     RemoteStore — الشكل اللي الداتابيز الحقيقية هتاخده بعدين.
     كل دالة هنا ليها نفس اسم ودور الدالة اللي فوق، فالواجهة مش هتتغير.
     ========================================================================= */
  function RemoteStore(baseUrl) {
    this.baseUrl = baseUrl;
  }
  RemoteStore.prototype.init = function () { return Promise.resolve(); };
  RemoteStore.prototype.listPatients = function () { return notReady(); };
  RemoteStore.prototype.getPatient = function () { return notReady(); };
  RemoteStore.prototype.savePatient = function () { return notReady(); };
  RemoteStore.prototype.deletePatient = function () { return notReady(); };
  RemoteStore.prototype.patientsByPhone = function () { return notReady(); };
  RemoteStore.prototype.listDoctors = function () { return notReady(); };
  RemoteStore.prototype.saveDoctor = function () { return notReady(); };
  RemoteStore.prototype.deleteDoctor = function () { return notReady(); };
  RemoteStore.prototype.listAppointments = function () { return notReady(); };
  RemoteStore.prototype.getAppointment = function () { return notReady(); };
  RemoteStore.prototype.saveAppointment = function () { return notReady(); };
  RemoteStore.prototype.setAppointmentStatus = function () { return notReady(); };
  RemoteStore.prototype.deleteAppointment = function () { return notReady(); };
  RemoteStore.prototype.listMessages = function () { return notReady(); };
  RemoteStore.prototype.addMessage = function () { return notReady(); };
  RemoteStore.prototype.getSettings = function () { return notReady(); };
  RemoteStore.prototype.saveSettings = function () { return notReady(); };
  RemoteStore.prototype.exportAll = function () { return notReady(); };
  RemoteStore.prototype.importAll = function () { return notReady(); };

  function notReady() {
    return Promise.reject(new Error('RemoteStore لسه مش متوصل بسيرفر'));
  }

  /* ---------- التصدير ---------- */
  global.EyadaStorage = {
    LocalStore: LocalStore,
    RemoteStore: RemoteStore,
    uid: uid,
    nowISO: nowISO,
    // السطر الوحيد اللي بيتغير لما نركب سيرفر:
    create: function () {
      /* لو السيرفر متفعّل بنستخدمه؛ لو لأ (أو مفيش نت) بنرجع للتخزين المحلي */
      if (global.SUPA && global.SUPA.enabled && global.SupaStore) return new global.SupaStore();
      return new LocalStore();
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
