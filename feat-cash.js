/* =========================================================================
   feat-cash.js — كشف حساب المريض + يومية الكاش (إقفال اليوم)
   -------------------------------------------------------------------------
   ملف مستقل: بيدخل على شاشة الفلوس وشاشة المريض من غير ما يعدّل ملفاتها.
   الأرقام المعروضة بتتقرأ من السيرفر، وأرقام الإقفال بتيجي من دالة على
   السيرفر (clinic_cash_day) مش من المتصفح.
   ========================================================================= */
(function (global) {
  'use strict';
  var E = global.Eyada, App = global.App;
  if (!E || !App) return;
  var h = App.h;

  var METHOD_AR = { cash: 'نقدي', card: 'كارت', transfer: 'تحويل', instapay: 'إنستاباي', vodafone_cash: 'فودافون كاش' };

  function money(n) { return (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-US'); }
  function num(v) { var n = parseFloat(String(v == null ? '' : v).replace(/[^\d.-]/g, '')); return isNaN(n) ? 0 : n; }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function isManager() { return App.state.role === 'manager'; }
  function canSeeMoney() { return App.state.role === 'manager' || App.state.role === 'reception'; }
  function today() { return E.todayKey(); }
  function rest(path, opts) { return global.SUPA.rest(path, opts || {}); }
  function cairoDay(iso) {
    var d = new Date(iso);
    if (!d || isNaN(d.getTime())) return String(iso || '').slice(0, 10);
    var p = E.cairoParts(d);
    return p.year + '-' + pad2(p.month) + '-' + pad2(p.day);
  }
  function clockAr(ts) {
    try { return new Intl.DateTimeFormat('ar-EG-u-nu-latn', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' }).format(new Date(ts)); }
    catch (e) { return ''; }
  }
  function dayStartISO(dateKey) { return E.cairoToInstant(dateKey, '00:00').toISOString(); }
  function nextDay(dateKey) {
    var d = new Date(dateKey + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  }
  function errText(e, fallback) {
    var m = (e && (e.message || e.msg)) || '';
    var ar = m.match(/[\u0600-\u06FF][\u0600-\u06FF\s0-9%().،:\-]*/);
    if (ar && ar[0] && ar[0].trim().length > 3) return ar[0].trim();
    return fallback;
  }
  function patientsList() { return (App.state.patients || []); }
  function patientName(id) {
    var p = patientsList().filter(function (x) { return x.id === id; })[0];
    return (p && p.name) || 'مريض';
  }

  /* ------------------------------ طباعة ------------------------------ */
  var PRINT_CSS = 'body{font-family:Tahoma,Arial,sans-serif;padding:22px;line-height:1.7;color:#111}' +
    'h1{font-size:18px;margin:0 0 2px}h2{font-size:14px;margin:16px 0 6px;border-bottom:1px solid #ddd;padding-bottom:4px}' +
    '.sub{color:#555;font-size:12px}.row{display:flex;justify-content:space-between;border-bottom:1px dashed #ddd;padding:5px 0}' +
    'table{width:100%;margin-top:8px;border-collapse:collapse;font-size:12px}td,th{border-bottom:1px solid #eee;padding:5px;text-align:right}' +
    'th{background:#f6f7f9}.num{font-variant-numeric:tabular-nums;white-space:nowrap}' +
    '.foot{margin-top:18px;font-size:11px;color:#666}@media print{body{padding:0}}';

  function printNode(title, inner) {
    var w = global.open('', '_blank');
    if (!w) { App.toast('المتصفح منع فتح نافذة الطبع', 'bad'); return; }
    w.document.write('<html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>' + h(title) + '</title>' +
      '<style>' + PRINT_CSS + '</style></head><body>' + inner + '</body></html>');
    w.document.close();
    w.focus();
    setTimeout(function () { try { w.print(); } catch (e) {} }, 300);
  }

  function clinicHead() {
    var st = App.state.settings || {};
    var name = String(st.clinicName || '').trim();
    return '<h1>' + h(name || 'عيادة') + '</h1>' +
      (st.clinicPhone ? '<div class="sub" dir="ltr">' + h(st.clinicPhone) + '</div>' : '') +
      (st.clinicAddress ? '<div class="sub">' + h(st.clinicAddress) + '</div>' : '');
  }

  /* ------------------------------ كشف حساب المريض ------------------------------ */
  function statementHtml(patient, invs, pays) {
    var events = [];
    (invs || []).forEach(function (i) {
      events.push({
        ts: i.created_at, day: cairoDay(i.created_at), kind: 'فاتورة',
        desc: 'فاتورة' + (i.number ? ' #' + i.number : '') + (Number(i.discount) ? ' (خصم ' + money(i.discount) + ')' : ''),
        debit: Number(i.total) || 0, credit: 0
      });
    });
    (pays || []).forEach(function (p) {
      events.push({
        ts: p.paid_at, day: cairoDay(p.paid_at), kind: 'دفعة',
        desc: 'دفعة ' + (METHOD_AR[p.method] || p.method || '') + (p.taken_by_name ? ' · ' + p.taken_by_name : ''),
        debit: 0, credit: Number(p.amount) || 0
      });
    });
    events.sort(function (a, b) { return String(a.ts || '').localeCompare(String(b.ts || '')); });
    var billed = 0, paid = 0, bal = 0;
    var rows = events.map(function (e) {
      billed += e.debit; paid += e.credit; bal += (e.debit - e.credit);
      return '<tr><td>' + h(E.formatDateAr(e.day)) + '</td><td>' + h(e.kind) + '<div class="sub">' + h(e.desc) + '</div></td>' +
        '<td class="num">' + (e.debit ? money(e.debit) : '') + '</td>' +
        '<td class="num">' + (e.credit ? money(e.credit) : '') + '</td>' +
        '<td class="num"><b>' + money(bal) + '</b></td></tr>';
    }).join('');
    return clinicHead() +
      '<h2>كشف حساب</h2>' +
      '<div class="row"><span>المريض</span><b>' + h(patient.name || '') + '</b></div>' +
      (patient.phone ? '<div class="row"><span>الموبايل</span><b dir="ltr">' + h(patient.phone) + '</b></div>' : '') +
      '<div class="row"><span>تاريخ الكشف</span><b>' + h(E.formatDateAr(today(), { withYear: true })) + '</b></div>' +
      '<div class="row"><span>إجمالي الفواتير</span><b class="num">' + money(billed) + ' ج</b></div>' +
      '<div class="row"><span>إجمالي المدفوع</span><b class="num">' + money(paid) + ' ج</b></div>' +
      '<div class="row"><span>الباقي على المريض</span><b class="num">' + money(Math.max(0, billed - paid)) + ' ج</b></div>' +
      (events.length
        ? '<table><tr><th>التاريخ</th><th>البيان</th><th>مدين</th><th>دائن</th><th>الرصيد</th></tr>' + rows + '</table>'
        : '<p class="sub">مفيش حركات مالية على المريض ده.</p>') +
      '<div class="foot">الكشف ده صادر من التطبيق بعد قراءة الفواتير والدفعات المسجلة على السيرفر.</div>';
  }

  /* حركة الحساب: فواتير (مدين) ودفعات (دائن) بالترتيب الزمني ورصيد جاري */
  function ledgerRows(invs, pays) {
    var evs = [];
    (invs || []).forEach(function (i) {
      evs.push({ ts: i.created_at, day: cairoDay(i.created_at), desc: 'فاتورة' + (i.number ? ' #' + i.number : '') + (Number(i.discount) ? ' (خصم ' + money(i.discount) + ')' : ''), d: Number(i.total) || 0, c: 0 });
    });
    (pays || []).forEach(function (p) {
      evs.push({ ts: p.paid_at, day: cairoDay(p.paid_at), desc: 'دفعة ' + (METHOD_AR[p.method] || p.method || '') + (p.taken_by_name ? ' · ' + p.taken_by_name : ''), d: 0, c: Number(p.amount) || 0 });
    });
    evs.sort(function (a, b) { return String(a.ts || '').localeCompare(String(b.ts || '')); });
    var bal = 0;
    return evs.map(function (e) {
      bal += (e.d - e.c);
      return '<tr><td>' + h(E.formatDateAr(e.day)) + '</td><td>' + h(e.desc) + '</td>' +
        '<td class="num">' + (e.d ? money(e.d) : '') + '</td>' +
        '<td class="num">' + (e.c ? money(e.c) : '') + '</td>' +
        '<td class="num"><b>' + money(bal) + '</b></td></tr>';
    }).join('');
  }

  function openStatement(patientId) {
    var patient = patientsList().filter(function (p) { return p.id === patientId; })[0] || { id: patientId, name: 'مريض' };
    Promise.all([
      rest('invoices?select=*&patient_id=eq.' + encodeURIComponent(patientId) + '&order=created_at.asc'),
      rest('payments?select=*&patient_id=eq.' + encodeURIComponent(patientId) + '&order=paid_at.asc')
    ]).then(function (r) {
      var invs = r[0] || [], pays = r[1] || [];
      var billed = invs.reduce(function (s, i) { return s + (Number(i.total) || 0); }, 0);
      var paid = pays.reduce(function (s, p) { return s + (Number(p.amount) || 0); }, 0);
      var events = ledgerRows(invs, pays);
      App.openSheet('كشف حساب · ' + (patient.name || ''),
        '<div class="detail-row"><span>إجمالي الفواتير</span><b>' + money(billed) + ' ج</b></div>' +
        '<div class="detail-row"><span>المدفوع</span><b>' + money(paid) + ' ج</b></div>' +
        '<div class="detail-row"><span>الباقي</span><b>' + money(Math.max(0, billed - paid)) + ' ج</b></div>' +
        (events
          ? '<h3 class="sec">الحركة (' + (invs.length + pays.length) + ')</h3>' +
            '<div class="ledger-wrap"><table class="ledger"><tr><th>التاريخ</th><th>البيان</th><th>مدين</th><th>دائن</th><th>الرصيد</th></tr>' + events + '</table></div>'
          : '<p class="hint">مفيش حركات مالية على المريض ده.</p>'),
        { footer: events ? '<button class="btn btn-primary btn-block" data-action="cash.stmtprint" data-patient="' + h(patientId) + '">اطبع / شارك الكشف</button>' : '' });
    }).catch(function (e) { App.toast(errText(e, 'مش عارف أطلع كشف الحساب دلوقتي'), 'bad'); });
  }

  App.actions['cash.stmt'] = function (el) {
    var id = el.getAttribute('data-patient');
    if (!id) return;
    openStatement(id);
  };

  App.actions['cash.stmtprint'] = function (el) {
    var id = el.getAttribute('data-patient');
    var patient = patientsList().filter(function (p) { return p.id === id; })[0] || { id: id, name: 'مريض' };
    Promise.all([
      rest('invoices?select=*&patient_id=eq.' + encodeURIComponent(id) + '&order=created_at.asc'),
      rest('payments?select=*&patient_id=eq.' + encodeURIComponent(id) + '&order=paid_at.asc')
    ]).then(function (r) {
      printNode('كشف حساب · ' + (patient.name || ''), statementHtml(patient, r[0] || [], r[1] || []));
    }).catch(function (e) { App.toast(errText(e, 'مش عارف أطبع الكشف دلوقتي'), 'bad'); });
  };

  /* ------------------------------ يومية الكاش ------------------------------ */
  var cashDay = today();

  function loadCashDay(day) {
    var from = dayStartISO(day), to = dayStartISO(nextDay(day));
    var jobs = [
      rest('payments?select=*&paid_at=gte.' + encodeURIComponent(from) + '&paid_at=lt.' + encodeURIComponent(to) + '&order=paid_at.asc'),
      isManager() ? rest('expenses?select=*&spent_on=eq.' + encodeURIComponent(day)) : Promise.resolve([])
    ];
    var authoritative = rest('rpc/clinic_cash_day', { method: 'POST', body: { p_day: day } })
      .catch(function () { return null; });
    return Promise.all(jobs.concat([authoritative])).then(function (r) {
      return { pays: r[0] || [], exps: r[1] || [], server: r[2] || null };
    });
  }

  function cashSummary(pays, exps, server) {
    var collected = server && server.collected != null ? Number(server.collected)
      : pays.reduce(function (s, p) { return s + (Number(p.amount) || 0); }, 0);
    var spent = server && server.expenses != null ? Number(server.expenses)
      : exps.reduce(function (s, x) { return s + (Number(x.amount) || 0); }, 0);
    var byMethod = {}, byStaff = {};
    if (server && server.by_method) {
      Object.keys(server.by_method).forEach(function (k) { byMethod[k] = Number(server.by_method[k]) || 0; });
    } else {
      pays.forEach(function (p) {
        var k = p.method || 'cash';
        byMethod[k] = (byMethod[k] || 0) + (Number(p.amount) || 0);
      });
    }
    if (server && Array.isArray(server.by_staff)) {
      server.by_staff.forEach(function (s) { byStaff[s.name] = Number(s.amount) || 0; });
    } else {
      pays.forEach(function (p) {
        var k = (p.taken_by_name || 'غير معروف').trim();
        byStaff[k] = (byStaff[k] || 0) + (Number(p.amount) || 0);
      });
    }
    return {
      collected: collected, spent: spent, net: collected - spent,
      count: server && server.count != null ? Number(server.count) : pays.length,
      byMethod: byMethod, byStaff: byStaff,
      closed: (server && server.closed) || null,
      serverOk: !!(server && server.collected != null)
    };
  }

  function cashSheetBody(day, data) {
    var sum = cashSummary(data.pays, data.exps, data.server);
    var closed = sum.closed;
    var mKeys = Object.keys(sum.byMethod).sort(function (a, b) { return sum.byMethod[b] - sum.byMethod[a]; });
    var sKeys = Object.keys(sum.byStaff).sort(function (a, b) { return sum.byStaff[b] - sum.byStaff[a]; });
    var methodRows = mKeys.length ? mKeys.map(function (k) {
      return '<div class="detail-row"><span>' + h(METHOD_AR[k] || k) + '</span><b>' + money(sum.byMethod[k]) + ' ج</b></div>';
    }).join('') : '<p class="hint">مفيش دفعات في اليوم ده.</p>';
    var staffRows = sKeys.length ? sKeys.map(function (k) {
      return '<div class="detail-row"><span>' + h(k) + '</span><b>' + money(sum.byStaff[k]) + ' ج</b></div>';
    }).join('') : '<p class="hint">مفيش محصّل مسجل.</p>';
    var payRows = data.pays.length ? data.pays.map(function (p) {
      return '<div class="pay-row"><span>' + money(p.amount) + ' ج</span>' +
        '<small>' + h(clockAr(p.paid_at)) + ' · ' + h(patientName(p.patient_id)) +
        ' · ' + h(METHOD_AR[p.method] || p.method || '') +
        ' · ' + h(p.taken_by_name || '—') + '</small></div>';
    }).join('') : '<p class="hint">مفيش دفعات في اليوم ده.</p>';
    var closedBox = closed
      ? '<div class="closed-banner">مقفولة · ' + h(closed.closed_by_name || closed.closed_by || '') +
        ' · ' + h(clockAr(closed.closed_at)) + (closed.note ? ' · ' + h(closed.note) : '') + '</div>'
      : '<p class="hint">اليومية مفتوحة. أقفلها في آخر اليوم عشان أرقام اليوم تتجمّد ومحدش يقدر يعدّل دفعاته.</p>';
    var drawer = Number(sum.byMethod.cash || 0);
    var transfers = sum.collected - drawer;
    return '<div class="cash-day-head">' +
        '<label class="field"><span>اليوم</span><input type="date" id="cash-day" value="' + h(day) + '"></label>' +
      '</div>' +
      '<div class="money-cards">' +
        '<div class="money-big money-ok"><span>' + money(sum.collected) + ' ج</span><small>محصّل</small></div>' +
        (isManager() ? '<div class="money-big money-bad"><span>' + money(sum.spent) + ' ج</span><small>مصاريف</small></div>' +
          '<div class="money-big"><span>' + money(sum.net) + ' ج</span><small>الصافي</small></div>' : '') +
        '<div class="money-big"><span>' + sum.count + '</span><small>عدد الدفعات</small></div>' +
      '</div>' + closedBox +
      '<div class="drawer-line"><span>الدرج النقدي</span><b>' + money(drawer) + ' ج</b>' +
        '<span class="drawer-sep">·</span><span>تحويلات وكارت</span><b>' + money(transfers) + ' ج</b></div>' +
      '<h3 class="sec">حسب طريقة الدفع</h3>' + methodRows +
      '<h3 class="sec">مين حصّل كام</h3>' + staffRows +
      '<h3 class="sec">الدفعات (' + data.pays.length + ')</h3>' + payRows +
      (sum.serverOk ? '' : '<p class="hint">أرقام اليوم محسوبة من الدفعات اللي على الشاشة، لأن دالة اليومية على السيرفر مش متاحة.</p>');
  }

  function openCashDay(day) {
    if (!canSeeMoney()) { App.toast('اليومية للمدير والاستقبال', 'bad'); return; }
    cashDay = day || today();
    App.openSheet('يومية الكاش', '<p class="hint">بيتحمّل…</p>', {});
    loadCashDay(cashDay).then(function (data) {
      var sum = cashSummary(data.pays, data.exps, data.server);
      var footer = '<button class="btn btn-ghost" data-action="cash.print" data-day="' + h(cashDay) + '">اطبع</button>';
      if (!sum.closed) footer += '<button class="btn btn-primary" data-action="cash.close" data-day="' + h(cashDay) + '">اقفل اليوم</button>';
      else if (isManager()) footer += '<button class="btn btn-ghost" data-action="cash.reopen" data-day="' + h(cashDay) + '">إعادة فتح (مدير)</button>';
      App.openSheet('يومية الكاش · ' + E.formatDateAr(cashDay), cashSheetBody(cashDay, data), { footer: footer });
      var inp = document.getElementById('cash-day');
      if (inp) inp.addEventListener('change', function () { if (inp.value) openCashDay(inp.value); });
    }).catch(function (e) { App.toast(errText(e, 'مش عارف أحمّل يومية الكاش دلوقتي'), 'bad'); });
  }

  App.actions['cash.day'] = function () { openCashDay(today()); };

  App.actions['cash.close'] = function (el) {
    var day = el.getAttribute('data-day') || today();
    if (el.disabled) return;
    if (!el.getAttribute('data-ok')) {
      App.askDelete('إقفال يومية ' + E.formatDateAr(day),
        'بعد الإقفال مفيش حد يقدر يسجل أو يعدّل أو يمسح دفعة في اليوم ده، إلا لو المدير فتحه تاني. اتأكد إن الدرج اتجرد.',
        'أيوه، اقفل اليومية', function () { el.setAttribute('data-ok', '1'); App.actions['cash.close'](el); });
      return;
    }
    el.disabled = true;
    rest('rpc/clinic_cash_close', { method: 'POST', body: { p_day: day, p_note: '' } })
      .then(function () { App.toast('اليومية اتقفلت'); openCashDay(day); })
      .catch(function (e) { el.disabled = false; App.toast(errText(e, 'اليومية ما اتقفلتش'), 'bad'); });
  };

  App.actions['cash.reopen'] = function (el) {
    if (!isManager()) { App.toast('إعادة فتح اليومية للمدير بس', 'bad'); return; }
    var day = el.getAttribute('data-day') || today();
    if (!el.getAttribute('data-ok')) {
      App.askDelete('إعادة فتح اليومية', 'اليوم ' + E.formatDateAr(day) + ' هيرجع مفتوح وتقدر تضيف أو تمسح دفعات فيه تاني.',
        'أيوه، افتحها', function () { el.setAttribute('data-ok', '1'); App.actions['cash.reopen'](el); });
      return;
    }
    if (el.disabled) return;
    el.disabled = true;
    rest('rpc/clinic_cash_reopen', { method: 'POST', body: { p_day: day } })
      .then(function () { App.toast('اليومية اتفتحت تاني'); openCashDay(day); })
      .catch(function (e) { el.disabled = false; App.toast(errText(e, 'مش عارف أفتح اليومية'), 'bad'); });
  };

  App.actions['cash.print'] = function (el) {
    var day = el.getAttribute('data-day') || today();
    loadCashDay(day).then(function (data) {
      var sum = cashSummary(data.pays, data.exps, data.server);
      var mKeys = Object.keys(sum.byMethod), sKeys = Object.keys(sum.byStaff);
      var payRows = data.pays.map(function (p) {
        return '<tr><td>' + h(clockAr(p.paid_at)) + '</td><td>' + h(patientName(p.patient_id)) + '</td>' +
          '<td>' + h(METHOD_AR[p.method] || p.method || '') + '</td><td>' + h(p.taken_by_name || '—') + '</td>' +
          '<td class="num">' + money(p.amount) + '</td></tr>';
      }).join('');
      printNode('يومية الكاش · ' + day,
        clinicHead() +
        '<h2>يومية الكاش · ' + h(E.formatDateAr(day, { withYear: true })) + '</h2>' +
        '<div class="row"><span>المحصّل</span><b class="num">' + money(sum.collected) + ' ج</b></div>' +
        (isManager() ? '<div class="row"><span>المصاريف</span><b class="num">' + money(sum.spent) + ' ج</b></div>' +
          '<div class="row"><span>الصافي</span><b class="num">' + money(sum.net) + ' ج</b></div>' : '') +
        '<h2>حسب طريقة الدفع</h2>' + mKeys.map(function (k) {
          return '<div class="row"><span>' + h(METHOD_AR[k] || k) + '</span><b class="num">' + money(sum.byMethod[k]) + ' ج</b></div>';
        }).join('') +
        '<h2>مين حصّل كام</h2>' + sKeys.map(function (k) {
          return '<div class="row"><span>' + h(k) + '</span><b class="num">' + money(sum.byStaff[k]) + ' ج</b></div>';
        }).join('') +
        '<h2>الدفعات (' + data.pays.length + ')</h2>' +
        (data.pays.length ? '<table><tr><th>الساعة</th><th>المريض</th><th>الطريقة</th><th>المحصّل</th><th>المبلغ</th></tr>' + payRows + '</table>' : '<p class="sub">مفيش دفعات.</p>') +
        (sum.closed ? '<div class="foot">اليومية مقفولة: ' + h(sum.closed.closed_by_name || '') + ' · ' + h(clockAr(sum.closed.closed_at)) + '</div>' : '<div class="foot">اليومية لسه مفتوحة.</div>'));
    }).catch(function (e) { App.toast(errText(e, 'مش عارف أطبع اليومية'), 'bad'); });
  };

  /* ------------------------------ الربط بالشاشات ------------------------------ */
  var CSS = '.cash-day-head{margin:6px 0 10px}.closed-banner{background:var(--ok-soft,#e7f6ec);color:var(--ok,#1a7f45);' +
    'border-radius:12px;padding:9px 12px;font-size:.85rem;margin:6px 0;font-weight:600}' +
    '.money-quick{display:flex;gap:8px;margin:6px 0 10px}.money-quick .btn{flex:1}' +
    '.pinv-tools{display:flex;gap:8px;margin:6px 0}.pinv-tools .btn{flex:1}' +
    '.ledger-wrap{max-height:52vh;overflow:auto;border:1px solid var(--line);border-radius:12px}' +
    '.ledger{width:100%;border-collapse:collapse;font-size:.82rem}.ledger th{position:sticky;top:0;background:var(--card);' +
    'border-bottom:1px solid var(--line);padding:6px;text-align:right;font-weight:600;color:var(--ink-soft)}' +
    '.ledger td{border-bottom:1px solid var(--line);padding:6px;text-align:right;vertical-align:top}' +
    '.ledger .num{font-variant-numeric:tabular-nums;white-space:nowrap}' +
    '.drawer-line{display:flex;align-items:center;gap:6px;justify-content:center;flex-wrap:wrap;' +
    'background:var(--card);border:1px solid var(--line);border-radius:12px;padding:8px;margin:6px 0;font-size:.86rem}' +
    '.drawer-line b{font-variant-numeric:tabular-nums}.drawer-sep{color:var(--ink-soft)}';
  function injectCss() {
    if (document.getElementById('cash-css')) return;
    var st = document.createElement('style');
    st.id = 'cash-css';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function ensureMoneyButton() {
    if (String(location.hash || '').indexOf('#/money') !== 0) return;
    var box = document.getElementById('money-body');
    if (!box || !box.firstChild) return;
    if (box.querySelector('[data-action="cash.day"]')) return;
    var wrap = document.createElement('div');
    wrap.className = 'money-quick';
    wrap.innerHTML = '<button class="btn btn-ghost" data-action="cash.day">يومية الكاش</button>';
    box.insertBefore(wrap, box.firstChild);
  }

  function ensurePatientStatement() {
    var m = String(location.hash || '').match(/^#\/patient\/([^\/?]+)/);
    if (!m) return;
    var pid = decodeURIComponent(m[1]);
    var box = document.getElementById('clinic-invoices');
    if (!box || !box.firstChild) return;
    if (box.querySelector('[data-action="cash.stmt"]')) return;
    var head = box.querySelector('h2.sec');
    var wrap = document.createElement('div');
    wrap.className = 'pinv-tools';
    wrap.innerHTML = '<button class="btn btn-ghost" data-action="cash.stmt" data-patient="' + h(pid) + '">كشف حساب المريض</button>';
    if (head && head.nextSibling) box.insertBefore(wrap, head.nextSibling);
    else box.appendChild(wrap);
  }

  function ensure() {
    injectCss();
    ensureMoneyButton();
    ensurePatientStatement();
  }

  var prevAfter = App.afterRender;
  App.afterRender = function () {
    if (prevAfter) { try { prevAfter.apply(App, arguments); } catch (e) {} }
    ensure();
    setTimeout(ensure, 400);
  };
  global.addEventListener('hashchange', function () { setTimeout(ensure, 200); });
  setInterval(ensure, 1500);
  if (document.readyState !== 'loading') setTimeout(ensure, 500);
})(typeof window !== 'undefined' ? window : globalThis);
