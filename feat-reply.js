/* =========================================================================
   feat-reply.js — متابعة رد المريض على الرسالة (يدوي دلوقتي، وجاهز للـwebhook)
   الحالة بتتخزن على سطر الرسالة نفسه: replyAt (ISO) + replySource
   ========================================================================= */
(function (global) {
  'use strict';
  var E = global.Eyada, App = global.App;
  if (!E || !App) return;

  /* كل أنواع الرسايل اللي بتتبعت للمريض — بتتقري من القايمة المركزية عشان أي نوع جديد يدخل لوحده */
  var SENT_KINDS = (E.MESSAGE_KINDS || []).map(function (k) { return k.id; }).concat(['review']);
  var state = { byAppt: {}, msgs: [], loaded: false, filter: 'all' };

  function fmtTime(iso) {
    try {
      var d = new Date(iso);
      var hh = d.getHours(), mm = d.getMinutes();
      var ap = hh < 12 ? 'ص' : 'م';
      var h12 = hh % 12; if (h12 === 0) h12 = 12;
      return h12 + ':' + ('0' + mm).slice(-2) + ' ' + ap;
    } catch (e) { return ''; }
  }

  function load() {
    return App.store.listMessages().then(function (rows) {
      state.msgs = rows || [];
      var byAppt = {};
      state.msgs.forEach(function (m) {
        if (!m.appointmentId) return;
        if (SENT_KINDS.indexOf(m.kind) < 0) return;
        /* رسالة اتفتحت بس ما اتبعتتش مش بتستاهل زرار «رد» */
        if ((m.state || 'sent') !== 'sent') return;
        var cur = byAppt[m.appointmentId];
        if (!cur || String(m.sentAt) > String(cur.sentAt)) byAppt[m.appointmentId] = m;
      });
      state.byAppt = byAppt;
      state.loaded = true;
      return state;
    });
  }

  /* ------------------------------ الكارت ------------------------------ */
  function decorateCards() {
    if (!state.loaded) return;
    var cards = document.querySelectorAll('.appt');
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      var det = card.querySelector('.appt-actions [data-action="appt.open"]');
      if (!det) continue;
      var id = det.getAttribute('data-id');
      var msg = state.byAppt[id];
      var old = card.querySelector('.reply-chip');
      if (!msg) { if (old) old.remove(); continue; }
      if (old) old.remove();

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'reply-chip' + (msg.replyAt ? ' reply-on' : '');
      btn.setAttribute('data-action', 'reply.toggle');
      btn.setAttribute('data-id', id);
      btn.setAttribute('data-msg', msg.id);
      btn.innerHTML = msg.replyAt
        ? 'رد ✓ <span class="reply-time">' + fmtTime(msg.replyAt) + '</span>'
        : 'ردّ؟';
      btn.setAttribute('aria-label', msg.replyAt ? 'المريض رد — دوس للإلغاء' : 'علّم إن المريض رد');

      /* مكان الشيب: جوه بيانات الموعد تحت التليفون — مش في صف الأزرار */
      var main = card.querySelector('.appt-main');
      if (main) main.appendChild(btn);
      else card.appendChild(btn);

      card.setAttribute('data-replied', msg.replyAt ? '1' : '0');
    }
  }

  /* ------------------------------ الفلتر ------------------------------ */
  function counts() {
    var cards = document.querySelectorAll('.appt');
    var replied = 0, sent = 0;
    for (var i = 0; i < cards.length; i++) {
      if (cards[i].getAttribute('data-replied') === '1') replied++;
      var det = cards[i].querySelector('.appt-actions [data-action="appt.open"]');
      if (det && state.byAppt[det.getAttribute('data-id')]) sent++;
    }
    return { replied: replied, sent: sent, all: cards.length, pending: sent - replied };
  }

  function paintFilter() {
    var cards = document.querySelectorAll('.appt');
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      var det = card.querySelector('.appt-actions [data-action="appt.open"]');
      var has = det && state.byAppt[det.getAttribute('data-id')];
      var replied = card.getAttribute('data-replied') === '1';
      var show = true;
      if (state.filter === 'replied') show = replied;
      else if (state.filter === 'pending') show = !!has && !replied;
      card.style.display = show ? '' : 'none';
    }
    var bar = document.getElementById('reply-filter');
    if (bar) {
      var c = counts();
      bar.innerHTML =
        chip('all', 'الكل', c.all) +
        chip('replied', 'ردّوا', c.replied) +
        chip('pending', 'مستني رد', c.pending);
    }
  }

  function chip(key, label, n) {
    return '<button type="button" class="rf-chip' + (state.filter === key ? ' rf-on' : '') +
      '" data-action="reply.filter" data-filter="' + key + '">' + label +
      (n ? ' <span class="rf-n">' + n + '</span>' : '') + '</button>';
  }

  function ensureBar() {
    var first = document.querySelector('.appt');
    if (!first) return;
    var bar = document.getElementById('reply-filter');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'reply-filter';
      bar.className = 'reply-filter';
      first.parentNode.insertBefore(bar, first);
    }
    paintFilter();
  }

  App.actions['reply.filter'] = function (el) {
    state.filter = el.getAttribute('data-filter') || 'all';
    paintFilter();
  };

  /* ------------------------------ التبديل ------------------------------ */
  App.actions['reply.toggle'] = function (el) {
    var msgId = el.getAttribute('data-msg');
    var apptId = el.getAttribute('data-id');
    var msg = state.byAppt[apptId];
    if (!msg) return;
    var on = !msg.replyAt;
    var row = Object.assign({}, msg);
    row.replyAt = on ? (E.nowISO ? E.nowISO() : new Date().toISOString()) : '';
    row.replySource = on ? 'manual' : '';
    App.store.addMessage(row).then(function () {
      return load();
    }).then(function () {
      decorateCards();
      paintFilter();
      App.toast(on ? 'اتسجل رد المريض' : 'اتشال رد المريض');
    }).catch(function () {});
  };

  /* ------------------------------ ملف المريض ------------------------------ */
  function renderPatient() {
    var m = String(location.hash).match(/^#\/patient\/(.+)$/);
    var old = document.getElementById('reply-patient');
    if (old) old.remove();
    if (!m) return;
    var pid = m[1];
    App.store.listMessages({ patientId: pid }).then(function (rows) {
      var replied = (rows || []).filter(function (x) { return x.replyAt; });
      if (!replied.length) return;
      var main = document.getElementById('app');
      if (!main) return;
      var box = document.createElement('section');
      box.id = 'reply-patient';
      box.className = 'fu-section';
      box.innerHTML = '<div class="fu-head"><div class="fu-title">ردود المريض' +
        '<span class="fu-count">' + replied.length + '</span></div></div>' +
        replied.map(function (x) {
          var label = (E.MESSAGE_KINDS.filter(function (k) { return k.id === x.kind; })[0] || {}).label || x.kind;
          return '<article class="fu-row"><div class="fu-main">' +
            '<div class="fu-top"><span class="fu-name">' + App.h(label) + '</span>' +
            '<span class="reply-chip reply-on">رد ✓</span></div>' +
            '<div class="fu-meta">ردّ ' + App.h(String(x.replyAt).slice(0, 10)) + ' الساعة ' + App.h(fmtTime(x.replyAt)) + '</div>' +
            '</div></article>';
        }).join('');
      main.appendChild(box);
    }).catch(function () {});
  }

  /* ------------------------------ التشغيل ------------------------------ */
  function refresh() {
    var hk = String(location.hash);
    if (hk === '' || hk === '#' || hk === '#/') hk = '#/today'; /* الفتح على الدومين = النهاردة */
    if (hk.indexOf('#/today') === 0) {
      load().then(function () { decorateCards(); ensureBar(); }).catch(function () {});
    } else {
      var bar = document.getElementById('reply-filter');
      if (bar) bar.remove();
    }
    renderPatient();
  }

  function hook() {
    var prev = App.afterRender;
    App.afterRender = function () {
      if (prev) { try { prev.apply(App, arguments); } catch (e) {} }
      refresh();
    };
    window.addEventListener('hashchange', function () { setTimeout(refresh, 200); });
    setTimeout(refresh, 2000);
    setTimeout(refresh, 3500);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hook);
  else hook();
})(typeof window !== 'undefined' ? window : globalThis);
