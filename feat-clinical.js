/* =========================================================================
   feat-clinical.js — ملف الزيارة: ملاحظة سريرية + صور وأشعة + ملف زمني
   -------------------------------------------------------------------------
   المحتوى السريري (الملاحظات والصور) للمدير والدكتور بس. ده متفرض على
   السيرفر بـ RLS على جدولي clinical_notes و patient_media وعلى بكت
   التخزين clinic-media — مش على الشاشة بس.
   ========================================================================= */
(function (global) {
  'use strict';
  var E = global.Eyada;
  var App = global.App;
  var h = App.h;

  var BUCKET = 'clinic-media';
  var objCache = {};        /* path → blob URL */
  var mediaIndex = {};      /* media id → media row (آخر لستة اتحمّلت) */
  var pendingUploads = 0;

  function canClinical() { return E.roleCan(App.state.role, 'clinicalNotes'); }
  /* التخزين المحلي (من غير سيرفر) مالوش ملاحظات ولا صور — بنرجع فاضي بدل ما نقع */
  function notesFor(q) {
    return App.store.listClinicalNotes ? App.store.listClinicalNotes(q) : Promise.resolve([]);
  }
  function mediaFor(q) {
    return App.store.listMedia ? App.store.listMedia(q) : Promise.resolve([]);
  }
  function sup() { return global.SUPA; }
  function uid(p) { return (p || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* التاريخ والوقت بتوقيت مصر عشان الترتيب يبقى صح */
  function tsOf(dateStr, timeStr) {
    if (!dateStr) return 0;
    var t = new Date(dateStr + 'T' + (timeStr || '00:00') + ':00');
    return isNaN(t.getTime()) ? 0 : t.getTime();
  }
  function tsOfISO(iso) {
    if (!iso) return 0;
    var t = new Date(iso);
    return isNaN(t.getTime()) ? 0 : t.getTime();
  }
  function dayLabel(ts) {
    var d = new Date(ts);
    var key = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    return E.relativeDayLabel(key);
  }
  function clockOf(ts) {
    var d = new Date(ts);
    return E.formatTimeAr(pad(d.getHours()) + ':' + pad(d.getMinutes()));
  }

  /* ------------------------------ الصور: رفع وتنزيل ------------------------------ */
  function makeThumb(file) {
    return new Promise(function (resolve) {
      var url;
      try { url = URL.createObjectURL(file); } catch (e) { return resolve(null); }
      var img = new Image();
      img.onload = function () {
        try {
          var max = 520;
          var s = Math.min(1, max / Math.max(img.width, img.height));
          var c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(img.width * s));
          c.height = Math.max(1, Math.round(img.height * s));
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          if (c.toBlob) {
            c.toBlob(function (b) { URL.revokeObjectURL(url); resolve(b); }, 'image/jpeg', 0.72);
            return;
          }
        } catch (e) {}
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.onerror = function () { URL.revokeObjectURL(url); resolve(null); };
      img.src = url;
    });
  }

  function uploadOne(file, ctx) {
    var id = uid('med');
    var type = file.type || 'image/jpeg';
    var ext = /png/i.test(type) ? 'png' : (/webp/i.test(type) ? 'webp' : 'jpg');
    var path = ctx.patientId + '/' + id + '.' + ext;
    var thumbPath = ctx.patientId + '/' + id + '_t.jpg';
    return makeThumb(file).then(function (thumb) {
      return sup().uploadObject(BUCKET, path, file, type).then(function () {
        if (!thumb) return null;
        return sup().uploadObject(BUCKET, thumbPath, thumb, 'image/jpeg').catch(function () { return null; });
      }).then(function () {
        return App.store.addMedia({
          id: id, patientId: ctx.patientId, appointmentId: ctx.appointmentId || null,
          path: path, thumbPath: thumb ? thumbPath : '', kind: ctx.kind || 'photo',
          caption: '', mimeType: type, byteSize: file.size, createdBy: App.state.role
        });
      });
    });
  }

  function indexMedia(list) {
    (list || []).forEach(function (m) { mediaIndex[m.id] = m; });
  }

  function objectUrl(path) {
    if (!path) return Promise.resolve('');
    if (objCache[path]) return Promise.resolve(objCache[path]);
    return sup().objectUrl(BUCKET, path).then(function (u) {
      objCache[path] = u;
      return u;
    }).catch(function () { return ''; });
  }

  /* ------------------------------ الملف الزمني ------------------------------ */
  function visitTypeName(a) {
    var vt = E.visitTypeById(App.state.settings.visitTypes, a.typeId);
    return vt && vt.name ? vt.name : 'زيارة';
  }
  function docName(id) {
    var d = App.state.doctors.filter(function (x) { return x.id === id; })[0];
    return d ? d.name : '';
  }

  function buildItems(appts, msgs, notes, media) {
    var items = [];
    var byAppt = {};
    appts.forEach(function (a) { byAppt[a.id] = a; });
    var notesByAppt = {};
    notes.forEach(function (n) {
      if (n.appointmentId) { (notesByAppt[n.appointmentId] = notesByAppt[n.appointmentId] || []).push(n); }
    });
    var mediaByAppt = {};
    media.forEach(function (m) {
      if (m.appointmentId) { (mediaByAppt[m.appointmentId] = mediaByAppt[m.appointmentId] || []).push(m); }
    });

    appts.forEach(function (a) {
      var st = E.statusMeta(a.status);
      var note = (notesByAppt[a.id] || [])[0];
      items.push({
        ts: tsOf(a.date, a.time), kind: 'visit', appt: a, note: note,
        photos: mediaByAppt[a.id] || [],
        title: 'زيارة · ' + visitTypeName(a),
        badge: st.label, badgeCls: st.cls
      });
      if (a.rating) {
        items.push({
          ts: tsOfISO(a.ratingAt) || (tsOf(a.date, a.time) + 3600000), kind: 'rating', appt: a,
          title: 'تقييم الزيارة', stars: +a.rating, note: a.ratingNote
        });
      }
    });

    notes.forEach(function (n) {
      if (n.appointmentId && byAppt[n.appointmentId]) return; /* بتظهر جوه الزيارة */
      items.push({ ts: tsOfISO(n.createdAt), kind: 'note', note: n, title: 'ملاحظة سريرية' });
    });

    media.forEach(function (m) {
      if (m.appointmentId && byAppt[m.appointmentId]) return; /* بتظهر جوه الزيارة */
      items.push({ ts: tsOfISO(m.createdAt), kind: 'media', media: m, title: m.kind === 'xray' ? 'أشعة' : 'صورة' });
    });

    msgs.forEach(function (m) {
      items.push({
        ts: tsOfISO(m.sentAt), kind: 'msg', msg: m,
        title: msgKindLabel(m.kind), text: m.text, state: m.state
      });
    });

    items.sort(function (x, y) { return y.ts - x.ts; });
    return items;
  }

  function msgKindLabel(kind) {
    var k = (E.MESSAGE_KINDS || []).filter(function (x) { return x.id === kind; })[0];
    return k ? 'رسالة · ' + k.label : 'رسالة';
  }

  function noteSnippet(n) {
    var parts = [];
    if (n.complaint) parts.push('شكوى: ' + n.complaint);
    if (n.diagnosis) parts.push('تشخيص: ' + n.diagnosis);
    if (n.treatment) parts.push('علاج: ' + n.treatment);
    if (!parts.length && n.notes) parts.push(n.notes);
    return parts.join(' · ');
  }

  function starsHtml(n) {
    var out = '';
    for (var i = 1; i <= 5; i++) out += '<span class="tl-star' + (i <= n ? ' on' : '') + '">★</span>';
    return '<span class="tl-stars">' + out + '</span>';
  }

  function photoStrip(list) {
    if (!list.length) return '';
    return '<div class="tl-photos">' + list.map(function (m) {
      return '<button class="tl-thumb" data-action="media.open" data-id="' + m.id + '" aria-label="صورة">' +
        '<img alt="" data-thumb="' + h(m.thumbPath || m.path) + '"></button>';
    }).join('') + '</div>';
  }

  function itemHtml(it) {
    var head = '<div class="tl-top"><b>' + h(it.title) + '</b>';
    if (it.badge) head += '<span class="badge ' + it.badgeCls + '">' + h(it.badge) + '</span>';
    if (it.stars) head += starsHtml(it.stars);
    head += '</div>';
    var when = dayLabel(it.ts) + (it.ts ? ' · ' + clockOf(it.ts) : '');
    var body = '';

    if (it.kind === 'visit') {
      var a = it.appt;
      var dn = docName(a.doctorId);
      body = '<div class="tl-meta">' + h(when) + (dn ? ' · ' + h(dn) : '') +
        (a.price ? ' · ' + a.price + ' ج' : '') + '</div>';
      if (it.note) {
        var sn = noteSnippet(it.note);
        if (sn) body += '<div class="tl-snip">' + h(sn) + '</div>';
        if (it.note.teeth) body += '<div class="tl-teeth">أسنان: ' + h(it.note.teeth) + '</div>';
      }
      body += photoStrip(it.photos);
      var acts = '<div class="tl-acts">' +
        '<button class="mini" data-action="appt.open" data-id="' + a.id + '">تفاصيل</button>';
      if (canClinical()) {
        acts += '<button class="mini" data-action="cn.open" data-appt="' + a.id + '" data-patient="' + h(a.patientId) + '">' +
          (it.note ? 'تعديل الملاحظة' : 'إضافة ملاحظة') + '</button>';
      }
      body += acts + '</div>';
      return '<article class="tl-row tl-visit">' + head + body + '</article>';
    }

    if (it.kind === 'rating') {
      body = '<div class="tl-meta">' + h(when) + '</div>' +
        (it.note ? '<div class="tl-snip">' + h(it.note) + '</div>' : '');
      return '<article class="tl-row tl-rating">' + head + body + '</article>';
    }

    if (it.kind === 'note') {
      var n = it.note;
      body = '<div class="tl-meta">' + h(when) + '</div>';
      var sn2 = noteSnippet(n);
      if (sn2) body += '<div class="tl-snip">' + h(sn2) + '</div>';
      if (n.teeth) body += '<div class="tl-teeth">أسنان: ' + h(n.teeth) + '</div>';
      if (canClinical()) {
        body += '<div class="tl-acts"><button class="mini" data-action="cn.open" data-note="' + n.id + '" data-patient="' + h(n.patientId) + '">تعديل</button></div>';
      }
      return '<article class="tl-row tl-note">' + head + body + '</article>';
    }

    if (it.kind === 'media') {
      body = '<div class="tl-meta">' + h(when) + '</div>' + photoStrip([it.media]);
      return '<article class="tl-row tl-media">' + head + body + '</article>';
    }

    body = '<div class="tl-meta">' + h(when) + '</div>' +
      '<div class="tl-snip tl-msg">' + h(it.text || '') + '</div>' +
      (it.state === 'opened' ? '<div class="tl-meta">اتفتحت</div>' : '');
    return '<article class="tl-row tl-msg-row">' + head + body + '</article>';
  }

  function fillThumbs(root) {
    var imgs = root.querySelectorAll('img[data-thumb]');
    for (var i = 0; i < imgs.length; i++) {
      (function (img) {
        var p = img.getAttribute('data-thumb');
        img.removeAttribute('data-thumb');
        objectUrl(p).then(function (u) { if (u) img.src = u; });
      })(imgs[i]);
    }
  }

  /* نقطة الدخول من ملف المريض */
  global.paintClinical = function (patientId) {
    var tlBox = document.getElementById('pt-timeline');
    if (!tlBox || !patientId) return;
    var jobs = [
      App.store.listAppointments({ patientId: patientId }),
      App.store.listMessages({ patientId: patientId })
    ];
    if (canClinical()) {
      jobs.push(App.store.listClinicalNotes({ patientId: patientId }).catch(function () { return []; }));
      jobs.push(App.store.listMedia({ patientId: patientId }).catch(function () { return []; }));
    } else {
      jobs.push(Promise.resolve([]));
      jobs.push(Promise.resolve([]));
    }
    Promise.all(jobs).then(function (res) {
      var box = document.getElementById('pt-timeline');
      if (!box) return;
      var items = buildItems(res[0] || [], res[1] || [], res[2] || [], res[3] || []);
      if (!items.length) {
        box.innerHTML = '<p class="hint">مفيش حاجة في الملف لسه — أول زيارة أو ملاحظة هتظهر هنا.</p>';
        return;
      }
      indexMedia(res[3] || []);
      box.innerHTML = '<div class="tl">' + items.map(itemHtml).join('') + '</div>';
      fillThumbs(box);
      paintMediaGallery(patientId, res[3] || []);
    }).catch(function () {
      var box = document.getElementById('pt-timeline');
      if (box) box.innerHTML = '<p class="hint">مش عارف أحمّل الملف الزمني دلوقتي.</p>';
    });
  };

  function paintMediaGallery(patientId, media) {
    var box = document.getElementById('pt-media');
    if (!box) return;
    var head = '<div class="media-head">' +
      '<button class="btn btn-ghost" data-action="media.pick" data-patient="' + h(patientId) + '">+ صورة أو أشعة</button>' +
      '<span class="hint">' + (media.length ? media.length + ' صورة' : 'مفيش صور لسه') + '</span></div>';
    if (!media.length) {
      box.innerHTML = head + '<p class="hint">صور الأشعة والجلسات بتتحفظ هنا وتفضل خاصة بالعيادة.</p>';
      return;
    }
    box.innerHTML = head + '<div class="media-grid">' + media.map(function (m) {
      return '<figure class="media-cell">' +
        '<button class="tl-thumb media-thumb" data-action="media.open" data-id="' + m.id + '" aria-label="صورة">' +
        '<img alt="" data-thumb="' + h(m.thumbPath || m.path) + '"></button>' +
        '<figcaption>' + h(dayLabel(tsOfISO(m.createdAt))) + '</figcaption></figure>';
    }).join('') + '</div>';
    fillThumbs(box);
  }

  /* ------------------------------ ورقة الملاحظة ------------------------------ */
  global.paintVisitClinical = function (appt) {
    var box = document.getElementById('visit-clinical');
    if (!box || !appt) return;
    notesFor({ appointmentId: appt.id }).catch(function () { return []; })
      .then(function (rows) {
        var n = (rows && rows[0]) || null;
        return mediaFor({ appointmentId: appt.id }).catch(function () { return []; })
          .then(function (media) { renderNoteBox(box, appt, n, media || []); });
      });
  };

  function renderNoteBox(box, appt, n, media) {
    indexMedia(media);
    n = n || { id: '', patientId: appt.patientId, appointmentId: appt.id, complaint: '', diagnosis: '', treatment: '', notes: '', teeth: '' };
    box.innerHTML = '' +
      '<h3 class="sec">ملاحظة الزيارة</h3>' +
      '<label class="field"><span>الشكوى</span>' +
        '<textarea id="cn-complaint" rows="2" placeholder="بيشتكي من إيه">' + h(n.complaint || '') + '</textarea></label>' +
      '<label class="field"><span>التشخيص</span>' +
        '<textarea id="cn-diagnosis" rows="2" placeholder="التشخيص">' + h(n.diagnosis || '') + '</textarea></label>' +
      '<label class="field"><span>العلاج اللي اتعمل</span>' +
        '<textarea id="cn-treatment" rows="2" placeholder="حشو، خلع، تنظيف…">' + h(n.treatment || '') + '</textarea></label>' +
      '<div class="field-row">' +
        '<label class="field"><span>السن/الأسنان</span>' +
          '<input id="cn-teeth" type="text" placeholder="مثال: 36، 37" value="' + h(n.teeth || '') + '"></label>' +
      '</div>' +
      '<label class="field"><span>ملاحظات</span>' +
        '<textarea id="cn-notes" rows="2" placeholder="أي حاجة تانية">' + h(n.notes || '') + '</textarea></label>' +
      '<div class="cn-photos">' +
        '<div class="cn-photo-head"><span class="hint">صور الزيارة</span>' +
        '<button class="mini" data-action="media.pick" data-patient="' + h(appt.patientId) + '" data-appt="' + appt.id + '">+ صورة</button></div>' +
        (media.length ? photoStrip(media) : '<p class="hint">مفيش صور على الزيارة دي.</p>') +
      '</div>' +
      '<div class="cn-actions">' +
        '<button class="btn btn-primary btn-block" data-action="cn.save" data-appt="' + appt.id + '" data-patient="' + h(appt.patientId) + '" data-note="' + h(n.id || '') + '">حفظ الملاحظة</button>' +
        (n.id ? '<button class="btn btn-ghost btn-danger-text btn-block" data-action="cn.delete" data-note="' + h(n.id) + '" data-appt="' + appt.id + '" data-patient="' + h(appt.patientId) + '">حذف الملاحظة</button>' : '') +
      '</div>';
    fillThumbs(box);
  }

  App.actions['cn.open'] = function (el) {
    if (!canClinical()) { App.toast('الملاحظات السريرية للدكتور والمدير بس', 'bad'); return; }
    var apptId = el.getAttribute('data-appt') || '';
    var patientId = el.getAttribute('data-patient') || '';
    if (apptId) {
      App.store.getAppointment(apptId).then(function (a) {
        if (!a) { App.toast('الموعد مش موجود', 'bad'); return; }
        App.openSheet('ملاحظة الزيارة — ' + E.formatDateAr(a.date), '<div id="visit-clinical"></div>', {});
        global.paintVisitClinical(a);
      });
      return;
    }
    var noteId = el.getAttribute('data-note');
    if (!noteId) return;
    notesFor({ patientId: patientId }).then(function (rows) {
      var n = (rows || []).filter(function (x) { return x.id === noteId; })[0];
      if (!n) { App.toast('الملاحظة مش موجودة', 'bad'); return; }
      App.openSheet('ملاحظة سريرية', '<div id="cn-view"></div>', {});
      var box = document.getElementById('cn-view');
      if (box) {
        box.innerHTML = '<div class="cn-view">' +
          (n.complaint ? '<div class="detail-row"><span>الشكوى</span><b>' + h(n.complaint) + '</b></div>' : '') +
          (n.diagnosis ? '<div class="detail-row"><span>التشخيص</span><b>' + h(n.diagnosis) + '</b></div>' : '') +
          (n.treatment ? '<div class="detail-row"><span>العلاج</span><b>' + h(n.treatment) + '</b></div>' : '') +
          (n.teeth ? '<div class="detail-row"><span>الأسنان</span><b>' + h(n.teeth) + '</b></div>' : '') +
          (n.notes ? '<div class="detail-row"><span>ملاحظات</span><b>' + h(n.notes) + '</b></div>' : '') +
          '</div>';
      }
    });
  };

  App.actions['cn.save'] = function (el) {
    if (!canClinical()) { App.toast('الملاحظات السريرية للدكتور والمدير بس', 'bad'); return; }
    var apptId = el.getAttribute('data-appt') || '';
    var patientId = el.getAttribute('data-patient') || '';
    var noteId = el.getAttribute('data-note') || '';
    var note = {
      id: noteId || uid('cn'),
      patientId: patientId,
      appointmentId: apptId || null,
      complaint: (document.getElementById('cn-complaint') || {}).value || '',
      diagnosis: (document.getElementById('cn-diagnosis') || {}).value || '',
      treatment: (document.getElementById('cn-treatment') || {}).value || '',
      teeth: (document.getElementById('cn-teeth') || {}).value || '',
      notes: (document.getElementById('cn-notes') || {}).value || '',
      createdBy: App.state.role
    };
    if (!note.complaint && !note.diagnosis && !note.treatment && !note.notes && !note.teeth) {
      App.toast('الملاحظة فاضية — اكتب حاجة الأول', 'bad');
      return;
    }
    if (!App.store.saveClinicalNote) { App.toast('الملاحظات محتاجة السيرفر', 'bad'); return; }
    el.disabled = true;
    App.store.saveClinicalNote(note).then(function () {
      App.closeSheet();
      App.toast('الملاحظة اتحفظت');
      refreshPatient();
    }).catch(function (e) {
      el.disabled = false;
      App.toast(e && /not allowed|permission|row-level/i.test(e.message || '') ? 'مش من حقك تكتب ملاحظة' : 'مش عارف أحفظ الملاحظة', 'bad');
    });
  };

  App.actions['cn.delete'] = function (el) {
    if (!canClinical()) { App.toast('الملاحظات السريرية للدكتور والمدير بس', 'bad'); return; }
    if (!confirm('حذف الملاحظة نهائي؟')) return;
    var id = el.getAttribute('data-note');
    App.store.deleteClinicalNote(id).then(function () {
      App.closeSheet();
      App.toast('الملاحظة اتحذفت');
      refreshPatient();
    }).catch(function () { App.toast('مش عارف أحذف الملاحظة', 'bad'); });
  };

  /* ------------------------------ الصور ------------------------------ */
  var fileInput = null;
  function ensureInput() {
    if (fileInput) return fileInput;
    fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/*';
    fileInput.multiple = true;
    fileInput.id = 'media-file';
    fileInput.style.display = 'none';
    document.body.appendChild(fileInput);
    fileInput.addEventListener('change', function () {
      var ctx = App.pending.mediaCtx || {};
      var files = Array.prototype.slice.call(fileInput.files || []);
      fileInput.value = '';
      if (!files.length || !ctx.patientId) return;
      if (!canClinical()) { App.toast('الصور للدكتور والمدير بس', 'bad'); return; }
      if (!sup() || !sup().uploadObject) { App.toast('الصور محتاجة السيرفر', 'bad'); return; }
      pendingUploads += files.length;
      App.toast('بيرفع ' + files.length + ' صورة…');
      var chain = Promise.resolve();
      files.forEach(function (f) {
        chain = chain.then(function () { return uploadOne(f, ctx); });
      });
      chain.then(function () {
        pendingUploads = 0;
        App.toast('الصور اتحفظت');
        afterMediaChange(ctx);
      }).catch(function (e) {
        pendingUploads = 0;
        App.toast(e && e.status === 403 ? 'مش من حقك ترفع صور' : 'الرفع فشل — جرّب تاني', 'bad');
      });
    });
    return fileInput;
  }

  App.actions['media.pick'] = function (el) {
    if (!canClinical()) { App.toast('الصور للدكتور والمدير بس', 'bad'); return; }
    App.pending.mediaCtx = {
      patientId: el.getAttribute('data-patient') || '',
      appointmentId: el.getAttribute('data-appt') || ''
    };
    var inp = ensureInput();
    inp.click();
  };

  function afterMediaChange(ctx) {
    if (ctx.appointmentId) {
      var sheet = document.getElementById('sheet');
      if (sheet && !sheet.classList.contains('hidden')) {
        App.store.getAppointment(ctx.appointmentId).then(function (a) {
          if (a) global.paintVisitClinical(a);
        });
      }
    }
    refreshPatient();
  }

  App.actions['media.open'] = function (el) {
    var id = el.getAttribute('data-id');
    var m = mediaIndex[id];
    if (!m) return;
    (function () {
      App.openSheet('صورة', '<div class="lightbox"><div class="skeleton">بنجهّز الصورة…</div></div>',
        { footer: (canClinical() ? '<button class="btn btn-ghost btn-danger-text btn-block" data-action="media.delete" data-id="' + m.id + '">حذف الصورة</button>' : '') });
      objectUrl(m.path).then(function (u) {
        var box = document.querySelector('#sheet .lightbox');
        if (!box) return;
        box.innerHTML = u ? '<img src="' + u + '" alt="">' : '<p class="hint">مش عارف أعرض الصورة.</p>';
      });
    })();
  };

  App.actions['media.delete'] = function (el) {
    if (!canClinical()) { App.toast('الصور للدكتور والمدير بس', 'bad'); return; }
    if (!confirm('حذف الصورة نهائي؟')) return;
    var id = el.getAttribute('data-id');
    var m = mediaIndex[id];
    if (!m) return;
    (function () {
      var jobs = [];
      if (sup() && sup().deleteObject) {
        jobs.push(sup().deleteObject(BUCKET, m.path).catch(function () {}));
        if (m.thumbPath) jobs.push(sup().deleteObject(BUCKET, m.thumbPath).catch(function () {}));
      }
      return Promise.all(jobs).then(function () {
        return App.store.deleteMedia(id);
      }).then(function () {
        if (objCache[m.path]) { try { URL.revokeObjectURL(objCache[m.path]); } catch (e) {} delete objCache[m.path]; }
        App.closeSheet();
        App.toast('الصورة اتحذفت');
        refreshPatient();
      });
    })().catch(function () { App.toast('مش عارف أحذف الصورة', 'bad'); });
  };

  function refreshPatient() {
    var m = String(location.hash).match(/^#\/patient\/(.+)$/);
    if (!m) return;
    global.paintClinical(m[1]);
  }

  global.paintClinicalReset = function () { objCache = {}; };

  /* الملاحظة السريرية جوه شيت تفاصيل الموعد — نسخة واحدة من appt.open فيها بلوك الملاحظة */
  (function () {
    var orig = App.actions['appt.open'];
    if (typeof orig !== 'function') return;
    App.actions['appt.open'] = function (el) {
      var out = orig.apply(this, arguments);
      var id = el && el.getAttribute ? el.getAttribute('data-id') : null;
      if (!id || !canClinical()) return out;
      var tries = 0;
      var timer = setInterval(function () {
        tries++;
        var body = document.querySelector('.sheet-body');
        if (!body) { if (tries > 25) clearInterval(timer); return; }
        if (document.getElementById('visit-note-block')) { clearInterval(timer); return; }
        clearInterval(timer);
        Promise.all([notesFor({ appointmentId: id }), App.store.getAppointment(id)]).then(function (r) {
          var n = (r[0] && r[0][0]) || null, a = r[1] || {};
          var box = document.createElement('div');
          box.id = 'visit-note-block';
          box.innerHTML = '<h3 class="sec">ملاحظة الزيارة</h3>' +
            (n ? '<div class="detail">' +
                (n.complaint ? '<div class="detail-row"><span>الشكوى</span><b>' + h(n.complaint) + '</b></div>' : '') +
                (n.diagnosis ? '<div class="detail-row"><span>التشخيص</span><b>' + h(n.diagnosis) + '</b></div>' : '') +
                (n.treatment ? '<div class="detail-row"><span>العلاج</span><b>' + h(n.treatment) + '</b></div>' : '') +
                (n.teeth ? '<div class="detail-row"><span>الأسنان</span><b>' + h(n.teeth) + '</b></div>' : '') +
                (n.notes ? '<div class="detail-row"><span>ملاحظات</span><b>' + h(n.notes) + '</b></div>' : '') +
              '</div>'
              : '<p class="hint">مفيش ملاحظة على الزيارة دي لسه.</p>') +
            '<button class="btn btn-ghost btn-block" data-action="cn.open" data-appt="' + h(id) +
            '" data-patient="' + h(a.patientId || '') + '" data-note="' + h(n ? n.id : '') + '">' +
            (n ? 'تعديل الملاحظة' : 'إضافة ملاحظة') + '</button>';
          var foot = body.querySelector('.sheet-foot');
          if (foot) body.insertBefore(box, foot); else body.appendChild(box);
        }).catch(function () {});
      }, 150);
      return out;
    };
  })();

})(typeof window !== 'undefined' ? window : globalThis);
