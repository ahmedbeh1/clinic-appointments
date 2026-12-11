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

  function seedDefaults() {
    if (!App.store || !App.state || !App.state.settings) return Promise.resolve(false);
    var st = App.state.settings || {};
    var patch = {};
    Object.keys(DEFAULTS).forEach(function (k) {
      var cur = st[k] == null ? '' : String(st[k]).trim();
      if (k === 'clinicName') {
        if (LEGACY_NAMES.indexOf(cur) !== -1) patch[k] = DEFAULTS[k];
      } else if (k === 'clinicPhone') {
        var plain = cur.replace(/[\u2066-\u2069\s]/g, '');
        if (LEGACY_PHONES.indexOf(cur) !== -1 || LEGACY_PHONES.indexOf(plain) !== -1 || !plain) {
          patch[k] = DEFAULTS[k];
        }
      } else if (!cur) {
        patch[k] = DEFAULTS[k];
      }
    });
    if (!Object.keys(patch).length) return Promise.resolve(false);
    return App.store.saveSettings(patch).then(function () {
      Object.keys(patch).forEach(function (k) { App.state.settings[k] = patch[k]; });
      return true;
    });
  }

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
    for (var i = 1; i <= 5; i++) out += (i <= n ? '★' : '☆');
    return out;
  }

  /* ------------------------------ نص الطلب ------------------------------ */
  function requestText(rating, patientName, appt) {
    var s = App.state.settings || {};
    var clinic = s.clinicName || 'العيادة';
    var phoneRaw = s.clinicPhone || '';
    var phone = phoneRaw ? '\u2066' + phoneRaw + '\u2069' : '';
    var url = googleUrl();
    var name = patientName || 'حضرتك';
    if (rating >= minStars()) {
      if (url) {
        return [
          'أهلاً ' + name + '،',
          'شكراً لزيارتك ' + clinic + '. فرحنا إن تجربتك كانت كويسة.',
          'لو عندك دقيقة، تقييمك على جوجل بيساعد ناس تانية تلاقينا:',
          url,
          '— ' + clinic
        ].join('\n');
      }
      return [
        'أهلاً ' + name + '،',
        'شكراً لزيارتك ' + clinic + '. فرحنا إن تجربتك كانت كويسة.',
        'لو حابب تقولنا أي حاجة تانية، إحنا موجودين' + (phone ? ' على ' + phone : '') + '.',
        '— ' + clinic
      ].join('\n');
    }
    return [
      'أهلاً ' + name + '،',
      'شكراً إنك قلتلنا رأيك في زيارتك ' + clinic + '.',
      'معلش إن التجربة مكانتش أحسن حاجة — بناخد ملاحظتك بجدية، ومدير العيادة هيتواصل معاك' +
        (phone ? ' على ' + phone : '') + '.',
      '— ' + clinic
    ].join('\n');
  }

  /* ------------------------------ شاشة التقييم ------------------------------ */
  function paintStars(box, value) {
    box.setAttribute('data-value', value);
    var btns = box.querySelectorAll('.star-btn');
    for (var i = 0; i < btns.length; i++) {
      var v = +btns[i].getAttribute('data-star');
      btns[i].classList.toggle('on', v <= value);
      btns[i].setAttribute('aria-checked', v === value ? 'true' : 'false');
    }
    var lbl = box.querySelector('.star-label');
    if (lbl) {
      var names = { 1: 'سيء', 2: 'مش كويس', 3: 'مقبول', 4: 'كويس', 5: 'ممتاز' };
      lbl.textContent = value ? names[value] : 'اختار من ١ لـ ٥';
    }
  }

  App.actions['fb.open'] = function (el) {
    var id = el.getAttribute('data-id');
    App.store.getAppointment(id).then(function (appt) {
      if (!appt) return;
      return App.store.getPatient(appt.patientId).then(function (p) {
        var cur = parseInt(appt.rating, 10) || 0;
        var starBtns = [1, 2, 3, 4, 5].map(function (n) {
          return '<button type="button" class="star-btn" role="radio" aria-checked="false" ' +
            'data-action="fb.star" data-star="' + n + '" aria-label="' + n + ' من ٥">★</button>';
        }).join('');

        App.openSheet('تقييم زيارة ' + (p ? p.name : ''),
          '<div class="fb-sum">' + App.h(p ? p.name : '') + ' · ' +
            App.h(fmt(appt.date)) + ' ' + App.h(E.formatTimeAr(appt.time)) + '</div>' +
          '<div class="stars" id="fb-stars" role="radiogroup" aria-label="التقييم">' +
            starBtns + '<span class="star-label"></span></div>' +
          '<label class="field"><span>ملاحظة (اختياري)</span>' +
            '<textarea id="fb-note" rows="3" placeholder="إيه اللي عجبك أو إيه اللي محتاج يتحسن؟">' +
            App.h(appt.ratingNote || '') + '</textarea></label>' +
          '<div id="fb-next"></div>',
          { footer: '<button class="btn btn-primary btn-block" data-action="fb.save" data-id="' + appt.id + '">حفظ التقييم</button>' });

        var box = document.getElementById('fb-stars');
        paintStars(box, cur);
      });
    });
  };

  App.actions['fb.star'] = function (el) {
    var v = +el.getAttribute('data-star');
    var box = document.getElementById('fb-stars');
    if (box) paintStars(box, v);
  };

  App.actions['fb.save'] = function (el) {
    var id = el.getAttribute('data-id');
    var box = document.getElementById('fb-stars');
    var note = (document.getElementById('fb-note') || {}).value || '';
    var rating = box ? +box.getAttribute('data-value') : 0;
    if (!rating) { App.toast('اختار عدد النجوم الأول'); return; }

    App.store.getAppointment(id).then(function (appt) {
      if (!appt) return;
      appt.rating = rating;
      appt.ratingNote = note.trim();
      appt.ratingAt = E.nowISO ? E.nowISO() : new Date().toISOString();
      return App.store.saveAppointment(appt).then(function () {
        return App.store.getPatient(appt.patientId).then(function (p) {
          var text = requestText(rating, p ? p.name : '', appt);
          var good = rating >= minStars();
          var phone = p ? p.phone : '';
          var next = document.getElementById('fb-next');
          if (next) {
            next.innerHTML =
              '<div class="fb-outcome ' + (good ? 'fb-good' : 'fb-bad') + '">' +
                (good
                  ? (googleUrl()
                      ? 'تقييم كويس — الرسالة هتحتوي لينك تقييم جوجل.'
                      : 'تقييم كويس — بس لينك جوجل مش متسجل في الإعدادات، فالرسالة هتدعوه يكلم العيادة.')
                  : 'تقييم مش كويس — الرسالة بتحوّله للعيادة مش لجوجل.') +
              '</div>' +
              '<div class="fb-actions">' +
                '<a class="btn btn-wa btn-block" target="_blank" rel="noopener" id="fb-wa" ' +
                  'data-action="fb.sent" data-id="' + appt.id + '" href="' + App.h(E.waLink(phone, text)) + '">' +
                  'افتح واتساب وابعت الطلب</a>' +
                '<button class="btn btn-ghost btn-block" data-action="fb.copy">انسخ النص</button>' +
              '</div>';
            App.pending.fb = { appt: appt, patient: p, text: text };
          }
          /* الرسالة الناتجة فوق بتقول إن التقييم اتحفظ، فمش محتاجين توست فوق الشيت */
        });
      });
    });
  };

  App.actions['fb.copy'] = function () {
    var m = App.pending.fb;
    if (!m) return;
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(m.text).then(function () { App.toast('النص اتنسخ'); });
  };

  App.actions['fb.sent'] = function () {
    var m = App.pending.fb;
    if (!m) return;
    App.store.addMessage({
      patientId: m.appt.patientId,
      appointmentId: m.appt.id,
      kind: 'review',
      channel: 'whatsapp',
      text: m.text,
      by: App.state.role
    }).catch(function () {});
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
      '<span>التقييمات الكويسة هتوجّه المريض يكلم العيادة لحد ما تحط لينك جوجل مابس في الإعدادات.</span>' +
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
  function renderPatient() {
    var m = String(location.hash).match(/^#\/patient\/(.+)$/);
    if (!m) return;
    var pid = m[1];
    var old = document.getElementById('rv-patient');
    if (old) old.remove();
    App.store.listAppointments({ patientId: pid }).then(function (rows) {
      var rated = (rows || []).filter(function (a) { return a.rating; })
        .sort(function (x, y) { return String(y.date) < String(x.date) ? -1 : 1; });
      if (!rated.length) return;
      var main = document.getElementById('app');
      if (!main) return;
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
