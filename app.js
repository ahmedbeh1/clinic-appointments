/* =========================================================================
   app.js — قلب التطبيق: الحالة، الراوتر، شاشة اليوم، وشاشة الحجز
   ========================================================================= */

(function (global) {
  'use strict';
  var E = global.Eyada;

  var App = {
    store: null,
    state: {
      role: 'reception',
      settings: {},
      doctors: [],
      patients: [],
      date: E.todayKey(),
      query: '',
      busy: false
    },
    views: {},
    actions: {},
    pending: {}
  };

  /* ------------------------------ أدوات ------------------------------ */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function h(s) { return E.escapeHtml(s); }

  function toast(msg, kind) {
    var box = $('#toast');
    if (!box) return;
    box.textContent = msg;
    box.className = 'toast show ' + (kind || '');
    clearTimeout(box._t);
    box._t = setTimeout(function () { box.className = 'toast'; }, 2600);
  }

  function openSheet(title, bodyHtml, opts) {
    var sheet = $('#sheet');
    sheet.innerHTML = '' +
      '<div class="sheet-backdrop" data-action="sheet.close"></div>' +
      '<div class="sheet-panel" role="dialog" aria-label="' + h(title) + '">' +
      '<div class="sheet-head"><h2>' + h(title) + '</h2>' +
      '<button class="icon-btn" data-action="sheet.close" aria-label="قفل">✕</button></div>' +
      '<div class="sheet-body">' + bodyHtml + '</div>' +
      (opts && opts.footer ? '<div class="sheet-foot">' + opts.footer + '</div>' : '') +
      '</div>';
    sheet.classList.remove('hidden');
    document.body.classList.add('no-scroll');
  }

  function closeSheet() {
    var sheet = $('#sheet');
    sheet.classList.add('hidden');
    sheet.innerHTML = '';
    document.body.classList.remove('no-scroll');
  }

  /* ------------------------------ تحميل البيانات ------------------------------ */
  /* كل طلب بيتعلّم باسمه — عشان لو الفتح فشل نعرف هو رفض إيه بالظبط */
  function tagFail(pr, name) {
    return pr.catch(function (e) { if (e && !e.endpoint) e.endpoint = name; throw e; });
  }
  function loadAll() {
    var s = App.state;
    return Promise.all([
      tagFail(App.store.getSettings(), 'settings'),
      tagFail(App.store.listDoctors(), 'doctors'),
      tagFail(App.store.listPatients(), 'patients')
    ]).catch(function (e) {
      /* بنحفظ آخر رفض عشان الشاشات تقدر تقول الطلب اللي اترفض وحالته */
      App.state.lastError = { endpoint: (e && e.endpoint) || '', status: (e && e.status) || 0, message: (e && e.message) || '' };
      throw e;
    }).then(function (res) {
      s.settings = res[0] || {};
      s.settingsOk = !!(res[0] && res[0].__ok);
      s.settingsError = !s.settingsOk;
      s.doctors = res[1] || [];
      s.patients = res[2] || [];
      s.dataReady = true; /* البيانات وصلت — قبل كده الشاشة بتقول بنجهّز مش مريض محذوف */
      try { if (global.OF && OF.snapshot) OF.snapshot(s); } catch (e) {}
      /* الدور جاي من الحساب اللي داخل بيه، مش من صف الإعدادات المشترك */
      var sessionRole = '';
      try { sessionRole = localStorage.getItem('eyada_role') || ''; } catch (e) {}
      s.role = sessionRole || s.settings.role || 'reception';
    });
  }

  function markInstall() {
    try { localStorage.setItem('eyada_install_seen', '1'); } catch (e) {}
  }

  function seedAll() {
    /* ممنوع أي زرع تجريبي على السيرفر، وممنوع يلمس صف إعدادات حقيقي */
    if (App.store && App.store.mode === 'supa') return Promise.resolve(false);
    return App.store.getSettings().then(function (settings) {
      if (settings && (settings.seeded || settings.__ok)) { markInstall(); return Promise.resolve(false); }
      var seen = false;
      try { seen = localStorage.getItem('eyada_install_seen') === '1'; } catch (e) {}
      if (seen) {
        /* المتصفح ده كان فيه بيانات قبل كده — مش بنزرع داتا تجريبية بصمت */
        return App.store.listPatients().then(function (ps) {
          if (!ps || !ps.length) App.storeWiped = true;
          return false;
        });
      }
      var docA = { id: 'doc_demo_a', name: 'د. تجريبي أ', title: 'أسنان عام', color: '#0e7490', active: true };
      var docB = { id: 'doc_demo_b', name: 'د. تجريبي ب', title: 'تقويم', color: '#7c3aed', active: true };
      var today = E.todayKey();
      var tomorrow = E.addDaysKey(today, 1);
      var patients = [
        { id: 'pat_demo_1', name: 'مريض تجريبي ١', phone: '010 0000 0001', phoneKey: '+201000000001',
          medicalAlert: 'حساسية من البنسلين', notes: 'بيخاف من الإبرة', createdAt: E.nowISO() },
        { id: 'pat_demo_2', name: 'مريض تجريبي ٢', phone: '010 0000 0002', phoneKey: '+201000000002',
          medicalAlert: '', notes: '', createdAt: E.nowISO() },
        { id: 'pat_demo_3', name: 'مريض تجريبي ٣ (ابن الأول)', phone: '010 0000 0001', phoneKey: '+201000000001',
          medicalAlert: '', notes: 'طفل ٧ سنين', createdAt: E.nowISO() },
        { id: 'pat_demo_4', name: 'مريض تجريبي ٤', phone: '010 0000 0004', phoneKey: '+201000000004',
          medicalAlert: 'سكر', notes: '', createdAt: E.nowISO() }
      ];
      var appts = [
        { id: 'apt_demo_1', patientId: 'pat_demo_1', doctorId: 'doc_demo_a', date: today, time: '17:00',
          typeId: 'vt_filling', durationMin: 45, price: 400, status: 'confirmed', note: 'حشو ضرس يمين',
          createdAt: E.nowISO(), statusLog: [{ status: 'booked', at: E.nowISO(), reason: '' }, { status: 'confirmed', at: E.nowISO(), reason: '' }] },
        { id: 'apt_demo_2', patientId: 'pat_demo_2', doctorId: 'doc_demo_a', date: today, time: '18:00',
          typeId: 'vt_new', durationMin: 30, price: 200, status: 'booked', note: '',
          createdAt: E.nowISO(), statusLog: [{ status: 'booked', at: E.nowISO(), reason: '' }] },
        { id: 'apt_demo_3', patientId: 'pat_demo_4', doctorId: 'doc_demo_b', date: today, time: '19:00',
          typeId: 'vt_ortho', durationMin: 30, price: 600, status: 'arrived', note: 'شد تقويم',
          createdAt: E.nowISO(), statusLog: [{ status: 'booked', at: E.nowISO(), reason: '' }, { status: 'arrived', at: E.nowISO(), reason: '' }] },
        { id: 'apt_demo_4', patientId: 'pat_demo_3', doctorId: 'doc_demo_a', date: tomorrow, time: '17:30',
          typeId: 'vt_clean', durationMin: 40, price: 500, status: 'booked', note: '',
          createdAt: E.nowISO(), statusLog: [{ status: 'booked', at: E.nowISO(), reason: '' }] }
      ];
      var jobs = [];
      jobs.push(App.store.saveDoctor(docA));
      jobs.push(App.store.saveDoctor(docB));
      patients.forEach(function (p) { jobs.push(App.store.savePatient(p)); });
      appts.forEach(function (a) { jobs.push(App.store.saveAppointment(a)); });
      jobs.push(App.store.addMessage({
        patientId: 'pat_demo_1', appointmentId: 'apt_demo_1', kind: 'confirm',
        channel: 'whatsapp', text: 'رسالة تأكيد تجريبية', sentAt: E.nowISO(), by: 'reception'
      }));
      jobs.push(App.store.saveSettings({
        clinicName: 'عيادة تجريبية', clinicPhone: '010 0000 0000', role: 'reception',
        workStart: '16:00', workEnd: '22:00', slotStep: 30, seeded: true,
        visitTypes: E.DEFAULT_VISIT_TYPES
      }));
      return Promise.all(jobs).then(function () { markInstall(); return true; });
    });
  }

  /* الزرع: على السيرفر مفيش زرع تلقائي خالص — السيرفر الفاضي بيعرض بانر
     والاستقبال هو اللي يختار يبدأ ببيانات تجريبية. محليًا بنحترم أثر التركيب. */
  function seedIfEmpty() {
    if (App.store && App.store.mode === 'supa') {
      return App.store.listPatients().then(function (ps) {
        markInstall();
        if (!ps || !ps.length) App.storeWiped = true;
        return false;
      });
    }
    return seedAll();
  }

  /* ------------------------------ الراوتر ------------------------------ */
  function parseHash() {
    var raw = (location.hash || '#/today').replace(/^#\/?/, '');
    var parts = raw.split('/');
    return { name: parts[0] || 'today', params: parts.slice(1) };
  }

  function go(hash) {
    /* نفس الصفحة: لازم نعيد الرسم *و* نحمّل بياناتها، وإلا الشاشة تفضل على السكيليتون */
    if (location.hash === '#' + hash) { render(); if (App.afterRender) App.afterRender(); }
    else location.hash = hash;
  }

  function render() {
    var route = parseHash();
    var view = App.views[route.name] || App.views.today;
    var root = $('#app');
    root.innerHTML = view(App.state, route.params || []);
    root.classList.remove('fade-in');
    void root.offsetWidth;
    root.classList.add('fade-in');
    $$('.tabbar a').forEach(function (a) {
      a.classList.toggle('active', a.getAttribute('href') === '#/' + route.name);
    });
    /* التحديث التلقائي بيمنع الرجوع لأول الصفحة */
    if (!App._keepScroll) window.scrollTo(0, 0);
  }

  App.go = go;
  App.render = render;
  App.toast = toast;
  App.openSheet = openSheet;
  App.closeSheet = closeSheet;
  App.h = h;

  /* رابط واتساب فقط: مفيش إرسال أو تسجيل في سجل الرسائل. */
  App.patientWhatsApp = function (patient, appointment) {
    var raw = E.toLatinDigits(patient.phone || '').replace(/[\u200e\u200f\u2066-\u2069\s().-]/g, '');
    if (!/^(?:0|(?:\+|00)?20)1[0125]\d{8}$/.test(raw)) return '';
    var num = '20' + raw.slice(-10);
    var name = String(patient.name || '').trim();
    var greeting = name ? 'أهلاً ' + name + '، ' : 'أهلاً، ';
    var date = appointment && String(appointment.date || '');
    var time = appointment && String(appointment.time || '');
    var hasSlot = /^\d{4}-\d{2}-\d{2}$/.test(date) && /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(time);
    var message = hasSlot ? greeting + 'بنفكرك بموعدك في عيادة د. صلاح الجمال يوم ' +
      E.formatDateAr(date) + ' الساعة ' + E.formatTimeAr(time) + '. لو محتاج تغيّره كلّمنا.' :
      greeting + 'معاك عيادة د. صلاح الجمال. لو حابب تحجز موعد أو تستفسر عن حاجة، كلّمنا.';
    return '<a class="mini mini-wa patient-wa" href="' + h(E.waLink(num, message)) +
      '" rel="noopener" aria-label="افتح واتساب برسالة جاهزة">واتساب</a>';
  };
  App.$ = $;
  App.$$ = $$;

  /* ------------------------------ أفعال مشتركة ------------------------------ */
  App.actions['sheet.close'] = function () { closeSheet(); };
  /* «حاول تاني» بيعيد القراءة نفسها — مش مجرد reload */
  App.actions['app.retry'] = function () {
    var btn = document.querySelector('[data-action="app.retry"]');
    if (btn) { btn.disabled = true; btn.textContent = 'بنحاول تاني…'; }
    App.state.lastError = null;
    loadAll().then(function () {
      render();
      if (App.afterRender) App.afterRender();
      document.body.classList.add('ready');
      if (!startLiveSync._on) startLiveSync();
    }).catch(function (e) { bootFail(e); });
  };

  /* هل السيرفر فاضي فعلاً؟ (بيتحسب من البيانات الحالية) */
  function wipedByState() {
    var st = App.state || {};
    if (!App.store || App.store.mode !== 'supa') return !!App.storeWiped;
    return !((st.patients && st.patients.length) || (st.appointments && st.appointments.length) || (st.doctors && st.doctors.length));
  }

  /* بانر واضح بدل ما التطبيق يرجع لداتا تجريبية بصمت */
  function showWipedBanner() {
    var root = $('#app');
    if (!root || document.getElementById('wiped-banner')) return;
    /* البانر بيختفي أول ما يبقى فيه أي بيانات حقيقية */
    var st = App.state || {};
    /* «مش قادر أقرأ» مش «مفيش بيانات»: البانر مايظهرش غير لما نكون قارينا فعلًا */
    if (!st.dataReady || !st.settingsOk) return;
    if ((st.patients && st.patients.length) || (st.appointments && st.appointments.length) || (st.doctors && st.doctors.length)) return;
    var d = document.createElement('div');
    d.id = 'wiped-banner';
    d.className = 'wiped-banner';
    var remote = App.store && App.store.mode === 'supa';
    d.innerHTML = (remote
        ? '<b>مفيش بيانات على السيرفر لسه.</b>' +
          '<small>الحساب شغال ومربوط بالسيرفر، بس مفيش مرضى ولا مواعيد متسجلين. ابدأ بإدخال بيانات العيادة.</small>'
        : '<b>مفيش بيانات في المتصفح ده.</b>' +
          '<small>المواعيد والمرضى اللي كانت هنا مش موجودة — يمكن حد مسح بيانات المتصفح.</small>') +
      '<button class="btn btn-primary btn-block" data-action="patient.new">أضف أول مريض</button>';
    root.insertBefore(d, root.firstChild);
  }

  /* هل الحساب الحالي مدير؟ */
  App.isManager = function () {
    var r = (App.state && App.state.role) || '';
    var mail = (window.SUPA && SUPA.email && SUPA.email()) || '';
    return r === 'manager' || mail.indexOf('manager') === 0 || mail.indexOf('admin') === 0;
  };

  /* البيانات التجريبية اتشالت من الإنتاج خالص — أي زر قديم في نسخة مخزّنة بيقابل الرفض ده */
  App.actions['data.seedDemo'] = function () {
    toast('البيانات التجريبية اتشالت من التطبيق — التطبيق شغال على بيانات العيادة الحقيقية', 'bad');
  };

  App.actions['role.set'] = function (el) {
    var role = el.getAttribute('data-role');
    App.state.role = role;
    return App.store.saveSettings({ role: role }).then(function () {
      toast('الدور بقى: ' + (E.ROLES[role] ? E.ROLES[role].label : role));
      render();
      if (App.afterRender) App.afterRender();
    });
  };

  /* ------------------------------ شاشة اليوم ------------------------------ */
  App.state.todayFilter = App.state.todayFilter || 'all';

  App.views.today = function (s) {
    var date = s.date;
    var isToday = date === E.todayKey();
    var dayLabel = isToday ? 'النهاردة' : E.relativeDayLabel(date);
    var can = function (a) { return E.roleCan(s.role, a); };
    return '' +
      '<section class="td-hero">' +
        '<div class="td-hero-top">' +
          '<span class="td-hero-date">' + h(E.formatDateAr(date, { withYear: true })) + '</span>' +
          '<span class="pill-live" id="clinic-pill">العيادة فاتحة</span>' +
        '</div>' +
        '<h1 class="td-hero-title">' + h(dayLabel) + '</h1>' +
        '<div class="td-hero-stats" id="td-hero-stats">' +
          '<div class="td-hstat"><b>—</b><span>مواعيد ' + (isToday ? 'النهاردة' : 'اليوم') + '</span></div>' +
          '<div class="td-hstat"><b>—</b><span>في الانتظار</span></div>' +
          '<div class="td-hstat td-gold"><b>—</b><span>خلصوا</span></div>' +
        '</div>' +
      '</section>' +
      '<div class="date-nav">' +
        '<button class="icon-btn" data-action="day.shift" data-days="-1" aria-label="اليوم اللي قبله">‹</button>' +
        '<button class="chip" data-action="day.today">النهاردة</button>' +
        '<button class="icon-btn" data-action="day.shift" data-days="1" aria-label="اليوم اللي بعده">›</button>' +
      '</div>' +
      '<div id="today-kpis">' +
        '<div class="kpi-grid">' + skBlock(4) + '</div>' +
        '<div class="money2">' + skCard() + skCard() + '</div>' +
      '</div>' +
      '<div id="td-next"></div>' +
      '<div class="sec-head"><h2>جدول ' + h(dayLabel) + '</h2>' +
        (can('book') ? '<button class="link" data-action="book.new">+ حجز</button>' : '') +
      '</div>' +
      '<div class="fchips" id="today-filters"></div>' +
      '<div id="today-list" class="list">' + skCard() + skCard() + skCard() + '</div>';
  };

  function skLine() { return '<div class="skeleton sk-line"></div>'; }
  function skCard() { return '<div class="skeleton sk-card"></div>'; }
  function skBlock(n) {
    var out = '';
    for (var i = 0; i < n; i++) out += '<div class="kpi">' + skLine() + skLine() + '</div>';
    return out;
  }
  function money(n) { return (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-US'); }

  function cairoDayISO(dateKey) { return E.cairoToInstant(dateKey, '00:00').toISOString(); }

  /* ---------- أرقام اللوحة (كلها من الداتا الحقيقية) ---------- */
  function loadMoney() {
    if (!window.SUPA || !SUPA.rest) return Promise.resolve({ collected: 0, collectedCount: 0, arrears: 0, arrearsCount: 0 });
    var today = App.state.date;
    var fromISO = cairoDayISO(today);
    var toISO = cairoDayISO(E.addDaysKey(today, 1));
    var pays = SUPA.rest('payments?select=amount,paid_at&paid_at=gte.' + encodeURIComponent(fromISO) +
      '&paid_at=lt.' + encodeURIComponent(toISO)).catch(function () { return []; });
    /* المستحق = مجموع الباقي على كل الفواتير المفتوحة (غير المدفوعة وغير الملغية)
       من نفس جدول الفواتير اللي شاشة الفلوس بتقرأ منه — مش مقيد باليوم المعروض */
    var invs = SUPA.rest('invoices?select=total,paid,status&status=neq.paid')
      .catch(function () { return SUPA.rest('invoices?select=total,paid,status&limit=800').catch(function () { return []; }); });
    return Promise.all([pays, invs]).then(function (r) {
      var rows = r[0] || [], open = r[1] || [];
      var collected = 0;
      rows.forEach(function (p) { collected += Number(p.amount) || 0; });
      var arrears = 0, arrearsCount = 0;
      open.forEach(function (i) {
        var st = String((i && i.status) || '');
        if (st === 'cancelled' || st === 'void') return;
        var left = (Number(i.total) || 0) - (Number(i.paid) || 0);
        if (left > 0.5) { arrears += left; arrearsCount++; }
      });
      return { collected: collected, collectedCount: rows.length, arrears: arrears, arrearsCount: arrearsCount };
    });
  }

  function loadFollowups() {
    if (!App.followupLoad) return Promise.resolve(0);
    return App.followupLoad().then(function (c) { return (c && c.due ? c.due.length : 0); }).catch(function () { return 0; });
  }

  function newPatientsOn(dateKey) {
    var from = E.cairoToInstant(dateKey, '00:00').getTime();
    var to = E.cairoToInstant(E.addDaysKey(dateKey, 1), '00:00').getTime();
    return (App.state.patients || []).filter(function (p) {
      var t = Date.parse(p.createdAt || '');
      return t && t >= from && t < to;
    }).length;
  }

  function kpiHtml(n, label, sub, cls) {
    return '<div class="kpi ' + (cls || '') + '">' +
      '<span class="n">' + h(String(n)) + '</span>' +
      '<span class="l">' + h(label) + '</span>' +
      (sub ? '<span class="s">' + h(sub) + '</span>' : '') +
    '</div>';
  }

  function paintKpis(appts, tomorrowCount) {
    var box = $('#today-kpis');
    if (!box) return;
    var counts = { total: appts.length, arrived: 0, done: 0, noshow: 0, waiting: 0 };
    var nextUp = null;
    appts.forEach(function (a) {
      if (a.status === 'arrived') counts.arrived++;
      else if (a.status === 'done') counts.done++;
      else if (a.status === 'no_show') counts.noshow++;
      else if (a.status === 'booked' || a.status === 'confirmed') counts.waiting++;
      if ((a.status === 'booked' || a.status === 'confirmed' || a.status === 'arrived') && !nextUp) nextUp = a;
    });
    var s = App.state;
    var isToday = s.date === E.todayKey();

    /* هيدر اللوحة: نفس أرقام اليوم في هيرو دنتو برو */
    var hero = $('#td-hero-stats');
    if (hero) {
      var hs = hero.querySelectorAll('.td-hstat b');
      if (hs[0]) hs[0].textContent = String(counts.total);
      if (hs[1]) hs[1].textContent = String(counts.waiting);
      if (hs[2]) hs[2].textContent = String(counts.done);
    }
    /* «الجاي حالًا» — أقرب موعد لسه مستني */
    var nextBox = $('#td-next');
    if (nextBox) {
      if (nextUp) {
        var np = (s.patients || []).filter(function (x) { return x.id === nextUp.patientId; })[0];
        var nd = (s.doctors || []).filter(function (x) { return x.id === nextUp.doctorId; })[0];
        var nv = E.visitTypeById(s.settings.visitTypes, nextUp.typeId);
        var nst = E.statusMeta(nextUp.status);
        nextBox.innerHTML = '<div class="sec-head"><h2>الجاي حالًا</h2></div>' +
          '<button class="card td-next" data-action="appt.open" data-id="' + h(nextUp.id) + '">' +
            '<span class="td-next-main"><b>' + h((np && np.name) || 'مريض') + '</b>' +
              '<small>' + h((nv && nv.name) || 'زيارة') + ' — ' + h(E.formatTimeAr(nextUp.time)) +
              (nd ? ' — ' + h(nd.name) : '') + '</small></span>' +
            '<span class="td-next-side"><span class="badge ' + nst.cls + '">' + h(nst.label) + '</span>' +
              '<small class="td-price">' + (Number(nextUp.price) || 0) + ' ج</small></span>' +
          '</button>';
      } else {
        nextBox.innerHTML = '';
      }
    }

    var html = '<div class="kpi-grid">' +
      kpiHtml(counts.total, 'مواعيد ' + (isToday ? 'النهاردة' : 'اليوم'), counts.done ? counts.done + ' خلصوا' : 'لسه محدش خلص') +
      kpiHtml(counts.waiting, 'في الانتظار', nextUp ? 'أقرب موعد ' + E.formatTimeAr(nextUp.time) : 'مفيش مستني') +
      kpiHtml(counts.done, 'خلصوا', counts.arrived ? counts.arrived + ' عند الدكتور' : 'مفيش حد عند الدكتور', 'good') +
      kpiHtml(counts.noshow, 'مجاش', counts.noshow ? 'اتسجلوا في السجل' : 'محدش غاب', counts.noshow ? 'bad' : '') +
    '</div>';
    box.innerHTML = html + '<div class="money2">' +
      '<div class="money-card" id="mc-collect"><div class="tile"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="6" width="19" height="12" rx="3.2"/><circle cx="12" cy="12" r="2.6"/></svg></div>' +
        '<div class="val">—<small>ج</small></div><div class="lab">محصّل ' + (isToday ? 'النهاردة' : 'اليوم') + '</div></div>' +
      '<div class="money-card due" id="mc-arrears"><div class="tile"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8v5M12 16.5v.5"/><path d="M10.3 3.9 2.6 17.4A1.9 1.9 0 0 0 4.3 20.3h15.4a1.9 1.9 0 0 0 1.7-2.9L13.7 3.9a1.9 1.9 0 0 0-3.4 0z"/></svg></div>' +
        '<div class="val">—<small>ج</small></div><div class="lab">إجمالي المستحق</div></div>' +
    '</div>' +
    '<div class="mini3">' +
      '<div class="mini-cell"><span class="n">' + newPatientsOn(s.date) + '</span><span class="l">مرضى جدد</span></div>' +
      '<div class="mini-cell"><span class="n">' + (tomorrowCount == null ? '—' : tomorrowCount) + '</span><span class="l">مواعيد بكرة</span></div>' +
      '<div class="mini-cell"><span class="n" id="mc-followup">—</span><span class="l">رسائل متابعة</span></div>' +
    '</div>';

    loadMoney().then(function (m) {
      var c = $('#mc-collect'), a = $('#mc-arrears');
      if (c) c.querySelector('.val').innerHTML = money(m.collected) + '<small>ج</small>';
      if (a) a.querySelector('.val').innerHTML = money(m.arrears) + '<small>ج</small>';
      if (c) { var cOld = c.querySelector('.s'); if (cOld) cOld.remove(); c.insertAdjacentHTML('beforeend', '<div class="s">' + (m.collectedCount ? m.collectedCount + ' دفعة' : 'مفيش دفعات لسه') + '</div>'); }
      if (a) { var aOld = a.querySelector('.s'); if (aOld) aOld.remove(); a.insertAdjacentHTML('beforeend', '<div class="s">' + (m.arrearsCount ? m.arrearsCount + ' فاتورة مفتوحة — إجمالي مش ليوم واحد' : 'مفيش فواتير عليها باقي') + '</div>'); }
    });
    loadFollowups().then(function (n) {
      var el = $('#mc-followup');
      if (el) el.textContent = String(n);
    });
  }

  /* ---------- فلتر الجدول ---------- */
  function filterCounts(appts) {
    var c = { all: appts.length, waiting: 0, arrived: 0, done: 0, noshow: 0 };
    appts.forEach(function (a) {
      if (a.status === 'booked' || a.status === 'confirmed') c.waiting++;
      else if (a.status === 'arrived') c.arrived++;
      else if (a.status === 'done') c.done++;
      else if (a.status === 'no_show') c.noshow++;
    });
    return c;
  }

  function paintFilters(appts) {
    var box = $('#today-filters');
    if (!box) return;
    var c = filterCounts(appts);
    var cur = App.state.todayFilter || 'all';
    var defs = [
      ['all', 'الكل', c.all],
      ['waiting', 'في الانتظار', c.waiting],
      ['arrived', 'عند الدكتور', c.arrived],
      ['done', 'خلصوا', c.done],
      ['noshow', 'مجاش', c.noshow]
    ];
    box.innerHTML = defs.filter(function (d) { return d[0] === 'all' || d[2] > 0; }).map(function (d) {
      return '<button class="chip ' + (cur === d[0] ? 'chip-active' : '') + '" data-action="today.filter" data-filter="' + d[0] + '">' +
        h(d[1]) + ' <b>' + d[2] + '</b></button>';
    }).join('');
  }

  App.actions['today.filter'] = function (el) {
    App.state.todayFilter = el.getAttribute('data-filter') || 'all';
    if (App._todayAppts) { paintFilters(App._todayAppts); paintList(App._todayAppts); }
  };

  function matchesFilter(a, f) {
    if (f === 'waiting') return a.status === 'booked' || a.status === 'confirmed';
    if (f === 'arrived') return a.status === 'arrived';
    if (f === 'done') return a.status === 'done';
    if (f === 'noshow') return a.status === 'no_show';
    return true;
  }

  function paintList(appts) {
    var list = $('#today-list');
    if (!list) return;
    var s = App.state;
    var f = s.todayFilter || 'all';
    var shown = appts.filter(function (a) { return matchesFilter(a, f); });
    if (!appts.length) {
      list.innerHTML = '<div class="empty">مفيش مواعيد في اليوم ده.<br>' +
        (E.roleCan(s.role, 'book') ? 'اضغط <b>حجز</b> تضيف موعد.' : '') + '</div>';
      return;
    }
    if (!shown.length) {
      list.innerHTML = '<div class="empty">مفيش مواعيد في الفلتر ده.</div>';
      return;
    }
    var patientMap = {};
    s.patients.forEach(function (p) { patientMap[p.id] = p; });
    var doctorMap = {};
    s.doctors.forEach(function (d) { doctorMap[d.id] = d; });
    list.innerHTML = shown.map(function (a) {
      var p = patientMap[a.patientId] || { name: 'مريض محذوف', phone: '' };
      var d = doctorMap[a.doctorId] || { name: '—' };
      var vt = E.visitTypeById(s.settings.visitTypes, a.typeId);
      var st = E.statusMeta(a.status);
      var canMsg = E.roleCan(s.role, 'message');
      var canSt = E.roleCan(s.role, 'changeStatus');
      var phone = p.phone || '';
      return '' +
        '<article class="appt ' + st.cls + '">' +
          '<div class="appt-time">' + h(E.formatTimeAr(a.time)) +
            '<span class="dur">' + a.durationMin + 'د</span></div>' +
          '<div class="appt-main">' +
            '<div class="appt-name">' + h(p.name) + '</div>' +
            '<div class="appt-meta">' + h(vt.name) + ' · ' + h(d.name) + ' · ' + a.price + ' ج</div>' +
            (phone ? '<div class="patient-contact"><a class="appt-phone" href="tel:' + h(E.phoneKey(phone)) + '">' + h(phone) + '</a>' + App.patientWhatsApp(p, a) + '</div>' : '') +
            (p.medicalAlert ? '<div class="alert-flag">⚠ ' + h(p.medicalAlert) + '</div>' : '') +
            (a.note ? '<div class="appt-note">' + h(a.note) + '</div>' : '') +
          '</div>' +
          '<div class="appt-side">' +
            '<span class="badge ' + st.cls + '">' + h(st.label) + '</span>' +
            (function () {
              /* حالة مسجّلة على الجهاز ولسه ما اتزامنتش */
              var q = null;
              try { q = global.OF && OF.statusPendingFor ? OF.statusPendingFor(a.id) : null; } catch (e) {}
              return q ? '<span class="badge money-partial">مستني النت</span>' : '';
            })() +
            '<div class="appt-actions">' +
              (canSt && (a.status === 'booked' || a.status === 'confirmed') ?
                '<button class="mini" data-action="status.set" data-id="' + a.id + '" data-status="arrived">وصل</button>' : '') +
              (canSt && a.status === 'arrived' ?
                '<button class="mini mini-ok" data-action="status.set" data-id="' + a.id + '" data-status="done">خلص</button>' : '') +
              (canSt && (a.status === 'booked' || a.status === 'confirmed' || a.status === 'arrived') ?
                '<button class="mini" data-action="noshow.open" data-id="' + a.id + '">مجاش</button>' : '') +
              (canMsg ? '<button class="mini mini-rem" type="button" data-action="reminder.open" data-id="' + a.id + '" aria-label="تذكير المريض قبل الموعد" title="تذكير المريض قبل الموعد"></button>' : '') +
              (a.status === 'done' ? '<button class="mini mini-fb" type="button" data-action="fb.open" data-id="' + a.id + '" aria-label="تقييم الزيارة" title="تقييم الزيارة"></button>' : '') +
              '<button class="mini" data-action="appt.open" data-id="' + a.id + '">تفاصيل</button>' +
            '</div>' +
          '</div>' +
        '</article>';
    }).join('');
  }

  // بيانات شاشة اليوم بتتحمّل بعد الرسم
  function paintToday() {
    var s = App.state;
    if (parseHash().name !== 'today') return;
    var date = s.date;
    App.store.listAppointments({ date: date }).then(function (appts) {
      if (parseHash().name !== 'today' || App.state.date !== date) return;
      App._todayAppts = appts || [];
      paintFilters(App._todayAppts);
      paintList(App._todayAppts);
      if (!s.dataReady) return;
      var tomorrow = E.addDaysKey(date, 1);
      var tomorrowP = App.store.listAppointments({ date: tomorrow }).then(function (r) { return (r || []).length; })
        .catch(function () { return null; });
      tomorrowP.then(function (n) { paintKpis(App._todayAppts, n); });
    }).catch(function () {
      var list = $('#today-list');
      if (list) list.innerHTML = '<div class="empty">مش عارف أحمّل مواعيد اليوم.<br><small>جرّب تسحب الشاشة لتحت أو تقفل وتفتح التطبيق.</small></div>';
    });
  }

  App.afterRender = function () {
    var route = parseHash();
    if (route.name === 'today') paintToday();
    if (route.name === 'patients') paintPatients();
    if (route.name === 'patient') paintPatient(route.params[0]);
    if (route.name === 'settings') paintSettings();
  };

  App.actions['day.shift'] = function (el) {
    App.state.date = E.addDaysKey(App.state.date, Number(el.getAttribute('data-days')) || 0);
    render();
    /* من غير السطر ده جدول أي يوم غير النهاردة يفضل فاضي على السكيليتون */
    if (App.afterRender) App.afterRender();
  };
  App.actions['day.today'] = function () {
    App.state.date = E.todayKey();
    render();
    if (App.afterRender) App.afterRender();
  };
  App.actions['book.new'] = function () { go('/book'); };

  /* ------------------------------ الحجز ------------------------------ */
  App.views.book = function (s, params) {
    var date = s.date || E.todayKey();
    var types = s.settings.visitTypes && s.settings.visitTypes.length ? s.settings.visitTypes : E.DEFAULT_VISIT_TYPES;
    var docs = s.doctors.length ? s.doctors : [{ id: '', name: 'مفيش دكاترة مسجلين' }];
    var prePatient = params && params[0] ? s.patients.filter(function (p) { return p.id === params[0]; })[0] : null;
    var prePhone = prePatient ? prePatient.phone : '';
    var preName = prePatient ? prePatient.name : '';

    return '' +
      '<div class="page-head"><div class="page-title"><h1>حجز موعد</h1>' +
        '<p class="sub">' + ((global.SUPA && SUPA.enabled) ? 'البيانات على السيرفر — بتظهر على كل الأجهزة' : 'كل حاجة محفوظة على الموبايل نفسه') + '</p></div></div>' +
      '<form id="book-form" class="form" autocomplete="off" data-action="book.submit">' +
        '<label class="field">' +
          '<span>رقم التليفون (هو الهوية)</span>' +
          '<input id="f-phone" name="phone" type="tel" inputmode="tel" dir="ltr" ' +
            'placeholder="01xxxxxxxxx" value="' + h(prePhone) + '" required>' +
          '<small id="phone-hint" class="hint">اكتب الرقم وأي حد من العيلة على نفس الرقم هيظهر</small>' +
        '</label>' +
        '<div id="family-box"></div>' +
        '<label class="field">' +
          '<span>اسم المريض</span>' +
          '<input id="f-name" name="name" type="text" placeholder="الاسم بالكامل" value="' + h(preName) + '" required>' +
        '</label>' +
        '<label class="field">' +
          '<span>تنبيه طبي (حساسية، ضغط، سكر…)</span>' +
          '<input id="f-alert" name="medicalAlert" type="text" placeholder="اختياري" value="' + h(prePatient ? prePatient.medicalAlert || '' : '') + '">' +
        '</label>' +
        '<label class="field">' +
          '<span>الدكتور</span>' +
          '<select id="f-doctor" name="doctorId">' +
            docs.map(function (d, i) {
              return '<option value="' + h(d.id) + '"' + (i === 0 ? ' selected' : '') + '>' + h(d.name) +
                (d.title ? ' — ' + h(d.title) : '') + '</option>';
            }).join('') +
          '</select>' +
        '</label>' +
        '<div class="field-row">' +
          '<label class="field"><span>التاريخ</span>' +
            '<input id="f-date" name="date" type="date" value="' + h(date) + '" required></label>' +
          '<label class="field"><span>الساعة</span>' +
            '<input id="f-time" name="time" type="time" value="" required></label>' +
        '</div>' +
        '<div class="field"><span>نوع الزيارة</span>' +
          '<div class="chips" id="type-chips">' +
            types.map(function (t, i) {
              return '<button type="button" class="chip ' + (i === 0 ? 'chip-active' : '') + '" ' +
                'data-action="book.type" data-id="' + h(t.id) + '">' + h(t.name) +
                '<small>' + t.minutes + 'د · ' + t.price + 'ج</small></button>';
            }).join('') +
          '</div>' +
          '<input type="hidden" id="f-type" name="typeId" value="' + h(types[0] ? types[0].id : '') + '">' +
        '</div>' +
        '<div id="slots-box" class="slots"></div>' +
        '<label class="field"><span>ملاحظة</span>' +
          '<input id="f-note" name="note" type="text" placeholder="اختياري"></label>' +
        '<div class="form-foot">' +
          '<div class="sum" id="book-sum"></div>' +
          '<button class="btn btn-primary btn-block" type="submit">حفظ الموعد</button>' +
        '</div>' +
      '</form>';
  };

  App.actions['book.type'] = function (el) {
    var id = el.getAttribute('data-id');
    var input = $('#f-type');
    if (input) input.value = id;
    $$('#type-chips .chip').forEach(function (c) { c.classList.toggle('chip-active', c === el); });
    paintSlots();
  };

  function currentFormValues() {
    return {
      phone: ($('#f-phone') || {}).value || '',
      name: ($('#f-name') || {}).value || '',
      medicalAlert: ($('#f-alert') || {}).value || '',
      doctorId: ($('#f-doctor') || {}).value || '',
      date: ($('#f-date') || {}).value || E.todayKey(),
      time: ($('#f-time') || {}).value || '',
      typeId: ($('#f-type') || {}).value || '',
      note: ($('#f-note') || {}).value || ''
    };
  }

  // أقرب المواعيد الفاضية للدكتور في اليوم المختار
  function paintSlots() {
    var box = $('#slots-box');
    var sum = $('#book-sum');
    if (!box) return;
    var s = App.state;
    var v = currentFormValues();
    var vt = E.visitTypeById(s.settings.visitTypes, v.typeId);
    if (sum) {
      sum.innerHTML = '<b>' + h(vt.name) + '</b> · ' + vt.minutes + ' دقيقة · ' + vt.price + ' ج';
    }
    var start = s.settings.workStart || '16:00';
    var end = s.settings.workEnd || '22:00';
    var step = Number(s.settings.slotStep) || 30;

    App.store.listAppointments({ date: v.date, doctorId: v.doctorId }).then(function (appts) {
      var busy = appts.filter(function (a) { return a.status !== 'cancelled'; });
      var slots = [];
      var cursor = start;
      while (cursor < end) {
        var cand = E.addMinutesToTime(cursor, vt.minutes);
        var endTime = cand.dayShift === 0 ? cand.time : '23:59';
        var clash = busy.some(function (a) {
          var aEnd = E.addMinutesToTime(a.time, a.durationMin).time;
          return (cursor < aEnd) && (a.time < endTime);
        });
        slots.push({ time: cursor, free: !clash });
        cursor = E.addMinutesToTime(cursor, step).time;
      }
      var free = slots.filter(function (x) { return x.free; }).slice(0, 12);
      box.innerHTML = free.length ?
        '<span class="slots-label">مواعيد فاضية:</span>' + free.map(function (x) {
          return '<button type="button" class="chip slot" data-action="book.slot" data-time="' + x.time + '">' +
            h(E.formatTimeAr(x.time)) + '</button>';
        }).join('') :
        '<span class="hint">اليوم ده مليان للدكتور ده — جرّب يوم تاني أو اكتب وقت يدوي.</span>';
    });
  }

  App.actions['book.slot'] = function (el) {
    var input = $('#f-time');
    if (input) input.value = el.getAttribute('data-time');
    toast('اتحدد ' + E.formatTimeAr(el.getAttribute('data-time')));
  };

  // البحث عن العيلة بالرقم
  function paintFamily() {
    var box = $('#family-box');
    var hint = $('#phone-hint');
    if (!box) return;
    var raw = ($('#f-phone') || {}).value || '';
    var norm = E.normalizePhone(raw);
    if (hint) {
      hint.textContent = raw.trim() ?
        (norm.ok ? 'الرقم صح: ' + norm.display : 'الرقم لسه مش مظبوط — لازم ١١ رقم يبدأوا بـ 01') :
        'اكتب الرقم وأي حد من العيلة على نفس الرقم هيظهر';
      hint.className = 'hint' + (raw.trim() ? (norm.ok ? ' hint-ok' : ' hint-bad') : '');
    }
    if (!raw.trim() || !norm.ok) { box.innerHTML = ''; return; }
    var key = E.phoneKey(raw);
    App.store.patientsByPhone(key).then(function (rows) {
      if (!rows.length) { box.innerHTML = ''; return; }
      box.innerHTML = '<div class="family">' +
        '<div class="family-title">على الرقم ده ' + rows.length + ' مريض — اختار واحد أو كمّل باسم جديد:</div>' +
        rows.map(function (p) {
          return '<button type="button" class="family-item" data-action="book.pickPatient" data-id="' + p.id + '">' +
            '<span>' + h(p.name) + '</span>' +
            (p.medicalAlert ? '<small>⚠ ' + h(p.medicalAlert) + '</small>' : '<small>ملف موجود</small>') +
          '</button>';
        }).join('') + '</div>';
    });
  }

  App.actions['book.pickPatient'] = function (el) {
    var id = el.getAttribute('data-id');
    var p = App.state.patients.filter(function (x) { return x.id === id; })[0];
    if (!p) return;
    $('#f-name').value = p.name;
    $('#f-alert').value = p.medicalAlert || '';
    App.pending.patientId = p.id;
    toast('اتختار: ' + p.name);
  };

  App.actions['book.submit'] = function (el, ev) {
    if (ev) ev.preventDefault();
    var s = App.state;
    var v = currentFormValues();
    var norm = E.normalizePhone(v.phone);
    if (!norm.ok) { toast(String(v.phone || '').trim() ? 'رقم التليفون مش مظبوط' : 'اكتب رقم التليفون', 'bad'); return; }
    if (!v.name.trim()) { toast('اكتب اسم المريض', 'bad'); return; }
    if (!v.time) { toast('اختار الساعة', 'bad'); return; }
    if (!v.doctorId) { toast('مفيش دكتور مسجل', 'bad'); return; }

    var vt = E.visitTypeById(s.settings.visitTypes, v.typeId);
    var key = E.phoneKey(v.phone);

    var patientPromise = App.pending.patientId ?
      App.store.getPatient(App.pending.patientId).then(function (p) {
        if (!p) return null;
        p.medicalAlert = v.medicalAlert;
        return App.store.savePatient(p);
      }) : Promise.resolve(null);

    patientPromise.then(function (picked) {
      if (picked) return picked;
      return App.store.patientsByPhone(key).then(function (rows) {
        var match = rows.filter(function (p) {
          return p.name.trim() === v.name.trim();
        })[0];
        if (match) {
          match.medicalAlert = v.medicalAlert;
          return App.store.savePatient(match);
        }
        return App.store.savePatient({
          name: v.name.trim(),
          phone: norm.display,
          phoneKey: key,
          medicalAlert: v.medicalAlert,
          notes: ''
        });
      });
    }).then(function (patient) {
      return App.store.listAppointments({ date: v.date, doctorId: v.doctorId }).then(function (appts) {
        var clash = appts.filter(function (a) { return a.status !== 'cancelled'; }).some(function (a) {
          var aEnd = E.addMinutesToTime(a.time, a.durationMin).time;
          var newEnd = E.addMinutesToTime(v.time, vt.minutes).time;
          return (v.time < aEnd) && (a.time < newEnd);
        });
        if (clash) throw new Error('الوقت ده محجوز للدكتور — اختار وقت تاني');
        return App.store.saveAppointment({
          patientId: patient.id,
          doctorId: v.doctorId,
          date: v.date,
          time: v.time,
          typeId: vt.id,
          durationMin: vt.minutes,
          price: vt.price,
          status: 'booked',
          note: v.note,
          createdBy: s.role
        });
      }).then(function (appt) {
        App.pending.patientId = null;
        App.pending.lastAppt = appt;
        App.state.date = v.date;
        return loadAll().then(function () {
          go('/today');
          showBookedSheet(appt, patient);
        });
      });
    }).catch(function (err) {
      toast(App.friendlyErr ? App.friendlyErr(err, 'مش عارف أحفظ') : (err && err.message) || 'مش عارف أحفظ', 'bad');
    });
  };

  function showBookedSheet(appt, patient) {
    var s = App.state;
    if (!s.settingsOk) { toast('مش قادر أقرأ إعدادات العيادة — مش هبعت رسالة باسم مش متأكد منه', 'bad'); return; }
    var vt = E.visitTypeById(s.settings.visitTypes, appt.typeId);
    var doc = s.doctors.filter(function (d) { return d.id === appt.doctorId; })[0] || {};
    /* نص التأكيد من الصف المحفوظ على السيرفر — لو مفيش قالب مش بنبعت رسالة ملفّقة */
    E.patientMsg(appt.id, patient.id, 'confirm').then(function (text) {
      var foot = text
        ? '<a class="btn btn-wa btn-block" target="_blank" rel="noopener" href="' +
            h(E.waLink(patient.phone, text)) + '" data-action="msg.sent" data-patient="' + patient.id +
            '" data-appt="' + appt.id + '" data-kind="confirm" data-text="' + h(text) + '">ابعت تأكيد واتساب</a>'
        : '';
      openSheet('الموعد اتحفظ',
        '<div class="ok-big">✓</div>' +
        '<p class="center">' + h(patient.name) + ' — ' + h(E.formatDateAr(appt.date)) + ' الساعة ' + h(E.formatTimeAr(appt.time)) + '</p>' +
        '<p class="hint center">' + h(vt.name) + ' · ' + appt.durationMin + ' دقيقة · ' + appt.price + ' ج</p>',
        {
          footer: foot +
            '<button class="btn btn-ghost btn-block" data-action="sheet.close">تمام</button>'
        });
      if (!text) toast('مفيش نص محفوظ للتأكيد — اكتبه في القوالب الأول', 'bad');
    });
  }

  /* ------------------------------ تحديث تلقائي ------------------------------ */
  /* الشاشات اللي بتتغير بسرعة (النهاردة/المرضى) بتقرا من السيرفر كل ٢٠ ثانية
     عشان حجز على جهاز يظهر على جهاز تاني من غير ما حد يعمل تحديث */
  function startLiveSync() {
    if (startLiveSync._on) return;
    startLiveSync._on = true;
    setInterval(function () {
      if (document.hidden) return;
      var h = String(location.hash || '');
      var onList = (h === '' || h === '#' || h === '#/' || h.indexOf('#/today') === 0 || h.indexOf('#/patients') === 0);
      if (!onList) return;
      var sheet = document.getElementById('sheet');
      if (sheet && !sheet.classList.contains('hidden')) return;
      /* بنوقف بس لو فيه حجز/رسالة شغالين فعلاً — الكائن الفاضي مش «مشغول» */
      var busy = false;
      ['book', 'reminder', 'msg', 'fu', 'fb'].forEach(function (k) {
        var v = App.pending && App.pending[k];
        if (v && typeof v === 'object' && Object.keys(v).length) busy = true;
      });
      if (busy) return;
      /* التحديث التلقائي مش بيلفّ الشاشة لفوق تحت إيد اللي بيقرا */
      var y = window.scrollY || window.pageYOffset || 0;
      App._keepScroll = true;
      loadAll().then(function () {
        /* البيانات بتتحدث دايمًا. الرسم بس هو اللي بيتأجل لو حد بعيد عن أول الصفحة */
        if (y > 24) return;
        render();
        if (App.afterRender) App.afterRender();
        window.scrollTo(0, y);
        setTimeout(function () { window.scrollTo(0, y); }, 120);
      }).catch(function () {}).then(function () { App._keepScroll = false; });
    }, 20000);
  }

  /* ------------------------------ تشغيل ------------------------------ */
  function bootChain() {
    return App.store.init()
      .then(function () { return seedIfEmpty(); })
      .then(loadAll)
      .then(function () {
        render();
        if (App.afterRender) App.afterRender();
        document.body.classList.add('ready');
        startLiveSync();
        /* البانر بيتحسب من حالة البيانات كل مرة — مش مرة واحدة وقت الفتح */
        var prevAR = App.afterRender;
        App.afterRender = function () {
          if (prevAR) { try { prevAR.apply(App, arguments); } catch (e) {} }
          App.storeWiped = wipedByState();
          showWipedBanner();
        };
        App.storeWiped = wipedByState();
        showWipedBanner();
      });
  }

  /* لو الفتح اترفض: محاولة تانية لوحدها بعد لحظة (بتغطي أي رفض لحظي من السيرفر)،
     ولو رفض تاني بنقول الطلب اللي اترفض وحالته بدل شاشة ميتة */
  function bootFail(err) {
    var root = $('#app');
    var offline = !(err && err.status);
    var where = (err && err.endpoint) ? ' — ' + err.endpoint : '';
    var code = (err && err.status) ? ('HTTP ' + err.status + where) : '';
    if (root) {
      root.innerHTML = '<div class="empty">' +
        '<b>' + (offline ? 'مفيش اتصال بالسيرفر.' : 'السيرفر رفض الطلب.') + '</b><br>' +
        '<small>' + (offline
          ? 'البيانات مش موجودة على الجهاز ده لسه، فمحتاجين نت مرة واحدة على الأقل.'
          : (code ? 'الطلب اللي اترفض: ' + h(code) + (err && err.message ? ' — ' + h(String(err.message)) : '') : 'البيانات مش موجودة على الجهاز ده لسه.')) +
        '</small><br><br>' +
        '<button class="btn btn-primary" data-action="app.retry">حاول تاني</button>' +
        '</div>';
    }
  }

  function boot() {
    /* بنطلب من المتصفح إنه مايمسحش البيانات تلقائيًا */
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
    App.store = global.EyadaStorage.create();
    /* وضع عدم الاتصال: كاش القراءات + طابور الكتابة — قبل أول تحميل */
    try { if (global.OF && OF.init) OF.init(); } catch (e) {}
    /* تليفون المريض بيتعرض بشكله المفهوم من غير أي كتابة على السيرفر */
    (function wrapPhoneDisplay() {
      var st = App.store;
      if (!st || st.__phoneWrap) return;
      function fmt(p) {
        if (!p) return p;
        if (E.phoneDisplay) p.phone = E.phoneDisplay(p.phoneKey || p.phone);
        return p;
      }
      var lp = st.listPatients, gp = st.getPatient;
      if (lp) st.listPatients = function () { return lp.apply(st, arguments).then(function (ps) { (ps || []).forEach(fmt); return ps; }); };
      if (gp) st.getPatient = function () { return gp.apply(st, arguments).then(fmt); };
      st.__phoneWrap = true;
    })();
    bootChain()
      .catch(function (err) {
        if (err && err.status && err.status !== 401 && err.status !== 403 && !App._bootRetried) {
          App._bootRetried = true;
          return new Promise(function (res) { setTimeout(res, 1500); }).then(bootChain);
        }
        throw err;
      })
      .catch(function (err) {
        /* التوكن مرفوض/منتهي: نقفل الجلسة ونقول السبب — مش نعرض شاشة فاضية */
        var dead = err && (err.status === 401 || err.status === 403 ||
          /no_session|no_refresh|refresh_failed|invalid_token|JWT/i.test(String(err.message || '')));
        if (dead && global.SUPA && SUPA.sessionExpired) { SUPA.sessionExpired(); return; }
        /* النت قطع؟ بنفتح بآخر بيانات معروفة ونقول إنها قديمة — بدل شاشة ميتة */
        var snap = null;
        try { snap = global.OF && OF.restore ? OF.restore() : null; } catch (e) {}
        var hardRefusal = !!(err && err.status && err.status >= 400 && err.status < 500);
        if (snap && snap.ts && !hardRefusal) {
          var st = App.state;
          st.settings = snap.settings || {};
          st.settingsOk = !!snap.settingsOk;
          st.doctors = snap.doctors || [];
          st.patients = snap.patients || [];
          st.dataReady = true;
          st.offline = true;
          st.offlineTs = snap.ts;
          try { OF.markStale(snap.ts); } catch (e2) {}
          render();
          if (App.afterRender) App.afterRender();
          document.body.classList.add('ready');
          return;
        }
        bootFail(err);
      });
  }

  // مستمع واحد لكل الأفعال
  document.addEventListener('click', function (ev) {
    var el = ev.target.closest('[data-action]');
    if (!el) return;
    var name = el.getAttribute('data-action');
    var fn = App.actions[name];
    if (!fn) return;
    if (el.tagName === 'A' && name !== 'msg.sent') { /* لينكات بتفتح عادي */ }
    else ev.preventDefault();
    fn(el, ev);
  });

  document.addEventListener('input', function (ev) {
    if (ev.target && ev.target.id === 'f-phone') paintFamily();
    if (ev.target && (ev.target.id === 'f-date' || ev.target.id === 'f-doctor')) paintSlots();
    if (ev.target && ev.target.id === 'patient-search') {
      App.state.query = ev.target.value;
      paintPatients();
    }
  });

  document.addEventListener('change', function (ev) {
    if (ev.target && (ev.target.id === 'f-date' || ev.target.id === 'f-doctor')) paintSlots();
    if (ev.target && ev.target.id === 'backup-file' && App.actions['backup.import']) App.actions['backup.import'](ev.target);
  });

  window.addEventListener('hashchange', function () {
    closeSheet(); /* أي تنقل بيقفل أي ورقة مفتوحة — الورقة بره #app ومش بتتمسح لوحدها */
    render();
    if (App.afterRender) App.afterRender();
  });

  global.App = App;
  global.paintPatients = function () {}; // بيتحدد في views.js
  global.paintPatient = function () {};
  global.paintSettings = function () {};

  document.addEventListener('DOMContentLoaded', boot);
})(window);
