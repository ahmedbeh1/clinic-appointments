/* =========================================================================
   feat-reports.js — تقرير الشهر + فاتورة الزيارة للطباعة + فلاتر المرضى السريعة
   -------------------------------------------------------------------------
   ملف مستقل: بيضيف شاشة #/reports (ملخّص شهري: إيراد، مصاريف، صافي، إيراد
   بالأسبوع، أداء الأطباء، أكثر الإجراءات، مرضى جدد، متأخرات وأكبر المديونيات)،
   وزر «فاتورة للطباعة» على فاتورة الزيارة، وفلاتر سريعة في شاشة المرضى.
   القراءة من نفس الجداول (payments, invoices, expenses, appointments) —
   الصلاحيات على السيرفر زي ما هي، والمصاريف للمدير بس زي شاشة الفلوس.
   ========================================================================= */
(function (global) {
  'use strict';
  var E = global.Eyada, App = global.App;
  if (!E || !App) return;
  var h = App.h;

  var AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
    'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  var EXP_CATS = [['supplies', 'مستلزمات'], ['rent', 'إيجار'], ['salaries', 'مرتبات'],
    ['utilities', 'فواتير'], ['other', 'حاجات تانية']];

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function money(n) { return (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-US'); }
  function num(v) { var n = parseFloat(String(v == null ? '' : v).replace(/[^\d.-]/g, '')); return isNaN(n) ? 0 : n; }
  function rest(p, o) { return global.SUPA.rest(p, o || {}); }
  function hasServer() { return !!(global.SUPA && SUPA.rest && SUPA.token && SUPA.token()); }
  function isManager() { return App.state.role === 'manager'; }
  function canReports() {
    return global.ClinicPerm ? ClinicPerm.can('reports', 'view')
      : (App.state.role === 'manager' || App.state.role === 'reception');
  }
  function catLabel(c) {
    var f = EXP_CATS.filter(function (x) { return x[0] === c; })[0];
    return f ? f[1] : (c || 'تانية');
  }
  function patById(id) {
    return (App.state.patients || []).filter(function (x) { return x.id === id; })[0];
  }
  function patName(id) { var p = patById(id); return (p && p.name) || 'مريض'; }
  function docName(id) {
    var d = (App.state.doctors || []).filter(function (x) { return x.id === id; })[0];
    return (d && d.name) || 'بدون طبيب';
  }
  function typeName(id) {
    var t = E.visitTypeById(App.state.settings.visitTypes, id);
    return (t && t.name) || 'زيارة';
  }
  function shiftMonth(mk, delta) {
    var d = new Date(+mk.slice(0, 4), +mk.slice(5, 7) - 1 + delta, 1);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1);
  }
  function monthLabel(mk) { return AR_MONTHS[+mk.slice(5, 7) - 1] + ' ' + mk.slice(0, 4); }
  function lastOf(mk) {
    var d = new Date(+mk.slice(0, 4), +mk.slice(5, 7), 0);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function dayStartISO(dateKey) { return E.cairoToInstant(dateKey, '00:00').toISOString(); }
  function curMonth() {
    var m = App.pending.repMonth;
    return (m && /^\d{4}-\d{2}$/.test(m)) ? m : E.todayKey().slice(0, 7);
  }

  function routeName() {
    var raw = String(location.hash || '').replace(/^#\/?/, '');
    return (raw.split('/')[0] || 'today');
  }

  function injectCss() {
    if (document.getElementById('feat-reports-css')) return;
    var st = document.createElement('style');
    st.id = 'feat-reports-css';
    st.textContent =
      '.rep-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px}' +
      '.rep-bars{display:flex;align-items:flex-end;gap:8px;height:104px;padding:6px 2px 0}' +
      '.rep-bars .b{flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:4px;height:100%}' +
      '.rep-bars .b i{display:block;width:100%;max-width:34px;border-radius:6px 6px 0 0;background:var(--brand);min-height:4px}' +
      '.rep-bars .b span{font-size:.64rem;color:var(--ink-soft);white-space:nowrap}' +
      '.rep-bars .b b{font-size:.64rem;color:var(--ink);font-variant-numeric:tabular-nums}' +
      '.rep-tbl{width:100%;border-collapse:collapse;font-size:.86rem}' +
      '.rep-tbl th,.rep-tbl td{border-bottom:1px solid var(--line);padding:7px 4px;text-align:right}' +
      '.rep-tbl th{color:var(--ink-soft);font-weight:600;font-size:.76rem}' +
      '.rep-tbl td.n{font-variant-numeric:tabular-nums}' +
      '.rep-line{display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-bottom:1px dashed var(--line);font-size:.88rem}' +
      '.rep-line:last-child{border-bottom:0}' +
      '.rep-line b{font-variant-numeric:tabular-nums}' +
      '.rep-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px;margin-bottom:8px}' +
      '.rep-card{background:#fff;border:1px solid var(--line);border-radius:14px;padding:10px}' +
      '.rep-card span{display:block;font-weight:700;font-size:1.02rem;font-variant-numeric:tabular-nums}' +
      '.rep-card small{color:var(--ink-soft);font-size:.74rem}' +
      '.rep-card.good span{color:var(--ok,#0F766E)}.rep-card.bad span{color:var(--bad,#B00020)}' +
      '.rep-form{display:grid;gap:8px;margin-top:10px}' +
      '.rep-form input,.rep-form select{border:1px solid var(--line);border-radius:12px;padding:11px;font:inherit;background:#fff}';
    document.head.appendChild(st);
  }

  /* ------------------------------ بيانات الشهر ------------------------------ */
  var REP = { key: '', data: null, at: 0 };
  function safe(p, fb) { return p.catch(function () { return fb; }); }
  function loadReport(mk, fresh) {
    if (!fresh && REP.key === mk && REP.data && (Date.now() - REP.at) < 30000) return Promise.resolve(REP.data);
    if (!hasServer()) return Promise.reject(new Error('offline'));
    var first = mk + '-01';
    var fromISO = dayStartISO(first);
    var toISO = dayStartISO(shiftMonth(mk, 1) + '-01');
    return Promise.all([
      safe(rest('payments?select=id,amount,paid_at,method,invoice_id&paid_at=gte.' + fromISO +
        '&paid_at=lt.' + toISO + '&order=paid_at.asc&limit=2000'), []),
      safe(rest('invoices?select=id,total,paid,discount,status,patient_id,appointment_id&created_at=gte.' +
        fromISO + '&created_at=lt.' + toISO + '&limit=2000'), []),
      safe(rest('invoices?select=id,total,paid,status,patient_id&status=neq.paid&limit=1000'), []),
      isManager() ? safe(rest('expenses?select=id,amount,category,spent_on,note&spent_on=gte.' + first +
        '&spent_on=lte.' + lastOf(mk) + '&order=spent_on.desc'), []) : Promise.resolve([]),
      safe(rest('appointments?select=id,date,doctor_id,type_id,price,status&date=gte.' + first +
        '&date=lte.' + lastOf(mk) + '&limit=2000'), [])
    ]).then(function (r) {
      var data = { pays: r[0] || [], invs: r[1] || [], open: r[2] || [], exps: r[3] || [], appts: r[4] || [] };
      REP.key = mk; REP.data = data; REP.at = Date.now();
      return data;
    });
  }

  function compute(d, mk) {
    var out = { revenue: 0, expenses: 0, net: 0, payCount: (d.pays || []).length,
      weeks: [0, 0, 0, 0, 0], docs: [], types: [], newPatients: 0,
      outstanding: 0, openCount: 0, debtors: [], byCat: [], exps: d.exps || [] };
    (d.pays || []).forEach(function (p) {
      var amt = num(p.amount);
      out.revenue += amt;
      var parts = E.cairoParts(new Date(p.paid_at));
      var day = parts && parts.day ? parts.day : 1;
      var w = Math.min(4, Math.max(0, Math.floor((day - 1) / 7)));
      out.weeks[w] += amt;
    });
    out.expenses = (d.exps || []).reduce(function (s, e) { return s + num(e.amount); }, 0);
    out.net = out.revenue - out.expenses;

    var apptById = {};
    (d.appts || []).forEach(function (a) { apptById[a.id] = a; });
    var invById = {};
    (d.invs || []).forEach(function (i) { invById[i.id] = i; });

    var perDoc = {};
    (d.appts || []).forEach(function (a) {
      if (a.status !== 'done') return;
      var k = a.doctor_id || '';
      perDoc[k] = perDoc[k] || { id: k, visits: 0, collected: 0 };
      perDoc[k].visits++;
    });
    (d.pays || []).forEach(function (p) {
      var inv = invById[p.invoice_id];
      if (!inv || !inv.appointment_id) return;
      var ap = apptById[inv.appointment_id];
      if (!ap) return;
      var k = ap.doctor_id || '';
      perDoc[k] = perDoc[k] || { id: k, visits: 0, collected: 0 };
      perDoc[k].collected += num(p.amount);
    });
    out.docs = Object.keys(perDoc).map(function (k) { return perDoc[k]; })
      .sort(function (a, b) { return b.collected - a.collected; });

    var byType = {};
    (d.appts || []).forEach(function (a) {
      if (a.status !== 'done') return;
      var k = a.type_id || '';
      byType[k] = byType[k] || { name: typeName(k), n: 0, v: 0 };
      byType[k].n++;
      byType[k].v += num(a.price);
    });
    out.types = Object.keys(byType).map(function (k) { return byType[k]; })
      .sort(function (a, b) { return b.n - a.n; }).slice(0, 6);

    out.newPatients = (App.state.patients || []).filter(function (p) {
      if (!p.createdAt) return false;
      var parts = E.cairoParts(new Date(p.createdAt));
      return parts && (parts.year + '-' + pad(parts.month)) === mk;
    }).length;

    var debt = {};
    (d.open || []).forEach(function (i) {
      var st = String(i.status || '');
      if (st === 'cancelled' || st === 'void') return;
      var left = num(i.total) - num(i.paid);
      if (left <= 0.5) return;
      out.outstanding += left;
      out.openCount++;
      var k = i.patient_id || '';
      debt[k] = (debt[k] || 0) + left;
    });
    out.debtors = Object.keys(debt).map(function (k) { return { id: k, bal: debt[k] }; })
      .sort(function (a, b) { return b.bal - a.bal; }).slice(0, 5);

    var cats = {};
    (d.exps || []).forEach(function (e) { cats[e.category || 'other'] = (cats[e.category || 'other'] || 0) + num(e.amount); });
    out.byCat = Object.keys(cats).map(function (c) { return { c: c, v: cats[c] }; })
      .sort(function (a, b) { return b.v - a.v; });
    return out;
  }

  /* ------------------------------ الشاشة ------------------------------ */
  function bodyHtml(c, mk) {
    var maxW = Math.max.apply(null, c.weeks.concat([1]));
    var mgr = isManager();
    return '' +
      '<div class="rep-cards">' +
        '<div class="rep-card"><span>' + money(c.revenue) + ' ج</span><small>إيراد الشهر</small></div>' +
        (mgr ? '<div class="rep-card bad"><span>' + money(c.expenses) + ' ج</span><small>المصاريف</small></div>' +
          '<div class="rep-card ' + (c.net >= 0 ? 'good' : 'bad') + '"><span>\u2066' + money(c.net) + '\u2069 ج</span><small>الصافي</small></div>' : '') +
        '<div class="rep-card"><span>' + c.payCount + '</span><small>عدد الدفعات</small></div>' +
      '</div>' +

      '<h2 class="sec">الإيراد بالأسبوع</h2>' +
      '<div class="card"><div class="rep-bars">' + c.weeks.map(function (v, i) {
        var hh = Math.max(4, Math.round(v / maxW * 78));
        return '<div class="b"><b>' + (v ? money(v) : '') + '</b><i style="height:' + hh + 'px"></i>' +
          '<span>أسبوع ' + (i + 1) + '</span></div>';
      }).join('') + '</div></div>' +

      '<h2 class="sec">أداء الأطباء</h2>' +
      '<div class="card">' +
        (c.docs.length
          ? '<table class="rep-tbl"><thead><tr><th>الطبيب</th><th>زيارات</th><th>محصّل</th></tr></thead><tbody>' +
            c.docs.map(function (r) {
              return '<tr><td>' + h(docName(r.id)) + '</td><td class="n">' + r.visits + '</td>' +
                '<td class="n">' + money(r.collected) + '</td></tr>';
            }).join('') + '</tbody></table>'
          : '<p class="hint">مفيش زيارات مكتملة الشهر ده.</p>') +
        (mgr && App.actions['plan.report']
          ? '<button class="btn btn-ghost btn-block" data-action="plan.report">تقرير نسبة الأطباء (من السيرفر)</button>' : '') +
      '</div>' +

      '<h2 class="sec">أكثر الإجراءات</h2>' +
      '<div class="card">' +
        (c.types.length
          ? '<table class="rep-tbl"><thead><tr><th>الإجراء</th><th>عدد</th><th>قيمة</th></tr></thead><tbody>' +
            c.types.map(function (t) {
              return '<tr><td>' + h(t.name) + '</td><td class="n">' + t.n + '</td><td class="n">' + money(t.v) + '</td></tr>';
            }).join('') + '</tbody></table>'
          : '<p class="hint">مفيش زيارات مكتملة الشهر ده.</p>') +
      '</div>' +

      '<div class="rep-cards" style="margin-top:12px">' +
        '<div class="rep-card"><span>' + c.newPatients + '</span><small>مرضى جدد الشهر ده</small></div>' +
        '<div class="rep-card bad"><span>' + money(c.outstanding) + ' ج</span><small>إجمالي المتأخرات</small></div>' +
        '<div class="rep-card"><span>' + c.openCount + '</span><small>فواتير عليها باقي</small></div>' +
      '</div>' +

      '<h2 class="sec">أكبر المتأخرات</h2>' +
      '<div class="list">' +
        (c.debtors.length
          ? c.debtors.map(function (x) {
            var p = patById(x.id) || {};
            return '<button class="row-link" data-action="patient.open" data-id="' + h(x.id) + '">' +
              '<span class="row-main"><b>' + h(p.name || 'مريض') + '</b>' +
              '<small>' + h(E.phoneDisplay ? E.phoneDisplay(p.phone || '') : (p.phone || '')) + '</small></span>' +
              '<span class="badge st-noshow">' + money(x.bal) + ' ج</span></button>';
          }).join('')
          : '<p class="hint">مفيش فواتير عليها باقي.</p>') +
      '</div>' +

      (mgr
        ? '<h2 class="sec">المصاريف حسب النوع</h2><div class="card">' +
          (c.byCat.length
            ? c.byCat.map(function (x) {
              var pct = c.expenses ? Math.round(x.v / c.expenses * 100) : 0;
              return '<div class="rep-line"><span>' + h(catLabel(x.c)) + '</span>' +
                '<b>' + money(x.v) + ' ج <small style="color:var(--ink-soft)">' + pct + '%</small></b></div>';
            }).join('')
            : '<p class="hint">مفيش مصاريف مسجلة الشهر ده.</p>') +
          '<div class="rep-form">' +
            '<input id="rep-exp-amount" type="number" inputmode="decimal" min="1" step="1" placeholder="المبلغ">' +
            '<select id="rep-exp-cat">' + EXP_CATS.map(function (x) {
              return '<option value="' + x[0] + '">' + x[1] + '</option>';
            }).join('') + '</select>' +
            '<input id="rep-exp-date" type="date" value="' + E.todayKey() + '">' +
            '<input id="rep-exp-note" type="text" placeholder="ملاحظة (اختياري)">' +
            '<button class="btn btn-primary btn-block" data-action="rep.addexp">أضف مصروف</button>' +
          '</div>' +
          (c.exps.length
            ? c.exps.slice(0, 10).map(function (e) {
              return '<div class="rep-line"><span>' + h(catLabel(e.category)) +
                (e.note ? ' · ' + h(e.note) : '') + '<br><small style="color:var(--ink-soft)">' +
                h(E.formatDateAr(String(e.spent_on))) + '</small></span>' +
                '<b>' + money(e.amount) + ' ج</b></div>';
            }).join('')
            : '') +
          '</div>'
        : '');
  }

  var REP_LAST = null;
  function paint() {
    var box = document.getElementById('rep-body');
    if (!box) return;
    var mk = curMonth();
    loadReport(mk).then(function (d) {
      if (!document.getElementById('rep-body')) return;
      var c = compute(d, mk);
      REP_LAST = { mk: mk, c: c };
      document.getElementById('rep-body').innerHTML = bodyHtml(c, mk);
    }).catch(function () {
      if (!document.getElementById('rep-body')) return;
      document.getElementById('rep-body').innerHTML =
        '<p class="hint">' + ((global.OFFLINE_MSG && OFFLINE_MSG.on()) ? OFFLINE_MSG.text() : (hasServer() ? 'مش عارف أحمّل أرقام الشهر — اتأكد من النت وجرّب تاني.' : 'التقارير محتاجة السيرفر.')) + '</p>' +
        '<button class="btn btn-ghost btn-block" data-action="rep.retry">جرّب تاني</button>';
    });
  }

  App.views.reports = function () {
    injectCss();
    /* التقارير بتحسب من السيرفر مباشرة — مفيش كاش ليها. أوفلاين معناها أصفار كدب،
       فبنقول للمستخدم الحقيقة بدل ما نعرض 0 ج كأنه إيراد حقيقي. */
    if (global.OFFLINE_MSG && OFFLINE_MSG.on()) {
      return '<div class="page-head"><div class="page-title"><h1>التقارير</h1>' +
        '<p class="sub">ملخّص شهري للعيادة</p></div></div>' + OFFLINE_MSG.card('التقارير');
    }
    if (!canReports()) {
      return '<div class="page-head"><div class="page-title"><h1>التقارير</h1></div></div>' +
        ((global.OFFLINE_MSG ? OFFLINE_MSG.cardIf('التقارير') : '') || '<div class="card"><p class="hint">التقارير مش من صلاحياتك — كلّم مدير العيادة.</p></div>');
    }
    var mk = curMonth();
    setTimeout(paint, 20);
    return '<div class="page-head"><div class="page-title"><h1>التقارير</h1>' +
        '<p class="sub">ملخّص شهري للعيادة</p></div>' +
        '<button class="btn btn-ghost" data-action="rep.print">اطبع</button></div>' +
      '<div class="card"><div class="rep-top">' +
        '<button class="icon-btn" data-action="rep.prev" aria-label="الشهر اللي قبله">‹</button>' +
        '<b>' + monthLabel(mk) + '</b>' +
        '<button class="icon-btn" data-action="rep.next" aria-label="الشهر اللي بعده">›</button>' +
      '</div></div>' +
      '<div id="rep-body"><p class="hint">بنجهّز أرقام الشهر…</p></div>';
  };

  /* ------------------------------ أفعال التقرير ------------------------------ */
  App.actions['rep.prev'] = function () {
    App.pending.repMonth = shiftMonth(curMonth(), -1);
    App.render(); if (App.afterRender) App.afterRender();
  };
  App.actions['rep.next'] = function () {
    App.pending.repMonth = shiftMonth(curMonth(), 1);
    App.render(); if (App.afterRender) App.afterRender();
  };
  App.actions['rep.retry'] = function () { REP.key = ''; REP.data = null; paint(); };
  App.actions['rep.addexp'] = function (el) {
    if (!isManager()) return App.toast('المصاريف للمدير بس', 'bad');
    var amount = num((document.getElementById('rep-exp-amount') || {}).value);
    if (!(amount > 0)) return App.toast('اكتب مبلغ المصروف', 'bad');
    if (el) el.disabled = true;
    var body = [{
      id: (global.crypto && crypto.randomUUID) ? crypto.randomUUID() : ('exp_' + Date.now()),
      amount: amount,
      category: (document.getElementById('rep-exp-cat') || {}).value || 'other',
      spent_on: (document.getElementById('rep-exp-date') || {}).value || E.todayKey(),
      note: (document.getElementById('rep-exp-note') || {}).value || '',
      created_by: (global.SUPA && SUPA.email && SUPA.email()) || ''
    }];
    rest('expenses', { method: 'POST', body: body, prefer: 'return=minimal' }).then(function () {
      App.toast('المصروف اتسجل');
      REP.at = 0;
      paint();
    }).catch(function (e) {
      if (el) el.disabled = false;
      App.toast('مش عارف أسجل المصروف — يمكن اليومية مقفولة', 'bad');
    });
  };

  /* ------------------------------ طباعة التقرير ------------------------------ */
  function printDoc(html) {
    var w = global.open('', '_blank');
    if (!w) { App.toast('المتصفح منع فتح نافذة الطبع', 'bad'); return; }
    w.document.write('<html dir="rtl"><head><meta charset="utf-8"><title>تقرير</title>' +
      '<style>body{font-family:Tahoma,Arial,sans-serif;padding:22px;line-height:1.7;color:#111}' +
      'h1{font-size:1.15rem;margin:0 0 2px}h2{font-size:.95rem;margin:16px 0 6px;border-bottom:1px solid #ddd;padding-bottom:4px}' +
      '.hd{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #111;padding-bottom:8px}' +
      'table{width:100%;border-collapse:collapse;font-size:.85rem}td,th{border-bottom:1px solid #eee;padding:5px;text-align:right}' +
      '.n{font-variant-numeric:tabular-nums}.k{display:flex;gap:12px;flex-wrap:wrap;font-size:.9rem;margin:10px 0}' +
      '.k div{border:1px solid #ddd;border-radius:8px;padding:6px 10px}.f{margin-top:18px;font-size:.72rem;color:#777;text-align:center}' +
      '</style></head><body>' + html + '</body></html>');
    w.document.close();
    w.focus();
    setTimeout(function () { try { w.print(); } catch (e) {} }, 300);
  }
  function clinicHead(title, sub) {
    var st = App.state.settings || {};
    return '<div class="hd"><div><h1>' + h(st.clinicName || 'العيادة') + '</h1>' +
      '<div style="font-size:.8rem;color:#555">' + h(st.clinicAddress || '') +
      (st.clinicPhone ? ' · ' + h(st.clinicPhone) : '') + '</div></div>' +
      '<div style="text-align:left"><b>' + h(title) + '</b><div>' + h(sub || '') + '</div></div></div>';
  }

  App.actions['rep.print'] = function () {
    if (!REP_LAST) return App.toast('الأرقام لسه بتتحمّل — استنى لحظة', 'bad');
    var mk = REP_LAST.mk, c = REP_LAST.c, mgr = isManager();
    var html = clinicHead('تقرير شهر', monthLabel(mk)) +
      '<div class="k"><div>إيراد الشهر: <b>' + money(c.revenue) + ' ج</b></div>' +
      (mgr ? '<div>المصاريف: <b>' + money(c.expenses) + ' ج</b></div><div>الصافي: <b>' + money(c.net) + ' ج</b></div>' : '') +
      '<div>عدد الدفعات: <b>' + c.payCount + '</b></div>' +
      '<div>مرضى جدد: <b>' + c.newPatients + '</b></div>' +
      '<div>إجمالي المتأخرات: <b>' + money(c.outstanding) + ' ج</b></div></div>';
    if (c.docs.length) {
      html += '<h2>أداء الأطباء</h2><table><tr><th>الطبيب</th><th>زيارات</th><th>محصّل</th></tr>' +
        c.docs.map(function (r) {
          return '<tr><td>' + h(docName(r.id)) + '</td><td class="n">' + r.visits + '</td><td class="n">' + money(r.collected) + '</td></tr>';
        }).join('') + '</table>';
    }
    if (c.types.length) {
      html += '<h2>أكثر الإجراءات</h2><table><tr><th>الإجراء</th><th>عدد</th><th>قيمة</th></tr>' +
        c.types.map(function (t) {
          return '<tr><td>' + h(t.name) + '</td><td class="n">' + t.n + '</td><td class="n">' + money(t.v) + '</td></tr>';
        }).join('') + '</table>';
    }
    if (c.debtors.length) {
      html += '<h2>أكبر المتأخرات</h2><table><tr><th>المريض</th><th>الباقي</th></tr>' +
        c.debtors.map(function (x) {
          var p = patById(x.id) || {};
          return '<tr><td>' + h(p.name || 'مريض') + '</td><td class="n">' + money(x.bal) + ' ج</td></tr>';
        }).join('') + '</table>';
    }
    if (mgr && c.byCat.length) {
      html += '<h2>المصاريف حسب النوع</h2><table><tr><th>النوع</th><th>المبلغ</th></tr>' +
        c.byCat.map(function (x) {
          return '<tr><td>' + h(catLabel(x.c)) + '</td><td class="n">' + money(x.v) + ' ج</td></tr>';
        }).join('') + '</table>';
    }
    html += '<div class="f">اتطبع ' + h(E.formatDateAr(E.todayKey(), { withYear: true })) + '</div>';
    printDoc(html);
  };

  /* ------------------------------ فاتورة بالبنود ------------------------------ */
  var METHOD = { cash: 'نقدي', card: 'كارت', transfer: 'تحويل', instapay: 'إنستاباي', vodafone_cash: 'فودافون كاش' };
  App.actions['money.printinv'] = function (el) {
    var invId = el.getAttribute('data-id');
    if (!invId) return;
    Promise.all([
      rest('invoices?select=*&id=eq.' + encodeURIComponent(invId)).catch(function () { return []; }),
      rest('payments?select=amount,paid_at,method&invoice_id=eq.' + encodeURIComponent(invId) + '&order=paid_at.asc')
        .catch(function () { return []; })
    ]).then(function (r) {
      var inv = (r[0] || [])[0];
      if (!inv) return App.toast('الفاتورة مش موجودة', 'bad');
      var pays = r[1] || [];
      var p = patById(inv.patient_id) || {};
      var total = num(inv.total), paid = num(inv.paid), disc = num(inv.discount);
      var lines = (inv.lines || []).map(function (l) {
        return '<tr><td>' + h(l.label || '') + '</td><td class="n">' + money(l.amount) + '</td></tr>';
      }).join('') || '<tr><td colspan="2" style="color:#777">مفيش بنود مسجلة</td></tr>';
      var html = clinicHead('فاتورة' + (inv.number ? ' #' + inv.number : ''),
          E.formatDateAr(E.todayKey(), { withYear: true })) +
        '<div style="margin:8px 0;font-size:.9rem"><b>' + h(p.name || 'مريض') + '</b>' +
        (p.phone ? ' · ' + h(E.phoneDisplay ? E.phoneDisplay(p.phone) : p.phone) : '') + '</div>' +
        '<table><tr><th>البيان</th><th>المبلغ (ج.م)</th></tr>' + lines +
        (disc ? '<tr><td>خصم</td><td class="n">-' + money(disc) + '</td></tr>' : '') +
        '<tr><td><b>الإجمالي</b></td><td class="n"><b>' + money(total) + '</b></td></tr>' +
        '<tr><td>المدفوع</td><td class="n">' + money(paid) + '</td></tr>' +
        '<tr><td><b>المتبقي</b></td><td class="n"><b>' + money(Math.max(0, total - paid)) + '</b></td></tr></table>' +
        (pays.length
          ? '<h2>سجل المدفوعات</h2><table><tr><th>التاريخ</th><th>المبلغ</th><th>الطريقة</th></tr>' +
            pays.slice(0, 8).map(function (x) {
              return '<tr><td>' + h(E.formatDateAr(String(x.paid_at).slice(0, 10))) + '</td>' +
                '<td class="n">' + money(x.amount) + '</td><td>' + h(METHOD[x.method] || x.method || '') + '</td></tr>';
            }).join('') + '</table>'
          : '') +
        '<div class="f">شكرًا لزيارتكم</div>';
      printDoc(html);
    }).catch(function () { App.toast('مش عارف أطلع الفاتورة', 'bad'); });
  };

  function addInvoiceBtn(box) {
    if (!box || box.querySelector('[data-action="money.printinv"]')) return;
    var anchor = box.querySelector('[data-action="money.receipt"]');
    if (!anchor) return;
    var b = document.createElement('button');
    b.className = 'btn btn-ghost btn-block';
    b.setAttribute('data-action', 'money.printinv');
    b.setAttribute('data-id', anchor.getAttribute('data-id') || '');
    b.textContent = 'فاتورة بالبنود للطباعة';
    anchor.parentNode.insertBefore(b, anchor.nextSibling);
  }
  function watchBox(box) {
    if (!box) return;
    if (!box._repWatch) {
      box._repWatch = true;
      try {
        var mo = new MutationObserver(function () { addInvoiceBtn(box); });
        mo.observe(box, { childList: true, subtree: true });
      } catch (e) {}
    }
    addInvoiceBtn(box);
  }
  /* الفاتورة بتترسم جوه ورقة الزيارة بعد ما تفتح — فبنراقب الورقة نفسها،
     مش الصفحة كلها، عشان الزرار يظهر أول ما الفاتورة تتحمّل */
  function watchInvoice() {
    var sheet = document.getElementById('sheet');
    if (sheet && !sheet._repWatchSheet) {
      sheet._repWatchSheet = true;
      try {
        var mo = new MutationObserver(function () {
          var b = document.getElementById('visit-money');
          if (b) watchBox(b);
        });
        mo.observe(sheet, { childList: true, subtree: true });
      } catch (e) {}
    }
    watchBox(document.getElementById('visit-money'));
  }

  /* ------------------------------ فلاتر المرضى السريعة ------------------------------ */
  function injectPatientFilters() {
    if (routeName() !== 'patients') return;
    var list = document.getElementById('patients-list');
    if (!list || !list.parentNode || document.getElementById('pat-filters')) return;
    var box = document.createElement('div');
    box.id = 'pat-filters';
    box.className = 'quick-links';
    box.innerHTML = '<button class="chip" data-action="pat.quick" data-kind="due">عليهم باقي</button>' +
      '<button class="chip" data-action="pat.quick" data-kind="ortho">حالات تقويم</button>' +
      '<button class="chip" data-action="pat.quick" data-kind="today">مواعيد النهاردة</button>';
    list.parentNode.insertBefore(box, list);
  }
  App.actions['pat.quick'] = function (el) {
    var kind = el.getAttribute('data-kind');
    var titles = { due: 'مرضى عليهم باقي', ortho: 'حالات تقويم نشطة', today: 'مواعيد النهاردة' };
    App.openSheet(titles[kind] || 'فلتر', '<div id="pq-body"><p class="hint">بيتحمّل…</p></div>');
    var job;
    if (kind === 'due') {
      job = rest('invoices?select=patient_id,total,paid,status&status=neq.paid&limit=1000').then(function (rows) {
        var m = {};
        (rows || []).forEach(function (i) {
          var st = String(i.status || '');
          if (st === 'cancelled' || st === 'void') return;
          var left = num(i.total) - num(i.paid);
          if (left <= 0.5 || !i.patient_id) return;
          m[i.patient_id] = (m[i.patient_id] || 0) + left;
        });
        return Object.keys(m).map(function (k) { return { id: k, bal: m[k] }; })
          .sort(function (a, b) { return b.bal - a.bal; })
          .map(function (x) { return { id: x.id, note: money(x.bal) + ' ج باقي' }; });
      });
    } else if (kind === 'ortho') {
      job = rest('ortho_cases?select=patient_id,status&status=eq.active&limit=500').then(function (rows) {
        var seen = {};
        return (rows || []).filter(function (c) {
          if (!c.patient_id || seen[c.patient_id]) return false;
          seen[c.patient_id] = 1; return true;
        }).map(function (c) { return { id: c.patient_id, note: 'حالة تقويم نشطة' }; });
      });
    } else {
      job = App.store.listAppointments({ date: E.todayKey() }).then(function (rows) {
        var seen = {};
        return (rows || []).filter(function (a) {
          if (!a.patientId || seen[a.patientId]) return false;
          seen[a.patientId] = 1; return true;
        }).map(function (a) { return { id: a.patientId, note: 'النهاردة ' + E.formatTimeAr(a.time) }; });
      });
    }
    job.then(function (list) {
      var box = document.getElementById('pq-body');
      if (!box) return;
      box.innerHTML = list.length ? list.map(function (x) {
        var p = patById(x.id) || {};
        return '<button class="row-link" data-action="pq.open" data-id="' + h(x.id) + '">' +
          '<span class="row-main"><b>' + h(p.name || 'مريض') + '</b><small>' + h(x.note) + '</small></span></button>';
      }).join('') : '<p class="hint">مفيش نتايج.</p>';
    }).catch(function () {
      var box = document.getElementById('pq-body');
      if (box) box.innerHTML = '<p class="hint">مش عارف أحمّل القايمة — اتأكد من النت وجرّب تاني.</p>';
    });
  };
  App.actions['pq.open'] = function (el) {
    var id = el.getAttribute('data-id');
    if (!id) return;
    App.closeSheet();
    App.go('/patient/' + id);
  };

  /* ------------------------------ الربط ------------------------------ */
  function boot() {
    try { injectCss(); } catch (e) {}
    /* مراقبة ورقة الزيارة من أول ما التطبيق يفتح — الفاتورة بتترسم جوه الورقة
       من غير أي تنقّل، فمش كفاية نربطها بحدث الرسم */
    try { watchInvoice(); } catch (e) {}
    var prev = App.afterRender;
    App.afterRender = function () {
      if (prev) { try { prev.apply(App, arguments); } catch (e) {} }
      try { watchInvoice(); } catch (e) {}
      try { injectPatientFilters(); } catch (e) {}
    };
  }
  if (App.booted) setTimeout(boot, 0); else setTimeout(boot, 520);
})(typeof window !== 'undefined' ? window : globalThis);
