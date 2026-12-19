/* =========================================================================
   media-guard.js — حماية رفع الصور والأشعة (نسخة ١) — /test/ فقط
   - يقبل صور و PDF، ويحدد حد أقصى للحجم.
   - بيضغط الصور الكبيرة قبل الرفع (أقصى بعد 1800px، جودة ٠.٨٢).
   - مفيش نت: الملف بيتحفظ في طابور على الجهاز ويتعرض «هتترفع لما النت يرجع»،
     ومفيش صف بيتسجل على السيرفر قبل ما الرفع ينجح (يعني مفيش صورة ناقصة).
   - حذف الصور للمدير بس.
   ========================================================================= */
(function (global) {
  'use strict';
  var E = global.Eyada, App = global.App;
  if (!E || !App) return;
  var BUCKET = 'clinic-media';
  var MAX_BYTES = 20 * 1024 * 1024;   /* 20 ميجا */
  var MAX_DIM = 1800, QUALITY = 0.82;
  var DB = 'clinic-media-queue', STORE = 'q';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function uid(p) { return p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function sup() { return global.SUPA; }

  /* ------------------------------ طابور على الجهاز ------------------------------ */
  function db() {
    return new Promise(function (ok, bad) {
      var r = indexedDB.open(DB, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore(STORE, { keyPath: 'id' }); };
      r.onsuccess = function () { ok(r.result); };
      r.onerror = function () { bad(r.error); };
    });
  }
  function tx(mode, fn) {
    return db().then(function (d) {
      return new Promise(function (ok, bad) {
        var t = d.transaction(STORE, mode), s = t.objectStore(STORE), req = fn(s), out;
        req.onsuccess = function () { out = req.result; };
        t.oncomplete = function () { ok(out); };
        t.onabort = function () { bad(t.error); };
      });
    });
  }
  function qAdd(rec) { return tx('readwrite', function (s) { return s.put(rec); }); }
  function qAll() { return tx('readonly', function (s) { return s.getAll(); }).catch(function () { return []; }); }
  function qDel(id) { return tx('readwrite', function (s) { return s.delete(id); }); }

  function badge(n) {
    var box = document.getElementById('mg-queue');
    if (!box) return;
    box.innerHTML = n ? '<div class="mg-queue">' + n + ' صورة/ملف في انتظار النت — هتترفع لوحدها أول ما الشبكة ترجع</div>' : '';
  }
  function refreshBadge() { return qAll().then(function (l) { badge((l || []).length); }); }

  /* ------------------------------ ضغط الصور ------------------------------ */
  function loadImage(file) {
    return new Promise(function (ok, bad) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () { ok({ img: img, url: url }); };
      img.onerror = function () { URL.revokeObjectURL(url); bad(new Error('image')); };
      img.src = url;
    });
  }
  function canvasBlob(img, max, quality) {
    var s = Math.min(1, max / Math.max(img.width, img.height));
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * s));
    c.height = Math.max(1, Math.round(img.height * s));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return new Promise(function (ok) {
      if (!c.toBlob) return ok(null);
      c.toBlob(function (b) { ok(b); }, 'image/jpeg', quality);
    });
  }
  function prep(file) {
    if (!/^image\//i.test(file.type || '')) return Promise.resolve({ blob: file, type: file.type || 'application/octet-stream', ext: 'pdf' });
    if (/heic|heif/i.test(file.type || '')) return Promise.resolve({ blob: file, type: 'image/heic', ext: 'heic' });
    return loadImage(file).then(function (o) {
      return canvasBlob(o.img, MAX_DIM, QUALITY).then(function (b) {
        var w = o.img.width, hh = o.img.height;
        URL.revokeObjectURL(o.url);
        if (!b) return { blob: file, type: file.type, ext: 'jpg' };
        /* لو الضغط مش بيوفّر كتير والملف أصلاً صغير، نسيب الأصل */
        var use = (b.size < file.size * 0.92 || Math.max(w, hh) > MAX_DIM) ? b : file;
        return { blob: use, type: use === b ? 'image/jpeg' : (file.type || 'image/jpeg'), ext: use === b ? 'jpg' : (/png/i.test(file.type) ? 'png' : 'jpg') };
      });
    }).catch(function () { return { blob: file, type: file.type || 'image/jpeg', ext: 'jpg' }; });
  }
  function makeThumb(file) {
    return loadImage(file).then(function (o) {
      return canvasBlob(o.img, 520, 0.72).then(function (b) { URL.revokeObjectURL(o.url); return b; });
    }).catch(function () { return null; });
  }

  /* ------------------------------ رفع ------------------------------ */
  function uploadRecord(rec) {
    var id = rec.id || uid('med');
    var prepared = rec.prepared;
    var path = rec.patientId + '/' + id + '.' + prepared.ext;
    var thumbPath = '';
    return makeThumb(prepared.blob).then(function (thumb) {
      return sup().uploadObject(BUCKET, path, prepared.blob, prepared.type).then(function () {
        if (!thumb) return null;
        thumbPath = rec.patientId + '/' + id + '_t.jpg';
        return sup().uploadObject(BUCKET, thumbPath, thumb, 'image/jpeg').catch(function () { thumbPath = ''; });
      }).then(function () {
        return App.store.addMedia({
          id: id, patientId: rec.patientId, appointmentId: rec.appointmentId || null,
          path: path, thumbPath: thumbPath, kind: rec.kind || 'photo', caption: '',
          mimeType: prepared.type, byteSize: prepared.blob.size, createdBy: App.state.role
        });
      });
    });
  }

  function handleFiles(input) {
    var files = [].slice.call(input.files || []);
    input.value = '';
    var ctx = App.pending.mediaCtx || {};
    if (!files.length || !ctx.patientId) return;
    if (!E.roleCan(App.state.role, 'clinicalNotes')) { App.toast('الصور للدكتور والمدير بس', 'bad'); return; }
    if (!sup() || !sup().uploadObject) { App.toast('الصور محتاجة السيرفر', 'bad'); return; }
    var big = files.filter(function (f) { return f.size > MAX_BYTES; });
    if (big.length) {
      App.toast('فيه ' + big.length + ' ملف أكبر من ٢٠ ميجا — كبّره على الجهاز أو ارفعه على دفعات', 'bad');
      files = files.filter(function (f) { return f.size <= MAX_BYTES; });
      if (!files.length) return;
    }
    var offline = navigator.onLine === false, queuedCount = 0;
    App.toast(offline ? 'مفيش نت — الملفات هتستنى وتترفع لوحدها' : ('بيرفع ' + files.length + ' ملف…'));
    var chain = Promise.resolve();
    files.forEach(function (f) {
      chain = chain.then(function () {
        return prep(f).then(function (prepared) {
          var rec = {
            id: uid('med'), patientId: ctx.patientId, appointmentId: ctx.appointmentId || null,
            kind: ctx.kind || 'photo', name: f.name || '', prepared: prepared, queuedAt: Date.now()
          };
          if (navigator.onLine === false) { queuedCount++; return qAdd(rec); }
          return uploadRecord(rec).catch(function (e) {
            /* فشل شبكة (مش رفض صلاحيات) → الطابور بدل ما الملف يضيع */
            if (e && (e.status === 401 || e.status === 403)) throw e;
            queuedCount++;
            return qAdd(rec);
          });
        });
      });
    });
    chain.then(function () {
      return refreshBadge();
    }).then(function () {
      App.toast(queuedCount ? ('اتحفظ ' + queuedCount + ' ملف على الجهاز — هيتزامن أول ما النت يرجع') : 'الصور اتحفظت', 'ok');
      if (global.paintClinical) { try { global.paintClinical(ctx.patientId); } catch (e) {} }
    }).catch(function () { App.toast('مش عارف أرفع الملفات', 'bad'); });
  }

  function flush() {
    if (navigator.onLine === false) return Promise.resolve();
    return qAll().then(function (list) {
      list = list || [];
      if (!list.length) return refreshBadge();
      var chain = Promise.resolve(), done = 0;
      list.forEach(function (rec) {
        chain = chain.then(function () {
          return uploadRecord(rec).then(function () { done++; return qDel(rec.id); }).catch(function () {});
        });
      });
      return chain.then(function () {
        return refreshBadge();
      }).then(function () {
        if (done) {
          App.toast('اترفع ' + done + ' ملف كان مستني النت', 'ok');
          var p = list[0] && list[0].patientId;
          if (p && global.paintClinical) { try { global.paintClinical(p); } catch (e) {} }
        }
      });
    });
  }

  /* ------------------------------ التركيب ------------------------------ */
  /* سحب حدث اختيار الملفات من feat-clinical قبل ما يوصل له */
  document.addEventListener('change', function (ev) {
    if (ev.target && ev.target.id === 'media-file') {
      ev.stopPropagation();
      handleFiles(ev.target);
    }
  }, true);

  /* قبول PDF كمان */
  var origAdd = App.actions['media.add'];
  if (typeof origAdd === 'function') {
    App.actions['media.add'] = function (el) {
      var out = origAdd.apply(this, arguments);
      var inp = document.getElementById('media-file');
      if (inp) inp.accept = 'image/*,application/pdf';
      return out;
    };
  }
  /* حذف الصور للمدير بس */
  var origDel = App.actions['media.delete'];
  if (typeof origDel === 'function') {
    App.actions['media.delete'] = function (el) {
      if (App.state.role !== 'manager') { App.toast('حذف الصور والأشعة للمدير بس', 'bad'); return; }
      return origDel.apply(this, arguments);
    };
  }
  var origOpen = App.actions['media.open'];
  if (typeof origOpen === 'function') {
    App.actions['media.open'] = function (el) {
      var out = origOpen.apply(this, arguments);
      if (App.state.role !== 'manager') {
        setTimeout(function () {
          [].slice.call(document.querySelectorAll('[data-action="media.delete"]')).forEach(function (b) { b.remove(); });
        }, 60);
      }
      return out;
    };
  }

  /* شريط الطابور جوه ملف المريض */
  function mountBadge() {
    var page = document.getElementById('patient-page');
    if (!page || document.getElementById('mg-queue')) return;
    var media = document.getElementById('pt-media');
    if (!media || !media.parentNode) return;
    var d = document.createElement('div');
    d.id = 'mg-queue';
    media.parentNode.insertBefore(d, media);
    refreshBadge();
  }
  var prevPaint = global.paintPatient;
  if (typeof prevPaint === 'function') {
    global.paintPatient = function () {
      var out = prevPaint.apply(this, arguments);
      setTimeout(mountBadge, 600);
      setTimeout(mountBadge, 1600);
      return out;
    };
  }
  global.addEventListener('online', function () { flush(); });
  document.addEventListener('DOMContentLoaded', function () { setTimeout(refreshBadge, 800); });
})(window);
