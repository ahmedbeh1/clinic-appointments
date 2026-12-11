/* =========================================================================
   feat-msg.js — تذكير المريض قبل الموعد: زر واحد على كارت الموعد،
   رسالة عربية جاهزة، وتفتح واتساب من رقم العيادة برسالة مكتوبة.
   ========================================================================= */
(function (global) {
  'use strict';
  var E = global.Eyada, App = global.App;
  if (!E || !App) return;

  /* ------------------------- قالب التذكير ------------------------- */
  var _build = E.buildMessage;
  function money(n) { return n == null ? '' : String(n); }

  E.buildMessage = function (kind, ctx) {
    if (kind === 'reminder' || kind === 'confirm') {
      var s = (ctx && ctx.settings) || {};
      var clinic = s.clinicName || 'العيادة';
      var phoneRaw = s.clinicPhone || '';
      // عزل الرقم عشان ميتقلبش في العرض العربي
      var phone = phoneRaw ? '\u2066' + phoneRaw + '\u2069' : '';
      var addr = s.clinicAddress || '';
      var name = (ctx && ctx.patientName) || 'حضرتك';
      var when = [ctx && ctx.date ? E.relativeDayLabel(ctx.date) : '',
        ctx && ctx.time ? E.formatTimeAr(ctx.time) : ''].filter(Boolean).join(' الساعة ');
      var doc = ctx && ctx.doctorName ? ' مع ' + ctx.doctorName : '';
      var type = ctx && ctx.visitType ? ' (' + ctx.visitType + ')' : '';
      var lines;
      if (kind === 'confirm') {
        lines = [
          'أهلاً ' + name + '،',
          'تم تأكيد موعدك في ' + clinic + ' ' + when + doc + type + '.',
          'لو الميعاد مش مناسب، كلمنا' + (phone ? ' على ' + phone : '') + ' ونغيّره لك.',
          '— ' + clinic
        ];
      } else {
        lines = [
          'أهلاً ' + name + '،',
          'بنفكّرك بموعدك في ' + clinic + ' ' + when + doc + type + '.',
          'من فضلك تعالى قبل الموعد بـ ١٠ دقايق.',
          'لو الميعاد مش مناسب، كلمنا' + (phone ? ' على ' + phone : '') + ' ونظبطه معاك.',
          (addr ? 'العنوان: ' + addr : ''),
          '— ' + clinic
        ].filter(Boolean);
      }
      return lines.join('\n');
    }
    return _build.apply(E, arguments);
  };

  /* ------------------------- شاشة التذكير ------------------------- */
  function doctorById(id) {
    var list = (App.state && App.state.doctors) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  App.actions['reminder.open'] = function (el) {
    var id = el.getAttribute('data-id');
    App.store.getAppointment(id).then(function (appt) {
      if (!appt) return;
      return App.store.getPatient(appt.patientId).then(function (p) {
        var s = App.state.settings || {};
        var doc = doctorById(appt.doctorId);
        var vt = E.visitTypeById ? E.visitTypeById(s.visitTypes, appt.typeId) : null;
        var base = {
          settings: s,
          patientName: p ? p.name : '',
          doctorName: doc ? doc.name : '',
          date: appt.date,
          time: appt.time,
          visitType: vt ? vt.name : ''
        };
        var text = E.buildMessage('reminder', base);
        App.pending.reminder = { appt: appt, patient: p, base: base, text: text };

        var when = [E.relativeDayLabel(appt.date), E.formatTimeAr(appt.time)].filter(Boolean).join(' · ');
        var summary =
          '<div class="rem-sum">' +
            '<div class="rem-who">' + App.h(p ? p.name : 'مريض') + '</div>' +
            '<div class="rem-when">' + App.h(when) + (doc ? ' · ' + App.h(doc.name) : '') + '</div>' +
            '<div class="rem-phone">' + App.h(p && p.phone ? p.phone : 'مفيش رقم مسجل') + '</div>' +
          '</div>';

        App.openSheet('تذكير المريض',
          summary +
          '<label class="field"><span>نص الرسالة (تقدر تعدله قبل الإرسال)</span>' +
            '<textarea id="rem-text" rows="7">' + App.h(text) + '</textarea></label>' +
          '<p class="hint rem-hint">واتساب هيتفتح على رقم المريض برسالة جاهزة، وإنت بس تدوس إرسال من رقم العيادة. بنسجّل إنك بعتّ التذكير في سجل المريض.</p>',
          { footer:
            '<a class="btn btn-wa btn-block" target="_blank" rel="noopener" id="rem-wa"' +
              ' href="' + App.h(E.waLink(p ? p.phone : '', text)) + '" data-action="rem.sent">افتح واتساب وابعت التذكير</a>' +
            '<button class="btn btn-ghost btn-block" data-action="rem.copy">انسخ النص</button>'
          });

        var ta = document.getElementById('rem-text');
        var link = document.getElementById('rem-wa');
        if (ta && link) {
          ta.addEventListener('input', function () {
            App.pending.reminder.text = ta.value;
            link.setAttribute('href', E.waLink(p ? p.phone : '', ta.value));
          });
        }
      });
    });
  };

  App.actions['rem.copy'] = function () {
    var m = App.pending.reminder;
    if (!m) return;
    var text = (document.getElementById('rem-text') || {}).value || m.text;
    var done = function () { App.toast('النص اتنسخ'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () {});
    } else {
      var ta = document.getElementById('rem-text');
      if (ta) { ta.select(); document.execCommand('copy'); done(); }
    }
  };

  App.actions['rem.sent'] = function () {
    var m = App.pending.reminder;
    if (!m) return;
    var text = (document.getElementById('rem-text') || {}).value || m.text;
    App.store.addMessage({
      patientId: m.patient ? m.patient.id : m.appt.patientId,
      appointmentId: m.appt.id,
      kind: 'reminder',
      channel: 'whatsapp',
      text: text,
      by: App.state.role
    }).then(function () {
      App.toast('اتسجل إنك بعتّ التذكير');
    });
  };

  /* ------------------------- زر التذكير على الكارت ------------------------- */
  function injectButtons() {
    var cards = document.querySelectorAll('.appt');
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      if (card.querySelector('[data-action="reminder.open"]')) continue;
      var wa = card.querySelector('.appt-actions [data-action="msg.open"]');
      if (!wa) continue;
      var id = wa.getAttribute('data-id');
      if (!id) continue;
      var b = document.createElement('button');
      b.className = 'mini mini-rem';
      b.setAttribute('data-action', 'reminder.open');
      b.setAttribute('data-id', id);
      b.setAttribute('type', 'button');
      b.setAttribute('aria-label', 'تذكير المريض قبل الموعد');
      b.setAttribute('title', 'تذكير المريض قبل الموعد');
      wa.parentNode.insertBefore(b, wa);
    }
  }

  function hook() {
    var prev = App.afterRender;
    App.afterRender = function () {
      if (prev) { try { prev.apply(App, arguments); } catch (e) {} }
      injectButtons();
    };
    injectButtons();
    setTimeout(injectButtons, 800);
    setTimeout(injectButtons, 2000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hook);
  else hook();
})(typeof window !== 'undefined' ? window : globalThis);
