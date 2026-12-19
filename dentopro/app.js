/* ============================================================
   Dento Pro — app core: store, helpers, router, sheets
   ============================================================ */
(function () {
  'use strict';

  var STORE_KEY = 'dentopro.v1';
  var DB = null;

  /* ---------------- أدوات ---------------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function isoOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseISO(s) { var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(d, n) { var x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }
  function todayISO() { var d = new Date(); d.setHours(0, 0, 0, 0); return isoOf(d); }
  function fmtNum(n) { return (Math.round(n * 100) / 100).toLocaleString('en-US'); }
  function money(n) { return fmtNum(n) + ' <span class="egp">ج.م</span>'; }
  function moneyTxt(n) { return fmtNum(n) + ' ج.م'; }

  var AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  var AR_DAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  var AR_DAYS_SHORT = ['أحد', 'إثن', 'ثلا', 'أرب', 'خمي', 'جمع', 'سبت'];

  function fmtDate(iso, withYear) {
    var d = parseISO(iso);
    return AR_DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + AR_MONTHS[d.getMonth()] + (withYear ? ' ' + d.getFullYear() : '');
  }
  function fmtDateShort(iso) {
    var d = parseISO(iso);
    return d.getDate() + ' ' + AR_MONTHS[d.getMonth()];
  }
  function fmtTime(t) {
    var p = String(t || '00:00').split(':');
    var h = +p[0], m = +p[1];
    var ap = h >= 12 ? 'م' : 'ص';
    var hh = h % 12; if (hh === 0) hh = 12;
    return hh + ':' + pad(m) + ' ' + ap;
  }
  function daysBetween(a, b) {
    return Math.round((parseISO(b) - parseISO(a)) / 86400000);
  }
  function relDays(iso) {
    var n = daysBetween(todayISO(), iso);
    if (n === 0) return 'النهاردة';
    if (n === 1) return 'بكرة';
    if (n === -1) return 'امبارح';
    if (n > 1) return 'بعد ' + n + ' يوم';
    return 'من ' + (-n) + ' يوم';
  }
  function initials(name) {
    var parts = String(name).trim().split(/\s+/);
    return (parts[0] || '').charAt(0) + (parts[1] ? parts[1].charAt(0) : '');
  }
  function avatarClass(id) {
    var n = 0; for (var i = 0; i < id.length; i++) n += id.charCodeAt(i);
    return ['', 'a2', 'a3', 'a4', 'a5'][n % 5];
  }

  /* ---------------- المخزن ---------------- */
  var Store = {
    load: function () {
      var raw = null;
      try { raw = localStorage.getItem(STORE_KEY); } catch (e) { raw = null; }
      if (raw) {
        try {
          var parsed = JSON.parse(raw);
          if (parsed && parsed.patients && parsed.appointments) { DB = parsed; return DB; }
        } catch (e) { /* fallthrough */ }
      }
      DB = JSON.parse(JSON.stringify(window.DENTO_DEMO));
      Store.save();
      return DB;
    },
    save: function () {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(DB)); } catch (e) {}
    },
    reset: function () {
      try { localStorage.removeItem(STORE_KEY); } catch (e) {}
      DB = JSON.parse(JSON.stringify(window.DENTO_DEMO));
      Store.save();
    }
  };

  /* ---------------- استعلامات ---------------- */
  function patient(id) {
    for (var i = 0; i < DB.patients.length; i++) if (DB.patients[i].id === id) return DB.patients[i];
    return null;
  }
  function doctor(id) {
    for (var i = 0; i < DB.doctors.length; i++) if (DB.doctors[i].id === id) return DB.doctors[i];
    return DB.doctors[0];
  }
  function apptsOn(dateISO) {
    return DB.appointments.filter(function (a) { return a.date === dateISO; })
      .sort(function (a, b) { return a.time < b.time ? -1 : a.time > b.time ? 1 : 0; });
  }
  function apptsOf(pid) {
    return DB.appointments.filter(function (a) { return a.patientId === pid; })
      .sort(function (a, b) { return (a.date + a.time) < (b.date + b.time) ? 1 : -1; });
  }
  function paymentsOf(pid) {
    return DB.payments.filter(function (p) { return p.patientId === pid; })
      .sort(function (a, b) { return a.date < b.date ? 1 : -1; });
  }
  function paidTotal(pid) {
    return paymentsOf(pid).reduce(function (s, p) { return s + (+p.amount || 0); }, 0);
  }
  function planTotal(pid) {
    var p = patient(pid);
    if (!p) return 0;
    return (p.plan || []).filter(function (t) { return t.status !== 'proposed'; })
      .reduce(function (s, t) { return s + (+t.price || 0); }, 0);
  }
  function orthoOf(pid) {
    return DB.orthoCases.filter(function (o) { return o.patientId === pid; })[0] || null;
  }
  function balanceOf(pid) {
    var due = planTotal(pid) - paidTotal(pid);
    var o = orthoOf(pid);
    if (o) due += Math.max(0, (+o.total || 0) - (+o.paid || 0));
    return Math.round(due);
  }
  function sumBy(arr, f) { return arr.reduce(function (s, x) { return s + (+f(x) || 0); }, 0); }
  function monthKey(iso) { return String(iso).slice(0, 7); }
  function todayKey() { return todayISO().slice(0, 7); }
  function collectedOn(dateISO) {
    return sumBy(DB.payments.filter(function (p) { return p.date === dateISO; }), function (p) { return p.amount; });
  }
  function collectedMonth(mk) {
    return sumBy(DB.payments.filter(function (p) { return monthKey(p.date) === mk; }), function (p) { return p.amount; });
  }
  function totalOutstanding() {
    return DB.patients.reduce(function (s, p) { return s + Math.max(0, balanceOf(p.id)); }, 0);
  }
  function lowStock() {
    return DB.inventory.filter(function (i) { return +i.qty <= +i.min; });
  }
  function labReady() {
    return DB.labCases.filter(function (l) { return l.status === 'ready'; });
  }

  var STATUS_LABEL = {
    confirmed: ['مؤكد', 'wait'], waiting: ['في الانتظار', 'wait'], in_chair: ['على الكرسي', 'chair'],
    done: ['خلص', 'ok'], no_show: ['مجاش', 'no'], cancelled: ['ملغي', 'grey']
  };
  function apptPill(st) {
    var s = STATUS_LABEL[st] || ['—', 'grey'];
    return '<span class="pill ' + s[1] + '">' + s[0] + '</span>';
  }
  var METHOD_LABEL = { cash: 'كاش', instapay: 'إنستاباي', card: 'فيزا / ماستر' };
  var TOOTH_STATUS = {
    sound: ['سليم', '#DCE4F0'], caries: ['تسوس', '#D89A2E'], filled: ['حشو', '#2B6FC4'],
    rct: ['علاج عصب', '#6B4FBB'], crown: ['تاج', '#C8952F'], implant: ['زرعة', '#0E8C8C'],
    missing: ['مفقود', '#C2CAD6'], bridge: ['جسر', '#5A7CA3']
  };
  var PLAN_STATUS = {
    proposed: ['مقترح', 'grey'], accepted: ['مقبول', 'wait'], inprogress: ['جاري', 'chair'], done: ['خلص', 'ok']
  };

  /* ---------------- واجهة: توست وشيت ---------------- */
  var toastTimer = null;
  function toast(msg) {
    var el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }
  function openSheet(html) {
    $('#sheet-card').innerHTML = html;
    $('#sheet').classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }
  function closeSheet() {
    $('#sheet').classList.add('hidden');
    $('#sheet-card').innerHTML = '';
    document.body.style.overflow = '';
  }

  /* ---------------- الراوتر ---------------- */
  var UI = {
    calMonth: (function () { var d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); })(),
    calSel: todayISO(),
    ptab: 'overview',
    search: '',
    filter: 'all',
    labFilter: 'all',
    invSearch: '',
    rxSearch: ''
  };

  function route() {
    var h = String(location.hash || '#/today').replace(/^#\/?/, '');
    var parts = h.split('/');
    return { name: parts[0] || 'today', id: parts[1] || '', sub: parts[2] || '' };
  }

  function render() {
    var r = route();
    if (window.AUTH && !AUTH.ok()) {
      document.body.classList.add('locked');
      $('#app').innerHTML = AUTH.loginHTML();
      return;
    }
    document.body.classList.remove('locked');
    if (window.AUTH && !AUTH.can(r.name)) {
      $('#app').innerHTML = '<div class="empty" style="padding-top:44px"><div class="bold">الدور الحالي مش مسموح له بالصفحة دي</div>' +
        '<div class="tiny" style="margin-top:8px">تقدر تسجّل دخول بدور تاني من صفحة المزيد</div></div>';
      return;
    }
    var chip = document.getElementById('role-chip');
    if (chip && window.AUTH) chip.textContent = AUTH.label();
    var rline = document.getElementById('role-line');
    if (rline && window.AUTH) rline.textContent = AUTH.label() + ' — صلاحيات محدودة حسب الدور';
    var html = '';
    switch (r.name) {
      case 'calendar': html = viewCalendar(); break;
      case 'patients': html = viewPatients(); break;
      case 'patient': html = viewPatient(r.id, r.sub); break;
      case 'money': html = viewMoney(); break;
      case 'rx': html = viewRx(); break;
      case 'inventory': html = viewInventory(); break;
      case 'lab': html = viewLab(); break;
      case 'ortho': html = viewOrtho(); break;
      case 'reports': html = viewReports(); break;
      case 'more': html = viewMore(); break;
      default: html = viewToday();
    }
    $('#app').innerHTML = html;
    $$('.tabbar a').forEach(function (a) {
      var t = a.getAttribute('data-tab');
      var on = (t === r.name) || (t === 'patients' && r.name === 'patient') ||
        (t === 'more' && ['rx', 'inventory', 'lab', 'ortho'].indexOf(r.name) >= 0);
      a.classList.toggle('on', !!on);
    });
    window.scrollTo(0, 0);
  }

  function go(hash) { location.hash = hash; }

  /* ---------------- أحداث عامة ---------------- */
  document.addEventListener('click', function (e) {
    var t = e.target;
    while (t && t !== document.body) {
      if (t.getAttribute && t.getAttribute('data-action')) break;
      t = t.parentNode;
    }
    if (!t || t === document.body) return;
    var act = t.getAttribute('data-action');
    var id = t.getAttribute('data-id') || '';
    var val = t.getAttribute('data-val') || '';
    handleAction(act, id, val, t);
  });

  document.addEventListener('input', function (e) {
    var el = e.target;
    if (!el || !el.id) return;
    if (el.id === 'p-search') {
      UI.search = el.value;
      var list = $('#patients-list');
      if (list) list.innerHTML = patientRows();
    }
    if (el.id === 'inv-search') {
      UI.invSearch = el.value;
      var l2 = $('#inv-list');
      if (l2) l2.innerHTML = inventoryRows();
    }
  });

  document.addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target;
    if (f && f.getAttribute && f.getAttribute('data-form')) {
      handleForm(f.getAttribute('data-form'), f);
    }
  });

  window.addEventListener('hashchange', render);

  /* ---------------- إقلاع ---------------- */
  function boot() {
    Store.load();
    render();
    setTimeout(function () {
      var s = $('#splash');
      if (s && s.parentNode) s.parentNode.removeChild(s);
    }, 1300);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  /* نصدّر للوحدات التانية */
  window.DP = {
    get DB() { return DB; },
    Store: Store, UI: UI, render: render, go: go, toast: toast,
    openSheet: openSheet, closeSheet: closeSheet, route: route,
    esc: esc, money: money, moneyTxt: moneyTxt, fmtNum: fmtNum, pad: pad,
    todayISO: todayISO, isoOf: isoOf, parseISO: parseISO, addDays: addDays,
    fmtDate: fmtDate, fmtDateShort: fmtDateShort, fmtTime: fmtTime, relDays: relDays,
    daysBetween: daysBetween, initials: initials, avatarClass: avatarClass,
    patient: patient, doctor: doctor, apptsOn: apptsOn, apptsOf: apptsOf,
    paymentsOf: paymentsOf, paidTotal: paidTotal, planTotal: planTotal, balanceOf: balanceOf,
    orthoOf: orthoOf, collectedOn: collectedOn, collectedMonth: collectedMonth,
    totalOutstanding: totalOutstanding, lowStock: lowStock, labReady: labReady,
    sumBy: sumBy, monthKey: monthKey, todayKey: todayKey,
    apptPill: apptPill, STATUS_LABEL: STATUS_LABEL, METHOD_LABEL: METHOD_LABEL,
    TOOTH_STATUS: TOOTH_STATUS, PLAN_STATUS: PLAN_STATUS, AR_MONTHS: AR_MONTHS, AR_DAYS: AR_DAYS, AR_DAYS_SHORT: AR_DAYS_SHORT
  };
})();
/* ============================================================
   Dento Pro — views: اليوم / التقويم / المرضى
   ============================================================ */
