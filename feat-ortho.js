/* feat-ortho.js — التقويم: حالات، جلسات، ودفعات مربوطة بالحالة (مقدمة ٣٠٪ + شهري)
   -------------------------------------------------------------------------
   جداول: ortho_cases، ortho_visits، ortho_payments. الصلاحيات من has_perm('ortho').
   الفلوس بتتسجل حركة (دفعة) مش تعديل رصيد، والمتبقي = التكلفة − مجموع الدفعات.
   ========================================================================= */
(function (global) {
  'use strict';
  var E = global.Eyada, App = global.App;
  if (!E || !App) return;
  var h = App.h;

  var ST = { cases: [], visits: {}, pays: {}, at: 0 };
  var STATUS = { active: 'شغالة', paused: 'متوقفة', finished: 'خلصت', cancelled: 'ملغية' };

  function rest(p, o) { return global.SUPA.rest(p, o || {}); }
  function num(v) { var n = parseFloat(String(v == null ? '' : v).replace(/[^\d.-]/g, '')); return isNaN(n) ? 0 : n; }
  function money(n) { return (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-US'); }
  function can(l) { return global.ClinicPerm ? ClinicPerm.can('ortho', l) : true; }
  function patientName(id) {
    var p = (App.state.patients || []).filter(function (x) { return x.id === id; })[0];
    return (p && p.name) || 'مريض';
  }
  function dayAr(d) {
    if (!d) return '—';
    try { return new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Africa/Cairo' }).format(new Date(String(d).slice(0, 10) + 'T00:00:00')); }
    catch (e) { return String(d).slice(0, 10); }
  }
  function errText(e, fb) {
    var m = String((e && e.message) || '');
    var ar = m.match(/[\u0600-\u06FF][\u0600-\u06FF\s0-9%().،:\-]*/);
    if (ar && ar[0] && ar[0].trim().length > 3) return ar[0].trim();
    if (e && e.status === 403) return 'مش مسموح بالعملية دي';
    return fb;
  }
  function sum(list) { return (list || []).reduce(function (s, x) { return s + (Number(x.amount) || 0); }, 0); }

  function load(fresh) {
    if (!fresh && ST.at && (Date.now() - ST.at) < 15000) return Promise.resolve(ST);
    return Promise.all([
      rest('ortho_cases?select=*&order=created_at.desc&limit=200'),
      rest('ortho_visits?select=*&order=visit_at.desc&limit=500'),
      rest('ortho_payments?select=*&order=paid_at.desc&limit=500')
    ]).then(function (r) {
      ST.cases = r[0] || [];
      ST.visits = {}; ST.pays = {};
      (r[1] || []).forEach(function (v) { (ST.visits[v.case_id] = ST.visits[v.case_id] || []).push(v); });
      (r[2] || []).forEach(function (p) { (ST.pays[p.case_id] = ST.pays[p.case_id] || []).push(p); });
      ST.at = Date.now();
      return ST;
    });
  }

  App.views.ortho = function () {
    if (!can('view')) return '<div class="card"><h2 class="sec">التقويم</h2><p class="hint">التقويم مش من صلاحياتك — كلّم المدير.</p></div>';
    setTimeout(paint, 30);
    return '<section class="card"><h2 class="sec">التقويم</h2>' +
      '<p class="hint">الحالة بتسجل الجهاز والسلك والمدة والتكلفة. الدفعات بتتسجل على الحالة: مقدمة ٣٠٪ والباقي شهري.</p>' +
      '<div id="ortho-list"><p class="hint">بيتحمّل…</p></div>' +
      (can('manage') ? '<button class="btn btn-primary btn-block" data-action="ortho.new">+ حالة تقويم جديدة</button>' : '') +
      '</section>';
  };

  function paint() {
    var box = document.getElementById('ortho-list');
    if (!box) return;
    load().then(function (d) {
      if (!d.cases.length) { box.innerHTML = '<p class="hint">مفيش حالات تقويم لسه.</p>'; return; }
      box.innerHTML = d.cases.map(function (c) {
        var paid = sum(d.pays[c.id]);
        var total = Number(c.total_cost) || 0;
        var left = Math.max(0, total - paid);
        return '<div class="pay-row" style="flex-wrap:wrap;row-gap:6px">' +
          '<div style="flex:1 1 100%;min-width:0"><span>' + h(patientName(c.patient_id)) + (c.case_no ? ' · #' + h(c.case_no) : '') + '</span>' +
          '<small style="display:block;margin-top:2px">' + h(c.appliance_type || c.case_type || 'تقويم') + ' · ' + h(STATUS[c.status] || c.status) +
          ' · مدفوع ' + money(paid) + ' من ' + money(total) + (left > 0 ? ' · باقي ' + money(left) + ' ج' : ' · مكتمل') + '</small></div>' +
   -------------------------------------------------------------------------
   جداول: ortho_cases، ortho_visits، ortho_payments. الصلاحيات من has_perm('ortho').
   الفلوس بتتسجل حركة (دفعة) مش تعديل رصيد، والمتبقي = التكلفة − مجموع الدفعات.
   ========================================================================= */
(function (global) {
  'use strict';
  var E = global.Eyada, App = global.App;
  if (!E || !App) return;
  var h = App.h;

  var ST = { cases: [], visits: {}, pays: {}, at: 0 };
  var STATUS = { active: 'شغالة', paused: 'متوقفة', finished: 'خلصت', cancelled: 'ملغية' };

  function rest(p, o) { return global.SUPA.rest(p, o || {}); }
  function num(v) { var n = parseFloat(String(v == null ? '' : v).replace(/[^\d.-]/g, '')); return isNaN(n) ? 0 : n; }
  function money(n) { return (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-US'); }
  function can(l) { return global.ClinicPerm ? ClinicPerm.can('ortho', l) : true; }
  function patientName(id) {
    var p = (App.state.patients || []).filter(function (x) { return x.id === id; })[0];
    return (p && p.name) || 'مريض';
  }
  function dayAr(d) {
    if (!d) return '—';
    try { return new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Africa/Cairo' }).format(new Date(String(d).slice(0, 10) + 'T00:00:00')); }
    catch (e) { return String(d).slice(0, 10); }
  }
  function errText(e, fb) {
    var m = String((e && e.message) || '');
    var ar = m.match(/[\u0600-\u06FF][\u0600-\u06FF\s0-9%().،:\-]*/);
    if (ar && ar[0] && ar[0].trim().length > 3) return ar[0].trim();
    if (e && e.status === 403) return 'مش مسموح بالعملية دي';
    return fb;
  }
  function sum(list) { return (list || []).reduce(function (s, x) { return s + (Number(x.amount) || 0); }, 0); }

  function load(fresh) {
    if (!fresh && ST.at && (Date.now() - ST.at) < 15000) return Promise.resolve(ST);
    return Promise.all([
      rest('ortho_cases?select=*&order=created_at.desc&limit=200'),
      rest('ortho_visits?select=*&order=visit_at.desc&limit=500'),
      rest('ortho_payments?select=*&order=paid_at.desc&limit=500')
    ]).then(function (r) {
      ST.cases = r[0] || [];
      ST.visits = {}; ST.pays = {};
      (r[1] || []).forEach(function (v) { (ST.visits[v.case_id] = ST.visits[v.case_id] || []).push(v); });
      (r[2] || []).forEach(function (p) { (ST.pays[p.case_id] = ST.pays[p.case_id] || []).push(p); });
      ST.at = Date.now();
      return ST;
    });
  }

  App.views.ortho = function () {
    if (!can('view')) return '<div class="card"><h2 class="sec">التقويم</h2><p class="hint">التقويم مش من صلاحياتك — كلّم المدير.</p></div>';
    setTimeout(paint, 30);
    return '<section class="card"><h2 class="sec">التقويم</h2>' +
      '<p class="hint">الحالة بتسجل الجهاز والسلك والمدة والتكلفة. الدفعات بتتسجل على الحالة: مقدمة ٣٠٪ والباقي شهري.</p>' +
      '<div id="ortho-list"><p class="hint">بيتحمّل…</p></div>' +
      (can('manage') ? '<button class="btn btn-primary btn-block" data-action="ortho.new">+ حالة تقويم جديدة</button>' : '') +
      '<button class="btn btn-ghost btn-block" data-action="ortho.report">تقرير التقويم</button>' +
      '</section>';
  };

  function paint() {
    var box = document.getElementById('ortho-list');
    if (!box) return;
    load().then(function (d) {
      if (!d.cases.length) { box.innerHTML = '<p class="hint">مفيش حالات تقويم لسه.</p>'; return; }
      box.innerHTML = d.cases.map(function (c) {
        var paid = sum(d.pays[c.id]);
        var total = Number(c.total_cost) || 0;
        var left = Math.max(0, total - paid);
        return '<div class="pay-row" style="flex-wrap:wrap;row-gap:6px">' +
          '<div style="flex:1 1 100%;min-width:0"><span>' + h(patientName(c.patient_id)) + (c.case_no ? ' · #' + h(c.case_no) : '') + '</span>' +
          '<small style="display:block;margin-top:2px">' + h(c.appliance_type || c.case_type || 'تقويم') + ' · ' + h(STATUS[c.status] || c.status) +
          ' · مدفوع ' + money(paid) + ' من ' + money(total) + (left > 0 ? ' · باقي ' + money(left) + ' ج' : ' · مكتمل') + '</small></div>' +
          (can('manage') ? '<button class="mini" data-action="ortho.open" data-id="' + h(c.id) + '">تفاصيل</button>' +
            '<button class="mini" data-action="ortho.pay" data-id="' + h(c.id) + '">دفعة</button>' +
            '<button class="mini" data-action="ortho.visit" data-id="' + h(c.id) + '">جلسة</button>' : '') +
          '</div>';
      }).join('');
    }).catch(function (e) { box.innerHTML = '<p class="hint hint-bad">' + h(errText(e, 'مش قادر أقرا حالات التقويم')) + '</p>'; });
  }

  App.actions['ortho.new'] = function () {
    if (!can('manage')) return App.toast('مش مسموح', 'bad');
    var pats = (App.state.patients || []);
    App.openSheet('حالة تقويم جديدة',
      '<label class="field"><span>المريض</span><select id="or-pat">' +
      pats.map(function (p) { return '<option value="' + h(p.id) + '">' + h(p.name) + '</option>'; }).join('') + '</select></label>' +
      '<label class="field"><span>نوع الحالة</span><select id="or-type"><option>تقويم ثابت</option><option>تقويم متحرك</option><option>تقويم شفاف</option><option>أخرى</option></select></label>' +
      '<label class="field"><span>الجهاز</span><input id="or-appliance" placeholder="معدن / سيراميك"></label>' +
      '<label class="field"><span>التكلفة الإجمالية (ج)</span><input id="or-total" type="number" inputmode="decimal" min="0" step="1" value="0"></label>' +
      '<label class="field"><span>المقدمة (٣٠٪ تلقائي لو سبتها فاضية)</span><input id="or-down" type="number" inputmode="decimal" min="0" step="1" placeholder=""></label>' +
      '<label class="field"><span>مدة متوقعة (شهور)</span><input id="or-months" type="number" inputmode="numeric" min="1" step="1" value="12"></label>',
      { footer: '<button class="btn btn-primary btn-block" data-action="ortho.save">حفظ الحالة</button>' });
  };

  App.actions['ortho.save'] = function (el) {
    if (!can('manage')) return App.toast('مش مسموح', 'bad');
    var total = num((document.getElementById('or-total') || {}).value);
    var downRaw = String((document.getElementById('or-down') || {}).value || '').trim();
    var down = downRaw === '' ? Math.round(total * 0.3) : num(downRaw);
    var months = num((document.getElementById('or-months') || {}).value) || 12;
    var row = {
      id: (global.crypto && crypto.randomUUID) ? crypto.randomUUID() : ('oc_' + Date.now()),
      patient_id: (document.getElementById('or-pat') || {}).value || '',
      case_type: (document.getElementById('or-type') || {}).value || '',
      appliance_type: (document.getElementById('or-appliance') || {}).value || '',
      started_at: E.todayKey(),
      status: 'active',
      total_cost: total,
      down_paid: down,
      created_by: (global.SUPA && SUPA.email && SUPA.email()) || ''
    };
    var end = new Date(); end.setMonth(end.getMonth() + months);
    row.expected_end = end.toISOString().slice(0, 10);
    if (!row.patient_id) return App.toast('اختار المريض', 'bad');
    if (el) el.disabled = true;
    rest('ortho_cases?on_conflict=id', { method: 'POST', body: [row], prefer: 'resolution=merge-duplicates,return=representation' })
      .then(function () {
        if (down > 0) {
          return rest('ortho_payments', {
            method: 'POST',
            body: [{ case_id: row.id, patient_id: row.patient_id, amount: down, kind: 'down', method: 'cash', taken_by: (SUPA.email && SUPA.email()) || '' }],
            prefer: 'return=minimal'
          });
        }
      })
      .then(function () {
        App.closeSheet();
        App.toast('الحالة اتحفظت' + (down > 0 ? ' والمقدمة ' + money(down) + ' ج اتسجلت' : ''));
        ST.at = 0; paint();
      })
      .catch(function (e) { if (el) el.disabled = false; App.toast(errText(e, 'مش قادر أحفظ الحالة'), 'bad'); });
  };

  App.actions['ortho.pay'] = function (el) {
    var id = el.getAttribute('data-id');
    load().then(function (d) {
      var c = d.cases.filter(function (x) { return x.id === id; })[0];
      if (!c) return App.toast('الحالة مش موجودة', 'bad');
      var paid = sum(d.pays[c.id]);
      var left = Math.max(0, (Number(c.total_cost) || 0) - paid);
      if (left <= 0) return App.toast('الحالة مدفوعة بالكامل');
      var monthly = Math.max(1, Math.round(left / 1));
      App.openSheet('دفعة تقويم · ' + patientName(c.patient_id),
        '<p class="hint">الباقي على الحالة ' + money(left) + ' ج</p>' +
        '<label class="field"><span>المبلغ</span><input id="or-amt" type="number" inputmode="decimal" min="1" step="1" value="' + left + '"></label>' +
        '<label class="field"><span>النوع</span><select id="or-kind"><option value="monthly">شهري</option><option value="down">مقدمة</option><option value="extra">إضافي</option></select></label>' +
        '<label class="field"><span>الطريقة</span><select id="or-method"><option value="cash">نقدي</option><option value="vodafone_cash">فودافون كاش</option><option value="instapay">إنستاباي</option><option value="card">كارت</option></select></label>',
        { footer: '<button class="btn btn-primary btn-block" data-action="ortho.paySave" data-id="' + h(id) + '">سجّل الدفعة</button>' });
    });
  };

  App.actions['ortho.paySave'] = function (el) {
    if (!can('manage')) return App.toast('مش مسموح', 'bad');
    var id = el.getAttribute('data-id');
    var amt = num((document.getElementById('or-amt') || {}).value);
    if (!(amt > 0)) return App.toast('اكتب مبلغ', 'bad');
    if (el) el.disabled = true;
    rest('ortho_payments', {
      method: 'POST',
      body: [{
        case_id: id,
        patient_id: (ST.cases.filter(function (c) { return c.id === id; })[0] || {}).patient_id || null,
        amount: amt,
        kind: (document.getElementById('or-kind') || {}).value || 'monthly',
        method: (document.getElementById('or-method') || {}).value || 'cash',
        taken_by: (global.SUPA && SUPA.email && SUPA.email()) || ''
      }],
      prefer: 'return=minimal'
    }).then(function () { App.closeSheet(); App.toast('الدفعة اتسجلت: ' + money(amt) + ' ج'); ST.at = 0; paint(); })
      .catch(function (e) { if (el) el.disabled = false; App.toast(errText(e, 'مش قادر أسجل الدفعة'), 'bad'); });
  };

  App.actions['ortho.visit'] = function (el) {
    var id = el.getAttribute('data-id');
    App.openSheet('جلسة تقويم',
      '<label class="field"><span>ملاحظات</span><input id="or-notes" placeholder="تغيير سلك / شد"></label>' +
      '<label class="field"><span>تكلفة الجلسة (ج)</span><input id="or-cost" type="number" inputmode="decimal" min="0" step="1" value="0"></label>' +
      '<label class="field"><span>الجلسة الجاية</span><input id="or-next" type="date"></label>',
      { footer: '<button class="btn btn-primary btn-block" data-action="ortho.visitSave" data-id="' + h(id) + '">حفظ الجلسة</button>' });
  };
  App.actions['ortho.visitSave'] = function (el) {
    var id = el.getAttribute('data-id');
    if (el) el.disabled = true;
    rest('ortho_visits', {
      method: 'POST',
      body: [{
        case_id: id,
        visit_at: E.todayKey(),
        notes: (document.getElementById('or-notes') || {}).value || '',
        cost: num((document.getElementById('or-cost') || {}).value),
        next_at: (document.getElementById('or-next') || {}).value || null,
        created_by: (global.SUPA && SUPA.email && SUPA.email()) || ''
      }],
      prefer: 'return=minimal'
    }).then(function () { App.closeSheet(); App.toast('الجلسة اتسجلت'); ST.at = 0; paint(); })
      .catch(function (e) { if (el) el.disabled = false; App.toast(errText(e, 'مش قادر أسجل الجلسة'), 'bad'); });
  };

  App.actions['ortho.open'] = function (el) {
    var id = el.getAttribute('data-id');
    load().then(function (d) {
      var c = d.cases.filter(function (x) { return x.id === id; })[0];
      if (!c) return App.toast('الحالة مش موجودة', 'bad');
      var visits = d.visits[c.id] || [];
      var pays = d.pays[c.id] || [];
      var paid = sum(pays), left = Math.max(0, (Number(c.total_cost) || 0) - paid);
      App.openSheet('تقويم · ' + patientName(c.patient_id),
        '<p class="hint">' + h(c.case_type || '') + ' · ' + h(c.appliance_type || '') + ' · بدأت ' + h(dayAr(c.started_at)) +
        (c.expected_end ? ' · متوقع تنتهي ' + h(dayAr(c.expected_end)) : '') + '</p>' +
        '<p class="hint">التكلفة ' + money(c.total_cost) + ' ج · مدفوع ' + money(paid) + ' ج · باقي ' + money(left) + ' ج</p>' +
        '<h3 class="sec">الجلسات (' + visits.length + ')</h3>' +
        (visits.length ? visits.map(function (v) {
          return '<div class="pay-row"><span>' + h(dayAr(v.visit_at)) + ' · ' + h(v.notes || 'جلسة') + '</span>' +
            '<small>' + (v.cost ? money(v.cost) + ' ج' : '') + (v.next_at ? ' · الجاية ' + h(dayAr(v.next_at)) : '') + '</small></div>';
        }).join('') : '<p class="hint">مفيش جلسات مسجلة.</p>') +
        '<h3 class="sec">الدفعات (' + pays.length + ')</h3>' +
        (pays.length ? pays.map(function (p) {
          return '<div class="pay-row"><span>' + h(dayAr(p.paid_at)) + ' · ' + h(p.kind === 'down' ? 'مقدمة' : p.kind === 'extra' ? 'إضافي' : 'شهري') + '</span>' +
            '<small>' + money(p.amount) + ' ج</small></div>';
        }).join('') : '<p class="hint">مفيش دفعات.</p>'),
        { footer: can('manage')
          ? '<button class="btn btn-ghost btn-block" data-action="ortho.edit" data-id="' + h(id) + '">تعديل الحالة</button>' +
            '<button class="btn btn-ghost btn-block" data-action="ortho.status" data-id="' + h(id) + '" data-st="finished">علّم إنها خلصت</button>' +
            '<button class="btn btn-ghost btn-block" data-action="ortho.status" data-id="' + h(id) + '" data-st="cancelled">إلغاء الحالة</button>'
          : '' });
    });
  };

  /* ------------------------------ تعديل الحالة وحالتها ------------------------------ */
  App.actions['ortho.edit'] = function (el) {
    if (!can('manage')) return App.toast('مش مسموح', 'bad');
    var id = el.getAttribute('data-id');
    load().then(function (d) {
      var c = d.cases.filter(function (x) { return x.id === id; })[0];
      if (!c) return App.toast('الحالة مش موجودة', 'bad');
      App.openSheet('تعديل حالة تقويم · ' + patientName(c.patient_id),
        '<label class="field"><span>الحالة</span><select id="oe-status">' +
          ['active', 'paused', 'finished', 'cancelled'].map(function (k) {
            return '<option value="' + k + '"' + (c.status === k ? ' selected' : '') + '>' + h(STATUS[k]) + '</option>';
          }).join('') + '</select></label>' +
        '<label class="field"><span>نوع الحالة</span><input id="oe-type" value="' + h(c.case_type || '') + '"></label>' +
        '<label class="field"><span>الجهاز</span><input id="oe-appliance" value="' + h(c.appliance_type || '') + '"></label>' +
        '<label class="field"><span>التكلفة الإجمالية (ج)</span><input id="oe-total" type="number" inputmode="decimal" min="0" step="1" value="' + (c.total_cost || 0) + '"></label>' +
        '<label class="field"><span>متوقع تنتهي</span><input id="oe-end" type="date" value="' + h(String(c.expected_end || '').slice(0, 10)) + '"></label>' +
        '<label class="field"><span>ملاحظات</span><input id="oe-notes" value="' + h(c.notes || '') + '"></label>',
        { footer: '<button class="btn btn-primary btn-block" data-action="ortho.editSave" data-id="' + h(id) + '">حفظ التعديل</button>' });
    });
  };
  App.actions['ortho.editSave'] = function (el) {
    if (!can('manage')) return App.toast('مش مسموح', 'bad');
    var id = el.getAttribute('data-id');
    var patch = {
      status: (document.getElementById('oe-status') || {}).value || 'active',
      case_type: String((document.getElementById('oe-type') || {}).value || '').trim() || null,
      appliance_type: String((document.getElementById('oe-appliance') || {}).value || '').trim() || null,
      total_cost: num((document.getElementById('oe-total') || {}).value),
      expected_end: (document.getElementById('oe-end') || {}).value || null,
      notes: String((document.getElementById('oe-notes') || {}).value || '').trim() || null
    };
    if (el) el.disabled = true;
    rest('ortho_cases?id=eq.' + encodeURIComponent(id), { method: 'PATCH', body: patch, prefer: 'return=representation' })
      .then(function () { App.closeSheet(); App.toast('الحالة اتعدّلت'); ST.at = 0; paint(); })
      .catch(function (e) { if (el) el.disabled = false; App.toast(errText(e, 'مش قادر أعدّل الحالة'), 'bad'); });
  };
  App.actions['ortho.status'] = function (el) {
    if (!can('manage')) return App.toast('مش مسموح', 'bad');
    var id = el.getAttribute('data-id'), st = el.getAttribute('data-st');
    rest('ortho_cases?id=eq.' + encodeURIComponent(id), { method: 'PATCH', body: { status: st }, prefer: 'return=representation' })
      .then(function () { App.closeSheet(); App.toast('الحالة اتحدّثت'); ST.at = 0; paint(); })
      .catch(function (e) { App.toast(errText(e, 'مش قادر أعدّل الحالة'), 'bad'); });
  };

  /* ------------------------------ تقرير التقويم ------------------------------ */
  App.actions['ortho.report'] = function () {
    if (!can('view')) return App.toast('مش مسموح', 'bad');
    load(true).then(function (d) {
      var monthKey = E.todayKey().slice(0, 7);
      var total = 0, paid = 0, monthIn = 0, byStatus = {}, rows = [];
      d.cases.forEach(function (c) {
        var p = sum(d.pays[c.id]);
        var t = Number(c.total_cost) || 0;
        total += t; paid += p;
        byStatus[c.status] = (byStatus[c.status] || 0) + 1;
        rows.push({ name: patientName(c.patient_id), total: t, paid: p, left: Math.max(0, t - p), status: c.status });
      });
      Object.keys(d.pays).forEach(function (cid) {
        (d.pays[cid] || []).forEach(function (pay) {
          if (String(pay.paid_at || '').slice(0, 7) === monthKey) monthIn += Number(pay.amount) || 0;
        });
      });
      var owing = rows.filter(function (r) { return r.left > 0 && r.status !== 'cancelled'; })
        .sort(function (a, b) { return b.left - a.left; });
      App.openSheet('تقرير التقويم',
        '<h3 class="sec">الأرقام</h3>' +
        '<p class="hint">إجمالي المتفق عليه ' + money(total) + ' ج · المحصل ' + money(paid) + ' ج · المتبقي ' + money(Math.max(0, total - paid)) + ' ج</p>' +
        '<p class="hint">تحصيل الشهر ده ' + money(monthIn) + ' ج</p>' +
        '<h3 class="sec">الحالات</h3>' +
        '<p class="hint">' + ['active', 'paused', 'finished', 'cancelled'].map(function (k) {
          return h(STATUS[k]) + ': ' + (byStatus[k] || 0);
        }).join(' · ') + '</p>' +
        '<h3 class="sec">مستحق على المرضى (' + owing.length + ')</h3>' +
        (owing.length ? owing.slice(0, 20).map(function (r) {
          return '<div class="pay-row"><span>' + h(r.name) + '</span><small>باقي ' + money(r.left) + ' من ' + money(r.total) + '</small></div>';
        }).join('') : '<p class="hint">مفيش متأخرات.</p>'));
    }).catch(function (e) { App.toast(errText(e, 'مش قادر أعمل التقرير'), 'bad'); });
  };

  global.ClinicOrtho = { load: load };
})(window);
