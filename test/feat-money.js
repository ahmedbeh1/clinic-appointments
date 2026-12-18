/* =========================================================================
   feat-money.js — الفلوس: فاتورة لكل زيارة، دفعات، رصيد المريض، مصاريف، تقارير
   -------------------------------------------------------------------------
   الصلاحيات متفرضة على السيرفر (RLS + triggers) مش على الشاشة:
   الاستقبال يعمل فاتورة وياخد دفعة؛ الخصم وتعديل فاتورة مدفوعة وحذف دفعة
   والمصاريف والتقارير للمدير بس.
   ========================================================================= */
(function (global) {
  'use strict';
  var E = global.Eyada, App = global.App;
  if (!E || !App) return;
  var h = App.h;

  /* ستايل الشاشة جوه الملف نفسه — عشان الفلوس تشتغل من غير ملف CSS زيادة */
  function injectCss() {
    if (document.getElementById('money-css')) return;
    var st = document.createElement('style');
    st.id = 'money-css';
    st.textContent = "/* =========================================================================\n   d15.css \u2014 \u0627\u0644\u0641\u0644\u0648\u0633: \u0627\u0644\u0641\u0627\u062a\u0648\u0631\u0629\u060c \u0627\u0644\u062f\u0641\u0639\u0627\u062a\u060c \u0627\u0644\u0631\u0635\u064a\u062f\u060c \u0627\u0644\u0645\u0635\u0627\u0631\u064a\u0641\u060c \u0627\u0644\u062a\u0642\u0627\u0631\u064a\u0631\n   ========================================================================= */\n.inv { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 10px 12px; }\n.inv-line { display: flex; align-items: center; gap: 8px; padding: 4px 0; }\n.inv-line input { flex: 1; min-width: 0; border: 1px solid var(--line); border-radius: 10px; padding: 9px 10px; font: inherit; }\n.inv-line .inv-line-label { flex: 2; }\n.inv-line .inv-line-amount { flex: 1; text-align: center; }\n.inv-line-label-ro { flex: 2; }\n.inv-line-amount-ro { flex: 1; text-align: center; font-variant-numeric: tabular-nums; }\n.inv-disc { border-top: 1px dashed var(--line); margin-top: 4px; padding-top: 8px; color: var(--ink-soft); }\n.inv-total { display: flex; justify-content: space-between; padding: 3px 0; font-size: .95rem; }\n.inv-total b { font-variant-numeric: tabular-nums; }\n.inv-due b { color: var(--warn); }\n\n.pay-add { display: flex; gap: 8px; margin-top: 8px; }\n.pay-add input { flex: 1; border: 1px solid var(--line); border-radius: 12px; padding: 12px; font: inherit; }\n.pay-add .btn { white-space: nowrap; }\n.pay-add select { flex: 0 0 34%; min-width: 92px; border: 1px solid var(--line); border-radius: 12px; padding: 12px 8px; font: inherit; background: var(--card); color: inherit; }\n.pay-row { display: flex; align-items: center; gap: 10px; padding: 8px 2px; border-bottom: 1px solid var(--line); }\n.pay-row:last-child { border-bottom: 0; }\n.pay-row span { font-weight: 700; font-variant-numeric: tabular-nums; min-width: 74px; }\n.pay-row small { color: var(--ink-soft); flex: 1; font-size: .82rem; }\n\n.badge.money-unpaid, .money-badge.money-unpaid { background: var(--bad-soft); color: var(--bad); }\n.badge.money-partial, .money-badge.money-partial { background: var(--warn-soft); color: var(--warn); }\n.badge.money-paid, .money-badge.money-paid { background: var(--ok-soft); color: var(--ok); }\n.money-badge {\n  display: inline-block; font-size: .72rem; padding: 3px 8px; border-radius: 999px;\n  margin-bottom: 6px; white-space: nowrap; font-weight: 600;\n}\n\n.money-sum { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }\n.money-cell { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 10px; text-align: center; }\n.money-cell span { display: block; font-weight: 700; font-variant-numeric: tabular-nums; }\n.money-cell small { color: var(--ink-soft); font-size: .74rem; }\n.money-cell.money-due span { color: var(--warn); }\n\n.money-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(104px, 1fr)); gap: 8px; margin-bottom: 6px; }\n.money-big { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 12px 10px; text-align: center; }\n.money-big span { display: block; font-weight: 700; font-size: 1.05rem; font-variant-numeric: tabular-nums; }\n.money-big small { color: var(--ink-soft); font-size: .74rem; }\n.money-big.money-warn span { color: var(--warn); }\n.money-big.money-bad span { color: var(--bad); }\n.money-big.money-ok span { color: var(--ok); }\n.money-big .money-sub { display: block; margin-top: 4px; font-size: .66rem; color: var(--ink-soft); line-height: 1.3; }\n\n.exp-form { display: grid; gap: 8px; margin: 10px 0; }\n.exp-form input, .exp-form select { border: 1px solid var(--line); border-radius: 12px; padding: 12px; font: inherit; background: #fbfcfd; }\n.receipt { font-size: .95rem; }\n.rc-head { border-bottom: 2px solid var(--line); padding-bottom: 8px; margin-bottom: 8px; }\n.rc-head b { font-size: 1.05rem; }\n.rc-row { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; border-bottom: 1px dashed var(--line); padding: 6px 0; }\n.rc-row > span { color: var(--ink-soft); }\n.rc-row > b { font-variant-numeric: tabular-nums; text-align: left; }\n.rc-table { width: 100%; margin-top: 10px; border-collapse: collapse; font-size: .85rem; }\n.rc-table th, .rc-table td { border-bottom: 1px solid var(--line); padding: 6px; text-align: right; }\n.rc-table th { color: var(--ink-soft); font-weight: 600; }\n.pay-row-btn { width: 100%; background: none; border: 0; border-bottom: 1px solid var(--line); font: inherit; color: inherit; text-align: right; cursor: pointer; padding: 8px 2px; display: flex; align-items: center; gap: 10px; }\n.pay-row-btn:active { background: var(--line); }\n.pay-row-btn .row-side { color: var(--ink-soft); }\n.pt-seq { display: inline-block; background: #f7f0dc; border: 1px solid #e8d9ac; color: #7a5c14; border-radius: 999px; padding: 2px 9px; font-size: .76rem; font-weight: 700; direction: ltr; margin: 0 0 8px; }\n.pay-box { margin-top: 10px; }\n.pay-label { display: block; font-size: .82rem; font-weight: 700; color: var(--ink-soft); margin: 0 0 6px; }\n.pay-add input { background: #fff; border: 1.5px solid var(--line); font-size: 1.05rem; font-weight: 700; text-align: center; font-variant-numeric: tabular-nums; }\n.pay-add input:focus { outline: 2px solid var(--brand, #1d4ed8); outline-offset: 1px; }\n.pay-left { font-size: .82rem; color: var(--ink-soft); margin: 6px 2px 0; font-variant-numeric: tabular-nums; }\n.pay-left-bad { color: var(--bad, #b00020); font-weight: 700; }\n.cash-closed-banner { background: var(--warn-soft, #fdf1dc); color: var(--warn, #8a5a00); border: 1px solid var(--warn, #8a5a00); border-radius: 12px; padding: 9px 12px; font-size: .84rem; font-weight: 600; margin: 0 0 10px; }\n";
    document.head.appendChild(st);
  }

  function sup() { return global.SUPA; }
  function money(n) { return (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-US'); }
  function num(v) {
    var t = String(v == null ? '' : v).trim();
    if (!t) return 0;
    t = t.replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
         .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); })
         .replace(/٫/g, '.').replace(/٬/g, '')
         .replace(/[^\d.-]/g, '');
    if (t.indexOf('-') >= 0) return 0;              /* السالب مش مبلغ */
    var n = parseFloat(t);
    if (isNaN(n)) return 0;
    return Math.round(n * 10) / 10;                 /* خانة عشرية واحدة */
  }
  function isManager() { return App.state.role === 'manager'; }
  function canTakeMoney() { return App.state.role === 'manager' || App.state.role === 'reception'; }
  function today() { return E.todayKey(); }
  /* تاريخ اليوم بتوقيت مصر لأي لحظة — الدفعة بعد نص الليل تتحسب على اليوم الجديد */
  function cairoDay(iso) {
    var d = new Date(iso);
    if (!d || isNaN(d.getTime())) return String(iso || '').slice(0, 10);
    var p = E.cairoParts(d);
    return p.year + '-' + pad2(p.month) + '-' + pad2(p.day);
  }
  function dayStartISO(dateKey) { return E.cairoToInstant(dateKey, '00:00').toISOString(); }
  function monthStart() { return today().slice(0, 8) + '01'; }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function uid(p) { return p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function who() { return (global.SUPA && SUPA.email && SUPA.email()) || App.state.role || ''; }
  /* الاسم وقت الدفع بيتخزن على الصف نفسه — عشان يفضل صح حتى لو جدول الموظفين ضاق */
  function staffLabel() {
    var k = who();
    var fromTable = (STAFF && (STAFF[k] || STAFF[String(k).toLowerCase()])) || '';
    if (fromTable && fromTable.indexOf('@') < 0) return fromTable;
    var r = App.state.role;
    return r === 'manager' ? 'مدير العيادة' : (r === 'doctor' ? 'دكتور' : 'موظف استقبال');
  }
  function rest(path, opts) { return sup().rest(path, opts || {}); }
  /* يومية النهاردة مقفولة؟ — عشان الشاشة تقولها قبل ما الموظف يحاول ويفشل */
  var CLOSED_CACHE = { day: '', at: 0, row: null };
  function cashClosedToday() {
    var d = today();
    if (CLOSED_CACHE.day === d && (Date.now() - CLOSED_CACHE.at) < 30000) return Promise.resolve(CLOSED_CACHE.row);
    return rest('cash_closes?select=*&day=eq.' + d).then(function (rows) {
      CLOSED_CACHE = { day: d, at: Date.now(), row: (rows || [])[0] || null };
      return CLOSED_CACHE.row;
    }).catch(function () { return null; });
  }
  function closedBanner(row) {
    if (!row) return '';
    return '<div class="cash-closed-banner">يومية النهاردة مقفولة' + (row.closed_by_name ? ' (' + h(row.closed_by_name) + ')' : '') +
      ' — الدفعات مقفولة لحد ما المدير يفتحها</div>';
  }

  /* الحذف لازم يتأكد إن الصف اتشال فعلًا: السيرفر بيرجّع نجاح حتى لو صلاحياته منعت الحذف */
  function del(path, msg) {
    return rest(path, { method: 'DELETE', prefer: 'return=representation' }).then(function (rows) {
      if (rows && rows.length) return rows;
      throw new Error(msg || 'الحذف ما تمش — يمكن مش من حقك تحذف السجل ده');
    });
  }

  /* ------------------------------ قراءة ------------------------------ */
  /* آخر نسخة مخزّنة لجدول — بتمنع «Failed to fetch» والنت مقطوع */
  function cachedRows(table) {
    try { return (global.OF && OF.cachedTable) ? (OF.cachedTable(table) || []) : []; } catch (e) { return []; }
  }
  function listInvoices(q) {
    q = q || {};
    if (q.appointmentId === '') return Promise.resolve([]);
    var qs = ['select=*'];
    if (q.id) qs.push('id=eq.' + encodeURIComponent(q.id));
    if (q.appointmentId) qs.push('appointment_id=eq.' + encodeURIComponent(q.appointmentId));
    if (q.patientId) qs.push('patient_id=eq.' + encodeURIComponent(q.patientId));
    if (q.open) qs.push('status=neq.paid');
    if (q.from) qs.push('created_at=gte.' + encodeURIComponent(dayStartISO(q.from)));
    qs.push('order=created_at.desc');
    return rest('invoices?' + qs.join('&')).catch(function () {
      return cachedRows('invoices').filter(function (x) {
        if (!x) return false;
        if (q.id && x.id !== q.id) return false;
        if (q.appointmentId && x.appointment_id !== q.appointmentId) return false;
        if (q.patientId && x.patient_id !== q.patientId) return false;
        return true;
      });
    });
  }
  function listPayments(q) {
    q = q || {};
    var qs = ['select=*'];
    if (q.invoiceId) qs.push('invoice_id=eq.' + encodeURIComponent(q.invoiceId));
    if (q.from) qs.push('paid_at=gte.' + encodeURIComponent(dayStartISO(q.from)));
    if (q.to) qs.push('paid_at=lt.' + encodeURIComponent(dayStartISO(q.to)));
    qs.push('order=paid_at.desc');
    return rest('payments?' + qs.join('&')).catch(function () {
      return cachedRows('payments').filter(function (x) {
        if (!x) return false;
        if (q.invoiceId && x.invoice_id !== q.invoiceId) return false;
        return true;
      });
    });
  }
  function listExpenses(q) {
    q = q || {};
    var qs = ['select=*'];
    if (q.from) qs.push('spent_on=gte.' + q.from);
    if (q.to) qs.push('spent_on=lt.' + q.to);
    qs.push('order=spent_on.desc');
    return rest('expenses?' + qs.join('&'));
  }
  /* ---------- الفاتورة على الجهاز لما النت يقطع ---------- */
  function isNetwork(e) { return (!global.navigator || !navigator.onLine || !e || !e.status); }
  function cachedInvoice(id) {
    try {
      var rows = cachedRows('invoices');
      for (var i = 0; i < rows.length; i++) if (rows[i] && rows[i].id === id) return rows[i];
    } catch (e) {}
    return null;
  }
  function invoiceTotal(row) {
    var sum = (row.lines || []).reduce(function (a, l) { return a + (Number(l && l.amount) || 0); }, 0);
    return sum - (Number(row.discount) || 0);
  }
  function queueInvoice(row, isNew) {
    if (!global.OF || !OF.queueRow) return null;
    return OF.queueRow('invoice', 'invoices', row,
      (isNew ? 'فاتورة جديدة ' : 'تعديل فاتورة ') + money(row.total || 0) + ' ج' + (row.patient_id ? '' : ''));
  }
  function writeInvoice(row) {
    return rest('invoices?on_conflict=id', {
      method: 'POST', body: [row], prefer: 'resolution=merge-duplicates,return=representation'
    }).then(function (rows) { return rows && rows[0]; }).catch(function (e) {
      if (!isNetwork(e)) throw e;
      var full = Object.assign({ paid: 0, discount: 0, status: 'unpaid' }, row);
      full.total = invoiceTotal(full);
      if (queueInvoice(full, true)) return full;
      throw e;
    });
  }
  function patchInvoice(id, patch) {
    return rest('invoices?id=eq.' + encodeURIComponent(id), {
      method: 'PATCH', body: patch, prefer: 'return=representation'
    }).then(function (rows) { return rows && rows[0]; }).catch(function (e) {
      if (!isNetwork(e)) throw e;
      var full = Object.assign({}, cachedInvoice(id) || { id: id }, patch);
      full.total = invoiceTotal(full);
      if (queueInvoice(full, false)) return full;
      throw e;
    });
  }

  var STAFF = null;
  function staffMap() {
    if (STAFF) return Promise.resolve(STAFF);
    return rest('staff?select=email,name,role').then(function (rows) {
      STAFF = {};
      var roleAr = { manager: 'المدير', reception: 'الاستقبال', doctor: 'دكتور' };
      (rows || []).forEach(function (r) {
        if (!r || !r.email) return;
        var label = (r.name && String(r.name).trim()) || roleAr[r.role] || r.email;
        STAFF[r.email] = label;
        STAFF[String(r.email).toLowerCase()] = label;
      });
      return STAFF;
    }).catch(function () { STAFF = {}; return STAFF; });
  }
  function whoName(v) {
    var k = String(v || '');
    return (STAFF && (STAFF[k] || STAFF[k.toLowerCase()])) || k;
  }

  function errText(e, fallback) {
    var m = (e && e.message) || '';
    /* رسالة السيرفر العربي بتوصل زي ما هي — عشان المستخدم يفهم السبب الحقيقي */
    var ar = m.match(/[\u0600-\u06FF][\u0600-\u06FF\s0-9%().،:\-]*/);
    if (ar && ar[0] && ar[0].trim().length > 3) return ar[0].trim();
    if (m.indexOf('الخصم') >= 0) return 'الخصم للمدير بس';
    if (m.indexOf('مدفوعة') >= 0) return 'الفاتورة مدفوعة — مش بتتعدل';
    if (m.indexOf('فيها دفع') >= 0) return 'الفاتورة فيها دفع — التعديل للمدير بس';
    if (/row-level|permission|not allowed|42501/.test(m)) return 'مش من حقك تعمل كده';
    return fallback;
  }

  /* ------------------------------ فاتورة الزيارة ------------------------------ */
  function visitTypeOf(a) { return E.visitTypeById(App.state.settings.visitTypes, a.typeId); }

  function createInvoiceFor(appt, priceOverride) {
    var vt = visitTypeOf(appt);
    /* السعر من الموعد نفسه مش من الإعدادات الحالية */
    var price = (priceOverride != null) ? Number(priceOverride) || 0 : (Number(appt.price) || 0);
    var label = (vt && vt.name) || 'زيارة';
    return writeInvoice({
      id: uid('inv'),
      appointment_id: appt.id,
      patient_id: appt.patientId,
      lines: [{ label: label, amount: price }],
      discount: 0,
      created_by: who()
    });
  }

  var STATUS_AR = { unpaid: 'مش مدفوعة', partial: 'مدفوعة جزئي', paid: 'مدفوعة' };

  /* دفعات اتسجلت على الجهاز ولسه ما اتزامنتش */
  function queuedPayments(invoiceId) {
    try {
      if (!global.OF || !OF.pending) return [];
      return OF.pending().filter(function (x) {
        if (x.kind !== 'payment') return false;
        var b = x.body && x.body[0];
        return b && b.invoice_id === invoiceId;
      }).map(function (x) { return x.body[0]; });
    } catch (e) { return []; }
  }
  var PAY_KEYS = {};
  function payKey(invId) {
    if (!PAY_KEYS[invId]) PAY_KEYS[invId] = uid('pay');
    return PAY_KEYS[invId];
  }

  function patientSeqOf(id) {
    var p = (App.state.patients || []).filter(function (x) { return x.id === id; })[0];
    var n = p && p.seq;
    return (n === 0 || n) ? '#' + String(n).padStart(4, '0') : '—';
  }
  function seqBadge(id) {
    return '<div class="pt-seq">' + h(patientSeqOf(id)) + '</div>';
  }
  function patientNameFor(id) {
    try {
      var ps = (App.state && App.state.patients) || [];
      for (var i = 0; i < ps.length; i++) { if (ps[i] && ps[i].id === id) return ps[i].name || ''; }
    } catch (e) {}
    return '';
  }
  function queuePayment(payload) {
    if (!global.OF || !OF.enqueue) return null;
    return OF.enqueue({
      kind: 'payment',
      path: 'payments',
      method: 'POST',
      prefer: 'resolution=ignore-duplicates,return=minimal',
      body: [payload],
      label: 'دفعة ' + payload.amount + ' ج · ' + (patientNameFor(payload.patient_id) || payload.patient_id)
    });
  }

  global.paintInvoice = function (appt) {
    var box = document.getElementById('visit-money');
    if (!box || !appt) return;
    if (!sup() || !sup().rest) { box.innerHTML = '<p class="hint">الفلوس محتاجة السيرفر.</p>'; return; }
    (appt.id ? listInvoices({ appointmentId: appt.id })
             : (appt.invoiceId ? listInvoices({ id: appt.invoiceId }) : Promise.resolve([]))).catch(function () {
      return cachedRows('invoices').filter(function (x) {
        return appt.id ? x.appointment_id === appt.id : x.id === appt.invoiceId;
      });
    }).then(function (rows) {
      var inv = rows && rows[0];
      if (!inv) {
        var price = Number(appt.price) || 0;
        box.innerHTML = '<h3 class="sec">الفاتورة</h3>' +
          '<p class="hint">مفيش فاتورة على الزيارة دي.</p>' +
          (price > 0
            ? (canTakeMoney() ? '<button class="btn btn-primary btn-block" data-action="money.create" data-appt="' + appt.id + '">اعمل فاتورة (' + money(price) + ' ج)</button>' : '')
            : '<p class="hint">الزيارة دي من غير سعر — عدّل سعر الزيارة أو اكتب السعر في الفاتورة الأول.</p>');
        return;
      }
      return Promise.all([
        listPayments({ invoiceId: inv.id }).catch(function () { return cachedRows('payments').filter(function (x) { return x.invoice_id === inv.id; }); }),
        staffMap().catch(function () { return []; })
      ]).then(function (r2) {
        renderInvoice(box, appt, inv, r2[0] || []);
      });
    }).catch(function () {
      box.innerHTML = '<h3 class="sec">الفاتورة</h3><p class="hint">مش عارف أحمّل الفاتورة.</p>';
    });
  };

  function renderInvoice(box, appt, inv, pays) {
    /* المدفوع والخصم المحفوظ بيتحفظوا على الصندوق عشان أي رفض يرجّع القيمة الحقيقية */
    try { box.setAttribute('data-paid', String(Number(inv.paid) || 0));
          box.setAttribute('data-saved-disc', String(Number(inv.discount) || 0)); } catch (e) {}
    /* الحالة الحقيقية = المدفوع مقابل الإجمالي، مش قيمة مخزّنة */
    var paidN = Number(inv.paid) || 0, totalN = Number(inv.total) || 0;
    var shown = (totalN > 0 && paidN >= totalN) ? 'paid' : (paidN > 0 ? 'partial' : 'unpaid');
    /* تعديل بنود الفاتورة للمدير بس — السيرفر بيرفضه للاستقبال */
    var canEdit = isManager();
    var lines = (inv.lines || []).map(function (l, i) {
      return '<div class="inv-line">' +
        (canEdit
          ? '<input class="inv-line-label" data-line-label="' + i + '" value="' + h(l.label || '') + '">' +
            '<input class="inv-line-amount" type="number" inputmode="decimal" min="0" step="1" data-line-amount="' + i + '" value="' + (Number(l.amount) || 0) + '">'
          : '<span class="inv-line-label-ro">' + h(l.label || '') + '</span><span class="inv-line-amount-ro">' + money(l.amount) + ' ج</span>') +
        '</div>';
    }).join('');

    var queuedPays = queuedPayments(inv.id);
    var queuedSum = queuedPays.reduce(function (s2, q2) { return s2 + (Number(q2.amount) || 0); }, 0);
    var left = Math.max(0, Number(inv.total) - Number(inv.paid) - queuedSum);
    var queuedHtml = queuedPays.map(function (p) {
      return '<div class="pay-row"><span>' + money(p.amount) + ' ج</span>' +
        '<small><span class="badge money-partial">مستني النت</span> ' + h(METHOD_AR[p.method] || p.method) + '</small></div>';
    }).join('');
    var paysHtml = (queuedHtml + (pays.length ? pays.map(function (p) {
      return '<div class="pay-row"><span>' + money(p.amount) + ' ج</span>' +
        '<small>' + h(E.formatDateAr(cairoDay(p.paid_at))) + ' · ' + h(p.taken_by_name || whoName(p.taken_by)) + (p.method ? ' · ' + h(METHOD_AR[p.method] || p.method) : '') + '</small>' +
        (isManager() ? '<button class="link danger" data-action="money.delpay" data-id="' + p.id + '" data-appt="' + appt.id + '">حذف</button>' : '') +
        '</div>';
    }).join('') : '')) || '<p class="hint">مفيش دفعات لسه.</p>';

    box.innerHTML = seqBadge(inv.patient_id) +
      '<h3 class="sec">الفاتورة' + (inv.number ? ' #' + inv.number : '') + ' <span class="badge money-' + shown + '">' + STATUS_AR[shown] + '</span></h3>' +
      '<div class="inv">' + lines +
        '<div class="inv-line inv-disc"><span>خصم</span>' +
          (canEdit && isManager()
            ? '<input type="number" inputmode="decimal" min="0" step="1" id="inv-discount" value="' + (Number(inv.discount) || 0) + '">'
            : '<span class="inv-line-amount-ro">' + money(inv.discount) + ' ج</span>') +
        '</div>' +
        '<div class="inv-total"><span>الإجمالي</span><b>' + money(inv.total) + ' ج</b></div>' +
        '<div class="inv-total"><span>اتدفع (من الدفعات)</span><b>' + money(inv.paid) + ' ج</b></div>' +
        '<div class="inv-total inv-due"><span>الباقي (محسوب)</span><b>' + money(Math.max(0, Number(inv.total) - Number(inv.paid))) + ' ج</b></div>' +
      '</div>' +
      (canEdit ? '<button class="btn btn-ghost btn-block" data-action="money.save" data-id="' + inv.id + '" data-appt="' + appt.id + '">حفظ الفاتورة</button>' : '') +
      '<h3 class="sec">الدفعات</h3>' + paysHtml +
      '<button class="btn btn-ghost btn-block" data-action="money.receipt" data-id="' + inv.id + '" data-appt="' + appt.id + '">إيصال للطبع أو المشاركة</button>' +
      (canTakeMoney() && Number(inv.paid) < Number(inv.total)
        ? '<div class="pay-box"><label class="pay-label" for="pay-amount">المبلغ</label>' +
          '<div class="pay-add"><input id="pay-amount" type="number" inputmode="decimal" min="1" step="1" max="' + left + '" data-left="' + left + '" value="' + left + '" aria-label="المبلغ">' +
          '<select id="pay-method" class="pay-method"><option value="cash">نقدي</option><option value="vodafone_cash">فودافون كاش</option><option value="instapay">إنستاباي</option><option value="card">كارت / فيزا</option></select>' +
          '<button class="btn btn-primary" data-action="money.pay" data-id="' + inv.id + '" data-appt="' + appt.id + '">سجّل دفعة</button></div>' +
          '<p class="pay-left" id="pay-left">الباقي بعد الدفعة: ' + money(0) + ' ج</p>' +
          '<p class="hint">دفعة ناقصة مسموحة — الباقي بيفضل على المريض.</p></div>'
        : '') +
      (isManager() ? '<p class="foot-note"><button class="link danger" data-action="money.delinv" data-id="' + inv.id + '" data-appt="' + appt.id + '">حذف الفاتورة</button></p>' : '');
  }

  /* ---------------------- تحصيل سريع (من المال أو من المريض) ---------------------- */
  function openInvoicesFor(apptIds) {
    return listInvoices({}).then(function (rows) {
      var byAppt = {};
      (rows || []).forEach(function (i) { if (i.appointment_id) byAppt[i.appointment_id] = i; });
      return byAppt;
    });
  }
  App.actions['money.collect'] = function (el) {
    if (!canTakeMoney()) return;
    var patientId = (el && el.getAttribute('data-patient')) || '';
    App.openSheet('تحصيل', '<p class="hint">اختار زيارة عليها باقي أو من غير فاتورة.</p><div id="collect-list"><p class="hint">بيتحمّل…</p></div>');
    var list = document.getElementById('collect-list');
    var q = 'appointments?select=id,date,time,patient_id,price,status,type_id&status=neq.cancelled&order=date.desc,time.desc&limit=40' +
      (patientId ? ('&patient_id=eq.' + encodeURIComponent(patientId)) : ('&date=gte.' + encodeURIComponent(today())));
    var invQ = 'invoices?select=*&appointment_id=is.null&order=created_at.desc&limit=40' + (patientId ? ('&patient_id=eq.' + encodeURIComponent(patientId)) : '');
    /* بدون نت: بنكمل بآخر نسخة مخزّنة بدل ما الشاشة تطلع «Failed to fetch» */
    Promise.all([
      rest(q).catch(function () { return cachedRows('appointments'); }),
      openInvoicesFor().catch(function () {
        var byAppt = {};
        cachedRows('invoices').forEach(function (i) { if (i && i.appointment_id) byAppt[i.appointment_id] = i; });
        return byAppt;
      }),
      rest(invQ).catch(function () { return cachedRows('invoices'); })
    ]).then(function (r) {
      if (!list || !list.isConnected) return;
      var appts = (r[0] || []).filter(function (a) { return a.status !== 'cancelled'; });
      var byAppt = r[1] || {};
      var loose = (r[2] || []).filter(function (i) { return Number(i.paid) < Number(i.total); });
      if (!appts.length && !loose.length) { list.innerHTML = '<p class="hint">مفيش زيارات مفتوحة. اعمل زيارة الأول من «حجز».</p>'; return; }
      var rows = loose.map(function (i) {
        var p = (App.state.patients || []).filter(function (x) { return x.id === i.patient_id; })[0] || {};
        return '<button class="row-link" data-action="money.collectOpenInv" data-inv="' + h(i.id) + '">' +
          '<span class="row-main"><b>' + h(p.name || 'مريض') + '</b><small>فاتورة بدون زيارة · باقي ' + money(Math.max(0, Number(i.total) - Number(i.paid))) + ' ج</small></span>' +
          '<span class="row-side">‹</span></button>';
      }).join('') + appts.map(function (a) {
        var p = (App.state.patients || []).filter(function (x) { return x.id === a.patient_id; })[0] || {};
        var inv = byAppt[a.id];
        var left = inv ? Math.max(0, Number(inv.total) - Number(inv.paid)) : null;
        var state = inv ? (left > 0 ? 'باقي ' + money(left) + ' ج' : 'مدفوعة') : 'من غير فاتورة';
        return '<button class="row-link" data-action="money.collectOpen" data-appt="' + h(a.id) + '">' +
          '<span class="row-main"><b>' + h(p.name || 'مريض') + '</b><small>' + h(E.formatDateAr(a.date)) + ' · ' + h(E.formatTimeAr(a.time)) + ' · ' + h(state) + '</small></span>' +
          '<span class="row-side">‹</span></button>';
      }).join('');
      list.innerHTML = rows;
    }).catch(function (e) {
      if (list && list.isConnected) list.innerHTML = '<p class="hint">' + h(errText(e, 'مش عارف أحمّل الزيارات دلوقتي')) + '</p>';
    });
  };
  App.actions['money.collectOpen'] = function (el) {
    var id = el && el.getAttribute('data-appt');
    if (!id) return;
    App.store.getAppointment(id).then(function (a) {
      if (!a) return App.toast('الزيارة مش موجودة', 'bad');
      var p = (App.state.patients || []).filter(function (x) { return x.id === a.patientId; })[0] || {};
      App.openSheet('تحصيل · ' + (p.name || ''), '<div id="visit-money"></div>');
      global.paintInvoice(a);
    }).catch(function (e) { App.toast(errText(e, 'مش عارف أفتح الزيارة'), 'bad'); });
  };

  App.actions['money.collectOpenInv'] = function (el) {
    var id = el && el.getAttribute('data-inv');
    if (!id) return;
    Promise.all([listInvoices({ id: id }), listPayments({ invoiceId: id }), staffMap()]).then(function (r) {
      var inv = (r[0] || [])[0];
      if (!inv) return App.toast('الفاتورة مش موجودة', 'bad');
      var p = (App.state.patients || []).filter(function (x) { return x.id === inv.patient_id; })[0] || {};
      App.openSheet('تحصيل · ' + (p.name || ''), '<div id="visit-money"></div>');
      var box = document.getElementById('visit-money');
      if (box) renderInvoice(box, { id: '', patientId: inv.patient_id, price: 0 }, inv, r[1] || []);
    }).catch(function (e) { App.toast(errText(e, 'مش عارف أفتح الفاتورة'), 'bad'); });
  };

  App.actions['money.create'] = function (el) {
    if (el && el.disabled) return;
    if (el) el.disabled = true;
    var _id = el.getAttribute('data-appt');
    App.store.getAppointment(_id).then(function (a) {
      if (!a) { if (el) el.disabled = false; return; }
      if (!visitTypeOf(a)) {
        if (el) el.disabled = false;
        App.openSheet('نوع الزيارة مش موجود',
          '<p class="hint">نوع الزيارة اللي اتسجلت على الموعد ده مش موجود في الإعدادات. اكتب السعر بنفسك — مش هخمّن.</p>' +
          '<label class="field"><span>سعر الزيارة (ج)</span><input id="inv-price" type="number" inputmode="decimal" min="0" step="1" value="' + (Number(a.price) || 0) + '"></label>',
          { footer: '<button class="btn btn-primary btn-block" data-action="money.create-price" data-appt="' + a.id + '">اعمل الفاتورة بالسعر ده</button>' });
        return;
      }
      createInvoiceFor(a).then(function () {
        App.toast('الفاتورة اتعملت');
        return App.store.getAppointment(a.id);
      }).then(function (a2) { if (a2) global.paintInvoice(a2); decorateCards(); })
        .catch(function (e) {
          if (el) el.disabled = false;
          App.toast(errText(e, 'مش عارف أعمل الفاتورة'), 'bad');
        });
    });
  };

  App.actions['money.create-price'] = function (el) {
    var id = el.getAttribute('data-appt');
    var price = num((document.getElementById('inv-price') || {}).value);
    if (!(price > 0)) { App.toast('اكتب سعر أكبر من صفر', 'bad'); return; }
    App.store.getAppointment(id).then(function (a) {
      if (!a) return;
      return createInvoiceFor(a, price).then(function () {
        App.closeSheet();
        App.toast('الفاتورة اتعملت');
        return App.store.getAppointment(id);
      }).then(function (a2) { if (a2) global.paintInvoice(a2); decorateCards(); });
    }).catch(function (e) { App.toast(errText(e, 'مش عارف أعمل الفاتورة'), 'bad'); });
  };

  App.actions['money.create-old'] = function (el) {
    var id = el.getAttribute('data-appt');
    App.store.getAppointment(id).then(function (a) {
      if (!a) return;
      return createInvoiceFor(a).then(function () {
        App.toast('الفاتورة اتعملت');
        global.paintInvoice(a);
        decorateCards();
      });
    }).catch(function (e) { App.toast(errText(e, 'مش عارف أعمل الفاتورة'), 'bad'); });
  };

  App.actions['money.save'] = function (el) {
    var id = el.getAttribute('data-id'), apptId = el.getAttribute('data-appt');
    var box = document.getElementById('visit-money');
    var lines = [];
    Array.prototype.forEach.call(box.querySelectorAll('[data-line-label]'), function (inp) {
      var i = inp.getAttribute('data-line-label');
      var amt = box.querySelector('[data-line-amount="' + i + '"]');
      lines.push({ label: inp.value || '', amount: num(amt && amt.value) });
    });
    var patch = { lines: lines };
    var disc = document.getElementById('inv-discount');
    var paidBefore = num(box.getAttribute('data-paid'));
    if (disc) {
      var sub = lines.reduce(function (s2, l) { return s2 + (Number(l.amount) || 0); }, 0);
      var dval = num(disc.value);
      if (dval < 0) { App.toast('الخصم مينفعش يكون سالب', 'bad'); disc.value = box.getAttribute('data-saved-disc') || '0'; return; }
      /* الخصم مينفعش يعدّي الباقي غير المدفوع — وإلا المريض يدفع زيادة من غير سجل */
      var paidNow = num(box.getAttribute('data-paid'));
      var leftNow = Math.max(0, sub - paidNow);
      if (dval > leftNow) {
        App.toast('الخصم أكبر من الباقي (' + money(leftNow) + ' ج)', 'bad');
        disc.value = box.getAttribute('data-saved-disc') || '0';
        return;
      }
      patch.discount = dval;
    }
    /* نفس شرط السيرفر: الإجمالي مينفعش ينزل تحت المدفوع */
    var newDisc = (disc ? num(disc.value) : num(box.getAttribute('data-saved-disc')));
    var newTotal = lines.reduce(function (s2, l) { return s2 + (Number(l.amount) || 0); }, 0) - newDisc;
    if (newTotal < paidBefore) {
      App.toast('الإجمالي مينفعش يبقى أقل من المدفوع (' + money(paidBefore) + ' ج) — امسح دفعة الأول لو محتاج تقلّل الفاتورة', 'bad');
      return;
    }
    el.disabled = true;
    patchInvoice(id, patch).then(function () {
      App.toast('الفاتورة اتحفظت');
      return App.store.getAppointment(apptId);
    }).then(function (a) {
      if (a) global.paintInvoice(a);
      decorateCards();
    }).catch(function (e) {
      el.disabled = false;
      var m = (e && e.message) || '';
      var perm = /not allowed|permission|42501|row-level|policy/i.test(m);
      App.toast(perm ? 'تعديل الفاتورة للمدير بس' : errText(e, 'مش عارف أحفظ الفاتورة'), 'bad');
    });
  };

  var METHOD_AR = {"cash": "نقدي", "vodafone_cash": "فودافون كاش", "instapay": "إنستاباي", "card": "كارت"};

  App.actions['money.pay'] = function (el) {
    if (el && el.disabled) return;
    if (el) el.disabled = true;   /* قفل فوري قبل أي شغل أسنكروني */
    var id = el.getAttribute('data-id'), apptId = el.getAttribute('data-appt');
    var amount = num((document.getElementById('pay-amount') || {}).value);
    var payMethod = ((document.getElementById('pay-method') || {}).value) || 'cash';
    if (!(amount > 0)) { if (el) el.disabled = false; App.toast('اكتب المبلغ', 'bad'); return; }
    (apptId ? listInvoices({ appointmentId: apptId }) : listInvoices({ id: id })).catch(function () {
      return cachedRows('invoices').filter(function (x) { return apptId ? x.appointment_id === apptId : x.id === id; });
    }).then(function (rows) {
      var inv = rows && rows[0];
      if (!inv) { if (el) el.disabled = false; App.toast('مفيش فاتورة على الزيارة دي', 'bad'); return; }
      var queuedLeft = queuedPayments(inv.id).reduce(function (s2, q2) { return s2 + (Number(q2.amount) || 0); }, 0);
      var left = Math.max(0, Number(inv.total) - Number(inv.paid) - queuedLeft);
      if (amount > left) { if (el) el.disabled = false; App.toast('أكبر من الباقي (' + money(left) + ' ج)', 'bad'); return; }
      el.disabled = true;
      /* نفس المفتاح لو اتعادت المحاولة — عشان الدفعة ماتتحسبش مرتين لو الرد ضاع */
      var payId = payKey(inv.id);
      return rest('payments', {
        method: 'POST',
        body: [{ id: payId, invoice_id: inv.id, patient_id: inv.patient_id, amount: amount, method: payMethod, taken_by: who(), taken_by_name: staffLabel() }],
        prefer: 'resolution=ignore-duplicates,return=minimal'
      }).then(function () {
        /* بنقرأ من السيرفر بعد الحفظ: الدفعة موجودة فعلاً؟ والباقي كام؟ */
        return Promise.all([listPayments({ invoiceId: inv.id }), (apptId ? listInvoices({ appointmentId: apptId }) : listInvoices({ id: inv.id }))]).then(function (r) {
          var pays = r[0] || [], fresh = (r[1] || [])[0] || null;
          var recorded = pays.filter(function (x) { return x.id === payId; })[0];
          var left = fresh ? Math.max(0, Number(fresh.total) - Number(fresh.paid)) : null;
          if (recorded) {
            delete PAY_KEYS[inv.id];
            App.toast('الدفعة اتسجلت: ' + money(amount) + ' ج' + (left === null ? '' : ' · الباقي ' + money(left) + ' ج'));
          } else {
            App.toast('الدفعة دي متسجلة بالفعل — الباقي ' + (left === null ? 'متغير' : money(left) + ' ج'), 'bad');
          }
          return App.store.getAppointment(apptId);
        });
      }).then(function (a) {
        /* الورقة بتترسم من قراءة جديدة للسيرفر — وبنعيدها كمان بعد لحظة عشان الـtrigger
           اللي بيحدّث المدفوع على الفاتورة يبقى خلص */
        var apptForPaint = a || { id: apptId, invoiceId: inv.id };
        global.paintInvoice(apptForPaint);
        decorateCards();
        if (global.paintBalance) global.paintBalance(inv.patient_id);
        setTimeout(function () {
          if (App.store && App.store.getAppointment) {
            App.store.getAppointment(apptId).then(function (a2) {
              global.paintInvoice(a2 || apptForPaint);
              decorateCards();
            }).catch(function () {});
          } else {
            global.paintInvoice(apptForPaint);
          }
        }, 700);
      }).catch(function (e) {
        /* النت قطع؟ الدفعة بتتسجل على الجهاز بنفس مفتاحها وبتتزامن لوحدها */
        var network = (!global.navigator || !navigator.onLine || !e || !e.status);
        var payload = { id: payId, invoice_id: inv.id, patient_id: inv.patient_id, amount: amount, method: payMethod, taken_by: who(), taken_by_name: staffLabel() };
        if (network && queuePayment(payload)) {
          el.disabled = false;
          el.removeAttribute('data-pay-id');
          App.toast('النت مقطوع — الدفعة اتسجلت على الجهاز وهتتزامن لوحدها');
          var a0 = { id: apptId || '', patientId: inv.patient_id };
          if (global.paintInvoice) global.paintInvoice(a0);
          decorateCards();
          return;
        }
        el.disabled = false;
        App.toast(errText(e, 'مش عارف أسجل الدفعة'), 'bad');
      });
    }).catch(function (e) {
      /* فشل قراءة الفاتورة نفسها (مفيش كاش) — رسالة مفهومة بدل ما يقع بصمت */
      if (el) el.disabled = false;
      var network = (!global.navigator || !navigator.onLine || !e || !e.status);
      App.toast(network ? 'مش قادر أقرأ الفاتورة من غير نت — افتح الشاشة مرة وأنت متصل' : errText(e, 'مش عارف أسجل الدفعة'), 'bad');
    });
  };

  App.actions['money.receipt'] = function (el) {
    var id = el.getAttribute('data-id'), apptId = el.getAttribute('data-appt');
    Promise.all([
      listInvoices(apptId ? { appointmentId: apptId } : { id: id }),
      apptId ? App.store.getAppointment(apptId) : Promise.resolve(null),
      staffMap()
    ]).then(function (r) {
      var inv = (r[0] || [])[0], a = r[1];
      if (!inv) return;
      return listPayments({ invoiceId: inv.id }).then(function (pays) {
        var clinic = App.state.settingsOk ? String((App.state.settings && App.state.settings.clinicName) || '').trim() : '';
        if (!clinic) { App.toast('مش قادر أقرأ إعدادات العيادة — مش هطلع إيصال باسم مش متأكد منه', 'bad'); return; }
        var pname = (App.state.patients || []).filter(function (p) { return p.id === inv.patient_id; })[0];
        var rows = (pays || []).map(function (p) {
          return '<tr><td>' + h(E.formatDateAr(cairoDay(p.paid_at))) + '</td><td>' + money(p.amount) + ' ج</td><td>' + h(METHOD_AR[p.method] || p.method || '') + '</td><td>' + h(p.taken_by_name || whoName(p.taken_by)) + '</td></tr>';
        }).join('');
        var st = App.state.settings || {};
        var html = '<div class="receipt" id="receipt">' +
          '<div class="rc-head"><b>' + h(clinic) + '</b>' +
            (st.clinicPhone ? '<div class="hint" dir="ltr">' + h(st.clinicPhone) + '</div>' : '') +
            (st.clinicAddress ? '<div class="hint">' + h(st.clinicAddress) + '</div>' : '') +
            '<div class="hint">إيصال رقم ' + (inv.number || '—') + '</div></div>' +
          '<div class="rc-row"><span>المريض</span><b>' + h((pname && pname.name) || '') + '</b></div>' +
          (a ? '<div class="rc-row"><span>الزيارة</span><b>' + h(E.formatDateAr(a.date, { withYear: true })) + ' · ' + h(E.formatTimeAr(a.time)) + '</b></div>' : '') +
          (Number(inv.discount) ? '<div class="rc-row"><span>خصم</span><b>' + money(inv.discount) + ' ج</b></div>' : '') +
          '<div class="rc-row"><span>الإجمالي</span><b>' + money(inv.total) + ' ج</b></div>' +
          '<div class="rc-row"><span>اتدفع</span><b>' + money(inv.paid) + ' ج</b></div>' +
          '<div class="rc-row"><span>الباقي</span><b>' + money(Math.max(0, Number(inv.total) - Number(inv.paid))) + ' ج</b></div>' +
          (rows ? '<table class="rc-table"><tr><th>التاريخ</th><th>المبلغ</th><th>الطريقة</th><th>استلمها</th></tr>' + rows + '</table>' : '') +
          '</div>';
        App.openSheet('إيصال', html, { footer: '<button class="btn btn-primary btn-block" data-action="money.print">اطبع / شارك</button>' });
      });
    }).catch(function (e) { App.toast(errText(e, 'مش عارف أطلع الإيصال'), 'bad'); });
  };

  App.actions['money.print'] = function () {
    var node = document.getElementById('receipt');
    if (!node) return;
    var w = global.open('', '_blank');
    if (!w) { App.toast('المتصفح منع فتح نافذة الطبع', 'bad'); return; }
    w.document.write('<html dir="rtl"><head><meta charset="utf-8"><title>إيصال</title>' +
      '<style>body{font-family:Tahoma,sans-serif;padding:24px;line-height:1.7}' +
        '.rc-head{border-bottom:2px solid #333;padding-bottom:8px;margin-bottom:8px}.rc-head b{font-size:1.05rem}' +
        '.rc-row{display:flex;justify-content:space-between;align-items:baseline;gap:12px;border-bottom:1px dashed #ccc;padding:6px 0}' +
        '.rc-row>span{color:#555}.rc-row>b{font-variant-numeric:tabular-nums;text-align:left}' +
        '.rc-table{width:100%;margin-top:10px;border-collapse:collapse;font-size:.9rem}' +
        'table{width:100%;margin-top:10px;border-collapse:collapse}td,th{border-bottom:1px solid #eee;padding:6px;text-align:right}' +
        '.rc-table th{color:#555;font-weight:600}</style>' +
      '</head><body>' + node.innerHTML + '</body></html>');
    w.document.close();
    w.focus();
    setTimeout(function () { try { w.print(); } catch (e) {} }, 300);
  };

  App.actions['money.delpay'] = function (el) {
    if (!isManager()) { App.toast('حذف الدفعة للمدير بس', 'bad'); return; }
    if (!el.getAttribute('data-ok')) {
      App.askDelete('حذف الدفعة', 'هتتشال من السجل نهائي ومش هينفع نرجّعها. الباقي على الفاتورة هيزيد تاني.', 'أيوه، احذف الدفعة',
        function () { el.setAttribute('data-ok', '1'); App.actions['money.delpay'](el); });
      return;
    }
    var id = el.getAttribute('data-id'), apptId = el.getAttribute('data-appt');
    del('payments?id=eq.' + encodeURIComponent(id), 'الدفعة ما اتحذفتش — يمكن اليومية مقفولة أو مش من حقك تحذفها').then(function () {
      App.toast('الدفعة اتحذفت');
      return App.store.getAppointment(apptId);
    }).then(function (a) {
      if (a) global.paintInvoice(a);
      decorateCards();
      if (a && global.paintBalance) global.paintBalance(a.patientId);
    })
      .catch(function (e) { App.toast(errText(e, 'مش عارف أحذف الدفعة'), 'bad'); });
  };

  App.actions['money.delinv'] = function (el) {
    if (!isManager()) { App.toast('حذف الفاتورة للمدير بس', 'bad'); return; }
    if (!el.getAttribute('data-ok')) {
      App.askDelete('حذف الفاتورة', 'الفاتورة هتتشال من حساب المريض نهائي. لو عليها دفعات مش هتتحذف — لازم تمسح الدفعات الأول.', 'أيوه، احذف الفاتورة',
        function () { el.setAttribute('data-ok', '1'); App.actions['money.delinv'](el); });
      return;
    }
    var id = el.getAttribute('data-id'), apptId = el.getAttribute('data-appt');
    del('invoices?id=eq.' + encodeURIComponent(id), 'الفاتورة ما اتحذفتش — عليها دفعات، امسح الدفعات الأول').then(function () {
      App.toast('الفاتورة اتحذفت');
      return App.store.getAppointment(apptId);
    }).then(function (a) { if (a) global.paintInvoice(a); decorateCards(); })
      .catch(function (e) { App.toast(errText(e, 'مش عارف أحذف الفاتورة'), 'bad'); });
  };

  /* ------------------------------ رصيد المريض ------------------------------ */
  global.paintBalance = function (patientId) {
    var box = document.getElementById('pt-money');
    if (!box || !patientId || !sup() || !sup().rest) return;
    listInvoices({ patientId: patientId }).then(function (rows) {
      var due = 0, paid = 0;
      (rows || []).forEach(function (i) { due += Number(i.total) || 0; paid += Number(i.paid) || 0; });
      var left = Math.max(0, due - paid);
      box.innerHTML = '<div class="money-sum">' +
        '<div class="money-cell"><span>' + money(due) + ' ج</span><small>إجمالي الفواتير</small></div>' +
        '<div class="money-cell"><span>' + money(paid) + ' ج</span><small>اتدفع</small></div>' +
        '<div class="money-cell money-due"><span>' + money(left) + ' ج</span><small>الباقي عليه</small></div>' +
        '</div>';
    }).catch(function () { box.innerHTML = ''; });
  };

  /* ------------------------------ شارات على كارت الموعد ------------------------------ */
  var decorateSeq = 0;
  function decorateCards() {
    if (!sup() || !sup().rest) return;
    var hash = String(location.hash || '');
    if (hash && hash !== '#' && hash !== '#/' && hash.indexOf('#/today') !== 0) return;
    var my = ++decorateSeq;
    var cards = document.querySelectorAll('.appt');
    if (!cards.length) return;
    listInvoices({ from: today() }).then(function (rows) {
      if (my !== decorateSeq) return;
      var byAppt = {};
      (rows || []).forEach(function (i) { byAppt[i.appointment_id] = i; });
      for (var k = 0; k < cards.length; k++) {
        var card = cards[k];
        var open = card.querySelector('[data-action="appt.open"]');
        if (!open) continue;
        var inv = byAppt[open.getAttribute('data-id')];
        var old = card.querySelector('.money-badge');
        if (old) old.remove();
        if (!inv) continue;
        var b = document.createElement('span');
        b.className = 'money-badge money-' + inv.status;
        b.textContent = STATUS_AR[inv.status] + ' · ' + money(inv.total) + ' ج';
        var side = card.querySelector('.appt-side');
        if (side) side.insertBefore(b, side.firstChild);
      }
    }).catch(function () {});
  }

  /* ------------------------------ شاشة المال ------------------------------ */
  App.views.money = function () {
    return '<div class="page-head"><div class="page-title"><h1>المال</h1>' +
        '<p class="sub">' + (isManager() ? 'المحصّل والمستحق والمصاريف' : 'المحصّل والمستحق') + '</p></div>' +
        (canTakeMoney() ? '<button class="btn btn-primary" data-action="money.collect">تحصيل</button>' : '') + '</div>' +
      '<div class="segmented" id="money-tabs">' +
        '<button class="seg' + (App.pending.moneyTab === 'today' || !App.pending.moneyTab ? ' seg-active' : '') + '" data-action="money.tab" data-tab="today">النهاردة</button>' +
        '<button class="seg' + (App.pending.moneyTab === 'month' ? ' seg-active' : '') + '" data-action="money.tab" data-tab="month">الشهر</button>' +
        (isManager() ? '<button class="seg' + (App.pending.moneyTab === 'expenses' ? ' seg-active' : '') + '" data-action="money.tab" data-tab="expenses">المصاريف</button>' : '') +
      '</div>' +
      '<div id="money-body"></div>';
  };

  App.pending.moneyTab = App.pending.moneyTab || 'today';

  App.actions['money.tab'] = function (el) {
    App.pending.moneyTab = el.getAttribute('data-tab');
    var segs = document.querySelectorAll('#money-tabs .seg');
    for (var i = 0; i < segs.length; i++) segs[i].classList.toggle('seg-active', segs[i] === el);
    paintMoney();
  };

  function nextMonth() {
    var d = new Date(today() + 'T00:00:00');
    d.setDate(1);                 /* يوم ٣١ كان بيقفز شهرين */
    d.setMonth(d.getMonth() + 1);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-01';
  }

  /* شاشة المال: هيكل تحميل + مهلة + منع إن رد قديم يغطي على تاب أحدث */
  var moneySeq = 0;
  var MONEY_TIMEOUT_MS = 12000;
  function moneySkCss() {
    if (document.getElementById('money-sk-css')) return;
    var st = document.createElement('style');
    st.id = 'money-sk-css';
    st.textContent = '.money-big.sk{background:#eef2f9;border-color:#e3e9f4}' +
      '.money-big.sk span,.money-big.sk small{visibility:hidden}' +
      '.sk-line{height:14px;border-radius:8px;background:#eef2f9;margin:10px 0;animation:moneySk 1.2s ease-in-out infinite}' +
      '@keyframes moneySk{0%,100%{opacity:.5}50%{opacity:1}}';
    document.head.appendChild(st);
  }
  function moneySkeleton(box, tab) {
    moneySkCss();
    var card = '<div class="money-big sk"><span>0</span><small>···</small></div>';
    box.innerHTML = '<div class="money-cards">' + card + card + (isManager() ? card + card : '') + card + '</div>' +
      '<h2 class="sec">دفعات ' + (tab === 'today' ? 'النهاردة' : 'الشهر') + '</h2>' +
      '<div class="sk-line" style="width:70%"></div><div class="sk-line" style="width:52%"></div>' +
      '<p class="hint">بنجهّز الأرقام…</p>';
  }
  function moneyRetry(box, msg) {
    box.innerHTML = '<p class="hint">' + msg + '</p>' +
      '<button class="btn btn-primary btn-block" data-action="money.retry">جرّب تاني</button>';
  }
  App.actions['money.retry'] = function () { paintMoney(); };

  function paintMoney() {
    var box = document.getElementById('money-body');
    if (!box) return;
    var tab = App.pending.moneyTab || 'today';
    if (tab === 'expenses') { paintExpenses(box); return; }
    var seq = ++moneySeq;
    moneySkeleton(box, tab);
    var slow = setTimeout(function () {
      if (seq !== moneySeq) return;
      moneyRetry(box, 'النت بطيء والأرقام لسه مجتش — جرّب تاني.');
    }, MONEY_TIMEOUT_MS);
    var from = tab === 'today' ? today() : monthStart();
    var to = tab === 'today' ? null : nextMonth();
    Promise.all([
      listPayments({ from: from, to: to || undefined }),
      listInvoices({ from: from }),
      listInvoices({ open: true }).catch(function () { return []; }),
      isManager() ? listExpenses({ from: from, to: to || undefined }) : Promise.resolve([]),
      App.store.listAppointments({ from: from, to: to || undefined }).catch(function () { return []; }),
      staffMap(),
      cashClosedToday()
    ]).then(function (res) {
      if (seq !== moneySeq) return;   /* رد قديم — التاب اتغير، متغطيش على الجديد */
      clearTimeout(slow);
      lastPeriod = { tab: tab, from: from, to: to || null };
      var pays = res[0] || [], invs = res[1] || [], openInvs = res[2] || [], exps = res[3] || [], appts = res[4] || [];
      var collected = pays.reduce(function (s, p) { return s + (Number(p.amount) || 0); }, 0);
      var spent = exps.reduce(function (s, x) { return s + (Number(x.amount) || 0); }, 0);
      var visits = appts.filter(function (a) { return a.status === 'done'; }).length;
      /* «المستحق» = نفس رقم كارت «متأخر على المرضى» في شاشة النهاردة: كل فاتورة عليها باقي، من أي شهر */
      var due = openInvs.filter(function (i) { return (Number(i.total) || 0) - (Number(i.paid) || 0) > 0.5; });
      var outstanding = due.reduce(function (s, i) { return s + Math.max(0, (Number(i.total) || 0) - (Number(i.paid) || 0)); }, 0);
      box.innerHTML =
        closedBanner(res[6]) +
        '<div class="money-cards">' +
          '<div class="money-big" role="button" tabindex="0" data-action="money.collected" style="cursor:pointer"><span>' + money(collected) + ' ج</span><small>المحصّل</small></div>' +
          '<div class="money-big money-warn"><span>' + money(outstanding) + ' ج</span><small>إجمالي المستحق</small>' +
            '<div class="money-sub">' + due.length + ' فاتورة مفتوحة — إجمالي مش ليوم واحد</div></div>' +
          (isManager() ? '<div class="money-big money-bad"><span>' + money(spent) + ' ج</span><small>المصاريف</small></div>' +
            '<div class="money-big money-ok"><span>' + money(collected - spent) + ' ج</span><small>الصافي</small></div>' : '') +
          '<div class="money-big"><span>' + visits + '</span><small>زيارات خلصت</small></div>' +
        '</div>' +
        '<h2 class="sec">دفعات ' + (tab === 'today' ? 'النهاردة' : 'الشهر') + '</h2>' +
        (pays.length ? pays.map(function (p) {
          return '<button class="pay-row pay-row-btn" data-action="money.collectOpenInv" data-inv="' + h(p.invoice_id || '') + '">' +
            '<span>' + money(p.amount) + ' ج</span>' +
            '<small>' + h(E.formatDateAr(cairoDay(p.paid_at))) + ' · ' + h(whoName(p.taken_by) || '') + '</small>' +
            '<span class="row-side">‹</span></button>';
        }).join('') : '<p class="hint">مفيش دفعات في الفترة دي.</p>') +
        '<h2 class="sec">فواتير مستحقة (' + due.length + ')</h2>' +
        (due.length ? due.slice(0, 20).map(function (i) {
          var p = (App.state.patients || []).filter(function (x) { return x.id === i.patient_id; })[0];
          return '<button class="pay-row pay-row-btn" data-action="money.collectOpenInv" data-inv="' + h(i.id) + '">' +
            '<span>' + money(Number(i.total) - Number(i.paid)) + ' ج</span>' +
            '<small>' + h(p ? p.name : 'مريض') + ' · ' + h(STATUS_AR[i.status]) + '</small>' +
            '<span class="row-side">‹</span></button>';
        }).join('') : '<p class="hint">مفيش مستحق.</p>');
    }).catch(function () {
      if (seq !== moneySeq) return;
      clearTimeout(slow);
      moneyRetry(box, 'مش عارف أحمّل أرقام الفترة دي.');
    });
  }

  /* ------------------------------ المصاريف (مدير) ------------------------------ */
  var EXP_CATS = [['supplies', 'مستلزمات'], ['rent', 'إيجار'], ['salaries', 'مرتبات'], ['utilities', 'فواتير'], ['other', 'حاجات تانية']];

  function catLabel(c) {
    var f = EXP_CATS.filter(function (x) { return x[0] === c; })[0];
    return f ? f[1] : c;
  }

  function paintExpenses(box) {
    if (!isManager()) { box.innerHTML = '<p class="hint">المصاريف للمدير بس.</p>'; return; }
    var seq = ++moneySeq;
    moneySkCss();
    box.innerHTML = '<div class="sk-line" style="width:60%"></div><div class="sk-line" style="width:45%"></div><p class="hint">بنجهّز المصاريف…</p>';
    var slow = setTimeout(function () {
      if (seq !== moneySeq) return;
      moneyRetry(box, 'النت بطيء والمصاريف لسه مجتش — جرّب تاني.');
    }, MONEY_TIMEOUT_MS);
    listExpenses({ from: monthStart() }).then(function (rows) {
      if (seq !== moneySeq) return;
      clearTimeout(slow);
      var list = rows || [];
      var total = list.reduce(function (s, x) { return s + (Number(x.amount) || 0); }, 0);
      box.innerHTML =
        '<div class="money-cards"><div class="money-big money-bad"><span>' + money(total) + ' ج</span><small>مصاريف الشهر</small></div></div>' +
        '<div class="exp-form">' +
          '<input id="exp-amount" type="number" inputmode="decimal" min="1" step="1" placeholder="المبلغ">' +
          '<select id="exp-cat">' + EXP_CATS.map(function (c) { return '<option value="' + c[0] + '">' + c[1] + '</option>'; }).join('') + '</select>' +
          '<input id="exp-date" type="date" value="' + today() + '">' +
          '<input id="exp-note" type="text" placeholder="ملاحظة (اختياري)">' +
          '<button class="btn btn-primary btn-block" data-action="money.addexp">أضف مصروف</button>' +
        '</div>' +
        (list.length ? list.map(function (x) {
          return '<div class="pay-row"><span>' + money(x.amount) + ' ج</span>' +
            '<small>' + h(E.formatDateAr(String(x.spent_on))) + ' · ' + h(catLabel(x.category)) + (x.note ? ' · ' + h(x.note) : '') + '</small>' +
            '<button class="mini" data-action="money.delexp" data-id="' + x.id + '">حذف</button></div>';
        }).join('') : '<p class="hint">مفيش مصاريف الشهر ده.</p>');
    }).catch(function () {
      if (seq !== moneySeq) return;
      clearTimeout(slow);
      moneyRetry(box, 'مش عارف أحمّل المصاريف.');
    });
  }

  App.actions['money.addexp'] = function (el) {
    if (!isManager()) { App.toast('المصاريف للمدير بس', 'bad'); return; }
    var amount = num((document.getElementById('exp-amount') || {}).value);
    if (!(amount > 0)) { App.toast('اكتب مبلغ المصروف', 'bad'); return; }
    el.disabled = true;
    rest('expenses', {
      method: 'POST',
      body: [{
        id: uid('exp'), amount: amount,
        category: (document.getElementById('exp-cat') || {}).value || 'other',
        spent_on: (document.getElementById('exp-date') || {}).value || today(),
        note: (document.getElementById('exp-note') || {}).value || '',
        created_by: who()
      }],
      prefer: 'return=minimal'
    }).then(function () {
      App.toast('المصروف اتسجل');
      paintMoney();
    }).catch(function (e) {
      el.disabled = false;
      App.toast(errText(e, 'مش عارف أسجل المصروف'), 'bad');
    });
  };

  App.actions['money.delexp'] = function (el) {
    if (!isManager()) { App.toast('المصاريف للمدير بس', 'bad'); return; }
    if (!el.getAttribute('data-ok')) {
      App.askDelete('حذف المصروف', 'المصروف هيتشال من حساب الشهر ومش هينفع نرجّعه.', 'أيوه، احذف المصروف',
        function () { el.setAttribute('data-ok', '1'); App.actions['money.delexp'](el); });
      return;
    }
    del('expenses?id=eq.' + encodeURIComponent(el.getAttribute('data-id')), 'المصروف ما اتحذفش — يمكن اليومية مقفولة')
      .then(function () { App.toast('اتحذف'); paintMoney(); })
      .catch(function (e) { App.toast(errText(e, 'مش عارف أحذف'), 'bad'); });
  };

  /* ------------------------------ الربط ------------------------------ */
  /* feat-book.js بيعيد تعريف appt.open بعد views.js، فالفاتورة بتتضاف بعد ما الورقة تفتح */
  function whenSheet(cb) {
    var n = 0;
    var t = setInterval(function () {
      n++;
      var sheet = document.getElementById('sheet');
      var body = sheet && !sheet.classList.contains('hidden') ? sheet.querySelector('.sheet-body') : null;
      if (body && body.innerText.length > 30) { clearInterval(t); cb(body); return; }
      if (n > 30) clearInterval(t);
    }, 120);
  }

  function wrapOpen() {
    var prev = App.actions['appt.open'];
    if (!prev || prev._moneyWrapped) return;
    var wrapped = function (el) {
      var id = el && el.getAttribute ? el.getAttribute('data-id') : '';
      var out = prev.apply(App, arguments);
      if (App.state.role !== 'manager' && App.state.role !== 'reception') return out;
      whenSheet(function (body) {
        if (!body || body.querySelector('#visit-money')) return;
        var div = document.createElement('div');
        div.id = 'visit-money';
        div.className = 'visit-money';
        /* الفاتورة تحت تفاصيل الزيارة مباشرة — مش آخر الورقة */
        var anchor = [].slice.call(body.querySelectorAll('h3.sec')).filter(function (h) {
          return (h.textContent || '').indexOf('تأجيل') >= 0;
        })[0];
        if (anchor) body.insertBefore(div, anchor); else body.appendChild(div);
        if (id && App.store && App.store.getAppointment) {
          App.store.getAppointment(id).then(function (a) { if (a) global.paintInvoice(a); });
        }
      });
      return out;
    };
    wrapped._moneyWrapped = true;
    App.actions['appt.open'] = wrapped;
  }

  function watchClosedSheet() {
    var sheet = document.getElementById('sheet');
    if (!sheet || sheet._closedWatch) return;
    sheet._closedWatch = true;
    new MutationObserver(function () {
      if (sheet.classList.contains('hidden')) return;
      cashClosedToday().then(function (row) {
        if (!row) return;
        var b = sheet.querySelector('.sheet-body');
        if (b && !b.querySelector('.cash-closed-banner')) {
          b.insertAdjacentHTML('afterbegin', closedBanner(row));
        }
      });
    }).observe(sheet, { childList: true });
  }

  function watchPayAmount() {
    if (document._payWatch) return;
    document._payWatch = true;
    document.addEventListener('input', function (e) {
      var t = e.target;
      if (!t || (t.id !== 'pay-amount' && t.id !== 'pinv-amount')) return;
      var left = num(t.getAttribute('data-left'));
      var amt = num(t.value);
      var out = document.getElementById(t.id === 'pay-amount' ? 'pay-left' : 'pinv-left');
      if (!out) return;
      var rest = left - amt;
      out.textContent = rest < 0 ? 'أكبر من الباقي (' + money(left) + ' ج)' : 'الباقي بعد الدفعة: ' + money(rest) + ' ج';
      out.className = 'pay-left' + (rest < 0 ? ' pay-left-bad' : '');
    }, true);
  }

  function hook() {
    injectCss();
    watchClosedSheet();
    watchPayAmount();
    wrapOpen();
    setTimeout(wrapOpen, 800);
    hookPatientInvoices();
    var prev = App.afterRender;
    App.afterRender = function () {
      if (prev) { try { prev.apply(App, arguments); } catch (e) {} }
      if (String(location.hash || '').indexOf('#/money') === 0) paintMoney();
      decorateCards();
    };
    window.addEventListener('hashchange', function () {
      setTimeout(function () {
        if (String(location.hash).indexOf('#/money') === 0) paintMoney();
        decorateCards();
      }, 150);
    });
    setTimeout(decorateCards, 2000);
  }


  /* ------------------------------ المحصّل: مين حصّل كام ------------------------------ */
  var lastPeriod = { tab: 'today', from: null, to: null };
  function clockAr(ts) {
    try { return new Intl.DateTimeFormat('ar-EG-u-nu-latn', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' }).format(new Date(ts)); }
    catch (e) { return ''; }
  }
  App.actions['money.collected'] = function () {
    var from = lastPeriod.from, to = lastPeriod.to;
    Promise.all([listPayments({ from: from, to: to || undefined }), staffMap()]).then(function (r) {
      var pays = r[0] || [];
      var byWho = {};
      pays.forEach(function (p) {
        var k = (p.taken_by_name || whoName(p.taken_by) || 'غير معروف').trim();
        byWho[k] = (byWho[k] || 0) + (Number(p.amount) || 0);
      });
      var pats = {};
      (App.state.patients || []).forEach(function (x) { pats[x.id] = x.name; });
      var keys = Object.keys(byWho).sort(function (a, b) { return byWho[b] - byWho[a]; });
      var totals = keys.map(function (k) {
        return '<div class="detail-row"><span>' + h(k) + '</span><b>' + money(byWho[k]) + ' ج</b></div>';
      }).join('');
      var total = pays.reduce(function (s2, p) { return s2 + (Number(p.amount) || 0); }, 0);
      var rows = pays.map(function (p) {
        return '<div class="pay-row"><span>' + money(p.amount) + ' ج</span>' +
          '<small>' + h(pats[p.patient_id] || 'مريض') + ' · ' + h(METHOD_AR[p.method] || p.method || '') +
          ' · ' + h(clockAr(p.paid_at)) + ' · ' + h((p.taken_by_name || whoName(p.taken_by) || '—')) + '</small></div>';
      }).join('');
      App.openSheet('التحصيل — ' + (lastPeriod.tab === 'today' ? 'النهاردة' : 'الشهر'),
        '<div class="detail-row"><span>الإجمالي</span><b>' + money(total) + ' ج</b></div>' +
        '<h3 class="sec">إجمالي كل موظف</h3>' + (totals || '<p class="hint">مفيش دفعات في الفترة دي.</p>') +
        '<h3 class="sec">الدفعات (' + pays.length + ')</h3>' + (rows || '<p class="hint">مفيش دفعات في الفترة دي.</p>'));
    }).catch(function () { App.toast('مش عارف أحمّل الدفعات دلوقتي', 'bad'); });
  };

  /* ------------------------------ فواتير المريض ------------------------------ */
  function statusOf(inv) {
    var t = Number(inv.total) || 0, p2 = Number(inv.paid) || 0;
    if (t > 0 && p2 >= t) return 'مدفوعة';
    return p2 > 0 ? 'مدفوعة جزئي' : 'مش مدفوعة';
  }
  function mountPatientInvoices() {
    var root = document.getElementById('app');
    if (!root) return;
    var m = String(location.hash || '').match(/^#\/patient\/([^\/?]+)/);
    var box = document.getElementById('clinic-invoices');
    if (!m) { if (box) box.remove(); return; }
    if (!box) { box = document.createElement('div'); box.id = 'clinic-invoices'; box.className = 'card'; root.appendChild(box); }
    var pid = decodeURIComponent(m[1]);
    if (box.dataset.patient !== pid) { box.dataset.patient = pid; }
    paintPatientInvoices(box, pid);
  }
  function paintPatientInvoices(box, patientId) {
    if (!box || !box.isConnected || !patientId) return;
    listInvoices({ patientId: patientId }).then(function (rows) {
      if (!box.isConnected) return;
      rows = (rows || []).slice().sort(function (a, b) { return String(b.created_at || '').localeCompare(String(a.created_at || '')); });
      var list = rows.map(function (i) {
        var left = Math.max(0, Number(i.total) - Number(i.paid));
        return '<div class="pay-row"><span>' + money(left) + ' ج باقي</span>' +
          '<small>فاتورة' + (i.number ? ' #' + i.number : '') + ' · ' + h(E.formatDateAr(cairoDay(i.created_at))) +
          ' · إجمالي ' + money(i.total) + ' · اتدفع ' + money(i.paid) + ' · ' + h(statusOf(i)) + '</small>' +
          '<button class="mini" data-action="pinv.open" data-id="' + h(i.id) + '">فتح</button>' +
          (canTakeMoney() && left > 0 ? '<button class="mini mini-ok" data-action="pinv.pay" data-id="' + h(i.id) + '">تحصيل</button>' : '') +
          '</div>';
      }).join('');
      box.innerHTML = '<h2 class="sec">فواتير المريض</h2>' +
        (canTakeMoney() ? '<button class="btn btn-ghost btn-block" data-action="pinv.new" data-patient="' + h(patientId) + '">+ فاتورة جديدة</button>' : '') +
        (rows.length ? list : '<p class="hint">مفيش فواتير للمريض ده.</p>');
    }).catch(function () {
      if (box.isConnected) box.innerHTML = '<h2 class="sec">فواتير المريض</h2><p class="hint">الفواتير مش متاحة دلوقتي.</p>';
    });
  }
  function invoiceSheet(inv, pays) {
    var left = Math.max(0, Number(inv.total) - Number(inv.paid));
    var lines = (inv.lines || []).map(function (l, i) {
      return '<div class="inv-line">' +
        (isManager()
          ? '<input class="inv-line-label" data-pinv-label="' + i + '" value="' + h(l.label || '') + '">' +
            '<input class="inv-line-amount" type="number" inputmode="decimal" min="0" step="1" data-pinv-amount="' + i + '" value="' + (Number(l.amount) || 0) + '">'
          : '<span class="inv-line-label-ro">' + h(l.label || '') + '</span><span class="inv-line-amount-ro">' + money(l.amount) + ' ج</span>') +
        '</div>';
    }).join('');
    var paysHtml = (pays && pays.length ? pays.map(function (p) {
      return '<div class="pay-row"><span>' + money(p.amount) + ' ج</span><small>' +
        h(E.formatDateAr(cairoDay(p.paid_at))) + ' · ' + h(p.taken_by_name || whoName(p.taken_by) || '') +
        (p.method ? ' · ' + h(METHOD_AR[p.method] || p.method) : '') + '</small></div>';
    }).join('') : '<p class="hint">مفيش دفعات لسه.</p>');
    return '<div class="inv">' + lines +
      '<div class="inv-line inv-disc"><span>خصم</span>' +
        (isManager() ? '<input type="number" inputmode="decimal" min="0" step="1" id="pinv-disc" value="' + (Number(inv.discount) || 0) + '">' : '<span class="inv-line-amount-ro">' + money(inv.discount) + ' ج</span>') +
      '</div>' +
      '<div class="inv-total"><span>الإجمالي</span><b>' + money(inv.total) + ' ج</b></div>' +
      '<div class="inv-total"><span>اتدفع</span><b>' + money(inv.paid) + ' ج</b></div>' +
      '<div class="inv-total inv-due"><span>الباقي</span><b>' + money(left) + ' ج</b></div></div>' +
      '<h3 class="sec">الدفعات</h3>' + paysHtml +
      (isManager() ? '<p class="foot-note"><button class="link danger" data-action="pinv.del" data-id="' + h(inv.id) + '">حذف الفاتورة</button></p>' : '');
  }
  App.actions['pinv.open'] = function (el) {
    var id = el.getAttribute('data-id');
    Promise.all([listInvoices({ id: id }), listPayments({ invoiceId: id }), staffMap()]).then(function (r) {
      var inv = (r[0] || [])[0];
      if (!inv) return App.toast('الفاتورة مش موجودة', 'bad');
      var left = Math.max(0, Number(inv.total) - Number(inv.paid));
      App.openSheet('فاتورة' + (inv.number ? ' #' + inv.number : ''), invoiceSheet(inv, r[1] || []),
        { footer: (isManager() ? '<button class="btn btn-primary btn-block" data-action="pinv.save" data-id="' + h(inv.id) + '">حفظ التعديل</button>' : '') });
    }).catch(function () { App.toast('مش عارف أفتح الفاتورة', 'bad'); });
  };
  App.actions['pinv.save'] = function (el) {
    if (!isManager() || el.disabled) return;
    var id = el.getAttribute('data-id');
    var lines = [];
    Array.prototype.forEach.call(document.querySelectorAll('[data-pinv-label]'), function (inp) {
      var i = inp.getAttribute('data-pinv-label');
      var amt = document.querySelector('[data-pinv-amount="' + i + '"]');
      lines.push({ label: inp.value || '', amount: num(amt && amt.value) });
    });
    var disc = document.getElementById('pinv-disc');
    var dval = disc ? num(disc.value) : 0;
    var sub = lines.reduce(function (s2, l) { return s2 + (Number(l.amount) || 0); }, 0);
    if (lines.some(function (l) { return Number(l.amount) < 0; })) { App.toast('بند الفاتورة مينفعش يكون سالب', 'bad'); return; }
    if (dval < 0) { App.toast('الخصم مينفعش يكون سالب', 'bad'); return; }
    el.disabled = true;
    listInvoices({ id: id }).then(function (rows) {
      var inv = (rows || [])[0];
      if (!inv) throw new Error('الفاتورة مش موجودة');
      var paid = Number(inv.paid) || 0;
      if (sub - dval < paid) throw new Error('الإجمالي مينفعش يبقى أقل من المدفوع (' + money(paid) + ' ج)');
      return patchInvoice(id, { lines: lines, discount: dval }).then(function () {
        App.closeSheet();
        App.toast('الفاتورة اتحفظت');
        var box = document.getElementById('clinic-invoices');
        if (box && box.dataset.patient) paintPatientInvoices(box, box.dataset.patient);
        if (String(location.hash).indexOf('#/money') === 0) paintMoney();
      });
    }).catch(function (e) {
      App.toast(errText(e, 'مش عارف أحفظ الفاتورة'), 'bad');
    }).then(function () { el.disabled = false; });
  };
  App.actions['pinv.pay'] = function (el) {
    var id = el.getAttribute('data-id');
    listInvoices({ id: id }).then(function (rows) {
      var inv = (rows || [])[0];
      if (!inv) return App.toast('الفاتورة مش موجودة', 'bad');
      var left = Math.max(0, Number(inv.total) - Number(inv.paid));
      if (left <= 0) return App.toast('الفاتورة مدفوعة بالكامل');
      App.openSheet('تحصيل فاتورة' + (inv.number ? ' #' + inv.number : ''),
        seqBadge(inv.patient_id) +
        '<p class="hint">الباقي على الفاتورة ' + money(left) + ' ج</p>' +
        '<div class="pay-box"><label class="pay-label" for="pinv-amount">المبلغ</label>' +
        '<div class="pay-add"><input id="pinv-amount" type="number" inputmode="decimal" min="1" step="1" max="' + left + '" data-left="' + left + '" value="' + left + '" aria-label="المبلغ">' +
        '<select id="pinv-method" class="pay-method"><option value="cash">نقدي</option><option value="vodafone_cash">فودافون كاش</option><option value="instapay">إنستاباي</option><option value="card">كارت / فيزا</option></select></div>' +
        '<p class="pay-left" id="pinv-left">الباقي بعد الدفعة: ' + money(0) + ' ج</p></div>',
        { footer: '<button class="btn btn-primary btn-block" data-action="pinv.payDo" data-id="' + h(inv.id) + '">سجّل دفعة</button>' });
    }).catch(function () { App.toast('مش عارف أفتح الفاتورة', 'bad'); });
  };
  App.actions['pinv.payDo'] = function (el) {
    if (el.disabled) return;
    var id = el.getAttribute('data-id');
    var amount = num((document.getElementById('pinv-amount') || {}).value);
    var method = (document.getElementById('pinv-method') || {}).value || 'cash';
    if (!(amount > 0)) return App.toast('اكتب المبلغ', 'bad');
    el.disabled = true;
    var payId = payKey(id);
    listInvoices({ id: id }).then(function (rows) {
      var inv = (rows || [])[0];
      if (!inv) throw new Error('الفاتورة مش موجودة');
      var queuedLeft2 = queuedPayments(inv.id).reduce(function (s2, q2) { return s2 + (Number(q2.amount) || 0); }, 0);
      var left = Math.max(0, Number(inv.total) - Number(inv.paid) - queuedLeft2);
      if (amount > left) throw new Error('أكبر من الباقي (' + money(left) + ' ج)');
      var payload = { id: payId, invoice_id: inv.id, patient_id: inv.patient_id, amount: amount, method: method, taken_by: who(), taken_by_name: staffLabel() };
      return rest('payments', { method: 'POST', body: [payload], prefer: 'resolution=ignore-duplicates,return=minimal' }).then(function () {
        delete PAY_KEYS[id];
        App.closeSheet();
        App.toast('الدفعة اتسجلت: ' + money(amount) + ' ج');
        var box = document.getElementById('clinic-invoices');
        if (box && box.dataset.patient) paintPatientInvoices(box, box.dataset.patient);
        if (String(location.hash).indexOf('#/money') === 0) paintMoney();
      }).catch(function (e) {
        var network = (!global.navigator || !navigator.onLine || !e || !e.status);
        if (network && queuePayment(payload)) {
          App.closeSheet();
          App.toast('النت مقطوع — الدفعة اتسجلت على الجهاز وهتتزامن لوحدها');
          return;
        }
        throw e;
      });
    }).catch(function (e) {
      App.toast(errText(e, 'مش عارف أسجل الدفعة'), 'bad');
    }).then(function () { el.disabled = false; });
  };
  App.actions['pinv.new'] = function (el) {
    if (!canTakeMoney()) return;
    var pid = el.getAttribute('data-patient');
    App.openSheet('فاتورة جديدة',
      '<div id="pinv-lines">' + [0, 1].map(function (i) {
        return '<div class="inv-line"><input class="inv-line-label" data-new-label="' + i + '" placeholder="البند" value="">' +
          '<input class="inv-line-amount" type="number" inputmode="decimal" min="0" step="1" data-new-amount="' + i + '" placeholder="0" value=""></div>';
      }).join('') + '</div>' +
      '<button class="btn btn-ghost btn-block" data-action="pinv.addLine">+ بند تاني</button>' +
      '<div class="inv-line inv-disc"><span>خصم</span><input type="number" inputmode="decimal" min="0" step="1" id="pinv-new-disc" value="0"></div>' +
      '<p class="hint">الفاتورة دي مستقلة — مش مربوطة بموعد.</p>',
      { footer: '<button class="btn btn-primary btn-block" data-action="pinv.create" data-patient="' + h(pid) + '">احفظ الفاتورة</button>' });
  };
  App.actions['pinv.addLine'] = function () {
    var box = document.getElementById('pinv-lines');
    if (!box) return;
    var i = box.querySelectorAll('[data-new-label]').length;
    var d = document.createElement('div');
    d.className = 'inv-line';
    d.innerHTML = '<input class="inv-line-label" data-new-label="' + i + '" placeholder="البند" value="">' +
      '<input class="inv-line-amount" type="number" inputmode="decimal" min="0" step="1" data-new-amount="' + i + '" placeholder="0" value="">';
    box.appendChild(d);
  };
  App.actions['pinv.create'] = function (el) {
    if (!canTakeMoney() || el.disabled) return;
    var pid = el.getAttribute('data-patient');
    var lines = [];
    Array.prototype.forEach.call(document.querySelectorAll('[data-new-label]'), function (inp) {
      var i = inp.getAttribute('data-new-label');
      var amt = document.querySelector('[data-new-amount="' + i + '"]');
      var label = (inp.value || '').trim();
      var v = num(amt && amt.value);
      if (label || v > 0) lines.push({ label: label || 'بند', amount: v });
    });
    if (!lines.length) return App.toast('اكتب بند واحد على الأقل', 'bad');
    var disc = num((document.getElementById('pinv-new-disc') || {}).value);
    var sub = lines.reduce(function (s2, l) { return s2 + (Number(l.amount) || 0); }, 0);
    if (sub - disc <= 0) return App.toast('إجمالي الفاتورة لازم يكون أكبر من صفر', 'bad');
    el.disabled = true;
    writeInvoice({ id: uid('inv'), appointment_id: null, patient_id: pid, lines: lines, discount: disc, created_by: who() }).then(function () {
      App.closeSheet();
      App.toast('الفاتورة اتعملت');
      var box = document.getElementById('clinic-invoices');
      if (box && box.dataset.patient) paintPatientInvoices(box, box.dataset.patient);
    }).catch(function (e) {
      App.toast(errText(e, 'مش عارف أعمل الفاتورة'), 'bad');
    }).then(function () { el.disabled = false; });
  };
  App.actions['pinv.del'] = function (el) {
    if (!isManager()) return;
    var id = el.getAttribute('data-id');
    if (!el.getAttribute('data-ok')) {
      App.askDelete('حذف الفاتورة', 'الفاتورة هتتشال من حساب المريض نهائي. لو عليها دفعات مش هتتحذف.', 'أيوه، احذف الفاتورة',
        function () { el.setAttribute('data-ok', '1'); App.actions['pinv.del'](el); });
      return;
    }
    del('invoices?id=eq.' + encodeURIComponent(id), 'الفاتورة ما اتحذفتش — عليها دفعات، امسح الدفعات الأول').then(function () {
      App.closeSheet();
      App.toast('الفاتورة اتحذفت');
      var box = document.getElementById('clinic-invoices');
      if (box && box.dataset.patient) paintPatientInvoices(box, box.dataset.patient);
      if (String(location.hash).indexOf('#/money') === 0) paintMoney();
    }).catch(function (e) { App.toast(errText(e, 'مش عارف أحذف الفاتورة'), 'bad'); });
  };

  /* مونتاج قسم الفواتير في ملف المريض */
  function hookPatientInvoices() {
    var prev = App.afterRender;
    App.afterRender = function () {
      if (prev) { try { prev.apply(App, arguments); } catch (e) {} }
      try { mountPatientInvoices(); } catch (e) {}
    };
    window.addEventListener('hashchange', function () { setTimeout(function () { try { mountPatientInvoices(); } catch (e) {} }, 150); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hook);
  else hook();
})(typeof window !== 'undefined' ? window : globalThis);
