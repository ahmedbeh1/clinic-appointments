/* =========================================================================
   feat-calendar.js — التقويم الشهري للمواعيد + تنبيهات لوحة النهاردة
   -------------------------------------------------------------------------
   ملف مستقل: بيضيف شاشة #/calendar، وشريط تنبيهات فوق لوحة «النهاردة»
   (حالات معمل مستنية التسليم / أصناف تحت الحد الأدنى / متابعة تقويم الأسبوع)،
   ومداخل للتقويم وتقرير الشهر. مفيش تعديل على ملفات الشاشات التانية.
   القراءة من نفس الجداول اللي التطبيق بيقرأ منها (appointments, lab_orders,
   inventory_items, ortho_visits) — الصلاحيات على السيرفر زي ما هي.
   ========================================================================= */
(function (global) {
  'use strict';
  var E = global.Eyada, App = global.App;
  if (!E || !App) return;
  var h = App.h;

  var AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
    'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  var AR_DAYS = ['سبت', 'حد', 'اتنين', 'تلات', 'أربع', 'خميس', 'جمعة'];
  var ST_COLOR = { booked: '#B45309', confirmed: '#1D4ED8', arrived: '#7C3AED',
    done: '#0F766E', no_show: '#B00020', cancelled: '#6B7280' };

  /* ------------------------------ أدوات ------------------------------ */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function shiftMonth(mk, delta) {
    var d = new Date(+mk.slice(0, 4), +mk.slice(5, 7) - 1 + delta, 1);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1);
  }
  function monthLabel(mk) { return AR_MONTHS[+mk.slice(5, 7) - 1] + ' ' + mk.slice(0, 4); }
  function lastOf(mk) {
    var d = new Date(+mk.slice(0, 4), +mk.slice(5, 7), 0);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function rest(p, o) { return global.SUPA.rest(p, o || {}); }
  function hasServer() { return !!(global.SUPA && SUPA.rest && SUPA.token && SUPA.token()); }
  function permCan(mod, lvl) { return global.ClinicPerm ? ClinicPerm.can(mod, lvl) : true; }
  function patName(id) {
    var p = (App.state.patients || []).filter(function (x) { return x.id === id; })[0];
    return (p && p.name) || 'مريض';
  }
  function docName(id) {
    var d = (App.state.doctors || []).filter(function (x) { return x.id === id; })[0];
    return (d && d.name) || '';
  }
  function typeName(id) {
    var t = E.visitTypeById(App.state.settings.visitTypes, id);
    return (t && t.name) || '';
  }

  function routeName() {
    var raw = String(location.hash || '').replace(/^#\/?/, '');
    return (raw.split('/')[0] || 'today');
  }

  function injectCss() {
    if (document.getElementById('feat-calendar-css')) return;
    var st = document.createElement('style');
    st.id = 'feat-calendar-css';
    st.textContent =
      '.cal-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px}' +
      '.cal-dow,.cal-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:4px}' +
      '.cal-dow span{text-align:center;font-size:.7rem;font-weight:700;color:var(--ink-soft);padding:2px 0}' +
      '.cal-dow{margin-bottom:6px}' +
      '.cal-cell{position:relative;display:flex;flex-direction:column;align-items:center;gap:3px;min-height:48px;' +
        'padding:6px 2px;border:1px solid var(--line);border-radius:10px;background:#fff;font:inherit;' +
        'color:inherit;cursor:pointer}' +
      '.cal-cell:active{background:var(--brand-soft)}' +
      '.cal-cell.today{border-color:var(--brand);box-shadow:inset 0 0 0 1px var(--brand)}' +
      '.cal-cell.sel{background:var(--brand-soft)}' +
      '.cal-cell.off{opacity:.4}' +
      '.cal-blank{min-height:48px}' +
      '.cal-num{font-size:.86rem;font-weight:600;font-variant-numeric:tabular-nums}' +
      '.cal-dots{display:flex;gap:2px;flex-wrap:wrap;justify-content:center}' +
      '.cal-dots i{width:5px;height:5px;border-radius:50%;display:block}' +
      '.cal-legend{display:flex;gap:10px;flex-wrap:wrap;margin-top:10px;font-size:.72rem;color:var(--ink-soft)}' +
      '.cal-legend i{display:inline-block;width:7px;height:7px;border-radius:50%;margin-inline-end:4px}' +
      '.day-alerts{display:flex;flex-direction:column;gap:6px;margin:10px 0 2px}' +
      '.day-alert{display:flex;align-items:center;gap:8px;padding:9px 12px;border-radius:12px;font:inherit;' +
        'text-decoration:none;font-size:.85rem;border:1px solid var(--line);background:#fff;color:inherit}' +
      '.day-alert b{font-variant-numeric:tabular-nums}' +
      '.day-alert.warn{background:var(--warn-soft,#FDF1DC);border-color:#E9C98B;color:#7A4A00}' +
      '.day-alert.info{background:var(--brand-soft);border-color:#C9D8EE;color:var(--brand-dark)}' +
      '.day-alert.ok{background:var(--ok-soft,#E7F6EF);border-color:#B7E2CC;color:#0B5B3E}' +
      '.quick-links{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 10px}' +
      '.quick-links .chip{text-decoration:none}';
    document.head.appendChild(st);
  }

  /* ------------------------------ مواعيد الشهر ------------------------------ */
  var MON = { key: '', rows: null, at: 0, promise: null };
  function loadMonth(mk, fresh) {
    if (!fresh && MON.key === mk && MON.rows && (Date.now() - MON.at) < 20000) return Promise.resolve(MON.rows);
    var from = mk + '-01';
    var p;
    if (hasServer()) {
      p = rest('appointments?select=id,date,time,status,patient_id,doctor_id,type_id' +
        '&date=gte.' + from + '&date=lt.' + shiftMonth(mk, 1) + '-01&order=date.asc,time.asc');
    } else if (App.store && App.store.listAppointments) {
      p = App.store.listAppointments({ from: from, to: lastOf(mk) });
    } else {
      p = Promise.resolve([]);
    }
    MON.promise = p.then(function (rows) {
      MON.key = mk; MON.rows = rows || []; MON.at = Date.now();
      return MON.rows;
    }).catch(function (e) { MON.promise = null; throw e; });
    return MON.promise;
  }
  function rowsByDay(mk) {
    var map = {};
    (MON.rows || []).forEach(function (a) {
      var d = String(a.date || '');
      if (d.slice(0, 7) !== mk) return;
      (map[d] = map[d] || []).push(a);
    });
    return map;
  }

  /* ------------------------------ الرسم ------------------------------ */
  function selKey() {
    var s = App.pending.calSel;
    if (s && /^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    return E.todayKey();
  }
  function selMonth() { return selKey().slice(0, 7); }

  function gridHtml(mk, map) {
    var y = +mk.slice(0, 4), m = +mk.slice(5, 7) - 1;
    var firstDow = (new Date(y, m, 1).getDay() + 1) % 7; /* الأسبوع يبدأ سبت */
    var days = new Date(y, m + 1, 0).getDate();
    var today = E.todayKey();
    var sel = selKey();
    var out = '';
    for (var i = 0; i < firstDow; i++) out += '<div class="cal-blank"></div>';
    for (var d = 1; d <= days; d++) {
      var ds = mk + '-' + pad(d);
      var list = map[ds] || [];
      var cls = 'cal-cell' + (ds === today ? ' today' : '') + (ds === sel ? ' sel' : '');
      var dots = '';
      list.slice(0, 4).forEach(function (a) {
        dots += '<i style="background:' + (ST_COLOR[a.status] || '#6B7280') + '"></i>';
      });
      if (list.length > 4) dots += '<i style="background:#C9D8EE"></i>';
      out += '<button class="' + cls + '" data-action="cal.day" data-date="' + ds + '" aria-label="' + ds + ' — ' + list.length + ' موعد">' +
        '<span class="cal-num">' + d + '</span>' +
        (list.length ? '<span class="cal-dots">' + dots + '</span>' : '') +
        '</button>';
    }
    return out;
  }

  function dayRowsHtml(ds, list) {
    if (!list.length) {
      return '<div class="empty">مفيش مواعيد في اليوم ده.' +
        (E.roleCan(App.state.role, 'book') ? '<br><small>اضغط «حجز» تضيف موعد.</small>' : '') + '</div>';
    }
    return list.map(function (a) {
      var st = E.statusMeta(a.status);
      return '<button class="row-link" data-action="appt.open" data-id="' + h(a.id) + '">' +
        '<span class="row-main"><b>' + h(E.formatTimeAr(a.time)) + ' · ' + h(patName(a.patient_id || a.patientId)) + '</b>' +
        '<small>' + h(typeName(a.type_id || a.typeId) || 'زيارة') + (docName(a.doctor_id || a.doctorId) ? ' · ' + h(docName(a.doctor_id || a.doctorId)) : '') + '</small></span>' +
        '<span class="badge ' + st.cls + '">' + h(st.label) + '</span></button>';
    }).join('');
  }

  function paintCalendar() {
    var mk = selMonth();
    var map = rowsByDay(mk);
    var g = document.getElementById('cal-grid');
    var lab = document.getElementById('cal-month');
    var dayBox = document.getElementById('cal-day-box');
    var dayLab = document.getElementById('cal-sel-label');
    if (lab) lab.textContent = monthLabel(mk);
    if (g) g.innerHTML = gridHtml(mk, map);
    if (dayLab) dayLab.textContent = E.formatDateAr(selKey(), { withYear: true });
    if (dayBox) dayBox.innerHTML = dayRowsHtml(selKey(), map[selKey()] || []);
  }

  App.views.calendar = function () {
    injectCss();
    var mk = selMonth();
    var has = MON.key === mk && MON.rows;
    setTimeout(function () {
      loadMonth(mk).then(paintCalendar).catch(function (e) {
        var box = document.getElementById('cal-day-box');
        if (box) {
          box.innerHTML = '<p class="hint">مش عارف أحمّل مواعيد الشهر — اتأكد من النت وجرّب تاني.</p>' +
            '<button class="btn btn-ghost btn-block" data-action="cal.retry">جرّب تاني</button>';
        }
      });
    }, 20);
    return '<div class="page-head"><div class="page-title"><h1>التقويم</h1>' +
        '<p class="sub">مواعيد الشهر — اضغط على أي يوم</p></div>' +
        '<button class="btn btn-ghost" data-action="cal.today">النهاردة</button></div>' +
      '<section class="card">' +
        '<div class="cal-top">' +
          '<button class="icon-btn" data-action="cal.prev" aria-label="الشهر اللي قبله">‹</button>' +
          '<b id="cal-month">' + monthLabel(mk) + '</b>' +
          '<button class="icon-btn" data-action="cal.next" aria-label="الشهر اللي بعده">›</button>' +
        '</div>' +
        '<div class="cal-dow">' + AR_DAYS.map(function (d) { return '<span>' + d + '</span>'; }).join('') + '</div>' +
        '<div class="cal-grid" id="cal-grid">' + (has ? gridHtml(mk, rowsByDay(mk)) : '') + '</div>' +
        '<div class="cal-legend">' +
          ['booked', 'confirmed', 'arrived', 'done', 'no_show'].map(function (s) {
            return '<span><i style="background:' + ST_COLOR[s] + '"></i>' + E.statusMeta(s).label + '</span>';
          }).join('') +
        '</div>' +
      '</section>' +
      '<div class="sec-head"><h2 id="cal-sel-label">' + E.formatDateAr(selKey(), { withYear: true }) + '</h2>' +
        (E.roleCan(App.state.role, 'book') ? '<button class="link" data-action="cal.book">+ حجز</button>' : '') +
      '</div>' +
      '<div id="cal-day-box" class="list">' + (has ? dayRowsHtml(selKey(), rowsByDay(mk)[selKey()] || []) : '<p class="hint">بيتحمّل…</p>') + '</div>';
  };

  /* ------------------------------ أفعال التقويم ------------------------------ */
  App.actions['cal.prev'] = function () {
    App.pending.calSel = shiftMonth(selMonth(), -1) + '-01';
    App.render(); if (App.afterRender) App.afterRender();
  };
  App.actions['cal.next'] = function () {
    App.pending.calSel = shiftMonth(selMonth(), 1) + '-01';
    App.render(); if (App.afterRender) App.afterRender();
  };
  App.actions['cal.today'] = function () {
    App.pending.calSel = E.todayKey();
    App.render(); if (App.afterRender) App.afterRender();
  };
  App.actions['cal.day'] = function (el) {
    App.pending.calSel = el.getAttribute('data-date') || E.todayKey();
    paintCalendar();
  };
  App.actions['cal.book'] = function () {
    App.state.date = selKey();
    App.go('/book');
  };
  App.actions['cal.retry'] = function () {
    MON.key = ''; MON.rows = null;
    App.render(); if (App.afterRender) App.afterRender();
  };
  App.actions['go.calendar'] = function () { App.go('/calendar'); };

  /* ------------------------------ تنبيهات اللوحة ------------------------------ */
  var AL = { at: 0, data: null };
  function canReports() {
    return global.ClinicPerm ? ClinicPerm.can('reports', 'view')
      : (App.state.role === 'manager' || App.state.role === 'reception');
  }
  function loadAlerts(fresh) {
    if (!fresh && AL.data && (Date.now() - AL.at) < 60000) return Promise.resolve(AL.data);
    if (!hasServer()) return Promise.resolve(null);
    var today = E.todayKey();
    var week = E.addDaysKey(today, 7);
    function safe(p) { return p.catch(function () { return []; }); }
    var jobs = [
      permCan('lab', 'view') ? safe(rest('lab_orders?select=id,status&status=eq.received')) : [],
      permCan('inventory', 'view') ? safe(rest('rpc/inventory_list', { method: 'POST', body: {} })) : [],
      permCan('ortho', 'view') ? safe(rest('ortho_visits?select=case_id,next_at&next_at=gte.' + today + '&next_at=lte.' + week)) : []
    ];
    return Promise.all(jobs).then(function (r) {
      var items = r[1];
      if (items && items.inventory_list) items = items.inventory_list;
      if (Array.isArray(items) && items[0] && items[0].inventory_list) items = items[0].inventory_list;
      var low = (items || []).filter(function (i) {
        var q = Number(i.qty), mn = Number(i.min_qty);
        return isFinite(q) && isFinite(mn) && mn > 0 && q <= mn;
      }).length;
      var cases = {};
      (r[2] || []).forEach(function (v) { if (v && v.case_id) cases[v.case_id] = 1; });
      AL.data = { lab: (r[0] || []).length, low: low, ortho: Object.keys(cases).length };
      AL.at = Date.now();
      return AL.data;
    }).catch(function () { return null; });
  }

  function injectToday() {
    if (routeName() !== 'today') return;
    var old = document.getElementById('day-alerts');
    if (old) old.parentNode.removeChild(old);
    var kpis = document.getElementById('today-kpis');
    if (!kpis || !kpis.parentNode) return;
    var box = document.createElement('div');
    box.id = 'day-alerts';
    box.className = 'day-alerts';
    kpis.parentNode.insertBefore(box, kpis.nextSibling);
    loadAlerts().then(function (a) {
      var live = document.getElementById('day-alerts');
      if (!live) return;
      if (!a) { live.innerHTML = ''; return; }
      var out = '';
      if (a.lab) out += '<a class="day-alert info" href="#/lab"><b>' + a.lab + '</b> حالة معمل وصلت العيادة — مستنية التسليم</a>';
      if (a.low) out += '<a class="day-alert warn" href="#/stock"><b>' + a.low + '</b> صنف وصل للحد الأدنى</a>';
      if (a.ortho) out += '<a class="day-alert ok" href="#/ortho"><b>' + a.ortho + '</b> متابعة تقويم خلال الأسبوع</a>';
      live.innerHTML = out;
    });
  }

  /* ------------------------------ مداخل الشاشات ------------------------------ */
  function injectNav() {
    var route = routeName();
    if (route === 'today') {
      var nav = document.querySelector('.date-nav');
      if (nav && nav.parentNode && !document.getElementById('today-quicklinks')) {
        var box = document.createElement('div');
        box.id = 'today-quicklinks';
        box.className = 'quick-links';
        box.innerHTML = '<a class="chip" href="#/calendar">تقويم الشهر</a>' +
          (canReports() ? '<a class="chip" href="#/reports">تقرير الشهر</a>' : '');
        nav.parentNode.insertBefore(box, nav.nextSibling);
      }
    }
    if (route === 'money' && canReports()) {
      var head = document.querySelector('#app .page-head');
      if (head && !document.getElementById('money-report-link')) {
        var b = document.createElement('a');
        b.id = 'money-report-link';
        b.className = 'btn btn-ghost';
        b.href = '#/reports';
        b.textContent = 'تقرير الشهر';
        head.appendChild(b);
      }
    }
    if (route === 'settings' && !document.getElementById('screens-card')) {
      var main = document.querySelector('#app');
      if (main) {
        var card = document.createElement('section');
        card.id = 'screens-card';
        card.className = 'card';
        card.innerHTML = '<h2 class="sec">التقويم والتقارير</h2>' +
          '<p class="hint">شاشات الشهر: مواعيد الشهر وملخّص الإيراد والمصاريف.</p>' +
          '<button class="btn btn-ghost btn-block" data-action="go.calendar">التقويم الشهري</button>' +
          (canReports() ? '<button class="btn btn-ghost btn-block" data-action="go.reports">تقرير الشهر</button>' : '');
        main.appendChild(card);
      }
    }
  }
  App.actions['go.reports'] = function () { App.go('/reports'); };

  /* ------------------------------ الربط ------------------------------ */
  function boot() {
    try { injectCss(); } catch (e) {}
    var prev = App.afterRender;
    App.afterRender = function () {
      if (prev) { try { prev.apply(App, arguments); } catch (e) {} }
      try {
        if (routeName() === 'calendar' && MON.key === selMonth() && MON.rows) paintCalendar();
      } catch (e) {}
      try { injectToday(); } catch (e) {}
      try { injectNav(); } catch (e) {}
    };
  }
  if (App.booted) setTimeout(boot, 0); else setTimeout(boot, 500);
})(typeof window !== 'undefined' ? window : globalThis);
