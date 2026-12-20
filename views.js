/* =========================================================================
   views.js — شاشات المرضى، ملف المريض، الإعدادات، والرسايل
   ========================================================================= */

(function (global) {
  'use strict';
  var E = global.Eyada;
  var App = global.App;
  var h = App.h;

  /* رقم المريض المسلسل من السيرفر — بيتعرض زي #0007، و«—» لو العمود لسه مش موجود */
  var SEQ_STYLE = 'font:600 12px/1.7 inherit;color:#7a5c14;background:#f7f0dc;border:1px solid #e8d9ac;border-radius:999px;padding:1px 7px;margin-inline-start:6px;white-space:nowrap;direction:ltr;display:inline-block';
  function seqTag(p) {
    if (!p) return '—';
    var v = p.seq;
    if (v === null || v === undefined || v === '') return '—';
    var n = Number(v);
    if (!isFinite(n) || n <= 0) return '—';
    return '#' + String(n).padStart(4, '0');
  }
  function seqBadge(p) {
    return '<span class="pat-seq" style="' + SEQ_STYLE + '">' + h(seqTag(p)) + '</span>';
  }
  function isManager() { return App.state.role === 'manager'; }
  function patById(id) {
    return App.state.patients.filter(function (p) { return p.id === id; })[0];
  }
  function docById(id) {
    return App.state.doctors.filter(function (d) { return d.id === id; })[0];
  }

  /* ------------------------------ قايمة المرضى ------------------------------ */
  App.views.patients = function (s) {
    return '' +
      '<div class="page-head"><div class="page-title"><h1>المرضى</h1>' +
        '<p class="sub">الرقم هو الهوية — العيلة كلها تحت نفس الرقم</p></div>' +
        (E.roleCan(s.role, 'editPatients') ? '<button class="btn btn-primary" data-action="patient.new">+ مريض</button>' : '') +
      '</div>' +
      '<label class="field search"><span class="sr">بحث</span>' +
        '<input id="patient-search" type="search" placeholder="دوّر بالاسم أو الرقم" value="' + h(s.query) + '"></label>' +
      '<div id="patients-list" class="list"></div>';
  };

  global.paintPatients = function () {
    var s = App.state;
    var box = document.getElementById('patients-list');
    if (!box) return;
    /* لسه بنحمّل: منقولش «مفيش مرضى» قبل ما البيانات توصل فعلاً */
    if (!s.dataReady) {
      box.innerHTML = '<div class="empty">' + (s.lastError
        ? ((global.OFFLINE_MSG && OFFLINE_MSG.on()) ? OFFLINE_MSG.text() : 'مش عارف أحمّل المرضى دلوقتي — اتأكد من النت وجرب تاني.')
        : ((global.OFFLINE_MSG && OFFLINE_MSG.on()) ? OFFLINE_MSG.text() : 'بنجهّز قائمة المرضى…')) + '</div>';
      return;
    }
    var q = (s.query || '').trim();
    var qDigits = E.toLatinDigits(q).replace(/\D/g, '');
    var rows = s.patients.filter(function (p) {
      if (!q) return true;
      if (p.name.indexOf(q) >= 0) return true;
      if (qDigits && (p.phoneKey || '').replace(/\D/g, '').indexOf(qDigits) >= 0) return true;
      /* البحث بالرقم المسلسل كمان: «12» أو «#12» أو «0012» */
      if (qDigits && p.seq !== null && p.seq !== undefined) {
        var sq = String(p.seq);
        if (sq === qDigits || ('0000' + sq).slice(-4).indexOf(qDigits) >= 0) return true;
      }
      return false;
    });

    // تجميع العيلة: نفس الرقم = كارت واحد
    var groups = {};
    var order = [];
    rows.forEach(function (p) {
      var k = p.phoneKey || p.phone;
      if (!groups[k]) { groups[k] = []; order.push(k); }
      groups[k].push(p);
    });

    if (!order.length) {
      box.innerHTML = '<div class="empty">' + (App.state.query
        ? 'مفيش نتايج للبحث ده.'
        : 'مفيش مرضى لسه — أول مريض بيتضاف من زر «حجز» فوق.') + '</div>';
      return;
    }

    box.innerHTML = order.map(function (k) {
      var members = groups[k];
      var first = members[0];
      return '<article class="card patient-card">' +
        '<div class="patient-head">' +
          '<div><div class="appt-name">' + (first.phone ? ('<a class="tel" dir="ltr" href="tel:' + h(E.phoneKey(first.phone)) + '">' + h(first.phone) + '</a>') : 'بدون رقم') + '</div>' +
          '<div class="appt-meta">' + members.length + ' فرد' + (members.length > 1 ? ' (عيلة)' : '') + '</div></div>' +
          '<a class="mini" href="tel:' + h(E.phoneKey(first.phone)) + '">اتصال</a>' +
        '</div>' +
        members.map(function (p) {
          return '<button class="row-link pp-prow" data-action="patient.open" data-id="' + p.id + '">' +
            '<span class="pp-av-sm">' + h(ppInitials(p.name)) + '</span>' +
            '<span class="row-main"><b>' + h(p.name) + '</b>' + seqBadge(p) +
              (p.medicalAlert ? '<small class="bad">⚠ ' + h(p.medicalAlert) + '</small>' : '') + '</span>' +
            '<span class="row-side">‹</span></button>';
        }).join('') +
      '</article>';
    }).join('');
  };

  /* ------------------------------ ملف المريض ------------------------------ */
  App.views.patient = function (s, params) {
    return '<div id="patient-page" data-id="' + h(params[0] || '') + '"><div class="skeleton">لحظة…</div></div>';
  };

  /* ------------------------------ ملف المريض ------------------------------ */
  /* الترتيب زي Dento Pro: هيدر بالمريض + أزرار سريعة + تابات + كروت أرقام.
     الوظائف كلها زي ما هي، والبيانات من Supabase الحقيقي. */
  function ppRest(path) {
    var S = global.SUPA;
    if (!S || !S.rest) return Promise.resolve(null);
    return S.rest(path).catch(function () { return null; });
  }
  function ppSum(rows, f) {
    return (rows || []).reduce(function (t, x) { return t + (Number(f(x)) || 0); }, 0);
  }
  function ppMoney(n) { return (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-US'); }
  function ppInitials(name) {
    var w = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!w.length) return '؟';
    return w[0].charAt(0) + (w.length > 1 ? w[1].charAt(0) : '');
  }
  /* «20 ديسمبر» من غير اسم اليوم */
  function ppDayMonth(key) {
    var txt = String(key || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(txt)) return '—';
    var parts = E.formatDateAr(txt).split(' ');
    return parts.length > 2 ? parts.slice(1).join(' ') : E.formatDateAr(txt);
  }
  function ppWaHref(p, appt) {
    var html = (App.patientWhatsApp && App.patientWhatsApp(p, appt)) || '';
    var m = html.match(/href="([^"]+)"/);
    return m ? m[1] : '';
  }
  /* مخطط الأسنان وخطة العلاج بيحقنوا نفسهم قبل #pt-timeline — بننقلهم لتابهم */
  function ppAdopt() {
    var pairs = [['dc-sec', 'pp-host-chart'], ['pt-chart', 'pp-host-chart'], ['tp-sec', 'pp-host-plan']];
    for (var i = 0; i < pairs.length; i++) {
      var inner = document.getElementById(pairs[i][0]);
      var host = document.getElementById(pairs[i][1]);
      if (!inner || !host || host.contains(inner)) continue;
      var sec = inner.parentNode;
      if (!sec || sec === host) continue;
      var ttl = sec.querySelector('h2');
      if (ttl && ttl.parentNode === sec) sec.removeChild(ttl);
      host.appendChild(sec);
    }
  }
  function ppAdoptSoon() {
    [80, 260, 700, 1400, 2600, 4200, 6000].forEach(function (ms) { setTimeout(ppAdopt, ms); });
  }
  global.paintPatient = function (id) {
    var box = document.getElementById('patient-page');
    if (!box || !id) return;
    var s = App.state;
    var enc = encodeURIComponent(id);
    Promise.all([
      App.store.getPatient(id),
      App.store.listAppointments({ patientId: id }),
      ppRest('invoices?select=id,total,paid,status,created_at&patient_id=eq.' + enc + '&order=created_at.desc'),
      ppRest('payments?select=id,amount,paid_at&patient_id=eq.' + enc + '&order=paid_at.desc'),
      ppRest('prescriptions?select=id,created_at&patient_id=eq.' + enc),
      ppRest('lab_orders?select=id,status&patient_id=eq.' + enc),
      ppRest('treatment_plan_items?select=id,price,status&patient_id=eq.' + enc)
    ]).then(function (res) {
      var p = res[0];
      if (!p) { box.innerHTML = '<div class="empty">المريض مش موجود.</div>'; return; }
      var appts = res[1] || [];
      var invs = res[2] || [];
      var pays = res[3] || [];
      var rxRows = res[4] || [];
      var labRows = res[5] || [];
      var planRows = res[6] || [];

      var family = s.patients.filter(function (x) { return x.phoneKey && x.phoneKey === p.phoneKey && x.id !== p.id; });
      var can = function (a) { return E.roleCan(s.role, a); };
      var canMoney = (s.role === 'manager' || s.role === 'reception');

      /* الزيارة اللي حصلت فعلًا: خلص أو وصل */
      var doneAppts = appts.filter(function (a) { return a.status === 'done' || a.status === 'arrived'; });
      var lastVisit = doneAppts.slice().sort(function (a, b) { return (a.date + a.time) < (b.date + b.time) ? 1 : -1; })[0] || null;
      /* الموعد الجاي لازم يكون في المستقبل — اللي فات مش «جاي» */
      var nowMs = Date.now();
      var upcoming = appts.filter(function (a) {
        if (a.status === 'done' || a.status === 'cancelled' || a.status === 'no_show') return false;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(a.date || ''))) return false;
        var at = +E.cairoToInstant(a.date, String(a.time || '00:00').slice(0, 5));
        return at >= nowMs;
      }).sort(function (a, b) { return (a.date + a.time) < (b.date + b.time) ? -1 : 1; });
      var nextSlot = upcoming[0] || null;

      /* الفلوس: خطة العلاج هي إجمالي الشغل، والمدفوع من سجل الدفعات */
      var planActive = planRows.filter(function (x) { return x.status !== 'cancelled'; });
      var planTotal = ppSum(planActive, function (x) { return x.price; });
      var planDoneCount = planRows.filter(function (x) { return x.status === 'done'; }).length;
      var billed = ppSum(invs, function (i) { return i.total; });
      var paid = pays.length ? ppSum(pays, function (x) { return x.amount; }) : ppSum(invs, function (i) { return i.paid; });
      var total = planTotal > 0 ? planTotal : billed;
      var left = Math.max(0, total - paid);
      var planPct = planActive.length ? Math.round(planDoneCount / planActive.length * 100) : 0;

      var nextType = nextSlot ? E.visitTypeById(s.settings.visitTypes, nextSlot.typeId) : null;
      var nextSt = nextSlot ? E.statusMeta(nextSlot.status) : null;
      var waHref = ppWaHref(p, nextSlot);

      var quick1 = '';
      if (can('book')) quick1 += '<button class="pp-qbtn" data-action="book.patient" data-id="' + p.id + '">حجز موعد</button>';
      if (canMoney) quick1 += '<button class="pp-qbtn" data-action="money.collect" data-patient="' + p.id + '">دفعة</button>';
      if (can('clinicalNotes')) quick1 += '<button class="pp-qbtn" data-action="rx.fromVisit" data-patient="' + p.id + '">روشتة</button>';

      var quick2 = waHref
        ? '<a class="pp-qbtn pp-qbtn-line" href="' + h(waHref) + '" rel="noopener">واتساب متابعة</a>'
        : '<span class="pp-qbtn pp-qbtn-line pp-qbtn-off">واتساب متابعة</span>';
      if (canMoney) quick2 += '<button class="pp-qbtn pp-qbtn-line" data-action="cash.stmtprint" data-patient="' + p.id + '">فاتورة PDF</button>';

      box.innerHTML = '' +
        '<div class="pp-headbar">' +
          '<button class="icon-btn" data-action="back" aria-label="رجوع">‹</button>' +
          '<span class="pp-headbar-t">ملف المريض</span>' +
          (can('editPatients') ? '<button class="pp-edit" data-action="patient.edit" data-id="' + p.id + '">تعديل</button>' : '') +
        '</div>' +

        '<section class="pp-card pp-head">' +
          '<div class="pp-idrow">' +
            '<div class="pp-avatar">' + h(ppInitials(p.name)) + '</div>' +
            '<div class="pp-idmain">' +
              '<h1 class="pp-name">' + h(p.name) + seqBadge(p) + '</h1>' +
              (p.age ? '<div class="pp-meta">' + h(p.age) + ' سنة' +
                (p.gender ? ' · ' + (p.gender === 'f' ? 'أنثى' : 'ذكر') : '') +
                (p.area ? ' · ' + h(p.area) : '') + '</div>' : '') +
              (p.phone
                ? '<a class="pp-phone" dir="ltr" href="tel:' + h(E.phoneKey(p.phone)) + '">' + h(p.phone) + '</a>'
                : '<span class="pp-phone pp-soft">بدون رقم</span>') +
            '</div>' +
            '<span class="pp-due ' + (left > 0 ? 'pp-due-bad' : 'pp-due-ok') + '">' +
              (left > 0 ? ppMoney(left) + ' ج.م متبقي' : 'حسابه مسدد') + '</span>' +
          '</div>' +
          (p.medicalAlert ? '<div class="pp-tags"><span class="pp-tag pp-tag-alert">⚠ تنبيه طبي: ' + h(p.medicalAlert) + '</span></div>' : '') +
          (quick1 || quick2 ? '<div class="pp-hr"></div>' : '') +
          (quick1 ? '<div class="pp-quick">' + quick1 + '</div>' : '') +
          (quick2 ? '<div class="pp-quick">' + quick2 + '</div>' : '') +
        '</section>' +

        '<div class="pp-tabs" role="tablist">' +
          '<button class="pp-tab on" data-action="patient.tab" data-tab="overview">نظرة عامة</button>' +
          '<button class="pp-tab" data-action="patient.tab" data-tab="chart">خريطة الأسنان</button>' +
          '<button class="pp-tab" data-action="patient.tab" data-tab="plan">خطة العلاج</button>' +
          '<button class="pp-tab" data-action="patient.tab" data-tab="money">المدفوعات</button>' +
          '<button class="pp-tab" data-action="patient.tab" data-tab="rx">الروشتات</button>' +
        '</div>' +

        '<div class="pp-panel" data-panel="overview">' +
          '<div class="pp-card">' +
            '<div class="pp-grid2">' +
              '<div class="pp-mini"><b>' + doneAppts.length + '</b><span>زيارة مسجلة</span></div>' +
              '<div class="pp-mini"><b>' + (lastVisit ? h(ppDayMonth(lastVisit.date)) : '—') + '</b><span>آخر زيارة</span></div>' +
              '<div class="pp-mini"><b>' + ppMoney(total) + '</b><span>' + (planActive.length ? 'إجمالي خطة العلاج' : 'إجمالي العلاج') + '</span></div>' +
              '<div class="pp-mini"><b>' + ppMoney(paid) + '</b><span>المدفوع</span></div>' +
            '</div>' +
            '<div class="pp-hr"></div>' +
            '<div class="pp-between"><span class="pp-soft">المتبقي على المريض</span>' +
              '<b class="' + (left > 0 ? 'pp-red' : 'pp-green') + '">' + ppMoney(left) + ' ج.م</b></div>' +
          '</div>' +

          '<div class="pp-sect"><i></i>الموعد الجاي</div>' +
          (nextSlot
            ? '<div class="pp-card"><div class="pp-between"><div>' +
                '<b>' + h(E.formatDateAr(nextSlot.date, { withYear: true })) + '</b>' +
                '<div class="pp-soft">' + h(E.formatTimeAr(nextSlot.time)) + ' — ' + h((nextType && nextType.name) || 'زيارة') + '</div>' +
              '</div><span class="badge ' + nextSt.cls + '">' + h(nextSt.label) + '</span></div></div>'
            : '<div class="pp-card pp-empty">مفيش موعد جاي.</div>') +
          (upcoming.length > 1 ? '<div class="pp-card pp-more">' +
            upcoming.slice(1).map(function (a) { return apptLine(a, true); }).join('') + '</div>' : '') +

          '<div class="pp-sect"><i></i>ملاحظات طبية</div>' +
          '<div class="pp-card">' +
            (p.medicalAlert ? '<div class="pp-note-line"><span class="pp-tag pp-tag-alert">تنبيه</span> ' + h(p.medicalAlert) + '</div>' : '') +
            (p.notes ? '<div class="pp-note-line">' + h(p.notes) + '</div>' : '') +
            (!p.medicalAlert && !p.notes ? '<div class="pp-soft">مفيش ملاحظات طبية مسجلة</div>' : '') +
          '</div>' +

          '<div class="pp-sect"><i></i>نشاط سريع<span class="pp-sect-link">' + planActive.length + ' بند علاج</span></div>' +
          '<div class="pp-card">' +
            '<div class="pp-between"><span class="pp-soft">بنود خطة العلاج</span>' +
              '<b>' + planDoneCount + ' / ' + planActive.length + ' مكتمل</b></div>' +
            '<div class="pp-progress"><i style="width:' + planPct + '%"></i></div>' +
            '<div class="pp-stat"><span>روشتات</span><b>' + rxRows.length + '</b></div>' +
            '<div class="pp-stat"><span>حالات معمل</span><b>' + labRows.length + '</b></div>' +
            '<div class="pp-stat"><span>مدفوعات</span><b>' + pays.length + '</b></div>' +
          '</div>' +

          (family.length ? '<div class="pp-family">على نفس الرقم: ' +
            family.map(function (f) {
              return '<button class="chip" data-action="patient.open" data-id="' + f.id + '">' + h(f.name) + '</button>';
            }).join('') + '</div>' : '') +
          '<h2 class="sec">الملف الزمني</h2>' +
          '<div id="pt-timeline" class="tl-wrap"><p class="hint">بيتحمّل…</p></div>' +
          (can('clinicalNotes')
            ? '<h2 class="sec">الصور والأشعة</h2><div id="pt-media" class="media-wrap"></div>'
            : '') +
          (can('deletePatient') ? '<p class="foot-note"><button class="link danger" data-action="patient.delete" data-id="' + p.id + '">حذف ملف المريض</button></p>' : '') +
        '</div>' +

        '<div class="pp-panel" data-panel="chart" hidden><div id="pp-host-chart"></div></div>' +
        '<div class="pp-panel" data-panel="plan" hidden><div id="pp-host-plan"></div></div>' +

        '<div class="pp-panel" data-panel="money" hidden>' +
          '<div class="pp-card"><div id="pt-money"></div></div>' +
          (canMoney ? '<button class="pp-qbtn pp-qbtn-gold pp-block" data-action="money.collect" data-patient="' + p.id + '">+ تسجيل دفعة</button>' : '') +
          (canMoney ? '<button class="pp-qbtn pp-qbtn-line pp-block" data-action="cash.stmt" data-patient="' + p.id + '">كشف حساب المريض</button>' : '') +
        '</div>' +

        '<div class="pp-panel" data-panel="rx" hidden>' +
          '<div class="pp-card"><div id="pt-rx"><p class="hint">بيتحمّل…</p></div></div>' +
          (can('clinicalNotes') ? '<button class="pp-qbtn pp-qbtn-line pp-block" data-action="rx.fromVisit" data-patient="' + p.id + '">+ روشتة جديدة</button>' : '') +
        '</div>';

      ppAdoptSoon();
      /* الملف الزمني بيتجمع في feat-clinical.js — الزيارات والملاحظات والصور
         والرسايل والتقييمات والمتابعات في ترتيب واحد */
      if (global.paintClinical) global.paintClinical(id);
      if (global.paintPatientRx) global.paintPatientRx(id);
      if (global.paintBalance) global.paintBalance(id);
    }).catch(function (e) {
      /* أي فشل في التحميل لازم يبان — مش صفحة واقفة على «لحظة…» */
      var msg = (e && e.message) || '';
      box.innerHTML = '<div class="empty"><b>' + (/401|403|no_session/.test(msg) ? 'الجلسة خلصت — سجّل دخول تاني.' : 'مش عارف أحمّل ملف المريض دلوقتي.') + '</b><br>' +
        '<small>اتأكد من النت وجرّب تاني.</small><br>' +
        '<button class="btn btn-ghost" data-action="patient.retry" data-id="' + h(id) + '">جرّب تاني</button></div>';
    });
  };

  /* تابات ملف المريض */
  App.actions['patient.tab'] = function (el) {
    var tab = el.getAttribute('data-tab') || 'overview';
    var box = document.getElementById('patient-page');
    if (!box) return;
    var tabs = box.querySelectorAll('.pp-tab');
    for (var i = 0; i < tabs.length; i++) tabs[i].classList.toggle('on', tabs[i] === el);
    var panels = box.querySelectorAll('.pp-panel');
    for (var j = 0; j < panels.length; j++) {
      if (panels[j].getAttribute('data-panel') === tab) panels[j].removeAttribute('hidden');
      else panels[j].setAttribute('hidden', '');
    }
    ppAdopt();
    if (global.scrollTo) global.scrollTo(0, 0);
  };

  App.actions['patient.retry'] = function (el) {
    var id = el.getAttribute('data-id');
    var box = document.getElementById('patient-page');
    if (box) box.innerHTML = '<div class="empty">بنجهّز ملف المريض…</div>';
    if (global.paintPatient) global.paintPatient(id);
  };

  function kindLabel(kind) {
    var k = E.MESSAGE_KINDS.filter(function (x) { return x.id === kind; })[0];
    return k ? k.label : kind;
  }

  function apptLine(a, upcoming) {
    var st = E.statusMeta(a.status);
    var d = docById(a.doctorId) || {};
    var vt = E.visitTypeById(App.state.settings.visitTypes, a.typeId);
    return '<button class="row-link" data-action="appt.open" data-id="' + a.id + '">' +
      '<span class="row-main"><b>' + h(E.relativeDayLabel(a.date)) + ' · ' + h(E.formatTimeAr(a.time)) + '</b>' +
        '<small>' + h(vt.name) + ' · ' + h(d.name || '') + ' · ' + a.price + ' ج</small></span>' +
      '<span class="badge ' + st.cls + '">' + h(st.label) + '</span></button>';
  }

  App.actions['back'] = function () { history.back(); };
  App.actions['patient.open'] = function (el) { App.go('/patient/' + el.getAttribute('data-id')); };
  App.actions['book.patient'] = function (el) { App.go('/book/' + el.getAttribute('data-id')); };

  App.actions['patient.new'] = function () {
    App.openSheet('مريض جديد',
      '<label class="field"><span>الاسم</span><input id="np-name" type="text" placeholder="الاسم بالكامل"></label>' +
      '<label class="field"><span>التليفون</span><input id="np-phone" type="tel" dir="ltr" placeholder="01xxxxxxxxx"></label>' +
      '<label class="field"><span>تنبيه طبي</span><input id="np-alert" type="text" placeholder="اختياري"></label>' +
      '<label class="field"><span>ملاحظات</span><input id="np-notes" type="text" placeholder="اختياري"></label>',
      { footer: '<button class="btn btn-primary btn-block" data-action="patient.create">حفظ</button>' });
  };

  App.actions['patient.create'] = function () {
    var name = (document.getElementById('np-name') || {}).value || '';
    var phone = (document.getElementById('np-phone') || {}).value || '';
    var norm = E.normalizePhone(phone);
    if (!name.trim()) { App.toast('اكتب الاسم', 'bad'); return; }
    if (!norm.ok) { App.toast(String(phone).trim() ? 'رقم التليفون مش مظبوط' : 'اكتب رقم التليفون', 'bad'); return; }
    App.store.savePatient({
      name: name.trim(), phone: norm.display, phoneKey: norm.e164,
      medicalAlert: (document.getElementById('np-alert') || {}).value || '',
      notes: (document.getElementById('np-notes') || {}).value || ''
    }).then(function (p) {
      return loadAndGo('/patient/' + p.id);
    }).catch(function (e) {
      var network = (!global.navigator || !navigator.onLine || !e || !e.status);
      App.toast(network ? 'مفيش نت — المريض ماتسجلش. جرّب لما النت يرجع' : 'مش عارف أسجّل المريض — جرّب تاني', 'bad');
    });
  };

  App.actions['patient.edit'] = function (el) {
    var p = patById(el.getAttribute('data-id'));
    if (!p) return;
    App.openSheet('تعديل بيانات المريض',
      '<label class="field"><span>الاسم</span><input id="ep-name" type="text" value="' + h(p.name) + '"></label>' +
      '<label class="field"><span>التليفون</span><input id="ep-phone" type="tel" dir="ltr" value="' + h(p.phone) + '"></label>' +
      '<label class="field"><span>تنبيه طبي</span><input id="ep-alert" type="text" value="' + h(p.medicalAlert || '') + '"></label>' +
      '<label class="field"><span>ملاحظات</span><textarea id="ep-notes" rows="3">' + h(p.notes || '') + '</textarea></label>',
      { footer: '<button class="btn btn-primary btn-block" data-action="patient.save" data-id="' + p.id + '">حفظ</button>' });
  };

  App.actions['patient.save'] = function (el) {
    var id = el.getAttribute('data-id');
    var p = patById(id);
    if (!p) return;
    var epPhone = (document.getElementById('ep-phone') || {}).value || '';
    var norm = E.normalizePhone(epPhone);
    if (!norm.ok) { App.toast(String(epPhone).trim() ? 'رقم التليفون مش مظبوط' : 'اكتب رقم التليفون', 'bad'); return; }
    p.name = (document.getElementById('ep-name') || {}).value || p.name;
    p.phone = norm.display;
    p.phoneKey = norm.e164;
    p.medicalAlert = (document.getElementById('ep-alert') || {}).value || '';
    p.notes = (document.getElementById('ep-notes') || {}).value || '';
    App.store.savePatient(p).then(function () {
      App.closeSheet();
      return loadAndGo('/patient/' + id, 'اتحفظ');
    }).catch(function (e) {
      /* التعديل ميتضيعش: الورقة تفضل مفتوحة والرسالة تقول إيه اللي حصل */
      var network = (!global.navigator || !navigator.onLine || !e || !e.status);
      App.toast(network ? 'مفيش نت — التعديل ماتحفظش. الورقة مفتوحة، جرّب تاني لما النت يرجع' : 'مش عارف أحفظ تعديل المريض — جرّب تاني', 'bad');
    });
  };

  /* ------------------------------ الحالات ------------------------------ */
  /* الحالة: لو النت قطع بنسجلها على الجهاز وبتتزامن لوحدها — مش فشل صامت */
  function findApptAnywhere(id) {
    var pools = [App._todayAppts, (App.state && App.state.appointments), (App.state && App.state.dayAppts)];
    for (var i = 0; i < pools.length; i++) {
      var arr = pools[i];
      if (!arr || !arr.length) continue;
      for (var j = 0; j < arr.length; j++) { if (arr[j] && arr[j].id === id) return arr[j]; }
    }
    try { if (global.OF && OF.findCachedAppt) return OF.findCachedAppt(id); } catch (e) {}
    return null;
  }
  function offlineStatus(id, status, reason) {
    if (!global.OF || !OF.queueApptStatus) return false;
    /* الموعد ممكن يكون في جدول اليوم أو في الكاش — لو مش لاقيينه بنسجل الحالة بالـ id بس */
    var a = findApptAnywhere(id) || { id: id };
    var it = OF.queueApptStatus(a, status, reason);
    if (!it) return false;
    a.status = status;
    App.toast('النت مقطوع — الحالة اتسجلت على الجهاز وهتتزامن لوحدها');
    App.render();
    if (App.afterRender) App.afterRender();
    return true;
  }
  function statusFailed(id, status, reason, e) {
    var network = (!global.navigator || !navigator.onLine || !e || !e.status);
    if (network && offlineStatus(id, status, reason)) return;
    App.toast(friendlyErr(e, 'مش عارف أغيّر الحالة'), 'bad');
  }
  App.actions['status.set'] = function (el) {
    var id = el.getAttribute('data-id');
    var status = el.getAttribute('data-status');
    App.store.setAppointmentStatus(id, status, '').then(function () {
      App.toast('اتغيّر لـ ' + E.statusMeta(status).label);
      App.render();
    }).catch(function (e) { statusFailed(id, status, '', e); });
  };

  App.actions['noshow.open'] = function (el) {
    var id = el.getAttribute('data-id');
    App.openSheet('سبب عدم الحضور',
      '<div class="chips col">' + E.NO_SHOW_REASONS.map(function (r, i) {
        return '<button class="chip" data-action="noshow.pick" data-id="' + id + '" data-reason="' + h(r) + '">' + h(r) + '</button>';
      }).join('') + '</div>' +
      '<label class="field"><span>أو اكتب سبب تاني</span><input id="ns-custom" type="text" placeholder="اختياري"></label>',
      { footer: '<button class="btn btn-primary btn-block" data-action="noshow.pick" data-id="' + id + '" data-reason="">حفظ بالسبب المكتوب</button>' });
  };

  App.actions['noshow.pick'] = function (el) {
    var id = el.getAttribute('data-id');
    var reason = el.getAttribute('data-reason') || (document.getElementById('ns-custom') || {}).value || 'مش محدد';
    App.store.setAppointmentStatus(id, 'no_show', reason).then(function () {
      App.closeSheet();
      App.toast('اتسجل إنه مجاش: ' + reason);
      App.render();
    }).catch(function (e) {
      statusFailed(id, 'no_show', reason, e);   /* رسالة واحدة بس — والنجاح مش بيظهر لو فشل */
    });
  };

  /* ------------------------------ تفاصيل الموعد ------------------------------ */
  App.actions['appt.open'] = function (el) {
    var id = el.getAttribute('data-id');
    App.store.getAppointment(id).then(function (a) {
      if (!a) return;
      var p = patById(a.patientId) || {};
      var d = docById(a.doctorId) || {};
      var vt = E.visitTypeById(App.state.settings.visitTypes, a.typeId);
      var st = E.statusMeta(a.status);
      var can = function (x) { return E.roleCan(App.state.role, x); };
      var log = (a.statusLog || []).map(function (l) {
        return '<div class="log-row"><span>' + h(E.statusMeta(l.status).label) + '</span>' +
          '<small>' + h(new Date(l.at).toLocaleString('ar-EG')) + (l.reason ? ' — ' + h(l.reason) : '') + '</small></div>';
      }).join('');
      App.openSheet('تفاصيل الموعد',
        '<div class="detail">' +
          '<div class="detail-row"><span>المريض</span><b>' + h(p.name || '—') + seqBadge(p) + '</b></div>' +
          '<div class="detail-row"><span>التليفون</span><b dir="ltr">' + (p.phone ? ('<a class="tel" href="tel:' + h(E.phoneKey(p.phone)) + '">' + h(p.phone) + '</a>') : '—') + '</b></div>' +
          '<div class="detail-row"><span>الدكتور</span><b>' + h(d.name || '—') + '</b></div>' +
          '<div class="detail-row"><span>الميعاد</span><b>' + h(E.formatDateAr(a.date, { withYear: true })) + ' · ' + h(E.formatTimeAr(a.time)) + '</b></div>' +
          '<div class="detail-row"><span>الزيارة</span><b>' + h(vt.name) + ' · ' + a.durationMin + 'د · ' + a.price + ' ج</b></div>' +
          '<div class="detail-row"><span>الحالة</span><b class="badge ' + st.cls + '">' + h(st.label) + '</b></div>' +
          (a.note ? '<div class="detail-row"><span>ملاحظة</span><b>' + h(a.note) + '</b></div>' : '') +
        '</div>' +
        (can('clinicalNotes') ? '<div id="visit-note-block" class="visit-clinical"><p class="hint">بنجهّز الملاحظة…</p></div>' : '') +
        '<h3 class="sec">تغيير الحالة</h3>' +
        '<div class="chips">' + E.STATUSES.map(function (x) {
          if (x.id === 'no_show') {
            return '<button class="chip" data-action="noshow.open" data-id="' + a.id + '">مجاش</button>';
          }
          return '<button class="chip ' + (a.status === x.id ? 'chip-active' : '') + '" data-action="appt.status" data-id="' + a.id + '" data-status="' + x.id + '">' + h(x.label) + '</button>';
        }).join('') + '</div>' +
        '<h3 class="sec">سجل الحالة</h3><div class="log">' + log + '</div>' +
        ((App.state.role === 'manager' || App.state.role === 'reception') ? '<div id="visit-money" class="visit-money"></div>' : ''),
        { footer:
          '<button class="btn btn-wa btn-block" data-action="msg.open" data-id="' + a.id + '">رسالة واتساب</button>' +
          (App.state.role === 'manager' ? '<button class="btn btn-danger btn-block" data-action="appt.delete" data-id="' + a.id + '">حذف الموعد</button>' : '')
        });
      if (can('clinicalNotes') && global.paintVisitClinical) global.paintVisitClinical(a);
      if (global.paintInvoice) global.paintInvoice(a);
    });
  };

  App.actions['appt.status'] = function (el) {
    var id = el.getAttribute('data-id'), status = el.getAttribute('data-status');
    if (el) el.disabled = true;
    App.store.setAppointmentStatus(id, status, '').then(function () {
      App.closeSheet();
      App.toast('اتحدّث');
      App.render();
    }).catch(function (e) {
      if (el) el.disabled = false;
      statusFailed(id, status, '', e);   /* نفس مسار الطابور — مفيش فشل صامت */
    });
  };

  App.actions['appt.delete'] = function (el) {
    var id = el.getAttribute('data-id');
    if (App.state.role !== 'manager') return App.toast('حذف الموعد للمدير بس — الاستقبال يقدر يلغي مش يحذف', 'bad');
    App.openSheet('حذف الموعد',
      '<p class="hint">الحذف نهائي ومش بيرجع. لو على الموعد فاتورة أو دفعة مش هينفع يتحذف — ساعتها الغيه.</p>' +
      '<p class="hint">الرسايل المستنية على الموعد هتتلغي.</p>',
      { footer: '<button class="btn btn-danger btn-block" data-action="appt.deleteDo" data-id="' + id + '">أيوه، احذف الموعد</button>' });
  };

  App.actions['appt.deleteDo'] = function (el) {
    var id = el.getAttribute('data-id');
    if (App.state.role !== 'manager') return App.toast('حذف الموعد للمدير بس', 'bad');
    if (el) el.disabled = true;
    App.store.deleteAppointment(id).then(function () {
      App.closeSheet();
      App.toast('الموعد اتحذف');
      return loadAll();
    }).then(function () {
      App.render();
      if (App.afterRender) App.afterRender();
    }).catch(function (e) { if (el) el.disabled = false; App.toast(friendlyErr(e, 'مش عارف أحذف'), 'bad'); });
  };

  /* تأكيد الحذف جوه التطبيق بالعربي — مش نافذة المتصفح */
  var ASK = {};
  App.askDelete = function (title, text, yesLabel, fn) {
    var id = 'ask' + Math.random().toString(36).slice(2, 7);
    ASK[id] = fn;
    App.openSheet(title, '<p class="hint">' + h(text) + '</p>',
      { footer: '<button class="btn btn-danger btn-block" data-action="ask.yes" data-ask="' + id + '">' + h(yesLabel) + '</button>' });
  };
  App.actions['ask.yes'] = function (el) {
    var k = el.getAttribute('data-ask'), fn = ASK[k];
    delete ASK[k];
    App.closeSheet();
    if (typeof fn === 'function') fn();
  };

  /* ملفات الصور: بتتمسح بعد نجاح حذف المريض، وأي ملف بيفشل بيتسجل ويتجرّب تاني بعدين */
  var ORPHAN_KEY = 'eyada_orphan_media';
  function readOrphans() { try { return JSON.parse(global.localStorage.getItem(ORPHAN_KEY) || '[]') || []; } catch (e) { return []; } }
  function writeOrphans(list) { try { global.localStorage.setItem(ORPHAN_KEY, JSON.stringify((list || []).slice(-200))); } catch (e) {} }
  function wipeMediaFiles(files) {
    if (!files || !files.length) return Promise.resolve();
    var failed = [];
    return Promise.all(files.map(function (m) {
      var jobs = [SUPA.deleteObject('clinic-media', m.path).catch(function () { failed.push(m.path); })];
      if (m.thumbPath) jobs.push(SUPA.deleteObject('clinic-media', m.thumbPath).catch(function () { failed.push(m.thumbPath); }));
      return Promise.all(jobs);
    })).then(function () { if (failed.length) writeOrphans(readOrphans().concat(failed)); });
  }
  function flushOrphans() {
    var list = readOrphans();
    if (!list.length || !global.SUPA || !SUPA.deleteObject) return;
    var still = [];
    list.forEach(function (path) {
      SUPA.deleteObject('clinic-media', path).catch(function () { still.push(path); });
    });
    writeOrphans(still);
  }
  try { if (global.addEventListener) global.addEventListener('online', flushOrphans); } catch (e) {}

  App.actions['patient.delete'] = function (el) {
    var id = el.getAttribute('data-id');
    if (!E.roleCan(App.state.role, 'deletePatient')) { App.toast('حذف المريض للمدير بس', 'bad'); return; }
    App.store.getPatient(id).then(function (p) {
      if (!p) return;
      return App.store.listAppointments({ patientId: id }).then(function (appts) {
        var n = appts.length;
        if (!el.getAttribute('data-ok')) {
          App.askDelete('حذف المريض', 'حذف ' + p.name + '؟ هيتحذف معاه ' + n + ' موعد وكل الرسايل المسجلة عليه. لو عليه فلوس (فاتورة أو دفعة) مش هيتحذف. مش ممكن نرجّعهم.',
            'أيوه، احذف المريض', function () { el.setAttribute('data-ok', '1'); App.actions['patient.delete'](el); });
          return;
        }
        /* على السيرفر الحذف بيتم في دالة بتتأكد إن اللي بيحذف مدير.
           الترتيب الصح: نقرأ قايمة الصور الأول (بعد الحذف الصفوف بتتشال)، نحذف المريض
           على السيرفر، وبعد ما ينجح بس نمسح الملفات — عشان لو الحذف اترفض الصور تفضل. */
        if (App.store.mode === 'supa' && window.SUPA) {
          var mediaP = (App.store.listMedia && E.roleCan(App.state.role, 'clinicalNotes'))
            ? App.store.listMedia({ patientId: id }).then(function (files) { return files || []; }).catch(function () { return []; })
            : Promise.resolve([]);
          return mediaP.then(function (files) {
            return SUPA.rest('rpc/delete_patient', { method: 'POST', body: { p_id: id } })
              .then(function () { return wipeMediaFiles(files); });
          }).then(function () {
            App.toast('المريض اتحذف');
            return loadAll();
          }).then(function () {
            App.go('/patients');
            App.render();
          }).catch(function (e) {
            var msg = (e && e.message) || '';
            if (/not allowed|permission|42501/i.test(msg)) msg = 'الحذف للمدير بس';
            App.toast(msg || 'مش عارف أحذف', 'bad');
          });
        }
        var jobs = appts.map(function (a) { return App.store.deleteAppointment(a.id); });
        return App.store.listMessages({ patientId: id }).then(function (msgs) {
          (msgs || []).forEach(function (m) {
            if (App.store.deleteMessage) jobs.push(App.store.deleteMessage(m.id));
          });
          return Promise.all(jobs);
        }).then(function () {
          return App.store.deletePatient(id);
        }).then(function () {
          App.toast('المريض اتحذف');
          return loadAll();
        }).then(function () {
          App.go('/patients');
          App.render();
          if (App.afterRender) App.afterRender();
        });
      });
    }).catch(function (e) { App.toast(friendlyErr(e, 'مش عارف أحذف المريض'), 'bad'); });
  };

  /* ------------------------------ الرسايل ------------------------------ */
  App.actions['msg.open'] = function (el) {
    openMsgSheet({ appointmentId: el.getAttribute('data-id') });
  };
  App.actions['msg.patient'] = function (el) {
    openMsgSheet({ patientId: el.getAttribute('data-id') });
  };

  function openMsgSheet(ctx) {
    var s = App.state;
    var apptPromise = ctx.appointmentId ? App.store.getAppointment(ctx.appointmentId) : Promise.resolve(null);
    apptPromise.then(function (appt) {
      var patientId = appt ? appt.patientId : ctx.patientId;
      return App.store.getPatient(patientId).then(function (p) {
        var doc = appt ? docById(appt.doctorId) : null;
        var vt = appt ? E.visitTypeById(s.settings.visitTypes, appt.typeId) : null;
        var base = {
          settings: s.settings, patientName: p.name, doctorName: doc ? doc.name : '',
          date: appt ? appt.date : s.date, time: appt ? appt.time : '',
          visitType: vt ? vt.name : ''
        };
        var defaultKind = appt ? (appt.date === E.todayKey() ? 'reminder' : 'confirm') : 'followup';
        App.pending.msg = { patientId: p.id, appointmentId: appt ? appt.id : '', phone: p.phone, base: base, kind: defaultKind };

        App.openSheet('رسالة لـ ' + p.name,
          '<div class="chips" id="msg-kinds">' + E.MESSAGE_KINDS.map(function (k) {
            return '<button class="chip ' + (k.id === defaultKind ? 'chip-active' : '') + '" data-action="msg.kind" data-kind="' + k.id + '">' + h(k.label) + '</button>';
          }).join('') + '</div>' +
          '<label class="field"><span>نص الرسالة (تقدر تعدله)</span>' +
            '<textarea id="msg-text" rows="5"></textarea></label>' +
          '<p class="hint">الرسالة بتتفتح في واتساب على رقم المريض، وبنسجل إننا بعتناها في سجله.</p>',
          { footer:
            '<a class="btn btn-wa btn-block" target="_blank" rel="noopener" href="#" ' +
              'id="msg-wa-link" data-action="msg.sent">افتح واتساب وابعت</a>' +
            '<button class="btn btn-ghost btn-block" data-action="msg.copy">انسخ النص</button>'
          });
        fillMsgText(defaultKind);
      });
    });
  }

  /* النص من صف محفوظ على السيرفر — لو مفيش قالب بنرفض، مش بنألّف رسالة */
  function fillMsgText(kind) {
    var m = App.pending.msg;
    if (!m) return Promise.resolve(null);
    var ta = document.getElementById('msg-text');
    var link = document.getElementById('msg-wa-link');
    if (ta) ta.value = '';
    if (link) link.setAttribute('href', '#');
    return E.patientMsg(m.appointmentId, m.patientId, kind).then(function (body) {
      if (!body) {
        App.toast('مفيش نص محفوظ للرسالة دي — اكتبه في الإعدادات الأول', 'bad');
        return null;
      }
      if (m.kind !== kind) return body;
      if (ta) ta.value = body;
      if (link) link.setAttribute('href', E.waLink(m.phone, body));
      return body;
    });
  }

  App.actions['msg.kind'] = function (el) {
    var kind = el.getAttribute('data-kind');
    var m = App.pending.msg;
    if (!m) return;
    m.kind = kind;
    App.$$('#msg-kinds .chip').forEach(function (c) { c.classList.toggle('chip-active', c === el); });
    fillMsgText(kind);
  };

  App.actions['msg.copy'] = function () {
    var text = (document.getElementById('msg-text') || {}).value || '';
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { App.toast('اتنسخ'); });
    else App.toast('انسخ النص يدوي');
  };

  /* بنسجل «اتفتحت» عند الضغط، و«اتبعتت» بس لما الاستقبال يأكد — عشان السجل مايكدبش */
  App.logOpened = function (msg) {
    return App.store.addMessage(Object.assign({}, msg, {
      channel: 'whatsapp', by: App.state.role, state: 'opened', openedAt: E.nowISO()
    }));
  };

  App.askSent = function (row) {
    var foot = document.querySelector('#sheet .sheet-foot');
    if (!foot || !row) return;
    foot.innerHTML =
      '<div class="sent-check">' +
        '<b>اتفتحت في واتساب — اتبعتت فعلاً؟</b>' +
        '<small>بنكتب «اتبعتت» بس لما تأكد، ولو لأ بتفضل «اتفتحت».</small>' +
        '<button class="btn btn-primary btn-block" data-action="msg.confirm-sent" data-id="' + row.id + '">أيوه، اتبعتت</button>' +
        '<button class="btn btn-ghost btn-block" data-action="msg.confirm-cancel">لأ، لسه</button>' +
      '</div>';
  };

  App.actions['msg.confirm-sent'] = function (el) {
    var id = el.getAttribute('data-id');
    App.store.listMessages().then(function (rows) {
      var m = (rows || []).filter(function (x) { return x.id === id; })[0];
      if (!m) return;
      m.state = 'sent';
      m.sentAt = E.nowISO();
      return App.store.addMessage(m).then(function () {
        App.closeSheet();
        App.toast('اتسجلت إنها اتبعتت');
        setTimeout(function () { App.render(); if (App.afterRender) App.afterRender(); }, 200);
      });
    });
  };

  App.actions['msg.confirm-cancel'] = function () {
    App.closeSheet();
    App.toast('اتسجلت «اتفتحت» بس');
    setTimeout(function () { App.render(); if (App.afterRender) App.afterRender(); }, 200);
  };

  App.actions['msg.sent'] = function (el) {
    var m = App.pending.msg;
    var text = (document.getElementById('msg-text') || {}).value || '';
    var patientId = el.getAttribute('data-patient') || (m ? m.patientId : '');
    var apptId = el.getAttribute('data-appt') || (m ? m.appointmentId : '');
    var kind = el.getAttribute('data-kind') || (m ? m.kind : 'confirm');
    if (el.getAttribute('data-text')) text = el.getAttribute('data-text');
    if (!patientId) return;
    App.logOpened({ patientId: patientId, appointmentId: apptId || '', kind: kind, text: text })
      .then(function (row) {
        App.pending.lastMsgId = row && row.id;
        App.askSent(row);
      }).catch(function () { App.toast('مش عارف أسجل الرسالة', 'bad'); });
  };

  /* ------------------------------ الإعدادات ------------------------------ */
  App.views.settings = function (s) {
    var roles = ['reception', 'doctor'];
    if (s.settingsError || !s.settingsOk) {
      return '<div class="page-head"><div class="page-title"><h1>الإعدادات</h1></div></div>' +
        '<section class="card"><div class="alert-box">مش قادر أقرأ إعدادات العيادة — مش هعرض ولا أحفظ أي بيانات لحد ما القراءة تنجح. حدّث الصفحة، ولو المشكلة فضلت قول للمدير.</div></section>';
    }
    return '' +
      '<div class="page-head"><div class="page-title"><h1>الإعدادات</h1>' +
        '<p class="sub">' + ((global.SUPA && SUPA.enabled) ? 'البيانات على السيرفر' : 'نسخة أولى — البيانات على الجهاز بس') + '</p></div></div>' +
      '<section class="card">' +
        '<h2 class="sec">الدور على الجهاز ده</h2>' +
        '<div class="segmented">' + roles.map(function (r) {
          return '<button class="seg ' + (s.role === r ? 'seg-active' : '') + '" data-action="role.set" data-role="' + r + '">' +
            h(E.ROLES[r].label) + '</button>';
        }).join('') + '</div>' +
        '<p class="hint">الاستقبال بيحجز ويبعت رسايل. الدكتور بيشوف اليوم ويغيّر حالة الموعد بس.</p>' +
      '</section>' +
      '<section class="card">' +
        '<h2 class="sec">بيانات العيادة</h2>' +
        '<label class="field"><span>اسم العيادة (اللي بيظهر في الرسالة)</span>' +
          '<input id="set-clinic" type="text" value="' + h(s.settings.clinicName || '') + '" placeholder="اسم العيادة"></label>' +
        '<label class="field"><span>رقم واتساب العيادة</span>' +
          '<input id="set-phone" type="tel" dir="ltr" value="' + h(s.settings.clinicPhone || '') + '" placeholder="01xxxxxxxxx"></label>' +
        '<div class="field-row">' +
          '<label class="field"><span>بداية العمل</span><input id="set-start" type="time" value="' + h(s.settings.workStart || '16:00') + '"></label>' +
          '<label class="field"><span>نهاية العمل</span><input id="set-end" type="time" value="' + h(s.settings.workEnd || '22:00') + '"></label>' +
        '</div>' +
        '<label class="field"><span>مدة الفاصل بين المواعيد (دقيقة)</span>' +
          '<input id="set-step" type="number" min="5" step="5" value="' + (s.settings.slotStep || 30) + '"></label>' +
        (isManager()
          ? '<button class="btn btn-primary btn-block" data-action="settings.save">حفظ الإعدادات</button>'
          : '<p class="hint">الحقول دي للمدير بس — ظاهرة للمراجعة ومش بتتعدل من حساب الاستقبال.</p>') +
      '</section>' +
      '<section class="card">' +
        '<h2 class="sec">الدكاترة</h2>' +
        '<div id="doctor-list"></div>' +
        (isManager() ? ('<div class="field-row">' +
          '<input id="doc-name" type="text" placeholder="اسم الدكتور">' +
          '<button class="btn btn-ghost" data-action="doctor.add">إضافة</button>' +
        '</div>') : '<p class="hint">إضافة وتعديل الدكاترة للمدير بس.</p>') +
      '</section>' +
      '<section class="card">' +
        '<h2 class="sec">أنواع الزيارات (المدة والسعر)</h2>' +
        '<div id="type-list"></div>' +
        (isManager() ? ('<div class="field-row three">' +
          '<input id="type-name" type="text" placeholder="نوع الزيارة">' +
          '<input id="type-min" type="number" placeholder="دقيقة">' +
          '<input id="type-price" type="number" placeholder="جنيه">' +
        '</div>' +
        '<button class="btn btn-ghost btn-block" data-action="type.add">إضافة نوع</button>')
          : '<p class="hint">الأسعار وأنواع الزيارات للمدير بس.</p>') +
      '</section>' +
      '<section class="card">' +
        '<h2 class="sec">نسخة احتياطية</h2>' +
        '<p class="hint">البيانات محفوظة على الجهاز ده بس. خد نسخة قبل ما تغيّر الموبايل.</p>' +
        '<button class="btn btn-ghost btn-block" data-action="backup.export">تنزيل نسخة (JSON)</button>' +
        '<label class="btn btn-ghost btn-block file-btn">استرجاع نسخة' +
          '<input id="backup-file" type="file" accept="application/json"></label>' +
      '</section>' +
      '<section class="card">' +
        '<h2 class="sec">حسابك</h2>' +
        '<p class="hint">' + (global.SUPA && SUPA.enabled
          ? 'مسجّل دخول بحساب: ' + h(SUPA.email() || '—')
          : 'التطبيق شغال على تخزين المتصفح — تغيير كلمة السر بيشتغل لما يتفعّل السيرفر.') + '</p>' +
        ((global.SUPA && SUPA.enabled)
          ? '<button class="btn btn-ghost btn-block" data-action="pass.open">تغيير كلمة السر</button>'
          : '') +
      '</section>' +
      '<p class="foot-note">' + ((global.SUPA && SUPA.enabled)
        ? 'البيانات محفوظة على السيرفر · متزامنة بين الأجهزة'
        : 'نسخة أولى للتجربة · البيانات تجريبية · مفيش سيرفر لسه') + '</p>';
  };

  global.paintSettings = function () {
    var s = App.state;
    /* الدكاترة وأنواع الزيارات بقوا بيترسموا في feat-settings.js (فيهم زر الحذف والتعديل)
       — مش بنعيد رسمهم هنا عشان منمسحش الصفوف الجديدة */
  };

  App.actions['settings.save'] = function () {
    if (App.state.role !== 'manager') { App.toast('التعديل ده للمدير بس', 'bad'); return; }
    if (!App.state.settingsOk) { App.toast('مش قادر أقرأ إعدادات العيادة — مش هحفظ', 'bad'); return; }
    var name = ((document.getElementById('set-clinic') || {}).value || '').trim();
    if (!name) { App.toast('اكتب اسم العيادة الأول', 'bad'); return; }
    var phone = (document.getElementById('set-phone') || {}).value || '';
    var norm = E.normalizePhone(phone);
    App.store.saveSettings({
      clinicName: name,
      clinicPhone: norm.ok ? norm.display : phone,
      workStart: (document.getElementById('set-start') || {}).value || '16:00',
      workEnd: (document.getElementById('set-end') || {}).value || '22:00',
      slotStep: Number((document.getElementById('set-step') || {}).value) || 30
    }).then(function () { return loadAndGo('/settings', 'اتحفظ'); });
  };

  App.actions['doctor.add'] = function () {
    if (App.state.role !== 'manager') { App.toast('التعديل ده للمدير بس', 'bad'); return; }
    var name = (document.getElementById('doc-name') || {}).value || '';
    if (!name.trim()) { App.toast('اكتب اسم الدكتور', 'bad'); return; }
    App.store.saveDoctor({ name: name.trim(), title: '', active: true, color: '#0e7490' })
      .then(function () { return loadAndGo('/settings', 'اتضاف'); });
  };

  App.actions['doctor.save'] = function (el) {
    if (App.state.role !== 'manager') { App.toast('التعديل ده للمدير بس', 'bad'); return; }
    var id = el.getAttribute('data-id');
    var d = docById(id);
    if (!d) return;
    d.name = document.querySelector('[data-doctor-name="' + id + '"]').value || d.name;
    d.title = document.querySelector('[data-doctor-title="' + id + '"]').value || '';
    App.store.saveDoctor(d).then(function () { return loadAndGo('/settings', 'اتحفظ'); });
  };

  App.actions['type.save'] = function (el) {
    if (App.state.role !== 'manager') { App.toast('التعديل ده للمدير بس', 'bad'); return; }
    var id = el.getAttribute('data-id');
    var types = (App.state.settings.visitTypes || E.DEFAULT_VISIT_TYPES).slice();
    var t = types.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    t.name = document.querySelector('[data-type-name="' + id + '"]').value || t.name;
    t.minutes = Number(document.querySelector('[data-type-min="' + id + '"]').value) || t.minutes;
    t.price = Number(document.querySelector('[data-type-price="' + id + '"]').value) || t.price;
    App.store.saveSettings({ visitTypes: types }).then(function () { return loadAndGo('/settings', 'اتحفظ'); });
  };

  App.actions['type.add'] = function () {
    if (App.state.role !== 'manager') { App.toast('التعديل ده للمدير بس', 'bad'); return; }
    var name = (document.getElementById('type-name') || {}).value || '';
    if (!name.trim()) { App.toast('اكتب اسم النوع', 'bad'); return; }
    var types = (App.state.settings.visitTypes || E.DEFAULT_VISIT_TYPES).slice();
    types.push({
      id: 'vt_' + Date.now().toString(36),
      name: name.trim(),
      minutes: Number((document.getElementById('type-min') || {}).value) || 30,
      price: Number((document.getElementById('type-price') || {}).value) || 0
    });
    App.store.saveSettings({ visitTypes: types }).then(function () { return loadAndGo('/settings', 'اتضاف'); });
  };

  App.actions['backup.export'] = function () {
    if (!(App.state.role === 'manager' || (global.SUPA && SUPA.email && String(SUPA.email() || '').indexOf('manager') === 0))) {
      return App.toast('تنزيل نسخة البيانات للمدير بس', 'bad');
    }
    App.store.exportAll().then(function (data) {
      var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'eyada-backup-' + E.todayKey() + '.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
      App.toast('النسخة نزلت');
    }).catch(function (e) {
      App.toast('مش عارف أعمل النسخة دلوقتي — جرّب تاني', 'bad');
    });
  };

  /* الاسترجاع: مدير بس، وبعد ما يشوف الملف هيمسح إيه قبل ما ينفذ */
  App.actions['backup.import'] = function (el) {
    var file = el.files && el.files[0];
    if (!file) return;
    if (global.SUPA && SUPA.enabled && String(SUPA.email() || '').indexOf('manager') !== 0) {
      App.toast('استرجاع النسخة للمدير بس', 'bad');
      el.value = '';
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      var data = null;
      try { data = JSON.parse(reader.result); } catch (e) { data = null; }
      el.value = '';
      if (!data || data.app !== 'eyada-app') { App.toast('الملف مش نسخة من التطبيق', 'bad'); return; }
      Promise.all([App.store.listPatients(), App.store.listDoctors(), App.store.listAppointments({}), App.store.listMessages()])
        .then(function (r) {
          var now = { p: (r[0] || []).length, d: (r[1] || []).length, a: (r[2] || []).length, m: (r[3] || []).length };
          var line = function (label, inFile, current) {
            return '<div class="detail-row"><span>' + label + '</span><b>' + inFile + ' (عندك ' + current + ')</b></div>';
          };
          App.pending.restore = data;
          App.openSheet('استرجاع نسخة',
            '<p class="hint">الملف: ' + h(file.name) + '</p>' +
            '<div class="detail">' +
              line('مرضى', (data.patients || []).length, now.p) +
              line('دكاترة', (data.doctors || []).length, now.d) +
              line('مواعيد', (data.appointments || []).length, now.a) +
              line('رسايل', (data.messages || []).length, now.m) +
            '</div>' +
            '<p class="hint hint-bad">ده بيمسح كل بيانات العيادة الحالية ويحط محتوى الملف مكانها، مرة واحدة. ' +
            'لو حصل أي خطأ في النص، مفيش حاجة بتتغير.</p>',
            { footer: '<button class="btn btn-danger btn-block" data-action="backup.confirm">امسح واسترجع</button>' +
                      '<button class="btn btn-ghost btn-block" data-action="sheet.close">إلغاء</button>' });
        });
    };
    reader.readAsText(file);
  };

  App.actions['backup.confirm'] = function () {
    var data = App.pending.restore;
    if (!data) return;
    App.closeSheet();
    App.store.importAll(data).then(function (c) {
      App.pending.restore = null;
      var msg = 'اترجعت النسخة: ' + (c.patients || 0) + ' مريض · ' + (c.doctors || 0) +
        ' دكتور · ' + (c.appointments || 0) + ' موعد · ' + (c.messages || 0) + ' رسالة';
      return loadAndGo('/settings', msg);
    }).catch(function (e) {
      App.pending.restore = null;
      App.toast(friendlyErr(e, 'فشل الاسترجاع — مفيش حاجة اتغيرت'), 'bad');
    });
  };

  /* الخطوة الأولى: ورقة بتقول بالظبط هيتمسح إيه. الخطوة التانية: زرار المسح جوه الورقة. */
  App.actions['data.reset'] = function () {
    var s = App.state;
    Promise.all([App.store.listAppointments({}), App.store.listMessages ? App.store.listMessages() : []])
      .then(function (r) {
        var appts = r[0] || [], msgs = r[1] || [];
        var row = function (label, n) {
          return '<div class="detail-row"><span>' + label + '</span><b>' + n + '</b></div>';
        };
        App.openSheet('مسح بيانات التجربة',
          '<div class="detail">' +
            row('مرضى', s.patients.length) + row('دكاترة', s.doctors.length) +
            row('مواعيد', appts.length) + row('رسايل', msgs.length) +
          '</div>' +
          '<p class="hint hint-bad">مفيش رجوع بعد المسح، ومفيش نسخة بتتعمل لوحدها. ' +
          'لو في أي بيانات حقيقية نزّل نسخة احتياطية من فوق الأول.</p>',
          { footer: '<button class="btn btn-danger btn-block" data-action="data.reset-confirm">امسح كل حاجة نهائي</button>' +
                    '<button class="btn btn-ghost btn-block" data-action="sheet.close">إلغاء</button>' });
      });
  };

  App.actions['data.reset-confirm'] = function () {
    App.closeSheet();
    /* المسح نهائي مقفول على قاعدة فيها بيانات حقيقية */
    if (App.store.mode === 'supa' && window.SUPA) {
      App.toast('المسح اتقفل — البيانات حقيقية. أي حذف بيتم من لوحة Supabase.', 'bad');
      return;
    }
    /* على السيرفر المسح بيتم في دالة واحدة ذرّية بتتأكد إن اللي بيمسح مدير */
    if (App.store.mode === 'supa' && window.SUPA) {
      return SUPA.rest('rpc/replace_clinic', { method: 'POST', body: { p_data: {
        app: 'eyada-app', patients: [], doctors: [], appointments: [], messages: [], settings: {}
      } } }).then(function () { return loadAll(); }).then(function () {
        App.toast('كل حاجة اتمسحت');
        App.render();
      }).catch(function (e) {
        App.toast((e && /not allowed/.test(e.message)) ? 'المسح للمدير بس' : 'مش عارف أمسح', 'bad');
      });
    }
    var jobs = [];
    App.state.patients.forEach(function (p) { jobs.push(App.store.deletePatient(p.id)); });
    App.state.doctors.forEach(function (d) { jobs.push(App.store.deleteDoctor(d.id)); });
    return Promise.all([
      App.store.listAppointments({}),
      App.store.listMessages ? App.store.listMessages() : Promise.resolve([])
    ]).then(function (r) {
      (r[0] || []).forEach(function (a) { jobs.push(App.store.deleteAppointment(a.id)); });
      if (App.store.deleteMessage) (r[1] || []).forEach(function (m) { jobs.push(App.store.deleteMessage(m.id)); });
      return Promise.all(jobs);
    }).then(function () {
      return App.store.saveSettings({ seeded: false });
    }).then(function () {
      App.toast('اتمسح — أعد تحميل الصفحة');
      setTimeout(function () { location.reload(); }, 700);
    }).catch(function () { App.toast('مش عارف يمسح كل حاجة', 'bad'); });
  };

  /* ------------------------------ كلمة السر ------------------------------ */
  App.actions['pass.open'] = function () {
    if (!(global.SUPA && SUPA.enabled)) { App.toast('تغيير كلمة السر محتاج السيرفر', 'bad'); return; }
    App.openSheet('تغيير كلمة السر',
      '<p class="hint">بتغيّر كلمة سر الحساب اللي داخل بيه دلوقتي: ' + h(SUPA.email() || '') + '</p>' +
      '<label class="field"><span>كلمة السر الجديدة</span>' +
        '<input id="np1" type="password" autocomplete="new-password" placeholder="٨ حروف على الأقل"></label>' +
      '<label class="field"><span>تأكيد كلمة السر</span>' +
        '<input id="np2" type="password" autocomplete="new-password"></label>',
      { footer: '<button class="btn btn-primary btn-block" data-action="pass.save">حفظ كلمة السر</button>' +
                '<button class="btn btn-ghost btn-block" data-action="sheet.close">إلغاء</button>' });
  };

  App.actions['pass.save'] = function () {
    var a = (document.getElementById('np1') || {}).value || '';
    var b = (document.getElementById('np2') || {}).value || '';
    if (a.length < 8) { App.toast('كلمة السر قصيرة — ٨ حروف على الأقل', 'bad'); return; }
    if (a !== b) { App.toast('الكلمتين مش زي بعض', 'bad'); return; }
    SUPA.changePassword(a).then(function () {
      App.closeSheet();
      App.toast('كلمة السر اتغيرت');
    }).catch(function (e) {
      App.toast(friendlyErr(e, 'مش عارف أغير كلمة السر'), 'bad');
    });
  };

  /* ------------------------------ إضافة موظف ------------------------------ */
  App.actions['staff.open'] = function () {
    if (!(global.SUPA && SUPA.enabled)) { App.toast('إضافة الموظفين محتاجة السيرفر', 'bad'); return; }
    App.openSheet('إضافة موظف',
      '<label class="field"><span>اسم المستخدم (حروف إنجليزي)</span>' +
        '<input id="st-user" type="text" dir="ltr" autocapitalize="none" placeholder="sara"></label>' +
      '<label class="field"><span>الاسم الظاهر</span><input id="st-name" type="text" placeholder="سارة"></label>' +
      '<label class="field"><span>كلمة السر</span>' +
        '<input id="st-pass" type="password" autocomplete="new-password" placeholder="٨ حروف على الأقل"></label>' +
      '<label class="field"><span>الدور</span>' +
        '<select id="st-role">' +
          '<option value="reception">استقبال</option>' +
          '<option value="doctor">دكتور</option>' +
          '<option value="manager">مدير</option>' +
        '</select></label>' +
      '<p class="hint">الحساب بيتعمل على السيرفر فورًا، والموظف بيدخل بنفس اسم المستخدم ده من أي جهاز. ' +
        'الدكتور والمدير بس هما اللي بيشوفوا الملاحظات السريرية والصور.</p>',
      { footer: '<button class="btn btn-primary btn-block" data-action="staff.save">إنشاء الحساب</button>' +
                '<button class="btn btn-ghost btn-block" data-action="sheet.close">إلغاء</button>' });
  };

  App.actions['staff.save'] = function () {
    if (App.state.role !== 'manager') { App.toast('التعديل ده للمدير بس', 'bad'); return; }
    var u = ((document.getElementById('st-user') || {}).value || '').trim().toLowerCase();
    var n = ((document.getElementById('st-name') || {}).value || '').trim();
    var p = (document.getElementById('st-pass') || {}).value || '';
    if (!/^[a-z0-9._-]{3,20}$/.test(u)) { App.toast('اسم المستخدم حروف إنجليزي وأرقام، ٣ لـ ٢٠ حرف', 'bad'); return; }
    if (p.length < 8) { App.toast('كلمة السر قصيرة — ٨ حروف على الأقل', 'bad'); return; }
    var role = (document.getElementById('st-role') || {}).value || 'reception';
    SUPA.rest('rpc/create_staff', {
      method: 'POST',
      body: { p_email: u + '@' + SUPA.domain, p_password: p, p_name: n || u, p_role: role }
    }).then(function () {
      App.closeSheet();
      App.toast('الحساب اتعمل: ' + u);
    }).catch(function (e) {
      var m = e && e.message ? e.message : '';
      if (/not allowed/i.test(m)) m = 'الحساب ده مش من حقه يضيف موظفين';
      else if (/already exists/i.test(m)) m = 'فيه حساب بنفس اسم المستخدم';
      else if (/too short/i.test(m)) m = 'كلمة السر قصيرة';
      else if (!/[\u0600-\u06FF]/.test(m)) m = '';
      App.toast(m || friendlyErr(e, 'مش عارف أعمل الحساب'), 'bad');
    });
  };

  /* ------------------------------ أدوات ------------------------------ */

  /* رسالة خطأ مفهومة للموظف: العربي بيعدّي زي ما هو، والإنجليزي التقني بيتحوّل لعربي */
  function friendlyErr(e, fallback) {
    var m = String((e && e.message) || '');
    if (/[\u0600-\u06FF]/.test(m)) return m;
    if (/row-level security|permission denied|not allowed|42501|insufficient_privilege/i.test(m)) return 'مش من حقك تعمل العملية دي';
    if (/duplicate key|23505|already exists|already registered/i.test(m)) return 'مسجّل قبل كده — مش هيتكرر';
    if (/jwt|token|401|no_session|session|refresh/i.test(m)) return 'الجلسة خلصت — سجّل دخول تاني';
    if (/failed to fetch|networkerror|network request failed|load failed|offline/i.test(m)) return 'مفيش نت — جرّب تاني لما الشبكة ترجع';
    if (/timeout|timed out|50[234]|rate limit|too many/i.test(m)) return 'السيرفر مش مستجيب دلوقتي — جرّب تاني بعد شوية';
    return fallback;
  }
  App.friendlyErr = friendlyErr;
  function loadAndGo(hash, msg) {
    return loadAll().then(function () {
      App.go(hash);
      if (msg) App.toast(msg);
      setTimeout(function () { App.render(); }, 0);
    });
  }

  function loadAll() {
    var s = App.state;
    return Promise.all([
      App.store.getSettings(), App.store.listDoctors(), App.store.listPatients()
    ]).then(function (res) {
      s.settings = res[0] || {};
      s.doctors = res[1] || [];
      s.patients = res[2] || [];
      s.role = s.settings.role || s.role;
    });
  }
})(window);
