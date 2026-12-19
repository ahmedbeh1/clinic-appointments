/* feat-lab.js — المعمل: أوامر شغل، حالات، استلام وتسليم، وتكرار
   -------------------------------------------------------------------------
   جدول labs (المعامل) و lab_orders (أوامر الشغل). الصلاحيات من has_perm('lab').
   الملف مستقل: بيضيف شاشة #/lab من غير تعديل ملفات تانية.
   ========================================================================= */
(function (global) {
  'use strict';
  var E = global.Eyada, App = global.App;
  if (!E || !App) return;
  var h = App.h;

  var ST = { orders: [], labs: [], at: 0 };
  var STATUS = {
    sent: { ar: 'اتسلّم للمعمل', c: '#B45309' },
    in_lab: { ar: 'عند المعمل', c: '#7C3AED' },
    received: { ar: 'وصل العيادة', c: '#1D4ED8' },
    delivered: { ar: 'اتسلّم للمريض', c: '#0F766E' },
    remake: { ar: 'تكرار', c: '#B00020' },
    cancelled: { ar: 'ملغي', c: '#6B7280' }
  };
  var WORK = ['تاج', 'جسر', 'تركيبة متحركة', 'حشو عصب', 'تقويم', 'فينير', 'زركونيا'];

  function rest(p, o) { return global.SUPA.rest(p, o || {}); }
  function num(v) { var n = parseFloat(String(v == null ? '' : v).replace(/[^\d.-]/g, '')); return isNaN(n) ? 0 : n; }
  function money(n) { return (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-US'); }
  function can(l) { return global.ClinicPerm ? ClinicPerm.can('lab', l) : true; }
  function patientName(id) {
    var p = (App.state.patients || []).filter(function (x) { return x.id === id; })[0];
    return (p && p.name) || 'مريض';
  }
  function dayAr(d) {
    if (!d) return '—';
    try { return new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: '2-digit', month: '2-digit', timeZone: 'Africa/Cairo' }).format(new Date(String(d).slice(0, 10) + 'T00:00:00')); }
    catch (e) { return String(d).slice(0, 10); }
  }
  function errText(e, fb) {
    var m = String((e && e.message) || '');
    var ar = m.match(/[\u0600-\u06FF][\u0600-\u06FF\s0-9%().،:\-]*/);
    if (ar && ar[0] && ar[0].trim().length > 3) return ar[0].trim();
    if (e && e.status === 403) return 'مش مسموح بالعملية دي';
    return fb;
  }

  function load(fresh) {
    if (!fresh && ST.at && (Date.now() - ST.at) < 15000) return Promise.resolve(ST);
    return Promise.all([
      rest('lab_orders?select=*&order=created_at.desc&limit=200'),
      rest('labs?select=*&order=name.asc')
    ]).then(function (r) {
      ST.orders = r[0] || []; ST.labs = r[1] || []; ST.at = Date.now();
      return ST;
    });
  }

  App.views.lab = function () {
    if (!can('view')) return '<div class="card"><h2 class="sec">المعمل</h2><p class="hint">المعمل مش من صلاحياتك — كلّم المدير.</p></div>';
    setTimeout(paint, 30);
    return '<section class="card"><h2 class="sec">المعمل</h2>' +
      '<p class="hint">كل أمر شغل مربوط بمريض ومعمل، وله حالة من التسليم للمعمل لحد التسليم للمريض. التكرار بيتسجل بسبب.</p>' +
      '<div id="lab-list"><p class="hint">بيتحمّل…</p></div>' +
      (can('manage') ? '<button class="btn btn-primary btn-block" data-action="lab.new">+ أمر شغل جديد</button>' +
        '<button class="btn btn-ghost btn-block" data-action="lab.newLab">+ معمل جديد</button>' : '') +
      '</section>';
  };

  function paint() {
    var box = document.getElementById('lab-list');
    if (!box) return;
    load().then(function (d) {
      var open = d.orders.filter(function (o) { return o.status !== 'delivered' && o.status !== 'cancelled'; });
      var done = d.orders.filter(function (o) { return o.status === 'delivered' || o.status === 'cancelled'; });
      if (!d.orders.length) { box.innerHTML = '<p class="hint">مفيش أوامر شغل لسه.</p>'; return; }
      function row(o) {
        var st = STATUS[o.status] || { ar: o.status, c: '#333' };
        var late = o.expected_at && !o.received_at && String(o.expected_at) < E.todayKey();
        return '<div class="pay-row" style="flex-wrap:wrap;row-gap:6px">' +
          '<div style="flex:1 1 100%;min-width:0"><span>' + h(patientName(o.patient_id)) + ' · ' + h(o.work_type || 'شغل') + '</span>' +
          '<small style="display:block;margin-top:2px">' + h(st.ar) +
          (o.expected_at ? ' · متوقع ' + h(dayAr(o.expected_at)) : '') +
          (late ? ' · <b style="color:#B00020">متأخر</b>' : '') +
          (o.cost ? ' · ' + money(o.cost) + ' ج' : '') + '</small></div>' +
          (can('manage') ? '<button class="mini" data-action="lab.open" data-id="' + h(o.id) + '">تفاصيل</button>' : '') +
          '</div>';
      }
      box.innerHTML = (open.length ? open.map(row).join('') : '<p class="hint">مفيش أوامر شغالة.</p>') +
        (done.length ? '<p class="hint" style="margin-top:10px">خلصت (' + done.length + ')</p>' + done.slice(0, 10).map(row).join('') : '');
    }).catch(function (e) { box.innerHTML = '<p class="hint hint-bad">' + h(errText(e, 'مش قادر أقرا أوامر المعمل')) + '</p>'; });
  }

  App.actions['lab.new'] = function () {
    if (!can('manage')) return App.toast('مش مسموح', 'bad');
    load().then(function (d) {
      var pats = (App.state.patients || []);
      App.openSheet('أمر شغل جديد',
        '<label class="field"><span>المريض</span><select id="lab-pat">' +
        pats.map(function (p) { return '<option value="' + h(p.id) + '">' + h(p.name) + '</option>'; }).join('') + '</select></label>' +
        '<label class="field"><span>المعمل</span><select id="lab-lab"><option value="">— بدون —</option>' +
        d.labs.map(function (l) { return '<option value="' + h(l.id) + '">' + h(l.name) + '</option>'; }).join('') + '</select></label>' +
        '<label class="field"><span>نوع الشغل</span><select id="lab-work">' +
        WORK.map(function (w) { return '<option>' + h(w) + '</option>'; }).join('') + '</select></label>' +
        '<label class="field"><span>الأسنان (اختياري)</span><input id="lab-teeth" placeholder="11, 12"></label>' +
        '<label class="field"><span>التكلفة (ج)</span><input id="lab-cost" type="number" inputmode="decimal" min="0" step="1" value="0"></label>' +
        '<label class="field"><span>متوقع وصوله</span><input id="lab-expected" type="date"></label>',
        { footer: '<button class="btn btn-primary btn-block" data-action="lab.save">حفظ الأمر</button>' });
    });
  };

  App.actions['lab.newLab'] = function () {
    App.openSheet('معمل جديد',
      '<label class="field"><span>الاسم</span><input id="lab-name" placeholder="معمل النور"></label>' +
      '<label class="field"><span>التليفون</span><input id="lab-phone" inputmode="tel"></label>',
      { footer: '<button class="btn btn-primary btn-block" data-action="lab.saveLab">حفظ</button>' });
  };
  App.actions['lab.saveLab'] = function (el) {
    var name = String((document.getElementById('lab-name') || {}).value || '').trim();
    if (!name) return App.toast('اكتب اسم المعمل', 'bad');
    if (el) el.disabled = true;
    rest('labs', { method: 'POST', body: [{ name: name, phone: (document.getElementById('lab-phone') || {}).value || '' }], prefer: 'return=representation' })
      .then(function () { App.closeSheet(); App.toast('المعمل اتضاف'); ST.at = 0; paint(); })
      .catch(function (e) { if (el) el.disabled = false; App.toast(errText(e, 'مش قادر أحفظ المعمل'), 'bad'); });
  };

  App.actions['lab.save'] = function (el) {
    if (!can('manage')) return App.toast('مش مسموح', 'bad');
    var teethRaw = String((document.getElementById('lab-teeth') || {}).value || '').trim();
    var row = {
      id: (global.crypto && crypto.randomUUID) ? crypto.randomUUID() : ('lo_' + Date.now()),
      patient_id: (document.getElementById('lab-pat') || {}).value || '',
      lab_id: (document.getElementById('lab-lab') || {}).value || null,
      work_type: (document.getElementById('lab-work') || {}).value || '',
      teeth: teethRaw ? teethRaw.split(/[,\s]+/).filter(Boolean) : null,
      cost: num((document.getElementById('lab-cost') || {}).value),
      expected_at: (document.getElementById('lab-expected') || {}).value || null,
      sent_at: E.todayKey(),
      status: 'sent',
      created_by: (global.SUPA && SUPA.email && SUPA.email()) || ''
    };
    if (!row.patient_id) return App.toast('اختار المريض', 'bad');
    if (el) el.disabled = true;
    rest('lab_orders?on_conflict=id', { method: 'POST', body: [row], prefer: 'resolution=merge-duplicates,return=representation' })
      .then(function () { App.closeSheet(); App.toast('أمر الشغل اتحفظ'); ST.at = 0; paint(); })
      .catch(function (e) { if (el) el.disabled = false; App.toast(errText(e, 'مش قادر أحفظ أمر الشغل'), 'bad'); });
  };

  App.actions['lab.open'] = function (el) {
    var id = el.getAttribute('data-id');
    load().then(function (d) {
      var o = d.orders.filter(function (x) { return x.id === id; })[0];
      if (!o) return App.toast('الأمر مش موجود', 'bad');
      var labName = (d.labs.filter(function (l) { return l.id === o.lab_id; })[0] || {}).name || '—';
      var st = STATUS[o.status] || { ar: o.status };
      App.openSheet('أمر شغل · ' + patientName(o.patient_id),
        '<p class="hint">' + h(o.work_type || '') + ' · ' + h(labName) + ' · ' + h(st.ar) + '</p>' +
        '<p class="hint">اتسلّم ' + h(dayAr(o.sent_at)) + (o.expected_at ? ' · متوقع ' + h(dayAr(o.expected_at)) : '') +
        (o.cost ? ' · التكلفة ' + money(o.cost) + ' ج' : '') + '</p>' +
        (o.technician_notes ? '<p class="hint">ملاحظات المعمل: ' + h(o.technician_notes) + '</p>' : '') +
        (can('manage') ? '<div style="display:grid;gap:8px;margin-top:8px">' +
          '<button class="btn btn-ghost" data-action="lab.status" data-id="' + h(id) + '" data-st="received">وصل العيادة</button>' +
          '<button class="btn btn-ghost" data-action="lab.status" data-id="' + h(id) + '" data-st="delivered">اتسلّم للمريض</button>' +
          '<button class="btn btn-ghost" data-action="lab.remake" data-id="' + h(id) + '">تكرار</button>' +
          '</div>' : ''));
    });
  };

  App.actions['lab.status'] = function (el) {
    if (!can('manage')) return App.toast('مش مسموح', 'bad');
    var id = el.getAttribute('data-id'), st = el.getAttribute('data-st');
    var patch = { status: st, updated_at: new Date().toISOString() };
    if (st === 'received') patch.received_at = E.todayKey();
    if (st === 'delivered') patch.delivered_at = E.todayKey();
    rest('lab_orders?id=eq.' + encodeURIComponent(id), { method: 'PATCH', body: patch, prefer: 'return=representation' })
      .then(function () { App.closeSheet(); App.toast('اتحدّث'); ST.at = 0; paint(); })
      .catch(function (e) { App.toast(errText(e, 'مش قادر أعدّل الحالة'), 'bad'); });
  };

  App.actions['lab.remake'] = function (el) {
    var id = el.getAttribute('data-id');
    App.openSheet('تكرار',
      '<label class="field"><span>سبب التكرار</span><input id="lab-why" placeholder="مقاس غلط / لون"></label>',
      { footer: '<button class="btn btn-primary btn-block" data-action="lab.remakeSave" data-id="' + h(id) + '">سجّل التكرار</button>' });
  };
  App.actions['lab.remakeSave'] = function (el) {
    var id = el.getAttribute('data-id');
    var why = String((document.getElementById('lab-why') || {}).value || '').trim();
    rest('lab_orders?id=eq.' + encodeURIComponent(id), {
      method: 'PATCH',
      body: { remake: true, remake_reason: why, status: 'remake', updated_at: new Date().toISOString() },
      prefer: 'return=representation'
    }).then(function () { App.closeSheet(); App.toast('التكرار اتسجل'); ST.at = 0; paint(); })
      .catch(function (e) { App.toast(errText(e, 'مش قادر أسجل التكرار'), 'bad'); });
  };

  global.ClinicLab = { load: load };
})(window);
