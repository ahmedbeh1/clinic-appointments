/* =========================================================================
   treatment-plan.js — خطة العلاج (نسخة ١) — /test/ فقط
   بنود: السن (اختياري) + الإجراء + السعر + الحالة (مقترح/متعمل/خلص/ملغي)
   + ربط بزيارة اختياري. تحويل لفاتورة حقيقية في جدول invoices، ومعرّف
   الفاتورة متحسوب من بنودها عشان الضغط مرتين مايعملش فاتورتين.
   ========================================================================= */
(function (global) {
  'use strict';
  var E = global.Eyada, App = global.App;
  if (!E || !App) return;
  var TABLE = 'treatment_plan_items';
  var ST = [
    { id: 'suggested', ar: 'مقترح', cls: 'tpi-s' },
    { id: 'pending', ar: 'متعمل', cls: 'tpi-p' },
    { id: 'done', ar: 'خلص', cls: 'tpi-d' },
    { id: 'cancelled', ar: 'ملغي', cls: 'tpi-c' }
  ];
  var S = { pid: '', items: [], err: '', busy: false, appts: [] };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function canEdit() { return E.roleCan(App.state.role, 'clinicalNotes'); }
  /* الفلوس بيديرها الاستقبال والمدير — الدكتور يكتب البنود بس */
  function canInvoice() { return App.state.role === 'manager' || App.state.role === 'reception'; }
  function rest(p, o) { return global.SUPA.rest(p, o || {}); }
  function uid(p) { return p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function who() { try { return (SUPA.email && SUPA.email()) || ''; } catch (e) { return ''; } }
  function myName() {
    try { var s = JSON.parse(localStorage.getItem('eyada_session_v1') || 'null'); return (s && s.name) || ''; } catch (e) { return ''; }
  }
  function money(n) { return (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-US'); }
  function stMeta(id) { for (var i = 0; i < ST.length; i++) if (ST[i].id === id) return ST[i]; return ST[0]; }
  function hash(str) {
    var h = 5381;
    for (var i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
    return Math.abs(h).toString(36);
  }

  function load(pid) {
    S.pid = pid || '';
    return rest(TABLE + '?patient_id=eq.' + encodeURIComponent(pid) + '&select=*&order=created_at.asc')
      .then(function (rows) { S.items = rows || []; S.err = ''; return S.items; })
      .catch(function (e) {
        var m = String((e && e.message) || '');
        S.items = [];
        S.err = (e && (e.status === 404 || /42P01|PGRST205/.test(m))) ? 'جدول خطة العلاج لسه مش متظبط على السيرفر'
          : (e && (e.status === 401 || e.status === 403)) ? 'مش مسموح تقرا خطة العلاج' : 'مش عارف أقرا خطة العلاج دلوقتي';
        return [];
      });
  }
  function queued() {
    try {
      if (!global.OF || !OF.pending) return [];
      return OF.pending().filter(function (x) { return x.kind === 'treatment_plan' && x.body && x.body[0] && x.body[0].patient_id === S.pid; })
        .map(function (x) { var b = {}; for (var k in x.body[0]) b[k] = x.body[0][k]; b.__pending = true; return b; });
    } catch (e) { return []; }
  }
  function all() {
    var q = queued(), ids = {};
    q.forEach(function (x) { ids[x.id] = 1; });
    return S.items.filter(function (x) { return !ids[x.id]; }).concat(q);
  }
  function itemLabel(it) {
    return (it.tooth_number ? 'سن ' + it.tooth_number + ' — ' : '') + (it.procedure || 'بند');
  }

  /* ------------------------------ الرسم ------------------------------ */
  function render() {
    var box = document.getElementById('tp-sec');
    if (!box) return;
    var list = all();
    var active = list.filter(function (x) { return x.status !== 'cancelled'; });
    var total = active.reduce(function (s, x) { return s + (Number(x.price) || 0); }, 0);
    var done = list.filter(function (x) { return x.status === 'done'; }).reduce(function (s, x) { return s + (Number(x.price) || 0); }, 0);
    box.innerHTML = '<div class="tp-wrap">' +
      '<div class="tp-sum">' +
        '<div class="tp-cell"><b>' + money(total) + ' ج</b><small>إجمالي متوقع</small></div>' +
        '<div class="tp-cell"><b>' + money(done) + ' ج</b><small>اتعمل</small></div>' +
        '<div class="tp-cell"><b>' + active.length + '</b><small>بنود شغالة</small></div>' +
      '</div>' +
      (S.err ? '<div class="tp-empty">' + esc(S.err) + '</div>' : '') +
      (list.length ? list.map(rowHtml).join('') : '<div class="tp-empty">مفيش بنود في الخطة لسه.</div>') +
      (canEdit() ? '<button class="btn btn-ghost btn-block" data-action="tp.new" data-patient="' + esc(S.pid) + '" style="margin-top:8px">+ بند جديد في الخطة</button>' : '') +
      (canEdit() && active.filter(function (x) { return !x.invoice_id; }).length
        ? (canInvoice()
            ? '<button class="btn btn-primary btn-block" data-action="tp.invOpen" data-patient="' + esc(S.pid) + '" style="margin-top:6px">تحويل بنود لفاتورة</button>'
            : '<div class="tp-empty" style="margin-top:6px">تحويل البنود لفاتورة بيتعمل من الاستقبال أو المدير.</div>')
        : '') +
      '</div>';
  }
  function rowHtml(it) {
    var st = stMeta(it.status);
    var appt = it.appointment_id ? (S.appts.filter(function (a) { return a.id === it.appointment_id; })[0]) : null;
    return '<div class="tp-item">' +
      (it.tooth_number ? '<div class="tp-tooth">' + esc(it.tooth_number) + '</div>' : '<div class="tp-tooth" style="opacity:.5">—</div>') +
      '<div class="tp-main"><b>' + esc(it.procedure || 'بند') + '</b>' +
        '<small>' + money(it.price) + ' ج' +
          (appt ? ' · زيارة ' + esc(E.formatDateAr(appt.date)) : '') +
          (it.invoice_id ? ' · في فاتورة' : '') +
          (it.note ? ' · ' + esc(it.note) : '') +
          (it.__pending ? ' · لسه ما اتزامنش' : '') + '</small>' +
        (canEdit() ? '<div class="tp-acts">' +
          '<button class="mini" data-action="tp.status" data-id="' + esc(it.id) + '">الحالة</button>' +
          '<button class="mini" data-action="tp.edit" data-id="' + esc(it.id) + '">تعديل</button>' +
          '<button class="mini btn-danger-text" data-action="tp.del" data-id="' + esc(it.id) + '">حذف</button>' +
        '</div>' : '') +
      '</div>' +
      '<span class="tp-tag ' + st.cls + '">' + st.ar + '</span>' +
      '</div>';
  }

  /* ------------------------------ إضافة / تعديل ------------------------------ */
  function toothOptions(sel) {
    var out = '<option value="">بدون سن</option>';
    var perm = [18,17,16,15,14,13,12,11,21,22,23,24,25,26,27,28,48,47,46,45,44,43,42,41,31,32,33,34,35,36,37,38];
    var prim = [55,54,53,52,51,61,62,63,64,65,85,84,83,82,81,71,72,73,74,75];
    out += '<optgroup label="دائم">' + perm.map(function (t) {
      return '<option value="' + t + '"' + (Number(sel) === t ? ' selected' : '') + '>' + t + '</option>';
    }).join('') + '</optgroup>';
    out += '<optgroup label="لبني">' + prim.map(function (t) {
      return '<option value="' + t + '"' + (Number(sel) === t ? ' selected' : '') + '>' + t + '</option>';
    }).join('') + '</optgroup>';
    return out;
  }
  var PROCS = ['فحص', 'حشو كومبوزيت', 'حشو أملجم', 'علاج عصب', 'تاج زيركون', 'تاج بورسلين', 'خلع', 'جراحة ضرس', 'تنظيف جير', 'تبييض', 'زرع', 'تقويم', 'أشعة'];
  function formHtml(it) {
    it = it || {};
    return '<div class="tp-form">' +
      '<select id="tp-tooth">' + toothOptions(it.tooth_number) + '</select>' +
      '<input id="tp-proc" list="tp-procs" placeholder="الإجراء" value="' + esc(it.procedure || '') + '">' +
      '<datalist id="tp-procs">' + PROCS.map(function (p) { return '<option value="' + p + '">'; }).join('') + '</datalist>' +
      '<input id="tp-price" type="number" inputmode="decimal" min="0" placeholder="السعر" value="' + (Number(it.price) || '') + '">' +
      '<select id="tp-status">' + ST.map(function (s) {
        return '<option value="' + s.id + '"' + ((it.status || 'suggested') === s.id ? ' selected' : '') + '>' + s.ar + '</option>';
      }).join('') + '</select>' +
      '<select id="tp-appt"><option value="">بدون زيارة</option>' + S.appts.map(function (a) {
        return '<option value="' + esc(a.id) + '"' + (it.appointment_id === a.id ? ' selected' : '') + '>' +
          esc(E.formatDateAr(a.date)) + ' · ' + esc(E.formatTimeAr(a.time)) + '</option>';
      }).join('') + '</select>' +
      '<input id="tp-note" class="wide" placeholder="ملاحظة (اختياري)" value="' + esc(it.note || '') + '">' +
      '</div>';
  }
  function loadAppts() {
    if (!App.store.listAppointments) return Promise.resolve([]);
    return App.store.listAppointments({ patientId: S.pid }).then(function (l) { S.appts = l || []; return S.appts; })
      .catch(function () { S.appts = []; return []; });
  }
  App.actions['tp.new'] = function (el) {
    if (!canEdit()) return App.toast('الخطة للدكتور والمدير بس', 'bad');
    loadAppts().then(function () {
      App.openSheet('بند جديد في الخطة', formHtml({}),
        { footer: '<button class="btn btn-primary btn-block" data-action="tp.save">أضف البند</button>' });
    });
  };
  App.actions['tp.edit'] = function (el) {
    if (!canEdit()) return App.toast('الخطة للدكتور والمدير بس', 'bad');
    var id = el.getAttribute('data-id');
    var it = all().filter(function (x) { return x.id === id; })[0];
    if (!it) return;
    loadAppts().then(function () {
      App.openSheet('تعديل بند', formHtml(it),
        { footer: '<button class="btn btn-primary btn-block" data-action="tp.update" data-id="' + esc(id) + '">حفظ التعديل</button>' });
    });
  };
  function readForm() {
    return {
      tooth_number: Number((document.getElementById('tp-tooth') || {}).value || 0) || null,
      procedure: String((document.getElementById('tp-proc') || {}).value || '').trim(),
      price: Number(String((document.getElementById('tp-price') || {}).value || '0').replace(',', '.')) || 0,
      status: (document.getElementById('tp-status') || {}).value || 'suggested',
      appointment_id: (document.getElementById('tp-appt') || {}).value || null,
      note: String((document.getElementById('tp-note') || {}).value || '').trim()
    };
  }
  function write(path, method, body, label) {
    return rest(path, { method: method, body: body, prefer: 'return=representation' })
      .catch(function (e) {
        var st = e && e.status;
        if (st === 401 || st === 403 || /row-level|permission|42501/i.test(String(e.message || ''))) throw e;
        var q = null;
        try {
          if (global.OF && OF.enqueue) q = OF.enqueue({ kind: 'treatment_plan', path: path, method: method, body: body, prefer: 'return=representation', label: label });
        } catch (x) { q = null; }
        if (q) return 'queued';
        throw e;
      });
  }
  App.actions['tp.save'] = function (el) {
    if (!canEdit()) return;
    var f = readForm();
    if (!f.procedure) return App.toast('اكتب اسم الإجراء', 'bad');
    el.disabled = true;
    var row = Object.assign({ id: uid('tpi'), patient_id: S.pid, created_by: who(), created_by_name: myName(), created_at: new Date().toISOString(), updated_at: new Date().toISOString() }, f);
    write(TABLE, 'POST', [row], 'خطة العلاج · ' + (row.procedure || '')).then(function (r) {
      App.closeSheet();
      App.toast(r === 'queued' ? 'اتحفظ على الجهاز — هيتزامن أول ما النت يرجع' : 'البند اتضاف', 'ok');
      return load(S.pid).then(render);
    }).catch(function () { el.disabled = false; App.toast('مش عارف أضيف البند', 'bad'); });
  };
  App.actions['tp.update'] = function (el) {
    if (!canEdit()) return;
    var id = el.getAttribute('data-id');
    var f = readForm();
    if (!f.procedure) return App.toast('اكتب اسم الإجراء', 'bad');
    f.updated_at = new Date().toISOString();
    el.disabled = true;
    write(TABLE + '?id=eq.' + encodeURIComponent(id), 'PATCH', f, 'خطة العلاج · تعديل').then(function (r) {
      App.closeSheet();
      App.toast(r === 'queued' ? 'التعديل على الجهاز — هيتزامن مع النت' : 'التعديل اتحفظ', 'ok');
      return load(S.pid).then(render);
    }).catch(function () { el.disabled = false; App.toast('مش عارف أحفظ التعديل', 'bad'); });
  };
  App.actions['tp.status'] = function (el) {
    if (!canEdit()) return;
    var id = el.getAttribute('data-id');
    var it = all().filter(function (x) { return x.id === id; })[0];
    if (!it) return;
    App.openSheet('حالة البند',
      '<p class="hint">' + esc(itemLabel(it)) + '</p><div class="tp-form">' +
      '<select id="tp-status">' + ST.map(function (s) {
        return '<option value="' + s.id + '"' + (it.status === s.id ? ' selected' : '') + '>' + s.ar + '</option>';
      }).join('') + '</select></div>',
      { footer: '<button class="btn btn-primary btn-block" data-action="tp.setStatus" data-id="' + esc(id) + '">حفظ</button>' });
  };
  App.actions['tp.setStatus'] = function (el) {
    if (!canEdit()) return;
    var id = el.getAttribute('data-id');
    var st = (document.getElementById('tp-status') || {}).value || 'suggested';
    if (el) el.disabled = true;
    write(TABLE + '?id=eq.' + encodeURIComponent(id), 'PATCH', { status: st, updated_at: new Date().toISOString() }, 'خطة العلاج · حالة')
      .then(function (r) {
        App.closeSheet();
        App.toast(r === 'queued' ? 'الحالة على الجهاز — هتتزامن مع النت' : 'الحالة اتغيرت', 'ok');
        return load(S.pid).then(render);
      }).catch(function () { if (el) el.disabled = false; App.toast('مش عارف أغيّر الحالة', 'bad'); });
  };
  App.actions['tp.del'] = function (el) {
    if (!canEdit()) return;
    var id = el.getAttribute('data-id');
    if (!el.getAttribute('data-ok')) {
      App.askDelete('حذف بند', 'البند هيتشال من الخطة نهائي.', 'أيوه، احذف البند',
        function () { el.setAttribute('data-ok', '1'); App.actions['tp.del'](el); });
      return;
    }
    write(TABLE + '?id=eq.' + encodeURIComponent(id), 'DELETE', undefined, 'خطة العلاج · حذف').then(function () {
      App.toast('اتحذف', 'ok');
      return load(S.pid).then(render);
    }).catch(function () { App.toast('مش عارف أحذف البند', 'bad'); });
  };

  /* ------------------------------ تحويل لفاتورة ------------------------------ */
  App.actions['tp.invOpen'] = function (el) {
    if (!canEdit()) return;
    if (!canInvoice()) { App.toast('التحويل للاستقبال أو المدير', 'bad'); return; }
    var items = all().filter(function (x) { return x.status !== 'cancelled' && !x.invoice_id; });
    if (!items.length) return App.toast('مفيش بنود مستحقة للفاتورة');
    App.openSheet('تحويل بنود لفاتورة',
      '<p class="hint">اختار البنود اللي هتدخل الفاتورة. الفاتورة بتتعمل مرة واحدة — لو ضغطت مرتين مش هتتكرر.</p>' +
      items.map(function (it) {
        return '<label class="tp-check"><input type="checkbox" data-tp-pick="' + esc(it.id) + '" checked>' +
          '<span>' + esc(itemLabel(it)) + '</span><span class="tp-price">' + money(it.price) + ' ج</span></label>';
      }).join(''),
      { footer: '<button class="btn btn-primary btn-block" data-action="tp.invDo">اعمل الفاتورة</button>' });
  };
  App.actions['tp.invDo'] = function (el) {
    if (!canEdit() || S.busy) return;
    if (!canInvoice()) { App.toast('التحويل للاستقبال أو المدير', 'bad'); return; }
    var picks = [].slice.call(document.querySelectorAll('[data-tp-pick]')).filter(function (c) { return c.checked; })
      .map(function (c) { return c.getAttribute('data-tp-pick'); });
    if (!picks.length) return App.toast('اختار بند واحد على الأقل', 'bad');
    var items = all().filter(function (x) { return picks.indexOf(x.id) >= 0; });
    var lines = items.map(function (it) { return { label: itemLabel(it), amount: Number(it.price) || 0 }; });
    var sum = lines.reduce(function (s, l) { return s + l.amount; }, 0);
    if (sum <= 0) return App.toast('إجمالي البنود صفر — ظبط الأسعار الأول', 'bad');
    var invId = 'invp_' + hash(picks.slice().sort().join(','));
    S.busy = true;
    if (el) el.disabled = true;
    var row = { id: invId, appointment_id: null, patient_id: S.pid, lines: lines, discount: 0, created_by: who() };
    rest('invoices?on_conflict=id', { method: 'POST', body: [row], prefer: 'resolution=merge-duplicates,return=representation' })
      .then(function () {
        return rest(TABLE + '?id=in.(' + picks.map(encodeURIComponent).join(',') + ')', {
          method: 'PATCH', body: { invoice_id: invId, updated_at: new Date().toISOString() }, prefer: 'return=representation'
        });
      })
      .then(function () {
        S.busy = false;
        App.closeSheet();
        App.toast('الفاتورة اتعملت — ' + money(sum) + ' ج', 'ok');
        if (global.paintPatientInvoicesRefresh) global.paintPatientInvoicesRefresh();
        return load(S.pid).then(render);
      })
      .catch(function (e) {
        S.busy = false;
        if (el) el.disabled = false;
        App.toast(String((e && e.message) || 'مش عارف أعمل الفاتورة'), 'bad');
      });
  };

  /* ------------------------------ الحقن ------------------------------ */
  function mount(pid) {
    var page = document.getElementById('patient-page');
    if (!page) return;
    var old = document.getElementById('tp-sec');
    if (old) old.parentNode.removeChild(old);
    var sec = document.createElement('div');
    sec.innerHTML = '<h2 class="sec">خطة العلاج</h2><div id="tp-sec"><div class="tp-empty">بيتحمّل…</div></div>';
    var timeline = document.getElementById('pt-timeline');
    if (timeline && timeline.parentNode === page) page.insertBefore(sec, timeline);
    else page.appendChild(sec);
    load(pid).then(loadAppts).then(render);
  }
  global.paintTreatmentPlan = mount;

  var orig = global.paintPatient;
  if (typeof orig === 'function') {
    global.paintPatient = function (id) {
      var out = orig.apply(this, arguments);
      var tries = 0;
      var t = setInterval(function () {
        tries++;
        var page = document.getElementById('patient-page');
        if (page && !document.getElementById('tp-sec') && (page.innerText || '').indexOf('لحظة') < 0) {
          clearInterval(t); mount(id); return;
        }
        if (tries > 40) clearInterval(t);
      }, 150);
      return out;
    };
  }
})(window);