(function () {
  'use strict';
  var D = window.DP;

  function statCard(icon, cls, val, lab, delta) {
    return '<div class="kpi"><div class="k-top"><div class="k-ico ' + cls + '">' + icon + '</div></div>' +
      '<div class="k-val num">' + val + '</div><div class="k-lab">' + lab + '</div>' +
      (delta ? '<div class="k-delta ' + (delta[1] || '') + '">' + delta[0] + '</div>' : '') + '</div>';
  }

  var IC = {
    cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="3.4"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>',
    cash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="6" width="19" height="12" rx="3.2"/><circle cx="12" cy="12" r="2.6"/></svg>',
    people: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.4"/><path d="M2.8 20c.6-3.4 3.2-5.4 6.2-5.4s5.6 2 6.2 5.4"/><path d="M16.5 5.2a3.4 3.4 0 0 1 0 6.4M18 14.9c2 .7 3.2 2.5 3.4 5.1"/></svg>',
    flask: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6M10 3v6.2L5.4 18a2.4 2.4 0 0 0 2.1 3.5h9a2.4 2.4 0 0 0 2.1-3.5L14 9.2V3"/><path d="M7.6 15h8.8"/></svg>',
    box: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8.2 12 3 3 8.2v7.6L12 21l9-5.2z"/><path d="M3.4 8.4 12 13.6l8.6-5.2M12 13.6V21"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.6"/><path d="M12 7.6V12l3 1.9"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5.5v13M5.5 12h13"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m16.5 16.5 4 4"/></svg>',
    tooth: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c2-.6 4.2-.4 5.6 1 1.6 1.5 2.4 3.6 2.4 5.8 0 1.7-.5 2.9-1.1 4-.6 1.2-.7 2-.4 3.1.5 2.2.2 4.3-.9 5.1-1.2.9-2 0-2.5-1.4-.6-1.7-1.2-3-1.9-3.5-.5-.4-1.4-.4-1.9 0-.7.5-1.3 1.8-1.9 3.5-.5 1.4-1.3 2.3-2.5 1.4-1.1-.8-1.4-2.9-.9-5.1.3-1.1.2-1.9-.4-3.1-.6-1.1-1.1-2.3-1.1-4 0-2.2.8-4.3 2.4-5.8C7.8 2.6 10 2.4 12 3z"/></svg>'
  };

  /* ==================== اليوم ==================== */
  window.viewToday = function () {
    var t = D.todayISO();
    var list = D.apptsOn(t);
    var done = list.filter(function (a) { return a.status === 'done'; });
    var collected = D.collectedOn(t);
    var low = D.lowStock();
    var ready = D.labReady();
    var nextAppt = list.filter(function (a) { return a.status === 'confirmed' || a.status === 'waiting'; })[0];
    var dueSoon = D.DB.orthoCases.filter(function (o) {
      return o.status === 'active' && o.next && D.daysBetween(t, o.next) >= 0 && D.daysBetween(t, o.next) <= 7;
    });

    var alerts = '';
    if (ready.length) alerts += '<a class="alert-chip info" href="#/lab">' + IC.flask + ' <b>' + ready.length + '</b> حالات معمل جاهزة للتسليم</a>';
    if (low.length) alerts += '<a class="alert-chip" href="#/inventory">' + IC.box + ' <b>' + low.length + '</b> أصناف وصلت للحد الأدنى</a>';
    if (dueSoon.length) alerts += '<a class="alert-chip ok" href="#/ortho">' + IC.cal + ' <b>' + dueSoon.length + '</b> متابعة تقويم هذا الأسبوع</a>';

    var rows = list.length ? list.map(function (a) {
      var p = D.patient(a.patientId);
      var doc = D.doctor(a.doctorId);
      return '<div class="row appt-row" data-action="appt-open" data-id="' + a.id + '">' +
        '<div class="tmb"><b class="num">' + D.fmtTime(a.time).split(' ')[0] + '</b><span>' + D.fmtTime(a.time).split(' ')[1] + '</span></div>' +
        '<div class="r-main"><div class="r-title">' + D.esc(p ? p.name : '—') + '</div>' +
        '<div class="r-sub">' + D.esc(a.type) + '<span class="dot-sep"></span>' + D.esc(doc.name) + '</div></div>' +
        '<div class="r-end">' + D.apptPill(a.status) + '<span class="tiny muted num">' + D.moneyTxt(a.price) + '</span></div>' +
        '</div>';
    }).join('') : '<div class="empty">' + IC.cal + '<div>مفيش مواعيد محجوزة النهاردة</div><div class="tiny">اضغط + لحجز موعد جديد</div></div>';

    return '' +
      '<div class="hero">' +
      '<div class="h-date">' + D.fmtDate(t, true) + '</div>' +
      '<div class="h-title">أهلاً د. كريم</div>' +
      '<div class="h-stats">' +
      '<div class="h-stat"><b class="num">' + list.length + '</b><span>مواعيد النهاردة</span></div>' +
      '<div class="h-stat"><b class="num">' + done.length + '</b><span>خلصوا</span></div>' +
      '<div class="h-stat gold"><b class="num">' + D.fmtNum(collected) + '</b><span>محصّل النهاردة (ج.م)</span></div>' +
      '</div></div>' +

      (alerts ? '<div class="alerts" style="margin-top:12px">' + alerts + '</div>' : '') +

      '<div class="kpis" style="margin-top:12px">' +
      statCard(IC.cash, 'gold', D.fmtNum(D.totalOutstanding()) + ' <span class="egp">ج.م</span>', 'إجمالي المتأخرات') +
      statCard(IC.people, '', D.DB.patients.length, 'ملفات المرضى') +
      statCard(IC.flask, 'green', ready.length, 'معمل جاهز') +
      statCard(IC.box, 'red', low.length, 'أصناف ناقصة') +
      '</div>' +

      (nextAppt ? '<div class="sec-title">الجاي حالًا</div>' +
        '<div class="card next-card" data-action="appt-open" data-id="' + nextAppt.id + '">' +
        '<div class="flex-between"><div><div class="bold">' + D.esc(D.patient(nextAppt.patientId).name) + '</div>' +
        '<div class="small muted">' + D.esc(nextAppt.type) + ' — ' + D.fmtTime(nextAppt.time) + '</div></div>' +
        '<div class="right"><div class="pill gold">' + D.fmtTime(nextAppt.time) + '</div></div></div>' +
        '<div class="hr"></div><div class="flex-between"><span class="small muted">مع ' + D.esc(D.doctor(nextAppt.doctorId).name) + '</span>' +
        '<span class="small bold num">' + D.money(nextAppt.price) + '</span></div></div>' : '') +

      '<div class="sec-title">جدول النهاردة<span class="link" data-action="go-cal">التقويم</span></div>' +
      '<div class="list">' + rows + '</div>';
  };

  /* ==================== التقويم ==================== */
  window.viewCalendar = function () {
    var m = D.UI.calMonth;
    var y = m.getFullYear(), mo = m.getMonth();
    var first = new Date(y, mo, 1);
    var startDow = first.getDay();
    var daysInMonth = new Date(y, mo + 1, 0).getDate();
    var todayS = D.todayISO();

    var cells = '';
    for (var i = 0; i < startDow; i++) cells += '<div class="cal-cell empty"></div>';
    for (var d = 1; d <= daysInMonth; d++) {
      var ds = y + '-' + D.pad(mo + 1) + '-' + D.pad(d);
      var appts = D.apptsOn(ds);
      var cls = 'cal-cell';
      if (ds === todayS) cls += ' today';
      if (ds === D.UI.calSel) cls += ' sel';
      var dots = '';
      for (var k = 0; k < Math.min(appts.length, 3); k++) dots += '<i></i>';
      cells += '<button class="' + cls + '" data-action="cal-day" data-id="' + ds + '"><span>' + d + '</span>' +
        (appts.length ? '<span class="dts">' + dots + '</span>' : '') + '</button>';
    }

    var sel = D.UI.calSel;
    var selList = D.apptsOn(sel);
    var selRows = selList.length ? selList.map(function (a) {
      var p = D.patient(a.patientId);
      return '<div class="row" data-action="appt-open" data-id="' + a.id + '">' +
        '<div class="tmb"><b class="num">' + D.fmtTime(a.time).split(' ')[0] + '</b><span>' + D.fmtTime(a.time).split(' ')[1] + '</span></div>' +
        '<div class="r-main"><div class="r-title">' + D.esc(p ? p.name : '—') + '</div>' +
        '<div class="r-sub">' + D.esc(a.type) + '<span class="dot-sep"></span>' + D.esc(D.doctor(a.doctorId).name) + '</div></div>' +
        '<div class="r-end">' + D.apptPill(a.status) + '</div></div>';
    }).join('') : '<div class="empty">' + IC.cal + '<div>مفيش مواعيد في اليوم ده</div></div>';

    return '' +
      '<div class="page-head"><div><h1>التقويم</h1><div class="sub">مواعيد الشهر — اضغط على أي يوم</div></div>' +
      '<button class="btn sm ghost" data-action="cal-today">النهاردة</button></div>' +

      '<div class="card">' +
      '<div class="cal-head"><div class="m">' + D.AR_MONTHS[mo] + ' ' + y + '</div>' +
      '<div class="cal-nav"><button data-action="cal-prev" aria-label="السابق">›</button><button data-action="cal-next" aria-label="التالي">‹</button></div></div>' +
      '<div class="cal-grid">' + D.AR_DAYS_SHORT.map(function (x) { return '<div class="cal-dow">' + x + '</div>'; }).join('') + cells + '</div>' +
      '</div>' +

      '<div class="sec-title">' + D.fmtDate(sel, true) + '<span class="link">' + selList.length + ' مواعيد</span></div>' +
      '<div class="list">' + selRows + '</div>' +
      '<div style="height:8px"></div>' +
      '<button class="btn block gold" data-action="book" data-id="">' + IC.plus + ' حجز موعد في اليوم ده</button>';
  };

  /* ==================== المرضى ==================== */
  function matchesFilter(p, f) {
    if (f === 'all') return true;
    if (f === 'due') return D.balanceOf(p.id) > 0;
    if (f === 'ortho') return !!D.orthoOf(p.id);
    if (f === 'today') return D.apptsOn(D.todayISO()).some(function (a) { return a.patientId === p.id; });
    return true;
  }

  window.patientRows = function () {
    var q = String(D.UI.search || '').trim().toLowerCase();
    var f = D.UI.filter;
    var list = D.DB.patients.filter(function (p) {
      if (!matchesFilter(p, f)) return false;
      if (!q) return true;
      return (p.name + ' ' + p.phone + ' ' + p.area).toLowerCase().indexOf(q) >= 0;
    });
    if (!list.length) return '<div class="empty">' + IC.people + '<div>مفيش نتائج</div></div>';
    return list.map(function (p) {
      var bal = D.balanceOf(p.id);
      var o = D.orthoOf(p.id);
      var lastAppt = D.apptsOf(p.id).filter(function(a){return a.date <= D.todayISO();})[0];
      return '<div class="row" data-action="go" data-val="#/patient/' + p.id + '">' +
        '<div class="avatar ' + D.avatarClass(p.id) + '">' + D.esc(D.initials(p.name)) + '</div>' +
        '<div class="r-main"><div class="r-title">' + D.esc(p.name) + (o ? ' <span class="pill navy">تقويم</span>' : '') + '</div>' +
        '<div class="r-sub">' + D.esc(p.phone) + '<span class="dot-sep"></span>' + p.age + ' سنة<span class="dot-sep"></span>' + D.esc(p.area) + '</div></div>' +
        '<div class="r-end">' + (bal > 0 ? '<span class="pill no">' + D.fmtNum(bal) + ' ج.م</span>' : '<span class="pill ok">مسدد</span>') +
        '<span class="tiny muted">' + (lastAppt ? D.fmtDateShort(lastAppt.date) : '—') + '</span></div></div>';
    }).join('');
  };

  window.viewPatients = function () {
    var total = D.DB.patients.length;
    var due = D.DB.patients.filter(function (p) { return D.balanceOf(p.id) > 0; }).length;
    return '' +
      '<div class="page-head"><div><h1>المرضى</h1><div class="sub">' + total + ' ملف — ' + due + ' عليهم متأخرات</div></div>' +
      '<button class="btn sm gold" data-action="new-patient">' + IC.plus + ' مريض</button></div>' +
      '<div class="search">' + IC.search + '<input id="p-search" placeholder="ابحث بالاسم أو التليفون أو المنطقة" value="' + D.esc(D.UI.search) + '"></div>' +
      '<div class="chips" style="margin-top:10px">' +
      ['all:الكل', 'today:عندهم موعد النهاردة', 'due:عليهم متأخرات', 'ortho:تقويم'].map(function (x) {
        var k = x.split(':')[0];
        return '<button class="chip ' + (D.UI.filter === k ? 'on' : '') + '" data-action="p-filter" data-id="' + k + '">' + x.split(':')[1] + '</button>';
      }).join('') + '</div>' +
      '<div class="list" id="patients-list">' + patientRows() + '</div>';
  };
})();
/* ============================================================
   Dento Pro — ملف المريض (نظرة عامة / الأسنان / الخطة / المدفوعات / الروشتات / المواعيد)
   ============================================================ */
