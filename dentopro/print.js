/* ============================================================
   Dento Pro — الطباعة (فاتورة / روشتة) وواتساب
   ============================================================ */
(function () {
  'use strict';
  var D = window.DP;

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function printDoc(html) {
    var area = document.getElementById('print-area');
    if (!area) return;
    area.innerHTML = html;
    setTimeout(function () { window.print(); }, 60);
  }

  function head(title, sub) {
    var s = D.DB.settings;
    return '<div class="pr-head">' +
      '<div class="pr-brand"><b>Dento Pro</b><span>' + D.esc(s.address) + ' · ' + D.esc(s.phone) + '</span></div>' +
      '<div class="pr-title">' + title + (sub ? '<span>' + sub + '</span>' : '') + '</div>' +
      '</div>';
  }

  window.printInvoice = function (pid) {
    var p = D.patient(pid);
    if (!p) return;
    var plan = (p.plan || []).filter(function (t) { return t.status !== 'proposed'; });
    var pays = D.paymentsOf(pid);
    var total = plan.reduce(function (s, t) { return s + (+t.price || 0); }, 0);
    var paid = D.paidTotal(pid);
    var due = Math.max(0, total - paid);
    var no = 'INV-' + D.todayISO().replace(/-/g, '') + '-' + pid.replace('p', '');
    var rows = plan.length ? plan.map(function (t) {
      return '<tr><td>' + D.esc(t.procedure) + (t.tooth && t.tooth !== '—' ? ' — سن ' + D.esc(t.tooth) : '') + '</td><td class="c">' + D.fmtNum(t.price) + '</td></tr>';
    }).join('') : '<tr><td colspan="2" class="c muted">مفيش بنود مسجلة</td></tr>';

    printDoc('<div class="pr-page">' + head('فاتورة', 'رقم ' + no) +
      '<div class="pr-meta"><div><b>' + D.esc(p.name) + '</b><span>' + D.esc(p.phone) + '</span></div>' +
      '<div class="c"><b>' + D.fmtDate(D.todayISO(), true) + '</b><span>' + D.esc(D.DB.settings.clinicName) + '</span></div></div>' +
      '<table class="pr-table"><thead><tr><th>البيان</th><th class="c">المبلغ (ج.م)</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<div class="pr-totals">' +
      '<div><span>الإجمالي</span><b>' + D.fmtNum(total) + ' ج.م</b></div>' +
      '<div><span>المدفوع</span><b>' + D.fmtNum(paid) + ' ج.م</b></div>' +
      '<div class="pr-due"><span>المتبقي</span><b>' + D.fmtNum(due) + ' ج.م</b></div>' +
      '</div>' +
      '<div class="pr-pays"><b>سجل المدفوعات</b>' + (pays.length ? pays.slice(0, 6).map(function (x) {
        return '<div class="pr-pay"><span>' + D.fmtDateShort(x.date) + ' — ' + D.esc(D.METHOD_LABEL[x.method] || x.method) + '</span><span>' + D.fmtNum(x.amount) + ' ج.م</span></div>';
      }).join('') : '<div class="muted">لا يوجد</div>') + '</div>' +
      '<div class="pr-foot">شكرًا لزيارتكم · Dento Pro</div>' +
      '</div>');
  };

  window.printRx = function (rxId) {
    var r = D.DB.prescriptions.filter(function (x) { return x.id === rxId; })[0];
    if (!r) return;
    var p = D.patient(r.patientId);
    var doc = D.doctor(r.doctorId);
    printDoc('<div class="pr-page">' + head('روشتة طبية', D.fmtDate(r.date, true)) +
      '<div class="pr-meta"><div><b>' + D.esc(p ? p.name : '—') + '</b><span>' + (p ? p.age + ' سنة · ' + D.esc(p.phone) : '') + '</span></div>' +
      '<div class="c"><b>' + D.esc(doc.name) + '</b><span>' + D.esc(doc.spec) + '</span></div></div>' +
      '<div class="pr-diag"><b>التشخيص:</b> ' + D.esc(r.diagnosis) + '</div>' +
      '<table class="pr-table"><thead><tr><th>الدواء</th><th>الجرعة</th><th class="c">المدة</th></tr></thead><tbody>' +
      r.drugs.map(function (d) {
        return '<tr><td><b>' + D.esc(d.name) + '</b>' + (d.note ? '<div class="tiny muted">' + D.esc(d.note) + '</div>' : '') + '</td><td>' + D.esc(d.dose) + '</td><td class="c">' + d.days + ' يوم</td></tr>';
      }).join('') + '</tbody></table>' +
      (r.notes ? '<div class="pr-notes">' + D.esc(r.notes) + '</div>' : '') +
      '<div class="pr-sign"><span>توقيع الطبيب</span><b>' + D.esc(doc.name) + '</b></div>' +
      '<div class="pr-foot">' + D.esc(D.DB.settings.clinicName) + ' · ' + D.esc(D.DB.settings.hours) + '</div>' +
      '</div>');
  };

  /* ---------------- واتساب ---------------- */
  function waPhone(phone) {
    var d = String(phone || '').replace(/[^\d]/g, '');
    if (d.indexOf('0020') === 0) d = d.slice(4);
    else if (d.indexOf('20') === 0 && d.length >= 12) d = d.slice(2);
    if (d.charAt(0) === '0') d = d.slice(1);
    return '20' + d;
  }

  function openWa(phone, text) {
    var url = 'https://wa.me/' + waPhone(phone) + '?text=' + encodeURIComponent(text);
    window.open(url, '_blank');
  }

  window.waReminder = function (apptId) {
    var a = D.DB.appointments.filter(function (x) { return x.id === apptId; })[0];
    if (!a) return;
    var p = D.patient(a.patientId);
    if (!p) return;
    var txt = 'أهلاً ' + p.name + '،\n' +
      'بنفكّرك بموعدك في ' + D.DB.settings.clinicName + ':\n' +
      '📅 ' + D.fmtDate(a.date, true) + '\n' +
      '🕐 ' + D.fmtTime(a.time) + '\n' +
      '🦷 ' + a.type + '\n' +
      'لو محتاج تغيّر الميعاد رد علينا هنا.';
    openWa(p.phone, txt);
  };

  window.waFollowup = function (pid) {
    var p = D.patient(pid);
    if (!p) return;
    var txt = 'أهلاً ' + p.name + '،\n' +
      'اطمنّ عليك بعد زيارتك في ' + D.DB.settings.clinicName + '. لو فيه أي ألم أو استفسار رد علينا هنا.\n' +
      'ولو حابب تحجز متابعة، قولنا الميعاد اللي يناسبك.';
    openWa(p.phone, txt);
  };

  window.waBalance = function (pid) {
    var p = D.patient(pid);
    if (!p) return;
    var bal = Math.max(0, D.balanceOf(pid));
    var txt = 'أهلاً ' + p.name + '،\n' +
      'تذكير ودّي: المتبقي على حسابك في ' + D.DB.settings.clinicName + ' ' + D.fmtNum(bal) + ' ج.م.\n' +
      'تقدر تسدد في العيادة أو تحوّل إنستاباي. شكرًا ليك.';
    openWa(p.phone, txt);
  };

  window.copyWa = function (text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text);
      D.toast('تم نسخ الرسالة');
    }
  };
})();
