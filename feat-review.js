/* =========================================================================
   feat-review.js — تقييم الزيارة + قمع التقييمات (جوجل مابس / العيادة)
   ========================================================================= */
(function (global) {
  'use strict';
  var E = global.Eyada, App = global.App;
  if (!E || !App) return;

  var DEFAULT_MIN = 4;


  /* ------------------------------ بيانات العيادة الافتراضية ------------------------------ */
  var DEFAULTS = {
    googleReviewUrl: 'https://search.google.com/local/writereview?placeid=ChIJDRJNChFBWBQRu_DNpCIfnO0',
    clinicName: 'عيادة د.صلاح كمال الجمال للأسنان',
    clinicAddress: 'القومية العربية، وراق العرب، قسم الوراق، محافظة الجيزة',
    clinicPhone: '01551865391'
  };
  var LEGACY_NAMES = ['ستارز دنتال', 'عيادة تجريبية', ''];
  var LEGACY_PHONES = ['010 0000 0000', '01000000000', '010 0000 0001', ''];

  /* مفيش كتابة تلقائية في صف الإعدادات: أي خانة فاضية بتفضل فاضية لحد ما حد يحطها بنفسه */
  function seedDefaults() { return Promise.resolve(false); }

  /* ------------------------------ إعدادات ------------------------------ */
  function minStars() {
    var n = parseInt((App.state.settings || {}).reviewMinStars, 10);
    return n >= 1 && n <= 5 ? n : DEFAULT_MIN;
  }
  function googleUrl() {
    return String((App.state.settings || {}).googleReviewUrl || '').trim();
  }
  function patientById(id) {
    var list = App.state.patients || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function fmt(dateKey) {
    var p = String(dateKey).split('-');
    return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : String(dateKey);
  }
  function stars(n) {
    var out = '';
    for (var i = 1; i <= 5; i++) out += (i <= n ? '\u2605' : '\u2606');
    return out;
  }

  /* ------------------------------ نص الطلب ------------------------------
     المريض هو اللي بيقيّم من اللينك على موبايله — مفيش نجوم على شاشة العيادة. */
  function rateUrl(token) {
    var base = location.origin + location.pathname.replace(/[^/]*$/, '');
    return base + 'rate.html?t=' + encodeURIComponent(token);
  }

  function requestText(patientName, link) {
    var s = App.state.settings || {};
    var clinic = App.state.settingsOk ? String(s.clinicName || '').trim() : '';
    var name = patientName || 'حضرتك';
    return [
      'أهلاً ' + name + '،',
      'شكراً لزيارتك ' + clinic + '.',
      'قيّم زيارتك في دقيقة من اللينك ده:',
      link,
      '— ' + clinic
    ].join('\n');
  }

  App.actions['fb.open'] = function (el) {
    if (!App.state.settingsOk) { App.toast('مش قادر أقرأ إعدادات العيادة — مش هبعت رسالة', 'bad'); return; }
    var id = el.getAttribute('data-id');
    App.store.getAppointment(id).then(function (appt) {
      if (!appt) return;
      return App.store.getPatient(appt.patientId).then(function (p) {
        var rated = parseInt(appt.rating, 10) || 0;
        var head = '<div class="fb-sum">' + App.h(p ? p.name : '') + ' · ' +
          App.h(fmt(appt.date)) + ' ' + App.h(E.formatTimeAr(appt.time)) + '</div>';
        if (rated) {
          App.openSheet('تقييم زيارة ' + (p ? p.name : ''),
            head +
            '<div class="fb-readonly"><span class="fb-stars-ro">' + stars(rated) + '</span>' +
            (appt.ratingNote ? '<p class="fb-note-ro">' + App.h(appt.ratingNote) + '</p>' : '') +
            '<p class="hint">التقييم ده جه من المريض من لينك الزيارة — مش من العيادة.</p></div>');
          return;
        }
        if (!(global.SUPA && SUPA.rest)) { App.toast('لينك التقييم محتاج السيرفر', 'bad'); return; }
        App.openSheet('طلب تقييم من المريض', head + '<p class="hint">بنجهّز اللينك…</p>');
        SUPA.rest('rpc/rating_link', { method: 'POST', body: { p_appointment_id: appt.id } }).then(function (token) {
          var link = rateUrl(token);
          /* نص طلب التقييم من الصف المحفوظ على السيرفر */
          E.patientMsg(appt.id, p ? p.id : '', 'review').then(function (body) {
            if (!body) { App.toast('مفيش نص محفوظ لطلب التقييم — اكتبه في القوالب الأول', 'bad'); return; }
            var text = body;
            App.pending.fb = { appt: appt, patient: p, text: text, link: link };
            var phone = p ? p.phone : '';
            App.openSheet('طلب تقييم من المريض',
              head +
              '<p class="hint">النص اللي تحت هو اللي المريض بيستلمه على واتساب: بيوديه على تقييم جوجل ماب مباشرة، ' +
                'زي أي مريض تاني — من غير فلترة ومن غير تسجيل دخول. زر «انسخ اللينك» بينسخ صفحة التقييم الداخلية ' +
                'لو حبيت تجمع رأي المريض لنفسك الأول.</p>' +
              '<div class="fb-preview">' + App.h(text) + '</div>' +
              '<div class="fb-actions">' +
                '<a class="btn btn-wa btn-block" target="_blank" rel="noopener" id="fb-wa" ' +
                  'data-action="fb.sent" data-id="' + appt.id + '" href="' + App.h(E.waLink(phone, text)) + '">' +
                  'افتح واتساب وابعت اللينك</a>' +
                '<button class="btn btn-ghost btn-block" data-action="fb.copy">انسخ اللينك</button>' +
              '</div>');
          });
        }).catch(function () {
          App.closeSheet();
          App.toast('مش عارف أعمل لينك التقييم', 'bad');
        });
      });
    });
  };

  App.actions['fb.copy'] = function () {
    var m = App.pending.fb;
    if (!m) return;
    var txt = m.link || m.text;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(function () { App.toast('اللينك اتنسخ'); });
    }
  };

  App.actions['fb.sent'] = function () {
    var m = App.pending.fb;
    if (!m) return;
    App.logOpened({
      patientId: m.appt.patientId,
      appointmentId: m.appt.id,
      kind: 'review',
      text: m.text
    }).then(function (row) { App.askSent(row); }).catch(function () {});
  };

  /* ------------------------------ قسم التقييمات ------------------------------ */
  var cache = null;
  function loadRatings() {
    return App.store.listAppointments({}).then(function (all) {
      var rated = (all || []).filter(function (a) { return a.rating; });
      var sum = 0;
      rated.forEach(function (a) { sum += (+a.rating || 0); });
      rated.sort(function (x, y) {
        if ((+x.rating) !== (+y.rating)) return (+x.rating) - (+y.rating);
        return String(y.date) < String(x.date) ? -1 : 1;
      });
      cache = {
        count: rated.length,
        avg: rated.length ? (sum / rated.length) : 0,
        rows: rated
      };
      return cache;
    });
  }

  function ratingsHtml() {
    if (!cache) return '';
    var c = cache;
    var head = '<div class="fu-head"><div class="fu-title">التقييمات' +
      (c.count ? '<span class="fu-count">' + c.count + '</span>' : '') + '</div></div>';
    if (!c.count) {
      return '<section class="fu-section"><div class="fu-head">' +
        '<div class="fu-title">التقييمات</div></div>' +
        '<div class="fu-empty">مفيش تقييمات لسه.<br><span>كل زيارة تتعلم «خلص» تقدر تقيّمها من الكارت بتاعها.</span></div></section>';
    }
    var avg = c.avg.toFixed(1);
    var rows = c.rows.slice(0, 6).map(function (a) {
      var p = patientById(a.patientId);
      return '<article class="rv-row' + ((+a.rating <= 2) ? ' rv-bad' : '') + '">' +
        '<div class="rv-main">' +
          '<div class="rv-top"><span class="rv-name">' + App.h(p ? p.name : 'مريض') + '</span>' +
            (a.needsAttention ? '<span class="rv-flag">محتاج متابعة</span>' : '') +
            '<span class="rv-stars">' + stars(+a.rating) + '</span></div>' +
          '<div class="rv-meta">' + App.h(fmt(a.date)) + '</div>' +
          (a.ratingNote ? '<div class="rv-note">' + App.h(a.ratingNote) + '</div>' : '') +
        '</div></article>';
    }).join('');
    return '<section class="fu-section"><div class="fu-head">' +
      '<div class="fu-title">التقييمات<span class="fu-count">' + c.count + '</span></div>' +
      '<div class="rv-avg"><span class="rv-avg-num">' + avg + '</span><span class="rv-avg-stars">' + stars(Math.round(c.avg)) + '</span></div>' +
      '</div>' + rows + '</section>';
  }

  /* ------------------------------ زر التقييم على الكارت ------------------------------ */
  function injectButtons() {
    var cards = document.querySelectorAll('.appt');
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      if (card.querySelector('[data-action="fb.open"]')) continue;
      if (!card.classList.contains('st-done')) continue;
      var row = card.querySelector('.appt-actions');
      var det = row && row.querySelector('[data-action="appt.open"]');
      if (!row || !det) continue;
      var id = det.getAttribute('data-id');
      var b = document.createElement('button');
      b.className = 'mini mini-fb';
      b.setAttribute('data-action', 'fb.open');
      b.setAttribute('data-id', id);
      b.setAttribute('type', 'button');
      b.setAttribute('aria-label', 'تقييم الزيارة');
      b.setAttribute('title', 'تقييم الزيارة');
      document.createElement('span');
      row.insertBefore(b, det);
    }
  }

  /* ------------------------------ تنبيه الإعدادات ------------------------------ */
  function settingsNotice() {
    if (String(location.hash).indexOf('#/settings') !== 0) return;
    var main = document.getElementById('app');
    if (!main || document.getElementById('rv-notice')) return;
    if (googleUrl()) return;
    var box = document.createElement('div');
    box.id = 'rv-notice';
    box.className = 'rv-notice';
    box.innerHTML = '<strong>لينك تقييم جوجل مش متسجل.</strong>' +
      '<span>لينك التقييم بيتبعت لكل مريض. من غير اللينك، الرسالة بتدعوه يكلم العيادة بدل ما يقيّم على جوجل.</span>' +
      '<button class="rv-notice-btn" data-action="rv.open.settings">ضيف اللينك</button>';
    main.insertBefore(box, main.firstChild);
  }

  App.actions['rv.open.settings'] = function () {
    var cur = googleUrl();
    var curMin = minStars();
    App.openSheet('إعدادات التقييم',
      '<label class="field"><span>لينك تقييم جوجل مابس</span>' +
        '<input type="url" id="rv-url" dir="ltr" placeholder="https://g.page/r/..." value="' + App.h(cur) + '"></label>' +
      '<label class="field"><span>أقل عدد نجوم ياخد لينك جوجل</span>' +
        '<input type="number" id="rv-min" min="1" max="5" step="1" value="' + curMin + '"></label>' +
      '<p class="hint">اللي بيقيّم أقل من كده بنوجهه للعيادة، عشان نسمع منه الأول.</p>',
      { footer: '<button class="btn btn-primary btn-block" data-action="rv.save.settings">حفظ</button>' });
  };

  App.actions['rv.save.settings'] = function () {
    var url = ((document.getElementById('rv-url') || {}).value || '').trim();
    var min = parseInt((document.getElementById('rv-min') || {}).value, 10);
    if (!(min >= 1 && min <= 5)) { App.toast('أقل عدد نجوم من ١ لـ ٥'); return; }
    App.store.saveSettings({ googleReviewUrl: url, reviewMinStars: min }).then(function () {
      App.state.settings.googleReviewUrl = url;
      App.state.settings.reviewMinStars = min;
      App.actions['sheet.close']();
      App.toast('إعدادات التقييم اتحفظت');
      var n = document.getElementById('rv-notice');
      if (n && url) n.remove();
    });
  };

  /* ------------------------------ ملف المريض ------------------------------ */
  var patientSeq = 0;
  function renderPatient() {
    var m = String(location.hash).match(/^#\/patient\/(.+)$/);
    if (!m) return;
    var pid = m[1];
    var my = ++patientSeq;
    var olds = document.querySelectorAll('.rv-patient, #rv-patient');
    for (var k = 0; k < olds.length; k++) olds[k].remove();
    App.store.listAppointments({ patientId: pid }).then(function (rows) {
      if (my !== patientSeq) return; /* رندر أحدث بدأ — منضيفش نسخة زيادة */
      var rated = (rows || []).filter(function (a) { return a.rating; })
        .sort(function (x, y) { return String(y.date) < String(x.date) ? -1 : 1; });
      if (!rated.length) return;
      var main = document.getElementById('app');
      if (!main) return;
      var dups = document.querySelectorAll('.rv-patient, #rv-patient');
      for (var q = 0; q < dups.length; q++) dups[q].remove();
      var box = document.createElement('section');
      box.id = 'rv-patient';
      box.className = 'fu-section rv-patient';
      box.innerHTML = '<div class="fu-head"><div class="fu-title">تقييمات الزيارات</div></div>' +
        rated.slice(0, 5).map(function (a) {
          return '<article class="rv-row' + ((+a.rating <= 2) ? ' rv-bad' : '') + '">' +
            '<div class="rv-main"><div class="rv-top">' +
              '<span class="rv-stars">' + stars(+a.rating) + '</span>' +
              '<span class="rv-meta">' + App.h(fmt(a.date)) + '</span></div>' +
              (a.ratingNote ? '<div class="rv-note">' + App.h(a.ratingNote) + '</div>' : '') +
            '</div></article>';
        }).join('');
      main.appendChild(box);
    }).catch(function () {});
  }

  /* ------------------------------ الرسم ------------------------------ */
  function render() {
    var hash = String(location.hash);
    if (hash === '' || hash === '#' || hash === '#/') hash = '#/today'; /* الفتح على الدومين = النهاردة */
    var wrap = document.getElementById('rv-wrap');
    if (hash.indexOf('#/today') !== 0) {
      if (wrap) wrap.remove();
      if (hash.indexOf('#/settings') !== 0) {
        var n = document.getElementById('rv-notice');
        if (n) n.remove();
      }
      return;
    }
    loadRatings().then(function () {
      var main = document.getElementById('app');
      if (!main) return;
      wrap = document.getElementById('rv-wrap');
      if (!wrap) {
        wrap = document.createElement('div');
        wrap.id = 'rv-wrap';
        var fu = document.getElementById('fu-section-wrap');
        if (fu && fu.parentNode) fu.parentNode.insertBefore(wrap, fu.nextSibling);
        else main.appendChild(wrap);
      }
      wrap.innerHTML = ratingsHtml();
      injectButtons();
    }).catch(function () {});
  }

  function hook() {
    try {
      seedDefaults().then(function (changed) { if (changed && App.render) App.render(); }).catch(function () {});
    } catch (e) {}
    var prev = App.afterRender;
    var seeding = false;
    App.afterRender = function () {
      if (prev) { try { prev.apply(App, arguments); } catch (e) {} }
      if (!seeding) {
        seeding = true;
        seedDefaults().then(function (changed) {
          seeding = false;
          if (changed) { render(); renderPatient(); settingsNotice(); }
        }).catch(function () { seeding = false; });
      }
      render();
      settingsNotice();
      renderPatient();
    };
    window.addEventListener('hashchange', function () {
      setTimeout(function () { render(); settingsNotice(); renderPatient(); }, 150);
    });
    setTimeout(render, 1800);
    setTimeout(function () { render(); settingsNotice(); renderPatient(); }, 3200);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hook);
  else hook();
})(typeof window !== 'undefined' ? window : globalThis);