(function () {
  'use strict';
  var D = window.DP;

  var UPPER_R = ['18', '17', '16', '15', '14', '13', '12', '11'];
  var UPPER_L = ['21', '22', '23', '24', '25', '26', '27', '28'];
  var LOWER_R = ['48', '47', '46', '45', '44', '43', '42', '41'];
  var LOWER_L = ['31', '32', '33', '34', '35', '36', '37', '38'];

  function toothEl(p, n) {
    var st = (p.chart && p.chart[n]) || 'sound';
    var label = D.TOOTH_STATUS[st] ? D.TOOTH_STATUS[st][0] : 'سليم';
    return '<button class="tooth s-' + st + '" data-action="tooth" data-id="' + p.id + '|' + n + '" title="' + n + ' — ' + label + '">' +
      '<span class="tn num">' + n + '</span><span class="ti"></span></button>';
  }

  function chartHtml(p) {
    var counts = {};
    Object.keys(p.chart || {}).forEach(function (n) {
      var st = p.chart[n];
      counts[st] = (counts[st] || 0) + 1;
    });
    var legend = Object.keys(D.TOOTH_STATUS).map(function (k) {
      return '<span><i style="background:' + D.TOOTH_STATUS[k][1] + '"></i>' + D.TOOTH_STATUS[k][0] + (counts[k] ? ' (' + counts[k] + ')' : '') + '</span>';
    }).join('');

    return '<div class="tooth-wrap">' +
      '<div class="arch-pair"><div class="tooth-arch">' + UPPER_R.map(function (n) { return toothEl(p, n); }).join('') + '</div>' +
      '<div class="tooth-arch">' + UPPER_L.map(function (n) { return toothEl(p, n); }).join('') + '</div></div>' +
      '<div class="arch-gap"><span>الفك العلوي</span></div>' +
      '<div class="arch-pair"><div class="tooth-arch">' + LOWER_R.map(function (n) { return toothEl(p, n); }).join('') + '</div>' +
      '<div class="tooth-arch">' + LOWER_L.map(function (n) { return toothEl(p, n); }).join('') + '</div></div>' +
      '<div class="arch-gap"><span>الفك السفلي</span></div>' +
      '</div>' +
      '<div class="legend">' + legend + '</div>' +
      '<div class="tiny muted" style="margin-top:8px;text-align:center">اضغط على أي سن لتغيير حالته</div>';
  }

  function tabOverview(p) {
    var appts = D.apptsOf(p.id);
    var pays = D.paymentsOf(p.id);
    var plan = p.plan || [];
    var doneItems = plan.filter(function (t) { return t.status === 'done'; }).length;
    var labs = D.DB.labCases.filter(function (l) { return l.patientId === p.id; });
    var rxs = D.DB.prescriptions.filter(function (r) { return r.patientId === p.id; });
    var last = appts.filter(function (a) { return a.date <= D.todayISO(); })[0];
    var next = appts.filter(function (a) { return a.date >= D.todayISO() && a.status !== 'done' && a.status !== 'cancelled'; })
      .sort(function (a, b) { return (a.date + a.time) < (b.date + b.time) ? -1 : 1; })[0];

    return '<div class="card">' +
      '<div class="grid-2">' +
      '<div class="mini"><b class="num">' + appts.length + '</b><span>زيارة مسجلة</span></div>' +
      '<div class="mini"><b class="num">' + (last ? D.fmtDateShort(last.date) : '—') + '</b><span>آخر زيارة</span></div>' +
      '<div class="mini"><b class="num">' + D.money(planTotalLocal(p)) + '</b><span>إجمالي خطة العلاج</span></div>' +
      '<div class="mini"><b class="num">' + D.money(D.paidTotal(p.id)) + '</b><span>المدفوع</span></div>' +
      '</div>' +
      '<div class="hr"></div>' +
      '<div class="flex-between"><span class="small muted">المتبقي على المريض</span>' +
      '<span class="bold num" style="color:' + (D.balanceOf(p.id) > 0 ? 'var(--bad)' : 'var(--ok)') + '">' + D.money(Math.max(0, D.balanceOf(p.id))) + '</span></div>' +
      '</div>' +

      (next ? '<div class="sec-title">الموعد الجاي</div><div class="card" data-action="appt-open" data-id="' + next.id + '">' +
        '<div class="flex-between"><div><b>' + D.fmtDate(next.date, true) + '</b><div class="small muted">' + D.fmtTime(next.time) + ' — ' + D.esc(next.type) + '</div></div>' +
        D.apptPill(next.status) + '</div></div>' : '') +

      '<div class="sec-title">ملاحظات طبية</div>' +
      '<div class="card"><div class="small">' +
      (p.chronic ? '<div><span class="tag alert">حالة مزمنة</span> ' + D.esc(p.chronic) + '</div>' : '<div class="muted">مفيش أمراض مزمنة مسجلة</div>') +
      (p.notes ? '<div style="margin-top:8px">' + D.esc(p.notes) + '</div>' : '') +
      '</div></div>' +

      '<div class="sec-title">نشاط سريع<span class="link">' + plan.length + ' بند علاج</span></div>' +
      '<div class="card">' +
      '<div class="stat-line"><span class="l">' + D.esc('بنود خطة العلاج') + '</span><span class="v num">' + doneItems + ' / ' + plan.length + ' مكتمل</span></div>' +
      '<div class="progress" style="margin:6px 0 10px"><i style="width:' + (plan.length ? Math.round(doneItems / plan.length * 100) : 0) + '%"></i></div>' +
      '<div class="stat-line"><span class="l">روشتات</span><span class="v num">' + rxs.length + '</span></div>' +
      '<div class="stat-line"><span class="l">حالات معمل</span><span class="v num">' + labs.length + '</span></div>' +
      '<div class="stat-line"><span class="l">مدفوعات</span><span class="v num">' + pays.length + '</span></div>' +
      '</div>';
  }

  function planTotalLocal(p) {
    return (p.plan || []).filter(function (t) { return t.status !== 'proposed'; })
      .reduce(function (s, t) { return s + (+t.price || 0); }, 0);
  }

  function tabPlan(p) {
    var plan = p.plan || [];
    var total = planTotalLocal(p);
    var done = plan.filter(function (t) { return t.status === 'done'; }).reduce(function (s, t) { return s + (+t.price || 0); }, 0);
    var rows = plan.length ? plan.map(function (t) {
      var st = D.PLAN_STATUS[t.status] || ['—', 'grey'];
      return '<tr><td><b>' + D.esc(t.procedure) + '</b>' + (t.tooth && t.tooth !== '—' ? '<div class="tiny muted">سن ' + D.esc(t.tooth) + '</div>' : '') + '</td>' +
        '<td class="num nowrap">' + D.moneyTxt(t.price) + '</td>' +
        '<td><button class="pill ' + st[1] + '" data-action="plan-status" data-id="' + p.id + '|' + t.id + '">' + st[0] + '</button></td></tr>';
    }).join('') : '<tr><td colspan="3" class="muted small">مفيش بنود في الخطة</td></tr>';

    return '<div class="card">' +
      '<div class="flex-between"><div><div class="small muted">إجمالي الخطة</div><div class="bold num" style="font-size:1.1rem">' + D.money(total) + '</div></div>' +
      '<div class="right"><div class="small muted">منفّذ</div><div class="bold num" style="font-size:1.1rem;color:var(--ok)">' + D.money(done) + '</div></div></div>' +
      '<div class="progress gold" style="margin-top:10px"><i style="width:' + (total ? Math.round(done / total * 100) : 0) + '%"></i></div>' +
      '</div>' +
      '<div class="card"><table class="tbl"><thead><tr><th>الإجراء</th><th>السعر</th><th>الحالة</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div style="height:10px"></div>' +
      '<button class="btn block ghost" data-action="add-plan" data-id="' + p.id + '">+ إضافة بند للخطة</button>';
  }

  function tabPayments(p) {
    var pays = D.paymentsOf(p.id);
    var total = D.paidTotal(p.id);
    var bal = Math.max(0, D.balanceOf(p.id));
    var rows = pays.length ? pays.map(function (x) {
      return '<div class="row"><div class="avatar a5"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12.5l4 4 10-10"/></svg></div>' +
        '<div class="r-main"><div class="r-title">' + D.moneyTxt(x.amount) + '</div>' +
        '<div class="r-sub">' + D.fmtDateShort(x.date) + '<span class="dot-sep"></span>' + (D.METHOD_LABEL[x.method] || x.method) + '<span class="dot-sep"></span>' + D.esc(x.kind) + '</div></div>' +
        '<div class="r-end"><span class="tiny muted">' + D.esc(x.note || '') + '</span></div></div>';
    }).join('') : '<div class="empty">مفيش مدفوعات مسجلة</div>';

    return '<div class="card"><div class="grid-2">' +
      '<div class="mini"><b class="num">' + D.money(total) + '</b><span>إجمالي المدفوع</span></div>' +
      '<div class="mini"><b class="num" style="color:' + (bal ? 'var(--bad)' : 'var(--ok)') + '">' + D.money(bal) + '</b><span>المتبقي</span></div>' +
      '</div><div style="height:10px"></div>' +
      '<button class="btn block gold" data-action="add-payment" data-id="' + p.id + '">+ تسجيل دفعة</button></div>' +
      '<div class="sec-title">سجل المدفوعات</div><div class="list">' + rows + '</div>';
  }

  function tabRx(p) {
    var rxs = D.DB.prescriptions.filter(function (r) { return r.patientId === p.id; })
      .sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    var rows = rxs.length ? rxs.map(function (r) {
      return '<div class="row" data-action="rx-open" data-id="' + r.id + '">' +
        '<div class="avatar a3"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M9 3.5h6a3 3 0 0 1 3 3V20a1 1 0 0 1-1.5.9L12 18l-4.5 2.9A1 1 0 0 1 6 20V6.5a3 3 0 0 1 3-3z"/></svg></div>' +
        '<div class="r-main"><div class="r-title">' + D.esc(r.diagnosis) + '</div>' +
        '<div class="r-sub">' + D.fmtDateShort(r.date) + '<span class="dot-sep"></span>' + r.drugs.length + ' دواء<span class="dot-sep"></span>' + D.esc(D.doctor(r.doctorId).name) + '</div></div>' +
        '<div class="r-end"><span class="pill navy">عرض</span></div></div>';
    }).join('') : '<div class="empty">مفيش روشتات</div>';
    return '<div class="list">' + rows + '</div><div style="height:10px"></div>' +
      '<button class="btn block ghost" data-action="new-rx" data-id="' + p.id + '">+ روشتة جديدة</button>';
  }

  function tabAppts(p) {
    var list = D.apptsOf(p.id);
    if (!list.length) return '<div class="empty">مفيش مواعيد</div>';
    return '<div class="list">' + list.map(function (a) {
      return '<div class="row" data-action="appt-open" data-id="' + a.id + '">' +
        '<div class="tmb"><b class="num">' + a.date.slice(8) + '</b><span>' + D.AR_MONTHS[+a.date.slice(5, 7) - 1].slice(0, 4) + '</span></div>' +
        '<div class="r-main"><div class="r-title">' + D.esc(a.type) + '</div>' +
        '<div class="r-sub">' + D.fmtTime(a.time) + '<span class="dot-sep"></span>' + D.esc(D.doctor(a.doctorId).name) + '</div></div>' +
        '<div class="r-end">' + D.apptPill(a.status) + '</div></div>';
    }).join('') + '</div>';
  }

  window.viewPatient = function (id, sub) {
    var p = D.patient(id);
    if (!p) return '<div class="empty">مريض غير موجود</div>';
    var tab = sub || 'overview';
    var tabs = [
      ['overview', 'نظرة عامة'], ['teeth', 'خريطة الأسنان'], ['plan', 'خطة العلاج'],
      ['payments', 'المدفوعات'], ['rx', 'الروشتات'], ['appts', 'المواعيد']
    ];
    var body = tab === 'teeth' ? chartHtml(p) : tab === 'plan' ? tabPlan(p) :
      tab === 'payments' ? tabPayments(p) : tab === 'rx' ? tabRx(p) :
        tab === 'appts' ? tabAppts(p) : tabOverview(p);

    var bal = D.balanceOf(p.id);
    return '' +
      '<div class="card patient-head">' +
      '<div class="flex-between" style="align-items:flex-start">' +
      '<div style="display:flex;gap:12px;align-items:center;min-width:0">' +
      '<div class="avatar lg ' + D.avatarClass(p.id) + '">' + D.esc(D.initials(p.name)) + '</div>' +
      '<div style="min-width:0"><div class="bold" style="font-size:1.02rem">' + D.esc(p.name) + '</div>' +
      '<div class="small muted">' + p.age + ' سنة<span class="dot-sep"></span>' + (p.gender === 'f' ? 'أنثى' : 'ذكر') + '<span class="dot-sep"></span>' + D.esc(p.area) + '</div>' +
      '<a class="small num" href="tel:' + D.esc(p.phone) + '" style="color:var(--navy-3);display:inline-block;margin-top:2px">' + D.esc(p.phone) + '</a></div>' +
      '</div>' +
      '<div class="right"><span class="pill ' + (bal > 0 ? 'no' : 'ok') + '">' + (bal > 0 ? D.fmtNum(bal) + ' ج.م متبقي' : 'حسابه مسدد') + '</span></div>' +
      '</div>' +
      (p.allergies && p.allergies.length ? '<div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap">' +
        p.allergies.map(function (a) { return '<span class="tag alert">⚠ حساسية: ' + D.esc(a) + '</span>'; }).join('') + '</div>' : '') +
      '<div class="hr"></div>' +
      '<div style="display:flex;gap:8px">' +
      '<button class="btn sm ghost" style="flex:1" data-action="book" data-id="' + p.id + '">حجز موعد</button>' +
      '<button class="btn sm ghost" style="flex:1" data-action="add-payment" data-id="' + p.id + '">دفعة</button>' +
      '<button class="btn sm ghost" style="flex:1" data-action="new-rx" data-id="' + p.id + '">روشتة</button>' +
      '</div>' +
      '<div style="display:flex;gap:8px;margin-top:8px">' +
      '<button class="btn sm line" style="flex:1" data-action="wa-followup" data-id="' + p.id + '">واتساب متابعة</button>' +
      '<button class="btn sm line" style="flex:1" data-action="print-invoice" data-id="' + p.id + '">فاتورة PDF</button>' +
      '</div></div>' +

      '<div class="tabs">' + tabs.map(function (t) {
        return '<button class="' + (tab === t[0] ? 'on' : '') + '" data-action="ptab" data-id="' + p.id + '|' + t[0] + '">' + t[1] + '</button>';
      }).join('') + '</div>' +
      '<div style="height:12px"></div>' + body;
  };
})();
/* ============================================================
   Dento Pro — views: الفلوس / الروشتات / المخزون / المعمل / التقويم / المزيد
   ============================================================ */
