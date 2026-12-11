/* =========================================================================
   wa-fix.js — روابط واتساب تشتغل من جوه التطبيق المثبّت (TWA) على أندرويد
   الفكرة: لينك <a> حقيقي بدوسة المستخدم، وبيفتح واتساب بنية intent،
   ولو واتساب مش متسطّب بيرجع لـ wa.me.
   ========================================================================= */
(function (global) {
  'use strict';
  var E = global.Eyada, App = global.App;
  if (!E) return;

  function isAndroid() {
    return /Android/i.test(navigator.userAgent || '');
  }

  /* رقم دولي: أرقام بس، بكود الدولة، من غير + ولا صفر زيادة */
  function digits(phone) {
    var raw = String(phone == null ? '' : phone);
    var n = null;
    try { n = E.normalizePhone ? E.normalizePhone(raw) : null; } catch (e) { n = null; }
    var s = (n && n.ok && n.e164) ? n.e164 : raw;
    s = s.replace(/[\u2066-\u2069\u200e\u200f\s\-()]/g, '').replace(/[^\d+]/g, '');
    if (s.indexOf('+') === 0) s = s.slice(1);
    if (s.indexOf('00') === 0) s = s.slice(2);
    // مصري محلي: 01xxxxxxxxx -> 201xxxxxxxxx
    if (/^01\d{9}$/.test(s)) s = '20' + s.slice(1);
    return s;
  }

  function waMe(num, text) {
    return 'https://wa.me/' + num + (text ? '?text=' + encodeURIComponent(text) : '');
  }

  function intentUrl(num, text) {
    var q = 'phone=' + num + (text ? '&text=' + encodeURIComponent(text) : '');
    return 'intent://send?' + q +
      '#Intent;scheme=whatsapp;package=com.whatsapp' +
      ';S.browser_fallback_url=' + encodeURIComponent(waMe(num, text)) +
      ';end';
  }

  function hrefFor(phone, text) {
    var num = digits(phone);
    if (!num) return '#';
    return isAndroid() ? intentUrl(num, text) : waMe(num, text);
  }

  /* كل لينك بيتبني من الكود بيمر من هنا */
  var _waLink = E.waLink;
  E.waLink = function (phone, text) {
    try { return hrefFor(phone, text); } catch (e) { return _waLink ? _waLink(phone, text) : '#'; }
  };
  E.waHref = hrefFor;
  E.waNumber = digits;

  var SEND_ACTIONS = ['msg.sent', 'rem.sent', 'fu.sent', 'fb.sent'];

  /* أي لينك واتساب قديم اترسم قبل كده: نظبطه ونشيل target=_blank */
  function fixAnchors() {
    var as = document.querySelectorAll('a[href]');
    for (var i = 0; i < as.length; i++) {
      var a = as[i];
      var h = a.getAttribute('href') || '';
      if (h.indexOf('https://wa.me/') !== 0 && h.indexOf('intent://') !== 0) continue;
      if (a.getAttribute('target')) a.removeAttribute('target');
      a.setAttribute('rel', 'noopener');

      /* المستمع العام بيـpreventDefault لأفعال الرسايل، وده بيمنع اللينك يفتح.
         بنشيل data-action من اللينك وبننفّذ التسجيل من غير منع الفتح. */
      var act = a.getAttribute('data-action');
      if (act && SEND_ACTIONS.indexOf(act) >= 0) {
        a.removeAttribute('data-action');
        if (!a._waBound) {
          a._waBound = true;
          a.addEventListener('click', function () {
            var fn = App && App.actions ? App.actions[act] : null;
            if (fn) { try { fn(a); } catch (e) {} }
          });
        }
      }
      if (isAndroid() && h.indexOf('https://wa.me/') === 0) {
        var m = h.match(/wa\.me\/(\d+)(?:\?text=(.*))?$/);
        if (m) {
          var txt = m[2] ? decodeURIComponent(m[2]) : '';
          a.setAttribute('href', intentUrl(m[1], txt));
        }
      }
    }
  }

  function hook() {
    fixAnchors();
    try {
      new MutationObserver(function () { fixAnchors(); })
        .observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
    if (App && App.afterRender) {
      var prev = App.afterRender;
      App.afterRender = function () {
        if (prev) { try { prev.apply(App, arguments); } catch (e) {} }
        fixAnchors();
      };
    }
    setInterval(fixAnchors, 1500);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hook);
  else hook();
})(typeof window !== 'undefined' ? window : globalThis);
