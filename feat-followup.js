/* =========================================================================
   feat-followup.js — متابعات مستحقة بعد الزيارة (٣ شهور افتراضيًا، قابلة للتغيير)
   ========================================================================= */
(function (global) {
  'use strict';
  var E = global.Eyada, App = global.App;
  if (!E || !App) return;

  var DEFAULT_MONTHS = 3;

  /* ------------------------------ تواريخ ------------------------------ */
  function monthsSetting() {
    var s = App.state.settings || {};
    var n = parseInt(s.followupMonths, 10);
    return n > 0 && n <= 24 ? n : DEFAULT_MONTHS;
  }
  function addMonths(dateKey, months) {
    var p = String(dateKey).split('-');
    var y = +p[0], m = +p[1] - 1, d = +p[2];
    var dt = new Date(Date.UTC(y, m, d));
    var targetMonth = dt.getUTCMonth() + months;
    var res = new Date(Date.UTC(dt.getUTCFullYear(), targetMonth, 1));
    var lastDay = new Date(Date.UTC(res.getUTCFullYear(), res.getUTCMonth() + 1, 0)).getUTCDate();
    res.setUTCDate(Math.min(d, lastDay));
    return res.toISOString().slice(0, 10);
  }
  function fmt(dateKey) {
    var p = String(dateKey).split('-');
    return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : String(dateKey);
  }
  function daysBetween(a, b) {
    var A = Date.parse(a + 'T00:00:00Z'), B = Date.parse(b + 'T00:00:00Z');
    return Math.round((B - A) / 86400000);
  }

  /* ------------------------------ البيانات ------------------------------ */
  function patientById(id) {
    var list = App.state.patients || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function doctorById(id) {
    var list = App.state.doctors || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function visitTypeName(id) {
    var vt = E.visitTypeById ? E.visitTypeById((App.state.settings || {}).visitTypes, id) : null;
    return vt ? vt.name : '';
  }

  var cache = null;
  function load() {
    var months = monthsSetting();
    var today = E.todayKey();
    return Promise.all([
      App.store.listAppointments({ statuses: ['done'] }),
      App.store.listMessages ? App.store.listMessages() : Promise.resolve([])
    ]).then(function (res) {
      var appts = res[0] || [];
      var msgs = res[1] || [];
      var sentFor = {};
      msgs.forEach(function (m) {
        /* «اتفتحت» مش «اتبعتت» — المتابعة بتتحسب خلصت بس لما الرسالة تتبعت فعلاً */
        if (m && (m.kind === 'followup' || m.kind === 'follow-up') && m.appointmentId && (m.state || 'sent') === 'sent') {
          sentFor[m.appointmentId] = true;
        }
      });
      /* صف واحد لكل مريض — بأقدم متابعة مستحقة، مش صف لكل زيارة */
      var byPatient = {};
      appts.forEach(function (a) {
        var due = addMonths(a.date, months);
        var cur = byPatient[a.patientId];
        if (!cur || due < cur.due) {
          byPatient[a.patientId] = { appt: a, due: due, sent: !!sentFor[a.id] };
        }
      });
      var rows = Object.keys(byPatient).map(function (pid) {
        var r = byPatient[pid];
        return {
          appt: r.appt,
          patient: patientById(pid),
          doctor: doctorById(r.appt.doctorId),
          typeName: visitTypeName(r.appt.typeId),
          due: r.due,
          overdueDays: daysBetween(r.due, today),
          sent: r.sent
        };
      }).filter(function (r) { return r.patient; });

      var due = rows.filter(function (r) { return r.overdueDays >= 0 && !r.sent; })
        .sort(function (x, y) { return y.overdueDays - x.overdueDays; });
      var soon = rows.filter(function (r) { return r.overdueDays < 0 && !r.sent; })
        .sort(function (x, y) { return x.overdueDays - y.overdueDays; });
      cache = { months: months, due: due, soon: soon };
      return cache;
    });
  }

  /* متاحة للوحة النهاردة عشان رقم «رسائل متابعة» */
  App.followupLoad = load;

  /* ------------------------------ نص المتابعة ------------------------------ */
  var _buildMsg = E.buildMessage;
  E.buildMessage = function (kind, ctx) {
    if (kind === 'followup') {
      var st = (ctx && ctx.settings) || {};
      var clinic = st.clinicName || 'العيادة';
      var phoneRaw = st.clinicPhone || '';
      var phone = phoneRaw ? '\u2066' + phoneRaw + '\u2069' : '';
      var name = (ctx && ctx.patientName) || 'حضرتك';
      var when = ctx && ctx.date ? fmt(ctx.date) : '';
      var type = ctx && ctx.visitType ? ' (' + ctx.visitType + ')' : '';
      var lines = [
        'أهلاً ' + name + '،',
        'بقالك فترة من زيارتك في ' + clinic + (when ? ' يوم ' + when : '') + type + '.',
        'حابين نطمن عليك: لو في أي ألم أو محتاج مراجعة، كلمنا' +
          (phone ? ' على ' + phone : '') + ' ونحجزلك موعد.',
        '— ' + clinic
      ];
      return lines.join('\n');
    }
    return _buildMsg.apply(E, arguments);
  };

  /* ------------------------------ الواجهة ------------------------------ */
  function badge(r) {
    if (r.overdueDays === 0) return '<span class="fu-badge fu-now">مستحقة النهاردة</span>';
    if (r.overdueDays > 0) return '<span class="fu-badge fu-late">متأخرة ' + r.overdueDays + ' يوم</span>';
    return '<span class="fu-badge fu-soon">بعد ' + Math.abs(r.overdueDays) + ' يوم</span>';
  }

  function rowHtml(r) {
    var p = r.patient;
    var meta = [fmt(r.appt.date),
      r.typeName, r.doctor ? r.doctor.name : ''].filter(Boolean).join(' · ');
    return '' +
      '<article class="fu-row' + (r.overdueDays > 0 ? ' fu-overdue' : '') + '">' +
        '<div class="fu-main">' +
          '<div class="fu-top"><span class="fu-name">' + App.h(p.name) + '</span>' + badge(r) + '</div>' +
          '<div class="fu-meta">' + App.h(meta) + '</div>' +
          '<div class="fu-due">' + (r.overdueDays >= 0 ? 'كانت مستحقة ' : 'هتكون مستحقة ') + App.h(fmt(r.due)) + '</div>' +
        '</div>' +
        '<button class="mini mini-rem" data-action="fu.open" data-id="' + r.appt.id + '" ' +
          'aria-label="ابعت متابعة" title="ابعت متابعة">متابعة</button>' +
      '</article>';
  }

  function sectionHtml() {
    if (!cache) return '';
    var due = cache.due, soon = cache.soon;
    var head = '' +
      '<div class="fu-head">' +
        '<div class="fu-title">متابعات مستحقة' +
          (due.length ? '<span class="fu-count">' + due.length + '</span>' : '') +
        '</div>' +
        '<button class="fu-edit" data-action="fu.months">كل ' + cache.months + ' شهور</button>' +
      '</div>';

    var body;
    if (!due.length && !soon.length) {
      body = '<div class="fu-empty">مفيش متابعات مستحقة دلوقتي.<br>' +
        '<span>أي زيارة تتعلم «خلص» بتظهر هنا تلقائي بعد ' + cache.months + ' شهور.</span></div>';
    } else {
      body = due.map(rowHtml).join('') +
        (soon.length ? '<div class="fu-sub">لسه مش مستحقة</div>' + soon.map(rowHtml).join('') : '');
    }
    return '<section class="fu-section">' + head + body + '</section>';
  }

  function render() {
    var hk = String(location.hash);
    if (hk === '' || hk === '#' || hk === '#/') hk = '#/today'; /* الفتح على الدومين = النهاردة */
    if (hk.indexOf('#/today') !== 0) {
      var old = document.getElementById('fu-section-wrap');
      if (old) old.remove();
      return;
    }
    load().then(function () {
      var main = document.getElementById('app');
      if (!main) return;
      var wrap = document.getElementById('fu-section-wrap');
      if (!wrap) {
        wrap = document.createElement('div');
        wrap.id = 'fu-section-wrap';
        main.appendChild(wrap);
      }
      wrap.innerHTML = sectionHtml();
    }).catch(function () {});
  }

  /* ------------------------------ شاشة المتابعة ------------------------------ */
  App.actions['fu.open'] = function (el) {
    var id = el.getAttribute('data-id');
    App.store.getAppointment(id).then(function (appt) {
      if (!appt) return;
      return App.store.getPatient(appt.patientId).then(function (p) {
        var s = App.state.settings || {};
        var doc = doctorById(appt.doctorId);
        var base = {
          settings: s,
          patientName: p ? p.name : '',
          doctorName: doc ? doc.name : '',
          date: appt.date,
          time: appt.time,
          visitType: visitTypeName(appt.typeId)
        };
        var phone = p ? p.phone : '';
        /* نص المتابعة من الصف المحفوظ على السيرفر */
        E.patientMsg(appt.id, p ? p.id : '', 'followup').then(function (text) {
          if (!text) { App.toast('مفيش نص محفوظ للمتابعة — اكتبه في القوالب الأول', 'bad'); return; }
          App.openSheet('متابعة ' + (p ? p.name : ''),
            '<div class="rem-sum">' +
              '<div class="rem-who">' + App.h(p ? p.name : '') + '</div>' +
              '<div class="rem-when">زيارة ' + App.h(fmt(appt.date)) + (doc ? ' · ' + App.h(doc.name) : '') + '</div>' +
              '<div class="rem-phone">' + App.h(phone || 'مفيش رقم مسجل') + '</div>' +
            '</div>' +
            '<label class="field"><span>نص رسالة المتابعة</span>' +
              '<textarea id="fu-text" rows="6">' + App.h(text) + '</textarea></label>' +
            '<p class="hint">واتساب هيتفتح على رقم المريض بالرسالة دي، وبنحدّد المتابعة كمتعملة في سجله.</p>',
            { footer:
              '<a class="btn btn-wa btn-block" target="_blank" rel="noopener" id="fu-wa" data-action="fu.sent" ' +
                'href="' + App.h(E.waLink(phone, text)) + '">افتح واتساب وابعت</a>' +
              '<button class="btn btn-ghost btn-block" data-action="fu.copy">انسخ النص</button>'
            });

          var ta = document.getElementById('fu-text');
          var link = document.getElementById('fu-wa');
          if (ta && link) ta.addEventListener('input', function () { link.setAttribute('href', E.waLink(phone, ta.value)); });
          App.pending.fu = { appt: appt, patient: p, text: text };
        });
      });
    });
  };

  App.actions['fu.copy'] = function () {
    var ta = document.getElementById('fu-text');
    if (!ta) return;
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ta.value).then(function () { App.toast('النص اتنسخ'); });
    else { ta.select(); document.execCommand('copy'); App.toast('النص اتنسخ'); }
  };

  App.actions['fu.sent'] = function () {
    var m = App.pending.fu;
    if (!m) return;
    var ta = document.getElementById('fu-text');
    App.logOpened({
      patientId: m.patient ? m.patient.id : m.appt.patientId,
      appointmentId: m.appt.id,
      kind: 'followup',
      text: ta ? ta.value : m.text
    }).then(function (row) {
      App.askSent(row);
      render();
    }).catch(function () {});
  };

  /* ------------------------------ مدة المتابعة ------------------------------ */
  App.actions['fu.months'] = function () {
    var cur = monthsSetting();
    App.openSheet('مدة المتابعة',
      '<label class="field"><span>المتابعة بعد كام شهر من الزيارة؟</span>' +
        '<input type="number" id="fu-months" min="1" max="24" step="1" value="' + cur + '"></label>' +
      '<p class="hint">ده بيطبّق على كل الزيارات دلوقتي. نقدر نخليه لكل نوع زيارة لوحده بعدين.</p>',
      { footer: '<button class="btn btn-primary btn-block" data-action="fu.months.save">حفظ</button>' });
  };

  App.actions['fu.months.save'] = function () {
    var el = document.getElementById('fu-months');
    var n = parseInt(el && el.value, 10);
    if (!(n >= 1 && n <= 24)) { App.toast('اكتب رقم من ١ لـ ٢٤'); return; }
    App.store.saveSettings({ followupMonths: n }).then(function () {
      App.state.settings.followupMonths = n;
      App.actions['sheet.close']();
      App.toast('المتابعة بقت بعد ' + n + ' شهور');
      render();
    });
  };

  /* ------------------------------ التشغيل ------------------------------ */
  function hook() {
    var prev = App.afterRender;
    App.afterRender = function () {
      if (prev) { try { prev.apply(App, arguments); } catch (e) {} }
      render();
    };
    window.addEventListener('hashchange', function () { setTimeout(render, 120); });
    setTimeout(render, 1500);
    setTimeout(render, 3000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hook);
  else hook();
})(typeof window !== 'undefined' ? window : globalThis);