(function () {
  'use strict';
  var D = window.DP;

  /* ==================== الفلوس ==================== */
  window.viewMoney = function () {
    var mk = D.todayKey();
    var monthPay = D.DB.payments.filter(function (p) { return D.monthKey(p.date) === mk; });
    var monthTotal = D.sumBy(monthPay, function (p) { return p.amount; });
    var todayTotal = D.collectedOn(D.todayISO());
    var byMethod = { cash: 0, instapay: 0, card: 0 };
    monthPay.forEach(function (p) { byMethod[p.method] = (byMethod[p.method] || 0) + (+p.amount || 0); });

    var last7 = [];
    for (var i = 6; i >= 0; i--) {
      var ds = D.isoOf(D.addDays(new Date(), -i));
      last7.push({ d: ds, v: D.collectedOn(ds) });
    }
    var max7 = Math.max.apply(null, last7.map(function (x) { return x.v; }).concat([1]));

    var recent = D.DB.payments.slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; }).slice(0, 10);
    var debtors = D.DB.patients.map(function (p) { return { p: p, b: D.balanceOf(p.id) }; })
      .filter(function (x) { return x.b > 0; }).sort(function (a, b) { return b.b - a.b; }).slice(0, 5);

    var methodRow = function (k, label, color) {
      var v = byMethod[k] || 0;
      var pct = monthTotal ? Math.round(v / monthTotal * 100) : 0;
      return '<div class="stat-line"><span class="l"><i style="width:9px;height:9px;border-radius:3px;display:inline-block;background:' + color + '"></i>' + label + '</span>' +
        '<span class="v num">' + D.moneyTxt(v) + ' <span class="tiny muted">' + pct + '%</span></span></div>';
    };

    return '' +
      '<div class="page-head"><div><h1>الفلوس</h1><div class="sub">تحصيل ومتابعة مدفوعات العيادة</div></div></div>' +
      '<div class="card" style="background:linear-gradient(150deg,#16457F,#0B2A5B);color:#fff;border:0">' +
      '<div class="small" style="color:rgba(255,255,255,.65)">تحصيل شهر ' + D.AR_MONTHS[new Date().getMonth()] + '</div>' +
      '<div style="font-size:1.7rem;font-weight:700;margin-top:2px">' + D.fmtNum(monthTotal) + ' <span style="font-size:.9rem;color:var(--gold-2)">ج.م</span></div>' +
      '<div class="hr" style="background:rgba(255,255,255,.14)"></div>' +
      '<div class="flex-between"><span class="small" style="color:rgba(255,255,255,.7)">تحصيل النهاردة</span><b class="num">' + D.moneyTxt(todayTotal) + '</b></div>' +
      '<div class="flex-between" style="margin-top:6px"><span class="small" style="color:rgba(255,255,255,.7)">عدد الدفعات</span><b class="num">' + monthPay.length + '</b></div>' +
      '</div>' +

      '<div class="kpis" style="margin-top:12px">' +
      '<div class="kpi"><div class="k-top"><div class="k-ico red"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.5v19M17 6.5H9.6a3.6 3.6 0 0 0 0 7.2h4.8a3.6 3.6 0 0 1 0 7.2H6.5"/></svg></div></div><div class="k-val num">' + D.fmtNum(D.totalOutstanding()) + '</div><div class="k-lab">إجمالي المتأخرات (ج.م)</div></div>' +
      '<div class="kpi"><div class="k-top"><div class="k-ico green"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12.5l5 5 10-11"/></svg></div></div><div class="k-val num">' + D.DB.patients.filter(function (p) { return D.balanceOf(p.id) <= 0; }).length + '</div><div class="k-lab">مرضى حسابهم مسدد</div></div>' +
      '</div>' +

      '<div class="sec-title">آخر 7 أيام</div>' +
      '<div class="card"><div class="bars">' + last7.map(function (x, i) {
        var h = Math.max(4, Math.round(x.v / max7 * 84));
        return '<div class="b ' + (i === last7.length - 1 ? 'gold' : '') + '"><i style="height:' + h + 'px"></i><span>' + D.AR_DAYS_SHORT[D.parseISO(x.d).getDay()] + '</span></div>';
      }).join('') + '</div></div>' +

      '<div class="sec-title">طرق الدفع (الشهر ده)</div>' +
      '<div class="card">' + methodRow('cash', 'كاش', '#123C74') + methodRow('instapay', 'إنستاباي', '#0E8C8C') + methodRow('card', 'فيزا / ماستر', '#C8952F') + '</div>' +

      '<div class="sec-title">أكبر المتأخرات<span class="link" data-action="go" data-val="#/patients">كل المرضى</span></div>' +
      '<div class="list">' + (debtors.length ? debtors.map(function (x) {
        return '<div class="row" data-action="go" data-val="#/patient/' + x.p.id + '">' +
          '<div class="avatar ' + D.avatarClass(x.p.id) + '">' + D.esc(D.initials(x.p.name)) + '</div>' +
          '<div class="r-main"><div class="r-title">' + D.esc(x.p.name) + '</div><div class="r-sub">' + D.esc(x.p.phone) + '</div></div>' +
          '<div class="r-end"><span class="pill no">' + D.fmtNum(x.b) + ' ج.م</span></div></div>';
      }).join('') : '<div class="empty">مفيش متأخرات 👌</div>') + '</div>' +

      '<div class="sec-title">آخر المدفوعات</div>' +
      '<div class="list">' + recent.map(function (x) {
        var p = D.patient(x.patientId);
        return '<div class="row"><div class="r-main"><div class="r-title">' + D.esc(p ? p.name : '—') + '</div>' +
          '<div class="r-sub">' + D.fmtDateShort(x.date) + '<span class="dot-sep"></span>' + (D.METHOD_LABEL[x.method] || x.method) + '<span class="dot-sep"></span>' + D.esc(x.note || x.kind) + '</div></div>' +
          '<div class="r-end"><b class="num small">' + D.moneyTxt(x.amount) + '</b></div></div>';
      }).join('') + '</div>';
  };

  /* ==================== الروشتات ==================== */
  window.viewRx = function () {
    var list = D.DB.prescriptions.slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    var q = String(D.UI.rxSearch || '').trim();
    if (q) list = list.filter(function (r) {
      var p = D.patient(r.patientId);
      return ((p ? p.name : '') + ' ' + r.diagnosis).indexOf(q) >= 0;
    });
    return '' +
      '<div class="page-head"><div><h1>الروشتات</h1><div class="sub">' + D.DB.prescriptions.length + ' روشتة محفوظة</div></div>' +
      '<button class="btn sm gold" data-action="new-rx" data-id="">+ روشتة</button></div>' +
      '<div class="list">' + (list.length ? list.map(function (r) {
        var p = D.patient(r.patientId);
        return '<div class="row" data-action="rx-open" data-id="' + r.id + '">' +
          '<div class="avatar a3"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M9 3.5h6a3 3 0 0 1 3 3V20a1 1 0 0 1-1.5.9L12 18l-4.5 2.9A1 1 0 0 1 6 20V6.5a3 3 0 0 1 3-3z"/></svg></div>' +
          '<div class="r-main"><div class="r-title">' + D.esc(p ? p.name : '—') + '</div>' +
          '<div class="r-sub">' + D.esc(r.diagnosis) + '</div>' +
          '<div class="r-sub">' + D.fmtDateShort(r.date) + '<span class="dot-sep"></span>' + r.drugs.length + ' دواء</div></div>' +
          '<div class="r-end"><span class="pill navy">عرض</span></div></div>';
      }).join('') : '<div class="empty">مفيش روشتات</div>') + '</div>';
  };

  /* ==================== المخزون ==================== */
  window.inventoryRows = function () {
    var q = String(D.UI.invSearch || '').trim().toLowerCase();
    var list = D.DB.inventory.filter(function (i) {
      return !q || (i.name + ' ' + i.cat + ' ' + i.supplier).toLowerCase().indexOf(q) >= 0;
    });
    if (!list.length) return '<div class="empty">مفيش أصناف بالاسم ده</div>';
    return list.map(function (i) {
      var low = +i.qty <= +i.min;
      var pct = Math.min(100, Math.round(+i.qty / Math.max(1, +i.min * 2) * 100));
      return '<div class="card" style="padding:12px">' +
        '<div class="flex-between"><div style="min-width:0"><div class="bold small">' + D.esc(i.name) + '</div>' +
        '<div class="tiny muted">' + D.esc(i.cat) + ' — ' + D.esc(i.supplier) + (i.expiry ? ' — صلاحية ' + i.expiry : '') + '</div></div>' +
        '<div class="right"><b class="num small">' + i.qty + ' ' + D.esc(i.unit) + '</b>' +
        (low ? '<div><span class="pill no">تحت الحد</span></div>' : '') + '</div></div>' +
        '<div class="progress ' + (low ? '' : 'green') + '" style="margin-top:8px"><i style="width:' + pct + '%"></i></div>' +
        '<div class="flex-between" style="margin-top:8px"><span class="tiny muted">الحد الأدنى: ' + i.min + ' — سعر الوحدة ' + D.moneyTxt(i.price) + '</span>' +
        '<span style="display:flex;gap:6px"><button class="btn sm line" data-action="inv-adjust" data-id="' + i.id + '|-1">−</button>' +
        '<button class="btn sm line" data-action="inv-adjust" data-id="' + i.id + '|1">+</button></span></div>' +
        '</div>';
    }).join('');
  };

  window.viewInventory = function () {
    var low = D.lowStock();
    return '' +
      '<div class="page-head"><div><h1>المخزون</h1><div class="sub">' + D.DB.inventory.length + ' صنف — ' + low.length + ' تحت الحد الأدنى</div></div>' +
      '<button class="btn sm gold" data-action="inv-new">+ صنف</button></div>' +
      '<div class="search">' + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m16.5 16.5 4 4"/></svg>' +
      '<input id="inv-search" placeholder="ابحث في المخزون" value="' + D.esc(D.UI.invSearch) + '"></div>' +
      (low.length ? '<div class="alerts" style="margin-top:10px"><span class="alert-chip">⚠ ' + low.length + ' أصناف محتاجة طلب</span></div>' : '') +
      '<div class="list" id="inv-list" style="margin-top:10px">' + inventoryRows() + '</div>';
  };

  /* ==================== المعمل ==================== */
  window.viewLab = function () {
    var ord = { ready: 0, sent: 1, delivered: 2 };
    var all = D.DB.labCases.slice().sort(function (a, b) {
      if (ord[a.status] !== ord[b.status]) return ord[a.status] - ord[b.status];
      return a.due < b.due ? -1 : 1;
    });
    var f = D.UI.labFilter;
    var list = f === 'all' ? all : all.filter(function (l) { return l.status === f; });
    var counts = { sent: 0, ready: 0, delivered: 0 };
    all.forEach(function (l) { counts[l.status] = (counts[l.status] || 0) + 1; });
    var label = { sent: 'في المعمل', ready: 'جاهز', delivered: 'تم التسليم' };

    return '' +
      '<div class="page-head"><div><h1>المعمل</h1><div class="sub">' + counts.sent + ' شغال — ' + counts.ready + ' جاهز للتسليم</div></div></div>' +
      '<div class="chips">' +
      '<button class="chip ' + (f === 'all' ? 'on' : '') + '" data-action="lab-filter" data-id="all">الكل (' + all.length + ')</button>' +
      ['sent', 'ready', 'delivered'].map(function (k) {
        return '<button class="chip ' + (f === k ? 'on' : '') + '" data-action="lab-filter" data-id="' + k + '">' + label[k] + ' (' + counts[k] + ')</button>';
      }).join('') + '</div>' +
      '<div class="list" style="margin-top:10px">' + (list.length ? list.map(function (l) {
        var p = D.patient(l.patientId);
        var late = l.status !== 'delivered' && l.due < D.todayISO();
        var pill = l.status === 'ready' ? '<span class="pill ok">جاهز</span>' : l.status === 'delivered' ? '<span class="pill grey">تم التسليم</span>' : '<span class="pill wait">في المعمل</span>';
        return '<div class="card" style="padding:12px">' +
          '<div class="flex-between"><div><div class="bold small">' + D.esc(l.work) + ' — سن ' + D.esc(l.tooth) + '</div>' +
          '<div class="tiny muted">' + D.esc(p ? p.name : '—') + ' — ' + D.esc(l.lab) + '</div></div>' + pill + '</div>' +
          '<div class="hr" style="margin:9px 0"></div>' +
          '<div class="flex-between"><span class="tiny ' + (late ? 'bold' : 'muted') + '" style="' + (late ? 'color:var(--bad)' : '') + '">تسليم: ' + D.fmtDateShort(l.due) + (late ? ' (متأخر)' : '') + '</span>' +
          '<span style="display:flex;gap:6px">' +
          (l.status === 'sent' ? '<button class="btn sm ghost" data-action="lab-status" data-id="' + l.id + '|ready">تم الاستلام من المعمل</button>' : '') +
          (l.status === 'ready' ? '<button class="btn sm ghost" data-action="lab-status" data-id="' + l.id + '|delivered">اتسلّم للمريض</button>' : '') +
          (l.status === 'delivered' ? '<span class="tiny muted num">' + D.moneyTxt(l.price) + '</span>' : '') +
          '</span></div></div>';
      }).join('') : '<div class="empty">مفيش حالات في القسم ده</div>') + '</div>';
  };

  /* ==================== التقويم (أسنان) ==================== */
  window.viewOrtho = function () {
    var cases = D.DB.orthoCases.slice().sort(function (a, b) {
      if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
      return (a.next || '9') < (b.next || '9') ? -1 : 1;
    });
    var active = cases.filter(function (c) { return c.status === 'active'; });
    var totalPaid = D.sumBy(cases, function (c) { return c.paid; });
    var totalAll = D.sumBy(cases, function (c) { return c.total; });

    return '' +
      '<div class="page-head"><div><h1>تقويم الأسنان</h1><div class="sub">' + active.length + ' حالة نشطة — ' + cases.length + ' إجمالي</div></div></div>' +
      '<div class="card"><div class="flex-between"><div><div class="small muted">المحصّل من خطط التقويم</div>' +
      '<div class="bold num" style="font-size:1.15rem">' + D.money(totalPaid) + '</div></div>' +
      '<div class="right"><div class="small muted">إجمالي الخطط</div><div class="bold num" style="font-size:1.15rem">' + D.money(totalAll) + '</div></div></div>' +
      '<div class="progress gold" style="margin-top:10px"><i style="width:' + (totalAll ? Math.round(totalPaid / totalAll * 100) : 0) + '%"></i></div></div>' +
      '<div class="list" style="margin-top:12px">' + cases.map(function (c) {
        var p = D.patient(c.patientId);
        var paidPct = Math.round((+c.paid / +c.total) * 100);
        var monthsDone = Math.min(c.months, Math.max(0, Math.round(D.daysBetween(c.start, D.todayISO()) / 30)));
        var nextTxt = c.status === 'finished' ? 'الحالة خلصت' : (c.next ? 'المتابعة ' + D.relDays(c.next) : 'مفيش موعد متابعة');
        return '<div class="card" style="padding:12px">' +
          '<div class="flex-between"><div style="display:flex;gap:10px;align-items:center;min-width:0">' +
          '<div class="avatar ' + D.avatarClass(c.patientId) + '">' + D.esc(D.initials(p ? p.name : '؟')) + '</div>' +
          '<div style="min-width:0"><div class="bold small">' + D.esc(p ? p.name : '—') + '</div>' +
          '<div class="tiny muted">' + D.esc(c.appliance) + ' — ' + monthsDone + ' من ' + c.months + ' شهر</div></div></div>' +
          (c.status === 'finished' ? '<span class="pill grey">خلصت</span>' : '<span class="pill gold">نشطة</span>') + '</div>' +
          '<div class="progress ' + (paidPct >= 100 ? 'green' : 'gold') + '" style="margin-top:10px"><i style="width:' + Math.min(100, paidPct) + '%"></i></div>' +
          '<div class="flex-between" style="margin-top:7px"><span class="tiny muted num">' + D.moneyTxt(c.paid) + ' من ' + D.moneyTxt(c.total) + '</span>' +
          '<span class="tiny ' + (c.status === 'active' ? 'bold' : 'muted') + '">' + nextTxt + '</span></div>' +
          '</div>';
      }).join('') + '</div>';
  };

  /* ==================== المزيد ==================== */
  window.viewMore = function () {
    var tiles = [
      ['#/reports', 'التقارير', 'إيراد ومصاريف وأداء', 'chart'],
      ['#/rx', 'الروشتات', D.DB.prescriptions.length + ' روشتة', 'doc'],
      ['#/inventory', 'المخزون', D.DB.inventory.length + ' صنف', 'box'],
      ['#/lab', 'المعمل', D.labReady().length + ' جاهز للتسليم', 'flask'],
      ['#/ortho', 'تقويم الأسنان', D.DB.orthoCases.filter(function (c) { return c.status === 'active'; }).length + ' حالة نشطة', 'tooth']
    ];
    var icons = {
      chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V4"/><path d="M4 20h16"/><rect x="7" y="12" width="3" height="5" rx="1"/><rect x="12.5" y="8" width="3" height="9" rx="1"/><rect x="18" y="5" width="3" height="12" rx="1"/></svg>',
      doc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M9 3.5h6a3 3 0 0 1 3 3V20a1 1 0 0 1-1.5.9L12 18l-4.5 2.9A1 1 0 0 1 6 20V6.5a3 3 0 0 1 3-3z"/><path d="M9.5 9h5M9.5 12.5h3"/></svg>',
      box: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8.2 12 3 3 8.2v7.6L12 21l9-5.2z"/><path d="M3.4 8.4 12 13.6l8.6-5.2M12 13.6V21"/></svg>',
      flask: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6M10 3v6.2L5.4 18a2.4 2.4 0 0 0 2.1 3.5h9a2.4 2.4 0 0 0 2.1-3.5L14 9.2V3"/></svg>',
      tooth: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c2-.6 4.2-.4 5.6 1 1.6 1.5 2.4 3.6 2.4 5.8 0 1.7-.5 2.9-1.1 4-.6 1.2-.7 2-.4 3.1.5 2.2.2 4.3-.9 5.1-1.2.9-2 0-2.5-1.4-.6-1.7-1.2-3-1.9-3.5-.5-.4-1.4-.4-1.9 0-.7.5-1.3 1.8-1.9 3.5-.5 1.4-1.3 2.3-2.5 1.4-1.1-.8-1.4-2.9-.9-5.1.3-1.1.2-1.9-.4-3.1-.6-1.1-1.1-2.3-1.1-4 0-2.2.8-4.3 2.4-5.8C7.8 2.6 10 2.4 12 3z"/></svg>'
    };

    return '' +
      '<div class="page-head"><div><h1>المزيد</h1><div class="sub">وحدات العيادة والإعدادات</div></div></div>' +
      '<div class="menu-grid">' + tiles.map(function (t, i) {
        return '<a class="menu-tile ' + (i % 2 ? 'gold' : '') + '" href="' + t[0] + '"><div class="mi">' + icons[t[3]] + '</div>' +
          '<b>' + t[1] + '</b><span>' + t[2] + '</span></a>';
      }).join('') + '</div>' +

      '<div class="sec-title">حالة النسخة</div>' +
      '<div class="card">' +
      '<div class="flex-between"><div><b>Dento Pro</b><div class="tiny muted">نسخة تجريبية كاملة — كل الوحدات مفعّلة</div></div>' +
      '<span class="pill ok">مفعّل</span></div>' +
      '<div class="hr"></div>' +
      '<div class="stat-line"><span class="l">الوحدات</span><span class="v small">مواعيد · مرضى · أسنان · خطط · مدفوعات · روشتات · مخزون · معمل · تقويم</span></div>' +
      '<div class="stat-line"><span class="l">عدد المواعيد المسجلة</span><span class="v num">' + D.DB.appointments.length + '</span></div>' +
      '<div class="stat-line"><span class="l">عدد المدفوعات</span><span class="v num">' + D.DB.payments.length + '</span></div>' +
      '<div class="stat-line"><span class="l">تاريخ توليد البيانات</span><span class="v small num">' + D.fmtDate(D.DB.generatedAt.slice(0, 10), true) + '</span></div>' +
      '</div>' +

      '<div class="sec-title">إعدادات العيادة</div>' +
      '<div class="card">' +
      '<div class="stat-line"><span class="l">اسم العيادة</span><span class="v small">' + D.esc(D.DB.settings.clinicName) + '</span></div>' +
      '<div class="stat-line"><span class="l">العنوان</span><span class="v small">' + D.esc(D.DB.settings.address) + '</span></div>' +
      '<div class="stat-line"><span class="l">التليفون</span><span class="v small num">' + D.esc(D.DB.settings.phone) + '</span></div>' +
      '<div class="stat-line"><span class="l">المواعيد</span><span class="v small">' + D.esc(D.DB.settings.hours) + '</span></div>' +
      '<div class="stat-line"><span class="l">الأطباء</span><span class="v small">' + D.DB.doctors.map(function (d) { return D.esc(d.name); }).join(' · ') + '</span></div>' +
      '</div>' +

      '<div class="sec-title">البيانات</div>' +
      '<div class="card"><div class="small muted">البيانات التجريبية محفوظة على الجهاز نفسه. تقدر ترجّعها لحالتها الأولى في أي وقت.</div>' +
      '<div style="height:10px"></div>' +
      '<button class="btn block danger" data-action="reset-demo">إعادة تعيين البيانات التجريبية</button></div>' +

      '<div style="height:12px"></div><div class="card"><div class="flex-between"><div><b>الحساب الحالي</b><div class="tiny muted" id="role-line"></div></div>' +
      '<button class="btn sm danger" data-action="logout">خروج</button></div></div>' +
      '<div class="tiny muted" style="text-align:center;margin-top:16px">Dento Pro — نسخة تجريبية للعرض والمقارنة · بيانات وهمية بالكامل</div>';
  };
})();
/* ============================================================
   Dento Pro — الأفعال والنماذج (شيتات الإضافة والتعديل)
   ============================================================ */
