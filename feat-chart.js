/* =========================================================================
   feat-chart.js — خريطة الأسنان: سجل لكل سن على الزيارة + خريطة في ملف المريض
   -------------------------------------------------------------------------
   الصلاحيات على السيرفر (RLS): السجل للدكتور والمدير بس — الاستقبال مش شايف
   ولا سطر، ومحاولة قراءة أو كتابة مباشرة بترجع فاضي أو مرفوضة.

   الجدول tooth_records مبني عشان يكبر: صف لكل سن في كل زيارة، وفيه رقم السن
   (FDI: 11-48) والحالة والإجراء والسعر والملاحظة وصورة. أي تفاصيل أعمق بعد
   كده (سطوح السن، الحالة قبل وبعد، خطة علاج) بتتضاف كأعمدة أو جدول تابع من
   غير ما يتغير الشكل الأساسي.
   ========================================================================= */
(function (global) {
  'use strict';
  var E = global.Eyada, App = global.App;
  if (!E || !App) return;
  var h = App.h;
  var BUCKET = 'clinic-media';

  var UPPER = [18,17,16,15,14,13,12,11,21,22,23,24,25,26,27,28];
  var LOWER = [48,47,46,45,44,43,42,41,31,32,33,34,35,36,37,38];
  var CONDITIONS = ['سليم','تسوس','حشو','عصب','خلع','تلبيسة','زرع','تقويم','كسر','تنظيف'];

  function injectCss() {
    if (document.getElementById('chart-css')) return;
    var st = document.createElement('style');
    st.id = 'chart-css';
    st.textContent = [
      ".mouth { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 10px; }",
      ".mouth-row { display: grid; grid-template-columns: repeat(16, 1fr); gap: 3px; margin: 4px 0; }",
      ".tooth { border: 1px solid var(--line); border-radius: 6px; background: #fbfcfd; font-size: .58rem; padding: 4px 0; text-align: center; line-height: 1.1; color: var(--ink-soft); }",
      ".tooth.has { background: var(--warn-soft); border-color: var(--warn); color: var(--ink); font-weight: 700; }",
      ".tooth.sel { outline: 2px solid var(--brand, #6d28d9); }",
      ".mouth-mid { height: 6px; background: var(--line); border-radius: 4px; margin: 2px 0; opacity: .35; }",
      ".tooth-list { margin-top: 8px; }",
      ".tooth-item { border-bottom: 1px solid var(--line); padding: 7px 0; font-size: .86rem; }",
      ".tooth-item b { font-variant-numeric: tabular-nums; }",
      ".tooth-item small { color: var(--ink-soft); display: block; }",
      ".tooth-form { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 10px; }",
      ".tooth-form input, .tooth-form select { border: 1px solid var(--line); border-radius: 10px; padding: 9px; font: inherit; width: 100%; }",
      ".tooth-form .wide { grid-column: 1 / -1; }"
    ].join("\n");
    document.head.appendChild(st);
  }

  function sup() { return global.SUPA; }
  function rest(path, opts) { return sup().rest(path, opts || {}); }
  function canClinical() { return E.roleCan(App.state.role, 'clinicalNotes'); }
  function who() { return (global.SUPA && SUPA.email && SUPA.email()) || App.state.role || ''; }
  function uid(p) { return p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c];
    });
  }
  function money(n) { return (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-US'); }

  function listTeeth(q) {
    q = q || {};
    var qs = ['select=*'];
    if (q.patientId) qs.push('patient_id=eq.' + encodeURIComponent(q.patientId));
    if (q.appointmentId) qs.push('appointment_id=eq.' + encodeURIComponent(q.appointmentId));
    qs.push('order=created_at.desc');
    return rest('tooth_records?' + qs.join('&'));
  }

  function addTooth(row) {
    return rest('tooth_records?on_conflict=id', {
      method: 'POST', body: [row], prefer: 'resolution=merge-duplicates,return=representation'
    }).then(function (rows) { return rows && rows[0]; });
  }

  function delTooth(id) {
    return rest('tooth_records?id=eq.' + encodeURIComponent(id), { method: 'DELETE' });
  }

  function errText(e, fallback) {
    var m = (e && e.message) || '';
    if (/row-level|permission|not allowed|42501/.test(m)) return 'الأسنان للدكتور والمدير بس';
    return fallback;
  }

  /* ---------------------------- خريطة الأسنان ---------------------------- */
  function mouthHtml(records) {
    var byTooth = {};
    (records || []).forEach(function (r) {
      var t = Number(r.tooth_number);
      if (!byTooth[t]) byTooth[t] = r;
    });
    function row(list) {
      return '<div class="mouth-row">' + list.map(function (t) {
        var r = byTooth[t];
        return '<button class="tooth' + (r ? ' has' : '') + '" data-action="chart.tooth" data-tooth="' + t + '" title="' + esc(r ? (r.condition || '') : '') + '">' + t + '</button>';
      }).join('') + '</div>';
    }
    return '<div class="mouth">' + row(UPPER) + '<div class="mouth-mid"></div>' + row(LOWER) +
      '<div id="tooth-detail" class="tooth-list"><p class="hint">دوس على سن تشوف تاريخه.</p></div></div>';
  }

  function paintMouth(patientId) {
    var box = document.getElementById('pt-chart');
    if (!box) return;
    try { box.setAttribute('data-patient', patientId || ''); } catch (e) {}
    listTeeth({ patientId: patientId }).then(function (rows) {
      box.innerHTML = mouthHtml(rows);
      box.setAttribute('data-rows', JSON.stringify(rows.map(function (r) {
        return { t: r.tooth_number, c: r.condition, p: r.procedure, pr: r.price, n: r.note, d: r.created_at };
      })));
    }).catch(function (e) {
      box.innerHTML = '<p class="hint">' + esc(errText(e, 'مش عارف أقرا الأسنان')) + '</p>';
    });
  }

  /* شيت السن: ملاحظة/تشخيص/سعر للسن المختار — بيحفظ صف جديد أو بيعدّل الأخير */
  App.actions['chart.note'] = function (el) {
    if (!canClinical()) { App.toast('الأسنان للدكتور والمدير بس', 'bad'); return; }
    var t = el.getAttribute('data-tooth');
    var pid = el.getAttribute('data-patient') || App.state.currentPatientId || '';
    var last = {};
    try { last = JSON.parse(el.getAttribute('data-last') || '{}'); } catch (e) { last = {}; }
    var conds = [''].concat(CONDITIONS);
    if (last.c && conds.indexOf(last.c) < 0) conds.push(last.c);
    App.openSheet('السن ' + t,
      '<div class="tooth-form">' +
        '<select id="tn-cond">' + conds.map(function (c) {
          return '<option value="' + esc(c) + '"' + ((last.c || '') === c ? ' selected' : '') + '>' + (c || 'الحالة') + '</option>';
        }).join('') + '</select>' +
        '<input id="tn-proc" placeholder="الإجراء" value="' + esc(last.p || '') + '">' +
        '<input id="tn-price" type="number" inputmode="decimal" placeholder="السعر" value="' + (Number(last.pr) || '') + '">' +
        '<input id="tn-note" class="wide" placeholder="ملاحظة" value="' + esc(last.n || '') + '">' +
      '</div>',
      { footer: '<button class="btn btn-primary btn-block" data-action="chart.note-save" data-tooth="' + esc(t) +
                '" data-patient="' + esc(pid) + '" data-id="' + esc(last.id || '') + '">حفظ</button>' });
  };

  App.actions['chart.note-save'] = function (el) {
    if (!canClinical()) { App.toast('الأسنان للدكتور والمدير بس', 'bad'); return; }
    var t = Number(el.getAttribute('data-tooth') || 0);
    var pid = el.getAttribute('data-patient') || '';
    var id = el.getAttribute('data-id') || '';
    var row = {
      id: id || uid('tr'),
      patient_id: pid,
      appointment_id: (App.pending && App.pending.chartAppt) || null,
      tooth_number: t,
      condition: (document.getElementById('tn-cond') || {}).value || '',
      procedure: (document.getElementById('tn-proc') || {}).value || '',
      price: parseFloat((document.getElementById('tn-price') || {}).value || '0') || 0,
      note: (document.getElementById('tn-note') || {}).value || '',
      photo_path: '',
      created_by: who()
    };
    addTooth(row).then(function () {
      App.toast('السن اتسجل', 'ok');
      App.actions['sheet.close']();
      if (pid) paintMouth(pid);
    }).catch(function (e) { App.toast(errText(e, 'مش عارف أسجل السن'), 'bad'); });
  };

  App.actions['chart.tooth'] = function (el) {
    var t = el.getAttribute('data-tooth');
    var box = document.getElementById('pt-chart');
    var detail = document.getElementById('tooth-detail');
    if (!box || !detail) return;
    var all = [];
    try { all = JSON.parse(box.getAttribute('data-rows') || '[]'); } catch (e) { all = []; }
    var rows = all.filter(function (r) { return Number(r.t) === Number(t); });
    for (var i = 0; i < box.querySelectorAll('.tooth').length; i++) box.querySelectorAll('.tooth')[i].classList.remove('sel');
    el.classList.add('sel');
    var pid = box.getAttribute('data-patient') || App.state.currentPatientId || '';
    var lastRec = rows.length ? rows[rows.length - 1] : {};
    var editBtn = '<button class="btn btn-primary btn-block" data-action="chart.note" data-tooth="' + esc(t) +
      '" data-patient="' + esc(pid) + '" data-last="' + esc(JSON.stringify({ id: lastRec.id || '', c: lastRec.c || '', p: lastRec.p || '', pr: lastRec.pr || 0, n: lastRec.n || '' })) + '">' +
      (rows.length ? 'إضافة/تعديل ملاحظة السن ده' : 'أضف تسجيل للسن ده') + '</button>';
    if (!rows.length) { detail.innerHTML = '<p class="hint">السن ' + t + ': مفيش تسجيل.</p>' + editBtn; return; }
    detail.innerHTML = rows.map(function (r) {
      return '<div class="tooth-item"><b>السن ' + r.t + '</b> — ' + esc(r.c || '') +
        (r.p ? ' · ' + esc(r.p) : '') + (Number(r.pr) ? ' · ' + money(r.pr) + ' ج' : '') +
        (r.n ? '<small>' + esc(r.n) + '</small>' : '') +
        '<small>' + esc(String(r.d || '').slice(0, 10)) + '</small></div>';
    }).join('') + editBtn;
  };

  /* ---------------------------- سجل الزيارة ---------------------------- */
  function teethBlockHtml(appt) {
    return '<div class="chart-block" id="visit-teeth" data-appt="' + esc(appt.id) + '">' +
      '<p class="hint">بنجهّز الأسنان…</p></div>';
  }

  function paintVisitTeeth(appt) {
    var box = document.getElementById('visit-teeth');
    if (!box) return;
    listTeeth({ appointmentId: appt.id }).then(function (rows) {
      var list = rows.length ? rows.map(function (r) {
        return '<div class="tooth-item"><b>السن ' + r.tooth_number + '</b> — ' + esc(r.condition || '') +
          (r.procedure ? ' · ' + esc(r.procedure) : '') +
          (Number(r.price) ? ' · ' + money(r.price) + ' ج' : '') +
          (r.note ? '<small>' + esc(r.note) + '</small>' : '') +
          '<button class="mini" data-action="chart.note" data-tooth="' + esc(r.tooth_number) + '" data-patient="' + esc(appt.patientId) + '" data-last="' + esc(JSON.stringify({ id: r.id, c: r.condition || '', p: r.procedure || '', pr: r.price || 0, n: r.note || '' })) + '">تعديل/ملاحظة</button>' +
          '<button class="mini btn-danger-text" data-action="chart.del" data-id="' + r.id + '" data-appt="' + esc(appt.id) + '">حذف</button>' +
          '</div>';
      }).join('') : '<p class="hint">مفيش أسنان مسجلة على الزيارة دي.</p>';

      var opts = '';
      for (var t = 11; t <= 48; t++) {
        if (!UPPER.concat(LOWER).length) continue;
        if (UPPER.indexOf(t) < 0 && LOWER.indexOf(t) < 0) continue;
        opts += '<option value="' + t + '">' + t + '</option>';
      }
      var conds = CONDITIONS.map(function (c) { return '<option>' + c + '</option>'; }).join('');

      box.innerHTML = '<h2 class="sec">الأسنان</h2>' + list +
        '<div class="tooth-form">' +
          '<select id="td-tooth">' + opts + '</select>' +
          '<select id="td-cond">' + conds + '</select>' +
          '<input id="td-proc" placeholder="الإجراء (حشو كومبوزيت…)" />' +
          '<input id="td-price" type="number" inputmode="numeric" placeholder="السعر" />' +
          '<input id="td-note" class="wide" placeholder="ملاحظة" />' +
          '<input id="td-photo" class="wide" type="file" accept="image/*" />' +
          '<button class="btn btn-primary wide" data-action="chart.add" data-appt="' + esc(appt.id) + '" data-patient="' + esc(appt.patientId) + '">أضف السن</button>' +
        '</div>';
    }).catch(function (e) {
      box.innerHTML = '<p class="hint">' + esc(errText(e, 'مش عارف أقرا الأسنان')) + '</p>';
    });
  }

  App.actions['chart.add'] = function (el) {
    if (!canClinical()) { App.toast('الأسنان للدكتور والمدير بس', 'bad'); return; }
    var apptId = el.getAttribute('data-appt');
    var patientId = el.getAttribute('data-patient');
    var tooth = Number((document.getElementById('td-tooth') || {}).value || 0);
    var cond = (document.getElementById('td-cond') || {}).value || '';
    var proc = (document.getElementById('td-proc') || {}).value || '';
    var price = parseFloat((document.getElementById('td-price') || {}).value || '0') || 0;
    var note = (document.getElementById('td-note') || {}).value || '';
    var file = ((document.getElementById('td-photo') || {}).files || [])[0];
    if (!tooth) { App.toast('اختار السن', 'bad'); return; }
    var id = uid('tr');
    var row = {
      id: id, appointment_id: apptId, patient_id: patientId, tooth_number: tooth,
      condition: cond, procedure: proc, price: price, note: note, photo_path: '', created_by: who()
    };
    var upload = Promise.resolve('');
    if (file && sup() && sup().uploadObject) {
      var path = 'teeth/' + patientId + '/' + id + '.jpg';
      upload = sup().uploadObject(BUCKET, path, file, file.type || 'image/jpeg')
        .then(function () { return path; })
        .catch(function () { return ''; });
    }
    upload.then(function (path) {
      row.photo_path = path || '';
      return addTooth(row);
    }).then(function () {
      App.toast('السن اتسجل', 'ok');
      paintVisitTeeth({ id: apptId, patientId: patientId });
      paintMouth(patientId);
    }).catch(function (e) { App.toast(errText(e, 'مش عارف أسجل السن'), 'bad'); });
  };

  App.actions['chart.del'] = function (el) {
    if (!canClinical()) { App.toast('الأسنان للدكتور والمدير بس', 'bad'); return; }
    var id = el.getAttribute('data-id');
    var apptId = el.getAttribute('data-appt');
    delTooth(id).then(function () {
      App.toast('اتحذف', 'ok');
      if (apptId) paintVisitTeeth({ id: apptId, patientId: (App.state.currentPatientId || '') });
    }).catch(function (e) { App.toast(errText(e, 'مش عارف أحذف'), 'bad'); });
  };

  /* ---------------------------- الحَقن في الشاشات ---------------------------- */
  var origPaintPatient = global.paintPatient;
  if (typeof origPaintPatient === 'function') {
    global.paintPatient = function (id) {
      var out = origPaintPatient.apply(this, arguments);
      var tries = 0;
      var timer = setInterval(function () {
        tries++;
        /* الدور ممكن يكون لسه مش معروف أول لحظة — بنستنى بدل ما نلغي الخريطة خالص */
        if (!canClinical()) { if (tries > 40) clearInterval(timer); return; }
        var page = document.getElementById('patient-page');
        if (page && !document.getElementById('pt-chart') && page.innerText.indexOf('لحظة') < 0) {
          clearInterval(timer);
          var sec = document.createElement('div');
          sec.innerHTML = '<h2 class="sec">خريطة الأسنان</h2><div id="pt-chart"><p class="hint">بيتحمّل…</p></div>';
          var timeline = document.getElementById('pt-timeline');
          if (timeline && timeline.parentNode === page) page.insertBefore(sec, timeline);
          else page.appendChild(sec);
          paintMouth(id);
          return;
        }
        if (tries > 25) clearInterval(timer);
      }, 150);
      return out;
    };
  }

  var origOpen = App.actions['appt.open'];
  if (typeof origOpen === 'function') {
    App.actions['appt.open'] = function (el) {
      var out = origOpen.apply(this, arguments);
      var id = el && el.getAttribute ? el.getAttribute('data-id') : null;
      if (!canClinical() || !id) return out;
      var tries = 0;
      var timer = setInterval(function () {
        tries++;
        var body = document.querySelector('.sheet-body');
        if (body && !document.getElementById('visit-teeth')) {
          clearInterval(timer);
          rest('appointments?id=eq.' + encodeURIComponent(id) + '&select=*').then(function (rows) {
            var a = (rows && rows[0]) ? { id: rows[0].id, patientId: rows[0].patient_id, date: rows[0].date, time: rows[0].time } : null;
            if (!a) return;
            var div = document.createElement('div');
            div.innerHTML = teethBlockHtml(a);
            /* الأسنان فوق «تغيير الحالة» مش آخر الورقة */
            var anchor = [].slice.call(body.querySelectorAll('h3.sec')).filter(function (h) {
              return (h.textContent || '').indexOf('تأجيل') >= 0;
            })[0];
            if (anchor) body.insertBefore(div, anchor); else body.appendChild(div);
            App.pending.chartAppt = id;
            paintVisitTeeth(a);
          }).catch(function () {});
          return;
        }
        if (tries > 25) clearInterval(timer);
      }, 150);
      return out;
    };
  }

  injectCss();
})(window);