(function () {
  'use strict';
  var D = window.DP;

  function nav(hash) {
    if (location.hash === hash) D.render();
    else location.hash = hash;
  }
  function after(msg) {
    D.Store.save();
    D.closeSheet();
    D.render();
    if (msg) D.toast(msg);
  }
  function sheetHead(title, sub) {
    return '<div class="sheet-title">' + title + '</div>' + (sub ? '<div class="sheet-sub">' + sub + '</div>' : '');
  }
  function patientOptions(selected) {
    return D.DB.patients.slice().sort(function (a, b) { return a.name.localeCompare(b.name, 'ar'); })
      .map(function (p) {
        return '<option value="' + p.id + '"' + (p.id === selected ? ' selected' : '') + '>' + D.esc(p.name) + ' — ' + D.esc(p.phone) + '</option>';
      }).join('');
  }
  function doctorOptions(selected) {
    return D.DB.doctors.map(function (d) {
      return '<option value="' + d.id + '"' + (d.id === selected ? ' selected' : '') + '>' + D.esc(d.name) + '</option>';
    }).join('');
  }
  function typeOptions() {
    return D.DB.visitTypes.map(function (t, i) {
      return '<option value="' + i + '">' + D.esc(t.name) + ' — ' + t.price + ' ج.م / ' + t.dur + ' د</option>';
    }).join('');
  }

  /* ---------------- شيت الحجز ---------------- */
  function bookSheet(pid) {
    var today = D.todayISO();
    D.openSheet(sheetHead('حجز موعد جديد', 'الموعد بيتضاف مباشرة على تقويم العيادة') +
      '<form data-form="booking">' +
      '<div class="field"><label>المريض</label><select name="patientId" required>' + patientOptions(pid) + '</select></div>' +
      '<div class="field-row">' +
      '<div class="field"><label>الطبيب</label><select name="doctorId">' + doctorOptions('d1') + '</select></div>' +
      '<div class="field"><label>نوع الزيارة</label><select name="typeIdx">' + typeOptions() + '</select></div>' +
      '</div>' +
      '<div class="field-row">' +
      '<div class="field"><label>التاريخ</label><input type="date" name="date" value="' + (D.UI.calSel || today) + '" required></div>' +
      '<div class="field"><label>الوقت</label><input type="time" name="time" value="12:00" required></div>' +
      '</div>' +
      '<div class="field"><label>ملاحظات</label><textarea name="notes" placeholder="مثال: ألم في الضرس الشمال"></textarea></div>' +
      '<div class="sheet-actions"><button type="button" class="btn line" data-action="close-sheet">إلغاء</button>' +
      '<button type="submit" class="btn gold">تأكيد الحجز</button></div></form>');
  }

  /* ---------------- شيت المريض الجديد ---------------- */
  function newPatientSheet() {
    D.openSheet(sheetHead('مريض جديد', 'الاسم والتليفون بس المطلوبين') +
      '<form data-form="patient">' +
      '<div class="field"><label>الاسم</label><input name="name" required placeholder="اسم المريض بالكامل"></div>' +
      '<div class="field-row">' +
      '<div class="field"><label>التليفون</label><input name="phone" inputmode="tel" required placeholder="01xxxxxxxxx"></div>' +
      '<div class="field"><label>السن</label><input name="age" type="number" min="1" max="110" value="30"></div>' +
      '</div>' +
      '<div class="field-row">' +
      '<div class="field"><label>النوع</label><select name="gender"><option value="m">ذكر</option><option value="f">أنثى</option></select></div>' +
      '<div class="field"><label>المنطقة</label><input name="area" placeholder="الدقي"></div>' +
      '</div>' +
      '<div class="field"><label>حساسية (لو فيه)</label><input name="allergies" placeholder="بنسلين، لاتكس…"></div>' +
      '<div class="field"><label>ملاحظات / أمراض مزمنة</label><input name="chronic" placeholder="ضغط، سكر…"></div>' +
      '<div class="sheet-actions"><button type="button" class="btn line" data-action="close-sheet">إلغاء</button>' +
      '<button type="submit" class="btn">حفظ الملف</button></div></form>');
  }

  /* ---------------- شيت الدفعة ---------------- */
  function paymentSheet(pid) {
    var p = pid ? D.patient(pid) : null;
    var due = p ? Math.max(0, D.balanceOf(pid)) : 0;
    D.openSheet(sheetHead('تسجيل دفعة', p ? D.esc(p.name) + (due ? ' — متبقي ' + D.moneyTxt(due) : '') : 'اختار المريض') +
      '<form data-form="payment">' +
      '<div class="field"><label>المريض</label><select name="patientId" required>' + patientOptions(pid) + '</select></div>' +
      '<div class="field-row">' +
      '<div class="field"><label>المبلغ (ج.م)</label><input name="amount" type="number" min="1" step="1" value="' + (due || 500) + '" required></div>' +
      '<div class="field"><label>طريقة الدفع</label><select name="method"><option value="cash">كاش</option><option value="instapay">إنستاباي</option><option value="card">فيزا / ماستر</option></select></div>' +
      '</div>' +
      '<div class="field"><label>نوع الدفعة</label><select name="kind"><option>سداد كامل</option><option>دفعة مقدمة</option><option>قسط</option><option>دفعة إضافية</option></select></div>' +
      '<div class="field"><label>ملاحظات</label><input name="note" placeholder="مثال: دفعة علاج جذور"></div>' +
      '<div class="sheet-actions"><button type="button" class="btn line" data-action="close-sheet">إلغاء</button>' +
      '<button type="submit" class="btn gold">تسجيل</button></div></form>');
  }

  /* ---------------- شيت الروشتة ---------------- */
  function rxSheet(pid) {
    var drugs = D.DB.drugLibrary.map(function (d) { return '<option value="' + D.esc(d) + '">'; }).join('');
    function row(i) {
      return '<div class="field-row" style="grid-template-columns:1.4fr 1fr .6fr">' +
        '<div class="field" style="margin:0"><label>الدواء ' + i + '</label><input name="drug' + i + '" list="drugs-list" placeholder="اسم الدواء"></div>' +
        '<div class="field" style="margin:0"><label>الجرعة</label><input name="dose' + i + '" placeholder="قرص كل 12 ساعة"></div>' +
        '<div class="field" style="margin:0"><label>أيام</label><input name="days' + i + '" type="number" min="1" value="5"></div>' +
        '</div><div style="height:8px"></div>';
    }
    D.openSheet(sheetHead('روشتة جديدة', 'الروشتة بتتحفظ في ملف المريض') +
      '<form data-form="rx"><datalist id="drugs-list">' + drugs + '</datalist>' +
      '<div class="field"><label>المريض</label><select name="patientId" required>' + patientOptions(pid) + '</select></div>' +
      '<div class="field"><label>التشخيص</label><input name="diagnosis" required placeholder="مثال: التهاب عصب الضرس 36"></div>' +
      row(1) + row(2) + row(3) +
      '<div class="field"><label>ملاحظات</label><input name="notes" placeholder="تعليمات للمريض"></div>' +
      '<div class="sheet-actions"><button type="button" class="btn line" data-action="close-sheet">إلغاء</button>' +
      '<button type="submit" class="btn">حفظ الروشتة</button></div></form>');
  }

  function rxView(rxId) {
    var r = D.DB.prescriptions.filter(function (x) { return x.id === rxId; })[0];
    if (!r) return;
    var p = D.patient(r.patientId);
    var doc = D.doctor(r.doctorId);
    D.openSheet('<div class="doc">' +
      '<div class="doc-head"><div><b>Dento Pro</b><div class="tiny muted">' + D.esc(D.DB.settings.clinicName) + ' — ' + D.esc(D.DB.settings.phone) + '</div></div>' +
      '<div class="right tiny muted">' + D.fmtDate(r.date, true) + '</div></div>' +
      '<div class="flex-between"><div><div class="bold">' + D.esc(p ? p.name : '—') + '</div>' +
      '<div class="tiny muted">' + (p ? p.age + ' سنة' : '') + '</div></div><div class="right tiny muted">' + D.esc(doc.name) + '</div></div>' +
      '<div class="hr"></div>' +
      '<div class="small"><b>التشخيص:</b> ' + D.esc(r.diagnosis) + '</div>' +
      '<div style="height:10px"></div>' +
      r.drugs.map(function (d, i) {
        return '<div class="rx-item"><div class="n">' + (i + 1) + '</div><div class="t"><b>' + D.esc(d.name) + '</b>' +
          '<span>' + D.esc(d.dose) + ' — لمدة ' + d.days + ' يوم' + (d.note ? ' · ' + D.esc(d.note) : '') + '</span></div></div>';
      }).join('') +
      (r.notes ? '<div class="hr"></div><div class="tiny muted">' + D.esc(r.notes) + '</div>' : '') +
      '</div>' +
      '<div class="sheet-actions"><button class="btn line" data-action="close-sheet">إغلاق</button>' +
      '<button class="btn ghost" data-action="print-rx" data-id="' + r.id + '">طباعة / PDF</button></div>');
  }

  /* ---------------- شيت السن ---------------- */
  function toothSheet(pid, num) {
    var p = D.patient(pid);
    if (!p) return;
    var cur = (p.chart && p.chart[num]) || 'sound';
    var opts = Object.keys(D.TOOTH_STATUS).map(function (k) {
      return '<button class="opt ' + (cur === k ? 'on' : '') + '" data-action="set-tooth" data-id="' + pid + '|' + num + '|' + k + '">' +
        '<i style="width:10px;height:10px;border-radius:4px;display:inline-block;background:' + D.TOOTH_STATUS[k][1] + '"></i>' + D.TOOTH_STATUS[k][0] + '</button>';
    }).join('');
    D.openSheet(sheetHead('سن رقم ' + num, D.esc(p.name)) + '<div class="opt-grid">' + opts + '</div>' +
      '<div class="sheet-actions"><button class="btn line block" data-action="close-sheet">إغلاق</button></div>');
  }

  /* ---------------- شيت حالة الموعد ---------------- */
  function apptSheet(aid) {
    var a = D.DB.appointments.filter(function (x) { return x.id === aid; })[0];
    if (!a) return;
    var p = D.patient(a.patientId);
    var sts = ['confirmed', 'waiting', 'in_chair', 'done', 'no_show', 'cancelled'];
    D.openSheet(sheetHead(D.esc(p ? p.name : '—'), D.fmtDate(a.date, true) + ' — ' + D.fmtTime(a.time) + ' — ' + D.esc(a.type)) +
      '<div class="card" style="box-shadow:none;background:#F7F9FC;border:1px solid var(--line)">' +
      '<div class="stat-line"><span class="l">الطبيب</span><span class="v small">' + D.esc(D.doctor(a.doctorId).name) + '</span></div>' +
      '<div class="stat-line"><span class="l">السعر</span><span class="v num">' + D.moneyTxt(a.price) + '</span></div>' +
      '<div class="stat-line"><span class="l">الحالة</span><span class="v">' + D.apptPill(a.status) + '</span></div>' +
      '</div>' +
      '<div class="sec-title">تغيير الحالة</div>' +
      '<div class="opt-grid">' + sts.map(function (s) {
        return '<button class="opt ' + (a.status === s ? 'on' : '') + '" data-action="appt-status" data-id="' + a.id + '|' + s + '">' + D.STATUS_LABEL[s][0] + '</button>';
      }).join('') + '</div>' +
      '<div class="sheet-actions">' +
      '<button class="btn line" data-action="go" data-val="#/patient/' + a.patientId + '">ملف المريض</button>' +
      '<button class="btn gold" data-action="add-payment" data-id="' + a.patientId + '">تسجيل دفعة</button></div>' +
      '<div class="sheet-actions" style="margin-top:8px">' +
      '<button class="btn ghost" data-action="wa-remind" data-id="' + a.id + '">واتساب تذكير</button>' +
      '<button class="btn ghost" data-action="print-invoice" data-id="' + a.patientId + '">فاتورة PDF</button></div>');
  }

  /* ---------------- شيت إضافة بند خطة ---------------- */
  function planSheet(pid) {
    D.openSheet(sheetHead('إضافة بند لخطة العلاج', D.esc((D.patient(pid) || {}).name || '')) +
      '<form data-form="plan">' +
      '<input type="hidden" name="patientId" value="' + pid + '">' +
      '<div class="field-row">' +
      '<div class="field"><label>الإجراء</label><input name="procedure" required placeholder="حشو كومبوزيت"></div>' +
      '<div class="field"><label>السن</label><input name="tooth" placeholder="36"></div>' +
      '</div>' +
      '<div class="field-row">' +
      '<div class="field"><label>السعر (ج.م)</label><input name="price" type="number" min="0" value="700" required></div>' +
      '<div class="field"><label>الحالة</label><select name="status"><option value="proposed">مقترح</option><option value="accepted">مقبول</option><option value="inprogress">جاري</option><option value="done">خلص</option></select></div>' +
      '</div>' +
      '<div class="sheet-actions"><button type="button" class="btn line" data-action="close-sheet">إلغاء</button>' +
      '<button type="submit" class="btn">إضافة</button></div></form>');
  }

  function invSheet() {
    D.openSheet(sheetHead('صنف جديد في المخزون') +
      '<form data-form="inv">' +
      '<div class="field"><label>اسم الصنف</label><input name="name" required placeholder="قفازات لاتكس M"></div>' +
      '<div class="field-row">' +
      '<div class="field"><label>القسم</label><select name="cat"><option>مستهلكات</option><option>حشوات</option><option>أدوية</option><option>تعقيم</option><option>معمل</option><option>تقويم</option><option>تجميل</option><option>علاج جذور</option></select></div>' +
      '<div class="field"><label>الوحدة</label><input name="unit" placeholder="علبة 100" value="قطعة"></div>' +
      '</div>' +
      '<div class="field-row">' +
      '<div class="field"><label>الكمية</label><input name="qty" type="number" min="0" value="10" required></div>' +
      '<div class="field"><label>الحد الأدنى</label><input name="min" type="number" min="0" value="5" required></div>' +
      '</div>' +
      '<div class="field-row">' +
      '<div class="field"><label>سعر الوحدة</label><input name="price" type="number" min="0" step="0.5" value="50"></div>' +
      '<div class="field"><label>الصلاحية</label><input name="expiry" type="date"></div>' +
      '</div>' +
      '<div class="field"><label>المورد</label><input name="supplier" placeholder="دلتا ميديكال"></div>' +
      '<div class="sheet-actions"><button type="button" class="btn line" data-action="close-sheet">إلغاء</button>' +
      '<button type="submit" class="btn">حفظ</button></div></form>');
  }

  function quickSheet() {
    D.openSheet(sheetHead('إضافة سريعة') +
      '<div class="list">' +
      '<button class="row" data-action="book" data-id=""><div class="avatar a2">📅</div><div class="r-main"><div class="r-title">حجز موعد</div><div class="r-sub">لمريض موجود أو جديد</div></div></button>' +
      '<button class="row" data-action="new-patient"><div class="avatar">👤</div><div class="r-main"><div class="r-title">مريض جديد</div><div class="r-sub">فتح ملف جديد</div></div></button>' +
      '<button class="row" data-action="add-payment" data-id=""><div class="avatar a5">💰</div><div class="r-main"><div class="r-title">تسجيل دفعة</div><div class="r-sub">كاش / إنستاباي / فيزا</div></div></button>' +
      '<button class="row" data-action="new-rx" data-id=""><div class="avatar a3">📝</div><div class="r-main"><div class="r-title">روشتة جديدة</div><div class="r-sub">من مكتبة الأدوية</div></div></button>' +
      '</div>');
  }

  /* ---------------- الأفعال ---------------- */
  window.handleAction = function (act, id, val, el) {
    var parts, pid, num, k;
    switch (act) {
      case 'pick-role':
        if (window.AUTH) AUTH.pickRole(id);
        break;
      case 'do-login': {
        var pinEl = document.getElementById('pin-input');
        var errMsg = AUTH.login(AUTH.pendingRole(), pinEl ? pinEl.value : '');
        if (errMsg) { var eb = document.getElementById('pin-err'); if (eb) eb.textContent = errMsg; }
        else { D.render(); D.toast('أهلاً ' + AUTH.label()); }
        break;
      }
      case 'logout':
        if (window.AUTH) AUTH.logout();
        D.closeSheet(); D.render(); D.toast('تم الخروج');
        break;
      case 'rep-prev': D.UI.repMonth = shiftRepMonth(-1); D.render(); break;
      case 'rep-next': D.UI.repMonth = shiftRepMonth(1); D.render(); break;
      case 'add-expense': expenseSheet(); break;
      case 'print-invoice': D.closeSheet(); window.printInvoice(id); break;
      case 'print-rx': D.closeSheet(); window.printRx(id); break;
      case 'wa-remind': window.waReminder(id); break;
      case 'wa-followup': window.waFollowup(id); break;
      case 'wa-balance': window.waBalance(id); break;
      case 'quick': quickSheet(); break;
      case 'close-sheet': D.closeSheet(); break;
      case 'go': nav(val || id); break;
      case 'go-cal': nav('#/calendar'); break;
      case 'book': D.closeSheet(); bookSheet(id || ''); break;
      case 'new-patient': D.closeSheet(); newPatientSheet(); break;
      case 'add-payment': D.closeSheet(); paymentSheet(id || ''); break;
      case 'new-rx': D.closeSheet(); rxSheet(id || ''); break;
      case 'rx-open': rxView(id); break;
      case 'appt-open': apptSheet(id); break;
      case 'appt-status':
        parts = id.split('|');
        var ap = D.DB.appointments.filter(function (x) { return x.id === parts[0]; })[0];
        if (ap) { ap.status = parts[1]; after('تم تحديث حالة الموعد'); }
        break;
      case 'cal-prev':
        D.UI.calMonth = new Date(D.UI.calMonth.getFullYear(), D.UI.calMonth.getMonth() - 1, 1);
        D.render(); break;
      case 'cal-next':
        D.UI.calMonth = new Date(D.UI.calMonth.getFullYear(), D.UI.calMonth.getMonth() + 1, 1);
        D.render(); break;
      case 'cal-today':
        D.UI.calMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
        D.UI.calSel = D.todayISO(); D.render(); break;
      case 'cal-day':
        D.UI.calSel = id; D.render(); break;
      case 'p-filter':
        D.UI.filter = id; D.render(); break;
      case 'ptab':
        parts = id.split('|');
        nav('#/patient/' + parts[0] + '/' + parts[1]);
        break;
      case 'tooth':
        parts = id.split('|');
        toothSheet(parts[0], parts[1]);
        break;
      case 'set-tooth':
        parts = id.split('|');
        var pp = D.patient(parts[0]);
        if (pp) {
          pp.chart = pp.chart || {};
          if (parts[2] === 'sound') delete pp.chart[parts[1]];
          else pp.chart[parts[1]] = parts[2];
          after('تم تحديث سن ' + parts[1] + ' — ' + D.TOOTH_STATUS[parts[2]][0]);
        }
        break;
      case 'plan-status':
        parts = id.split('|');
        var pt = D.patient(parts[0]);
        var item = pt && (pt.plan || []).filter(function (x) { return x.id === parts[1]; })[0];
        if (item) {
          var order = ['proposed', 'accepted', 'inprogress', 'done'];
          item.status = order[(order.indexOf(item.status) + 1) % order.length];
          after('حالة البند: ' + D.PLAN_STATUS[item.status][0]);
        }
        break;
      case 'add-plan': planSheet(id); break;
      case 'inv-adjust':
        parts = id.split('|');
        var it = D.DB.inventory.filter(function (x) { return x.id === parts[0]; })[0];
        if (it) {
          it.qty = Math.max(0, (+it.qty) + (+parts[1]));
          after('الكمية: ' + it.qty + ' ' + it.unit);
        }
        break;
      case 'inv-new': invSheet(); break;
      case 'lab-filter': D.UI.labFilter = id; D.render(); break;
      case 'lab-status':
        parts = id.split('|');
        var lc = D.DB.labCases.filter(function (x) { return x.id === parts[0]; })[0];
        if (lc) {
          lc.status = parts[1];
          after(parts[1] === 'ready' ? 'الحالة بقت جاهزة للتسليم' : 'تم تسجيل التسليم');
        }
        break;
      case 'reset-demo':
        D.openSheet(sheetHead('إعادة تعيين البيانات؟', 'كل التعديلات اللي عملتها هتتمسح وترجع البيانات التجريبية الأصلية.') +
          '<div class="sheet-actions"><button class="btn line" data-action="close-sheet">إلغاء</button>' +
          '<button class="btn danger" data-action="reset-confirm">إعادة التعيين</button></div>');
        break;
      case 'reset-confirm':
        D.Store.reset(); after('رجعت البيانات التجريبية زي الأول');
        break;
    }
  };

  /* ---------------- النماذج ---------------- */
  window.handleForm = function (name, form) {
    var fd = new FormData(form);
    function g(k) { return String(fd.get(k) == null ? '' : fd.get(k)).trim(); }

    if (name === 'booking') {
      var ti = +g('typeIdx') || 0;
      var t = D.DB.visitTypes[ti];
      var id = 'a' + Date.now();
      D.DB.appointments.push({
        id: id, patientId: g('patientId'), doctorId: g('doctorId') || 'd1',
        date: g('date'), time: g('time'), duration: t.dur, type: t.name, price: t.price,
        status: 'confirmed', notes: g('notes')
      });
      var p = D.patient(g('patientId'));
      after('تم حجز ' + (p ? p.name.split(' ')[0] : 'المريض') + ' — ' + D.fmtDateShort(g('date')) + ' ' + D.fmtTime(g('time')));
      return;
    }

    if (name === 'patient') {
      var age = +g('age') || 30;
      var pid = 'p' + Date.now();
      D.DB.patients.push({
        id: pid, name: g('name'), phone: g('phone'), gender: g('gender') || 'm',
        birthYear: new Date().getFullYear() - age, age: age, area: g('area'),
        allergies: g('allergies') ? g('allergies').split(/[,،]/).map(function (s) { return s.trim(); }).filter(Boolean) : [],
        chronic: g('chronic'), notes: '', since: D.todayISO(), chart: {}, plan: []
      });
      after('تم فتح ملف ' + g('name'));
      nav('#/patient/' + pid);
      return;
    }

    if (name === 'payment') {
      D.DB.payments.push({
        id: 'pay' + Date.now(), patientId: g('patientId'), appointmentId: '',
        date: D.todayISO(), amount: +g('amount') || 0, method: g('method') || 'cash',
        kind: g('kind') || 'سداد', note: g('note')
      });
      after('تم تسجيل دفعة ' + D.moneyTxt(+g('amount') || 0));
      return;
    }

    if (name === 'rx') {
      var drugs = [];
      [1, 2, 3].forEach(function (i) {
        var dn = g('drug' + i);
        if (!dn) return;
        drugs.push({ name: dn, dose: g('dose' + i) || '—', days: +g('days' + i) || 5, note: '' });
      });
      if (!drugs.length) { D.toast('اكتب دواء واحد على الأقل'); return; }
      D.DB.prescriptions.push({
        id: 'rx' + Date.now(), patientId: g('patientId'), doctorId: 'd1', date: D.todayISO(),
        diagnosis: g('diagnosis'), drugs: drugs, notes: g('notes')
      });
      after('تم حفظ الروشتة');
      return;
    }

    if (name === 'plan') {
      var pt = D.patient(g('patientId'));
      if (!pt) return;
      pt.plan = pt.plan || [];
      pt.plan.push({
        id: 't' + Date.now(), tooth: g('tooth') || '—', procedure: g('procedure'),
        price: +g('price') || 0, status: g('status') || 'proposed', note: ''
      });
      after('تمت إضافة البند للخطة');
      return;
    }

    if (name === 'expense' && window.saveExpenseForm) { window.saveExpenseForm(form); return; }

    if (name === 'inv') {
      D.DB.inventory.push({
        id: 'inv' + Date.now(), name: g('name'), cat: g('cat') || 'مستهلكات',
        qty: +g('qty') || 0, min: +g('min') || 0, unit: g('unit') || 'قطعة',
        price: +g('price') || 0, supplier: g('supplier'), expiry: g('expiry')
      });
      after('تمت إضافة الصنف');
      return;
    }
  };
})();

/* ============================================================
   Dento Pro — إضافات المرحلة 2: مصاريف + تقارير
   ============================================================ */
(function () {
  'use strict';
  var D = window.DP;

  window.shiftRepMonth = function (delta) {
    var mk = D.UI.repMonth || D.todayKey();
    var y = +mk.slice(0, 4), m = +mk.slice(5, 7) - 1 + delta;
    var d = new Date(y, m, 1);
    return d.getFullYear() + '-' + D.pad(d.getMonth() + 1);
  };

  window.expenseSheet = function () {
    var cats = ['إيجار', 'مرتبات', 'مستلزمات', 'معمل', 'كهرباء ومياه', 'إنترنت', 'صيانة', 'تسويق', 'متنوعة'];
    D.openSheet('<div class="sheet-title">تسجيل مصروف</div><div class="sheet-sub">بيتحسب في تقرير الشهر</div>' +
      '<form data-form="expense">' +
      '<div class="field"><label>البيان</label><input name="title" required placeholder="مثال: إيجار العيادة"></div>' +
      '<div class="field-row">' +
      '<div class="field"><label>النوع</label><select name="cat">' + cats.map(function (c) { return '<option>' + c + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label>المبلغ (ج.م)</label><input name="amount" type="number" min="1" value="500" required></div>' +
      '</div>' +
      '<div class="field"><label>التاريخ</label><input name="date" type="date" value="' + D.todayISO() + '"></div>' +
      '<div class="sheet-actions"><button type="button" class="btn line" data-action="close-sheet">إلغاء</button>' +
      '<button type="submit" class="btn">حفظ</button></div></form>');
  };

  window.saveExpenseForm = function (form) {
    var fd = new FormData(form);
    D.DB.expenses = D.DB.expenses || [];
    D.DB.expenses.push({
      id: 'ex' + Date.now(),
      title: String(fd.get('title') || ''),
      cat: String(fd.get('cat') || 'متنوعة'),
      amount: +fd.get('amount') || 0,
      date: String(fd.get('date') || D.todayISO())
    });
    D.Store.save(); D.closeSheet(); D.render(); D.toast('تم تسجيل المصروف');
  };
})();
