/* =========================================================================
   feat-rx.js — الروشتات: كتابة روشتة من الزيارة + مكتبة أدوية + طباعة
   القراءة والكتابة على جدول prescriptions (لو الجدول مش متفعّل، الشاشة
   بتفضل شغالة وبتطبع، وبس ما بتحفظش على السيرفر).
   ========================================================================= */
(function (global) {
  'use strict';
  var E = global.Eyada, App = global.App;
  if (!E || !App) return;

  /* رقم المريض المسلسل من السيرفر — #0007، و«—» لو العمود لسه مش موجود */
  var SEQ_STYLE = 'font:600 12px/1.7 inherit;color:#7a5c14;background:#f7f0dc;border:1px solid #e8d9ac;border-radius:999px;padding:1px 7px;margin-inline-start:6px;white-space:nowrap;direction:ltr;display:inline-block';
  function seqTag(p) {
    if (!p) return '—';
    var v = p.seq;
    if (v === null || v === undefined || v === '') return '—';
    var n = Number(v);
    if (!isFinite(n) || n <= 0) return '—';
    return '#' + String(n).padStart(4, '0');
  }
  function seqBadge(p) { return '<span class="pat-seq" style="' + SEQ_STYLE + '">' + h(seqTag(p)) + '</span>'; }
  var LIB = global.RX_LIBRARY || [];
  var CATS = ['الكل', 'مسكن', 'مضاد حيوي', 'مضاد التهاب', 'مسكن قوي', 'غرغرة', 'فيتامين', 'مضاد هيستامين', 'كورتيزون', 'مضاد فطري'];
  var TABLE_MISSING = false;

  /* الروشتات للدكتور والمدير بس */
  function canRx() {
    var role = (App.state && App.state.role) || '';
    return E.roleCan(role, 'clinicalNotes');
  }
  function denied() {
    return '<div class="empty" style="margin-top:24px">' +
      '<b>الروشتات للدكتور بس.</b><br>' +
      'كتابة الروشتات وطباعتها متاحة للدكتور والمدير فقط. لو محتاج روشتة لمريض، كلّم الدكتور.</div>';
  }

  function h(s) { return E.escapeHtml(s); }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function uid(p) { return p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function rest(path, opts) {
    if (!window.SUPA || !SUPA.rest) return Promise.reject(new Error('offline'));
    return SUPA.rest(path, opts || {});
  }
  /* المسودة على الجهاز — مش في الذاكرة بس */
  var DRAFT_KEY_BASE = 'eyada_rx_draft_v1';
  function DRAFT_KEY() {
    try { return DRAFT_KEY_BASE + '::' + (global.OF && OF.owner ? OF.owner() : 'anon'); }
    catch (e) { return DRAFT_KEY_BASE + '::anon'; }
  }
  function loadLocalDraft() {
    try {
      var raw = localStorage.getItem(DRAFT_KEY());
      if (!raw) return null;
      var o = JSON.parse(raw);
      return o && typeof o === 'object' ? o : null;
    } catch (e) { return null; }
  }
  function persistDraft() {
    try {
      var d = App.pending.rxDraft;
      if (!d || (!d.patientId && !(d.items || []).length)) { localStorage.removeItem(DRAFT_KEY()); return; }
      localStorage.setItem(DRAFT_KEY(), JSON.stringify(d));
    } catch (e) {}
  }
  function clearLocalDraft() { try { localStorage.removeItem(DRAFT_KEY()); } catch (e) {} }
  function draft() {
    if (!App.pending.rxDraft) App.pending.rxDraft = loadLocalDraft() || { id: '', patientId: '', appointmentId: '', diagnosis: '', notes: '', items: [] };
    return App.pending.rxDraft;
  }
  function resetDraft(patientId, apptId) {
    App.pending.rxDraft = { id: '', patientId: patientId || '', appointmentId: apptId || '', diagnosis: '', notes: '', items: [] };
    persistDraft();
    return App.pending.rxDraft;
  }
  /* أي كتابة في شاشة الروشتة بتتحفظ على الجهاز فورًا */
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (!t || !t.id) return;
    var d = draft();
    if (t.id === 'rx-dx') d.diagnosis = t.value;
    else if (t.id === 'rx-notes') d.notes = t.value;
    else if (t.getAttribute && t.getAttribute('data-rx-dose')) {
      var i = t.getAttribute('data-rx-dose');
      if (d.items[i]) { d.items[i].dose = t.value; }
    } else if (t.getAttribute && t.getAttribute('data-rx-dur')) {
      var j = t.getAttribute('data-rx-dur');
      if (d.items[j]) { d.items[j].duration = t.value; }
    } else return;
    persistDraft();
  });
  function patientById(id) {
    var list = App.state.patients || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  /* اسم الطبيب اللي بيوقع: من الجلسة الحالية (صف الطاقم) أولاً، وبعدين الاسم المضبوط في الإعدادات، ومفيش أي اسم محفوظ من جلسة قديمة */
  function doctorName() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem('eyada_session_v1') || 'null'); } catch (e) {}
    if (s && s.doctorName && String(s.doctorName).trim()) return String(s.doctorName).trim();
    /* لو عمود اسم الطبيب لسه مش موجود على السيرفر، نرجع للاسم المضبوط في الإعدادات بدل ما نقفل الطباعة على العيادة كلها */
    if (s && s.doctorColMissing) {
      var set = App.state.settings || {};
      return set.doctorName || set.clinicDoctor || '';
    }
    return '';
  }
  /* الاستقبال مش بيشوف الروشتات خالص — بدل ما يفتحها وتترفض */
  function gateRxTab() {
    var on = canRx();
    var a = document.querySelector('.tabbar a[href="#/rx"]');
    if (a) a.style.display = on ? '' : 'none';
  }

  function requireDoctor() {
    var nm = doctorName();
    if (!nm) {
      App.toast('اسم الطبيب مش متسجل في صف الطاقم بتاعك — مش هينفع أطبع روشتة بدون اسم الطبيب اللي كاتبها. المدير لازم يكتب اسم الطبيب في بيانات الطاقم', 'bad');
      return '';
    }
    return nm;
  }

  /* المادة الفعالة: من العنصر نفسه، أو من المكتبة لو الروشتة قديمة */
  /* الأرقام في النص العربي: «5–7 أيام» كانت بتطلع «7–5» — بنحط عزل LTR حوالين المدى */
  function bidiNum(v) {
    return String(v == null ? '' : v).replace(/([0-9\u0660-\u0669]+)\s*[\u2013\u2014-]\s*([0-9\u0660-\u0669]+)/g, '\u2066$1\u2013$2\u2069');
  }
  function hb(v) { return h(bidiNum(v)); }
  function ingOf(it) {
    if (!it) return '';
    if (it.ing) return it.ing;
    var hit = LIB.filter(function (m) { return m.id === it.id; })[0];
    return (hit && hit.ing) || '';
  }

  /* تنبيهات: حساسية مسجلة، أو مادتين بنفس المادة الفعالة */
  /* أسماء الحساسية المعروفة لكل مادة: المريض بيكتب العائلة (بنسلين) مش الاسم التجاري */
  var ALLERGY_ALIAS = {
    'أموكسيسيلين': 'بنسلين,penicillin,amoxicillin,أموكسيسيلين,اوجمنتين,augmentin,curam',
    'كلافولانيك': 'بنسلين,penicillin',
    'سيفيوروكسيم': 'سيفالوسبورين,cephalosporin,سيفيوروكسيم,zinat,زينات',
    'أزيثرومايسين': 'macrolide,ماكروليد,أزيثرومايسين,azithromycin,زيثروماكس',
    'كلاريثروميسين': 'macrolide,ماكروليد,كلاريثروميسين,klacid',
    'ميترونيدازول': 'ميترونيدازول,metronidazole,فلاجيل,flagyl,أمريزول',
    'كليندامايسين': 'كليندامايسين,clindamycin,دالاسين',
    'سيبروفلوكساسين': 'كينولون,quinolone,سيبروفلوكساسين,cipro',
    'إيبوبروفين': 'nsaid,مضاد التهاب,إيبوبروفين,ibuprofen,بروفين,brufen',
    'ديكلوفيناك': 'nsaid,مضاد التهاب,ديكلوفيناك,diclofenac,فولتارين,كتافلام',
    'ميتاميزول': 'ميتاميزول,novalgin,نوفالجين,metamizole',
    'باراسيتامول': 'باراسيتامول,paracetamol,بانادول,panadol,سيتال',
    'ميكونازول': 'ميكونازول,miconazole,داكتارين',
    'نيستاتين': 'نيستاتين,nystatin,ميكوستاتين',
    'فلوكونازول': 'فلوكونازول,fluconazole,ديفلوكان',
    'بوفيدون أيودين': 'يود,iodine,بيتادين,betadine',
    'كلورهيكسيدين': 'كلورهيكسيدين,chlorhexidine,هيكسيدين',
    'بريدنيزولون': 'كورتيزون,steroid,corticosteroid,بريدنيزولون',
    'ليدوكاين': 'ليدوكاين,lidocaine,مخدر'
  };

  function rxWarnings(items, p) {
    var out = [];
    var alert = String((p && p.medicalAlert) || '').toLowerCase();
    var seen = {};
    (items || []).forEach(function (it) {
      var ing = ingOf(it);
      if (alert && ing) {
        var flagged = false;
        ing.split(/[+\/,]|،/).map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (part) {
          if (flagged) return;
          if (part.length < 3) return;
          var names = [part].concat((ALLERGY_ALIAS[part] || '').split(',')).filter(Boolean);
          var hitName = names.filter(function (nm) { return nm && alert.indexOf(nm.toLowerCase()) >= 0; })[0];
          if (hitName) {
            flagged = true;
            out.push('حساسية: ' + (it.ar || '') + ' فيه ' + part + ' — والمريض عنده «' + (p.medicalAlert || '') + '»');
          }
        });
      }
      var key = ing || ('x:' + (it.ar || ''));
      if (seen[key] && seen[key] !== it.ar) {
        out.push('تكرار: ' + (it.ar || '') + ' و' + seen[key] + ' فيهم نفس المادة (' + (ing || it.ar) + ')');
      } else if (!seen[key]) {
        seen[key] = it.ar || '';
      }
    });
    return out.filter(function (v, i, a) { return a.indexOf(v) === i; });
  }
  var LOGO_SVG = '<svg class="logo" viewBox="0 0 512 512" aria-hidden="true"><circle cx="256" cy="256" r="216" fill="#0B2A5B"/>' +
    '<g transform="translate(-113.985,103.952) scale(1.44808)" fill="#fff"><path d="M256,16 C264,12 282,4 300,8 C322,14 338,36 340,62 C342,80 334,94 326,106 C322,116 322,126 326,136 C332,158 328,184 314,196 C304,204 294,196 290,182 C286,166 280,150 272,142 C264,136 258,139 256,141 C256,141 254,139 248,136 C240,142 232,150 226,166 C222,182 218,196 208,204 C198,196 184,184 180,158 C186,136 190,126 190,116 C186,106 178,94 170,80 C172,62 174,36 190,14 C212,8 230,4 248,12 Z"/></g></svg>';

  function clinicName() {
    var set = App.state.settings || {};
    return set.clinicName && set.clinicName !== 'عيادة تجريبية' ? set.clinicName : 'ستارز دنتال';
  }

  /* ------------------------------ قراءة/كتابة ------------------------------ */
  function listPrescriptions(q) {
    q = q || {};
    var qs = ['select=*'];
    if (q.patientId) qs.push('patient_id=eq.' + encodeURIComponent(q.patientId));
    if (q.appointmentId) qs.push('appointment_id=eq.' + encodeURIComponent(q.appointmentId));
    qs.push('order=created_at.desc');
    qs.push('limit=' + (q.limit || 40));
    return rest('prescriptions?' + qs.join('&')).then(function (rows) {
      TABLE_MISSING = false;                     /* الجدول رد — امسح أي علامة قديمة */
      return rows || [];
    })
      .catch(function (e) {
        /* علامة «الجدول مش موجود» بس لما السيرفر يقول كده فعلاً — مش على أي ٤٠٠ */
        var m = String((e && e.message) || '');
        if (e && (e.status === 404 || /42P01|PGRST205|PGRST204/.test(m))) TABLE_MISSING = true;
        return [];
      });
  }
  /* روشتة على الجهاز: نفس id ومفتاح العملية، merge-duplicates على السيرفر */
  function queueRx(p) {
    try {
      if (!window.OF || !OF.enqueue) return null;
      var row = {
        id: p.id || uid('rx'),
        patient_id: p.patientId,
        appointment_id: p.appointmentId || null,
        doctor_name: p.doctorName || doctorName(),
        diagnosis: p.diagnosis || '',
        notes: p.notes || '',
        items: p.items || [],
        created_by: (window.SUPA && SUPA.email && SUPA.email()) || '',
        created_at: p.createdAt || new Date().toISOString()
      };
      var patient = patientById(p.patientId);
      var it = OF.enqueue({
        kind: 'prescription',
        path: 'prescriptions?on_conflict=id',
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=representation',
        body: [row],
        label: 'روشتة · ' + ((patient && patient.name) || p.patientId || '')
      });
      return it || null;
    } catch (e) { return null; }
  }
  /* ممنوع طباعة روشتة لسه ما اتأكدتش على السيرفر */
  function queuedRxPending() {
    try {
      if (!window.OF || !OF.pending) return 0;
      return OF.pending().filter(function (x) { return x.kind === 'prescription'; }).length;
    } catch (e) { return 0; }
  }

  function savePrescription(p) {
    var row = {
      id: p.id || uid('rx'),
      patient_id: p.patientId,
      appointment_id: p.appointmentId || null,
      doctor_name: p.doctorName || doctorName(),
      diagnosis: p.diagnosis || '',
      notes: p.notes || '',
      items: p.items || [],
      created_by: (window.SUPA && SUPA.email && SUPA.email()) || '',
      created_at: p.createdAt || new Date().toISOString()
    };
    return rest('prescriptions?on_conflict=id', {
      method: 'POST', body: [row], prefer: 'resolution=merge-duplicates,return=representation'
    }).then(function (rows) { return rows && rows[0] ? rows[0] : row; });
  }

  /* ------------------------------ شاشة الروشتات ------------------------------ */
  App.pending.rxTab = App.pending.rxTab || 'lib';
  App.pending.rxCat = App.pending.rxCat || 'الكل';
  App.pending.rxQuery = App.pending.rxQuery || '';

  App.views.rx = function (s, params) {
    if (!canRx()) return '<div class="page-head"><div class="page-title"><h1>الروشتات</h1></div></div>' + denied();
    var mode = params && params[0];
    if (mode === 'new') return writeView(s, params[1] || '', params[2] || '');
    return listView(s);
  };

  function listView(s) {
    return '' +
      '<div class="page-head"><div class="page-title"><h1>الروشتات</h1>' +
        '<p class="sub">مكتبة الأدوية وروشتات المرضى</p></div>' +
        '<button class="btn btn-primary" data-action="rx.new">+ روشتة</button>' +
      '</div>' +
      '<div class="segmented" id="rx-tabs">' +
        '<button class="seg' + (App.pending.rxTab === 'lib' ? ' seg-active' : '') + '" data-action="rx.tab" data-tab="lib">مكتبة الأدوية</button>' +
        '<button class="seg' + (App.pending.rxTab === 'mine' ? ' seg-active' : '') + '" data-action="rx.tab" data-tab="mine">روشتات المرضى</button>' +
      '</div>' +
      '<div id="rx-body" class="rx-body"></div>';
  }

  App.actions['rx.tab'] = function (el) {
    App.pending.rxTab = el.getAttribute('data-tab');
    App.render();
  };
  App.actions['rx.new'] = function () {
    resetDraft('', '');
    App.go('/rx/new');
  };

  App.afterRender = (function (prev) {
    return function () {
      if (prev) prev.apply(App, arguments);
      var route = String(location.hash || '').replace(/^#\/?/, '').split('/');
      /* التاب بيظهر للدكتور والمدير بس */
      try {
        var tab = document.querySelector('.tabbar a[href="#/rx"]');
        var bar = document.querySelector('.tabbar');
        if (tab && bar) {
          var allowed = canRx();
          tab.style.display = allowed ? '' : 'none';
          bar.classList.toggle('no-rx', !allowed);
        }
      } catch (e) {}
      if (route[0] === 'rx' && route[1] !== 'new') paintRx();
      if (route[0] === 'rx' && route[1] === 'new') paintWrite();
    };
  })(App.afterRender);

  function paintRx() {
    var box = $('#rx-body');
    if (!box) return;
    if (App.pending.rxTab === 'mine') return paintMine(box);
    paintLib(box);
  }

  function paintLib(box) {
    var q = App.pending.rxQuery || '';
    var cat = App.pending.rxCat || 'الكل';
    var list = LIB.filter(function (m) {
      var okCat = cat === 'الكل' || m.cat === cat;
      var okQ = !q || (m.ar + ' ' + m.en).toLowerCase().indexOf(q.toLowerCase()) >= 0;
      return okCat && okQ;
    });
    box.innerHTML =
      '<div class="search"><input type="search" id="rx-search" placeholder="دوّر باسم الدواء (عربي أو إنجليزي)" value="' + h(q) + '"></div>' +
      '<div class="fchips">' + CATS.map(function (c) {
        return '<button class="chip ' + (c === cat ? 'chip-active' : '') + '" data-action="rx.cat" data-cat="' + h(c) + '">' + h(c) + '</button>';
      }).join('') + '</div>' +
      (TABLE_MISSING ? '<div class="note-box">الروشتات مش متفعّلة على السيرفر لسه — تقدر تكتب وتطبع، بس الحفظ هيتفعّل بعد ما الجدول يتعمل.</div>' : '') +
      '<p class="hint" style="margin:0 0 10px">' + list.length + ' دواء · الجرعات استرشادية، وقرار الجرعة النهائي للطبيب.</p>' +
      '<div class="list">' + (list.length ? list.map(function (m) {
        return '<article class="med-row">' +
          '<div class="med-main">' +
            '<div class="med-name">' + h(m.ar) + (m.sensitive ? ' <span class="badge st-arrived">يحتاج مراجعة</span>' : '') + '</div>' +
            '<div class="med-sub">' + h(m.en) + ' · ' + h(m.form) + '</div>' +
            '<div class="med-dose">' + hb(m.dose) + (m.duration ? ' · ' + hb(m.duration) : '') + '</div>' +
          '</div>' +
          '<button class="mini mini-ok" data-action="rx.quick" data-med="' + h(m.id) + '">+ أضف</button>' +
        '</article>';
      }).join('') : '<div class="empty">مفيش دواء بالاسم ده في المكتبة.<br>تقدر تضيفه يدوي من شاشة الروشتة.</div>') + '</div>';

    var inp = $('#rx-search');
    if (inp) {
      inp.addEventListener('input', function () {
        App.pending.rxQuery = inp.value;
        var caret = inp.selectionStart;
        paintRx();
        var again = $('#rx-search');
        if (again) { again.focus(); try { again.setSelectionRange(caret, caret); } catch (e) {} }
      });
    }
  }

  App.actions['rx.cat'] = function (el) {
    App.pending.rxCat = el.getAttribute('data-cat') || 'الكل';
    paintRx();
  };

  /* فلتر أقسام المكتبة جوه شاشة كتابة الروشتة */
  App.actions['rx.medcat'] = function (el) {
    App.pending.rxMedCat = el.getAttribute('data-cat') || 'الكل';
    paintWrite();
    var box = $('#rx-med-list');
    if (box && box.scrollIntoView) { try { box.scrollIntoView({ block: 'start' }); } catch (e) {} }
  };

  /* إضافة سريعة من المكتبة: بتبدأ روشتة جديدة لو مفيش واحدة مفتوحة */
  App.actions['rx.quick'] = function (el) {
    if (!canRx()) return App.toast('الروشتات للدكتور بس', 'bad');
    var id = el.getAttribute('data-med');
    /* الإضافة من مكتبة الأدوية بتبدأ روشتة جديدة — منفتحلكش روشتة مريض تاني */
    resetDraft('', '');
    addMedToDraft(id);
    App.go('/rx/new');
  };

  function paintMine(box) {
    box.innerHTML = '<div class="skeleton sk-card"></div><div class="skeleton sk-card"></div>';
    listPrescriptions({ limit: 40 }).then(function (rows) {
      if (!$('#rx-body')) return;
      if (!rows.length) {
        box.innerHTML = '<div class="empty">مفيش روشتات محفوظة لسه.<br>اضغط <b>+ روشتة</b> وتكتب أول واحدة.</div>';
        return;
      }
      box.innerHTML = '<div class="list">' + rows.map(function (r) {
        var p = patientById(r.patient_id);
        var items = r.items || [];
        return '<article class="card rx-card" data-action="rx.open" data-id="' + h(r.id) + '">' +
          '<div class="rx-card-top"><span class="rx-patient">' + h(p ? p.name : 'مريض') + (p ? seqBadge(p) : '') + '</span>' +
          '<span class="rx-date">' + h(E.formatDateAr(String(r.created_at || '').slice(0, 10))) + '</span></div>' +
          '<div class="rx-line">' + items.length + ' دواء · ' + h(items.slice(0, 2).map(function (i) { return i.ar; }).join('، ')) + '</div>' +
        '</article>';
      }).join('') + '</div>';
    });
  }

  App.actions['rx.open'] = function (el) {
    var id = el.getAttribute('data-id');
    listPrescriptions({ limit: 100 }).then(function (rows) {
      var r = (rows || []).filter(function (x) { return x.id === id; })[0];
      if (!r) { App.toast('مش لاقي الروشتة', 'bad'); return; }
      var p = patientById(r.patient_id);
      var body = '<div class="detail">' +
        '<div class="detail-row"><span>المريض</span><b>' + h(p ? p.name : '—') + (p ? seqBadge(p) : '') + '</b></div>' +
        '<div class="detail-row"><span>التاريخ</span><b>' + h(E.formatDateAr(String(r.created_at || '').slice(0, 10))) + '</b></div>' +
        '<div class="detail-row"><span>الطبيب</span><b>' + h(r.doctor_name || '') + '</b></div>' +
        (r.diagnosis ? '<div class="detail-row"><span>التشخيص</span><b>' + h(r.diagnosis) + '</b></div>' : '') +
        '</div>' +
        '<h2 class="sec">الأدوية</h2>' +
        (r.items || []).map(function (i) {
          return '<div class="rx-item-static"><b>' + h(i.ar) + '</b>' +
            '<small>' + [txt(i.form), txt(i.dose), txt(i.duration)].filter(Boolean).map(hb).join(' · ') + '</small>' +
            (i.note ? '<small class="rx-note">' + h(i.note) + '</small>' : '') + '</div>';
        }).join('') +
        (r.notes ? '<h2 class="sec">ملاحظات</h2><p class="note-box">' + h(r.notes) + '</p>' : '');
      App.openSheet('روشتة ' + (p ? p.name : ''), body, canRx() ? {
        footer: '<button class="btn btn-primary btn-block" data-action="rx.print" data-id="' + h(r.id) + '">طباعة / PDF</button>'
      } : {});
    });
  };

  /* ------------------------------ شاشة كتابة الروشتة ------------------------------ */
  function writeView(s, patientId, apptId) {
    var d = draft();
    if (patientId && (d.patientId !== patientId || (apptId && d.appointmentId && d.appointmentId !== apptId))) {
      resetDraft(patientId, apptId);
    }
    if (apptId && !d.appointmentId) d.appointmentId = apptId;
    return '' +
      '<div class="page-head"><div class="page-title"><h1>روشتة جديدة</h1>' +
        '<p class="sub">' + h(E.formatDateAr(E.todayKey(), { withYear: true })) + '</p></div>' +
        '<button class="icon-btn" data-action="rx.close" aria-label="قفل">✕</button>' +
      '</div>' +
      '<div id="rx-write"></div>';
  }

  App.actions['rx.close'] = function () { resetDraft('', ''); App.go('/rx'); };

  function paintWrite() {
    var box = $('#rx-write');
    if (!box) return;
    var d = draft();
    var p = patientById(d.patientId);

    if (!p) {
      var q = App.pending.rxPatQuery || '';
      var list = (App.state.patients || []).filter(function (x) {
        return !q || (x.name || '').indexOf(q) >= 0 || (x.phone || '').indexOf(q) >= 0;
      }).slice(0, 12);
      box.innerHTML =
        '<div class="card">' +
          '<div class="field"><span>مين المريض؟</span>' +
          '<input type="search" id="rx-pat" placeholder="اسم المريض أو رقم التليفون" value="' + h(q) + '"></div>' +
          '<div class="list">' + (list.length ? list.map(function (x) {
            return '<button class="row-link" data-action="rx.pickPatient" data-id="' + h(x.id) + '">' +
              '<span class="row-main"><b>' + h(x.name) + '</b><small>' + h(x.phone || '') + '</small></span>' +
              '<span class="row-side">›</span></button>';
          }).join('') : '<div class="empty">مفيش مريض بالاسم ده.</div>') + '</div>' +
        '</div>';
      var inp = $('#rx-pat');
      if (inp) {
        inp.addEventListener('input', function () {
          App.pending.rxPatQuery = inp.value;
          var c = inp.selectionStart;
          paintWrite();
          var again = $('#rx-pat');
          if (again) { again.focus(); try { again.setSelectionRange(c, c); } catch (e) {} }
        });
      }
      return;
    }

    var mq = App.pending.rxMedQuery || '';
    var mcat = App.pending.rxMedCat || 'الكل';
    /* المكتبة كلها — مفيش حد أقصى، والبحث والفلاتر على كل الأدوية */
    var meds = LIB.filter(function (m) {
      var okCat = mcat === 'الكل' || m.cat === mcat;
      var okQ = !mq || ((m.ar || '') + ' ' + (m.en || '')).toLowerCase().indexOf(mq.toLowerCase()) >= 0;
      return okCat && okQ;
    });

    box.innerHTML =
      '<div class="rx-patient-bar">' +
        '<div class="rx-avatar">' + h((p.name || '؟').trim().charAt(0)) + '</div>' +
        '<div class="rx-pinfo"><b>' + h(p.name) + seqBadge(p) + '</b><small>' + h(p.phone || '') + '</small></div>' +
        '<button class="mini" data-action="rx.changePatient">تغيير</button>' +
      '</div>' +
      (p.medicalAlert ? '<div class="alert-box">⚠ ' + h(p.medicalAlert) + '</div>' : '') +
      (rxWarnings(d.items, p).length ? '<div class="alert-box rx-alert">⚠ ' + rxWarnings(d.items, p).map(h).join('<br>⚠ ') + '</div>' : '') +

      '<h2 class="sec">الأدوية في الروشتة</h2>' +
      '<div id="rx-items">' + (d.items.length ? d.items.map(function (it, idx) {
        return '<article class="rx-item">' +
          '<div class="rx-item-head"><b>' + h(it.ar) + '</b>' +
            '<button class="mini" data-action="rx.remove" data-idx="' + idx + '">حذف</button></div>' +
          '<div class="rx-item-sub">' + h(it.en || '') + (it.form ? ' · ' + h(it.form) : '') + '</div>' +
          '<div class="field-row">' +
            '<div class="field"><span>الجرعة</span><input type="text" data-rx-dose="' + idx + '" value="' + h(it.dose || '') + '"></div>' +
            '<div class="field"><span>المدة</span><input type="text" data-rx-dur="' + idx + '" value="' + h(it.duration || '') + '"></div>' +
          '</div>' +
          (it.sensitive ? '<div class="rx-warn">⚠ الجرعة قرار الطبيب — راجعها قبل الطباعة.</div>' : '') +
        '</article>';
      }).join('') : '<div class="empty">لسه مفيش أدوية.<br>اختار من المكتبة تحت.</div>') + '</div>' +

      '<h2 class="sec">أضف دواء</h2>' +
      '<div class="search"><input type="search" id="rx-med" placeholder="دوّر في مكتبة الأدوية" value="' + h(mq) + '"></div>' +
      '<div class="fchips">' + CATS.map(function (c) {
        return '<button class="chip ' + (c === mcat ? 'chip-active' : '') + '" data-action="rx.medcat" data-cat="' + h(c) + '">' + h(c) + '</button>';
      }).join('') + '</div>' +
      '<p class="hint" style="margin:0 0 8px">' + meds.length + ' دواء' + (mq ? ' في نتيجة البحث' : '') + (mcat !== 'الكل' ? ' · ' + h(mcat) : '') + ' — المكتبة كلها تحت، اسحب لتحت.</p>' +
      '<div class="list" id="rx-med-list">' + meds.map(function (m) {
        return '<article class="med-row">' +
          '<div class="med-main"><div class="med-name">' + h(m.ar) + '</div>' +
          '<div class="med-sub">' + h(m.en) + ' · ' + h(m.form) + '</div>' +
          '<div class="med-dose">' + h(m.dose) + '</div></div>' +
          '<button class="mini mini-ok" data-action="rx.add" data-med="' + h(m.id) + '">+</button>' +
        '</article>';
      }).join('') + '</div>' +
      '<button class="btn btn-ghost btn-block" data-action="rx.addCustom">+ دواء مش في المكتبة</button>' +

      '<h2 class="sec">التشخيص والملاحظات</h2>' +
      '<div class="field"><span>التشخيص (اختياري)</span><input type="text" id="rx-dx" value="' + h(d.diagnosis) + '"></div>' +
      '<div class="field"><span>ملاحظات للمريض (اختياري)</span><textarea id="rx-notes">' + h(d.notes) + '</textarea></div>' +

      '<div class="rx-foot">' +
        '<button class="btn btn-ghost" data-action="rx.print">طباعة / PDF</button>' +
        '<button class="btn btn-primary" data-action="rx.save">حفظ في ملف المريض</button>' +
      '</div>';

    var med = $('#rx-med');
    if (med) {
      med.addEventListener('input', function () {
        App.pending.rxMedQuery = med.value;
        var c = med.selectionStart;
        paintWrite();
        var again = $('#rx-med');
        if (again) { again.focus(); try { again.setSelectionRange(c, c); } catch (e) {} }
      });
    }
    Array.prototype.forEach.call(document.querySelectorAll('[data-rx-dose]'), function (el) {
      el.addEventListener('change', function () {
        var i = Number(el.getAttribute('data-rx-dose'));
        if (draft().items[i]) draft().items[i].dose = el.value;
      });
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-rx-dur]'), function (el) {
      el.addEventListener('change', function () {
        var i = Number(el.getAttribute('data-rx-dur'));
        if (draft().items[i]) draft().items[i].duration = el.value;
      });
    });
    var dx = $('#rx-dx'), nt = $('#rx-notes');
    if (dx) dx.addEventListener('change', function () { draft().diagnosis = dx.value; });
    if (nt) nt.addEventListener('change', function () { draft().notes = nt.value; });
  }

  App.actions['rx.pickPatient'] = function (el) {
    var id = el.getAttribute('data-id');
    draft().patientId = id;
    App.pending.rxPatQuery = '';
    paintWrite();
  };
  App.actions['rx.changePatient'] = function () {
    draft().patientId = '';
    paintWrite();
  };
  function addMedToDraft(medId) {
    var m = LIB.filter(function (x) { return x.id === medId; })[0];
    if (!m) return;
    draft().items.push({
      id: m.id, ar: m.ar, en: m.en, form: m.form,
      dose: m.dose,
      ing: m.ing || '',
      duration: m.duration || '',
      note: [m.maxdose ? 'أقصى جرعة: ' + m.maxdose : '', m.note || ''].filter(Boolean).join(' · '),
      sensitive: !!m.sensitive
    });
  }
  App.actions['rx.add'] = function (el) {
    addMedToDraft(el.getAttribute('data-med'));
    App.pending.rxMedQuery = '';
    paintWrite();
  };
  App.actions['rx.remove'] = function (el) {
    var i = Number(el.getAttribute('data-idx'));
    draft().items.splice(i, 1);
    paintWrite();
  };
  App.actions['rx.addCustom'] = function () {
    var name = global.prompt('اسم الدواء (زي ما تحب يطلع في الروشتة):');
    if (!name) return;
    var dose = global.prompt('الجرعة (مثال: قرص كل 8 ساعات):', '') || '';
    var dur = global.prompt('المدة (مثال: 5 أيام):', '') || '';
    draft().items.push({ id: uid('med'), ar: String(name).trim(), en: '', form: '', dose: dose, duration: dur, note: '', sensitive: true, custom: true });
    paintWrite();
  };

  /* ------------------------------ الطباعة ------------------------------ */
  /* QR لكود الموقع — SVG جوه الصفحة عشان يطبع أبيض وأسود من غير أي تحميل خارجي */
  var SITE_QR = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 33 33" shape-rendering="crispEdges"><rect width="33" height="33" fill="#fff"/><path d="M2,2h7v1h-7zM11,2h3v1h-3zM17,2h6v1h-6zM24,2h7v1h-7zM2,3h1v1h-1zM8,3h1v1h-1zM12,3h1v1h-1zM14,3h1v1h-1zM17,3h2v1h-2zM22,3h1v1h-1zM24,3h1v1h-1zM30,3h1v1h-1zM2,4h1v1h-1zM4,4h3v1h-3zM8,4h1v1h-1zM10,4h1v1h-1zM13,4h2v1h-2zM16,4h3v1h-3zM20,4h3v1h-3zM24,4h1v1h-1zM26,4h3v1h-3zM30,4h1v1h-1zM2,5h1v1h-1zM4,5h3v1h-3zM8,5h1v1h-1zM10,5h1v1h-1zM13,5h4v1h-4zM19,5h2v1h-2zM24,5h1v1h-1zM26,5h3v1h-3zM30,5h1v1h-1zM2,6h1v1h-1zM4,6h3v1h-3zM8,6h1v1h-1zM10,6h1v1h-1zM12,6h11v1h-11zM24,6h1v1h-1zM26,6h3v1h-3zM30,6h1v1h-1zM2,7h1v1h-1zM8,7h1v1h-1zM10,7h1v1h-1zM12,7h2v1h-2zM15,7h1v1h-1zM17,7h1v1h-1zM19,7h1v1h-1zM24,7h1v1h-1zM30,7h1v1h-1zM2,8h7v1h-7zM10,8h1v1h-1zM12,8h1v1h-1zM14,8h1v1h-1zM16,8h1v1h-1zM18,8h1v1h-1zM20,8h1v1h-1zM22,8h1v1h-1zM24,8h7v1h-7zM10,9h4v1h-4zM17,9h1v1h-1zM21,9h2v1h-2zM2,10h1v1h-1zM4,10h5v1h-5zM12,10h4v1h-4zM18,10h1v1h-1zM21,10h1v1h-1zM24,10h5v1h-5zM3,11h2v1h-2zM6,11h2v1h-2zM11,11h2v1h-2zM14,11h5v1h-5zM21,11h1v1h-1zM23,11h2v1h-2zM26,11h1v1h-1zM30,11h1v1h-1zM2,12h1v1h-1zM4,12h10v1h-10zM17,12h1v1h-1zM22,12h1v1h-1zM24,12h2v1h-2zM2,13h2v1h-2zM7,13h1v1h-1zM13,13h1v1h-1zM17,13h2v1h-2zM20,13h5v1h-5zM26,13h2v1h-2zM29,13h1v1h-1zM3,14h4v1h-4zM8,14h3v1h-3zM14,14h1v1h-1zM16,14h2v1h-2zM21,14h1v1h-1zM25,14h1v1h-1zM27,14h2v1h-2zM7,15h1v1h-1zM10,15h1v1h-1zM13,15h1v1h-1zM16,15h4v1h-4zM21,15h6v1h-6zM30,15h1v1h-1zM4,16h6v1h-6zM13,16h1v1h-1zM17,16h1v1h-1zM20,16h1v1h-1zM22,16h2v1h-2zM26,16h3v1h-3zM3,17h1v1h-1zM5,17h3v1h-3zM10,17h1v1h-1zM12,17h3v1h-3zM18,17h1v1h-1zM21,17h2v1h-2zM26,17h1v1h-1zM29,17h1v1h-1zM2,18h2v1h-2zM6,18h1v1h-1zM8,18h1v1h-1zM11,18h2v1h-2zM15,18h1v1h-1zM17,18h1v1h-1zM21,18h1v1h-1zM25,18h1v1h-1zM27,18h2v1h-2zM2,19h1v1h-1zM5,19h2v1h-2zM9,19h1v1h-1zM12,19h1v1h-1zM16,19h1v1h-1zM18,19h1v1h-1zM21,19h2v1h-2zM24,19h3v1h-3zM28,19h1v1h-1zM30,19h1v1h-1zM2,20h1v1h-1zM7,20h2v1h-2zM10,20h4v1h-4zM15,20h5v1h-5zM22,20h2v1h-2zM25,20h2v1h-2zM28,20h1v1h-1zM2,21h1v1h-1zM5,21h2v1h-2zM10,21h1v1h-1zM14,21h1v1h-1zM17,21h2v1h-2zM21,21h3v1h-3zM26,21h1v1h-1zM29,21h1v1h-1zM2,22h1v1h-1zM5,22h1v1h-1zM8,22h1v1h-1zM10,22h2v1h-2zM13,22h1v1h-1zM22,22h5v1h-5zM28,22h3v1h-3zM10,23h1v1h-1zM13,23h1v1h-1zM15,23h1v1h-1zM17,23h2v1h-2zM22,23h1v1h-1zM26,23h5v1h-5zM2,24h7v1h-7zM15,24h3v1h-3zM20,24h3v1h-3zM24,24h1v1h-1zM26,24h3v1h-3zM2,25h1v1h-1zM8,25h1v1h-1zM10,25h1v1h-1zM13,25h1v1h-1zM15,25h1v1h-1zM18,25h1v1h-1zM20,25h3v1h-3zM26,25h1v1h-1zM2,26h1v1h-1zM4,26h3v1h-3zM8,26h1v1h-1zM10,26h1v1h-1zM16,26h4v1h-4zM22,26h5v1h-5zM28,26h3v1h-3zM2,27h1v1h-1zM4,27h3v1h-3zM8,27h1v1h-1zM10,27h2v1h-2zM14,27h1v1h-1zM19,27h2v1h-2zM22,27h1v1h-1zM27,27h4v1h-4zM2,28h1v1h-1zM4,28h3v1h-3zM8,28h1v1h-1zM10,28h2v1h-2zM13,28h1v1h-1zM15,28h4v1h-4zM20,28h3v1h-3zM24,28h6v1h-6zM2,29h1v1h-1zM8,29h1v1h-1zM15,29h1v1h-1zM17,29h2v1h-2zM20,29h1v1h-1zM22,29h2v1h-2zM25,29h3v1h-3zM29,29h1v1h-1zM2,30h7v1h-7zM10,30h1v1h-1zM12,30h1v1h-1zM17,30h3v1h-3zM23,30h1v1h-1zM25,30h1v1h-1zM28,30h1v1h-1z"/></svg>';
  /* تنظيف نص الخانة: الفراغ والصفر ما يتطبعوش خالص */
  function txt(v) {
    v = (v === null || v === undefined) ? '' : String(v).trim();
    if (!v) return '';
    /* أي قيمة بتبدأ بصفر ومفيش رقم تاني معناها فاضية: 0 أو 0 أيام أو 0 ايام أو 0 يوم */
    if (/^[0٠]+(\s*[^0-9٠-٩]{0,10})?$/.test(v)) return '';
    return v;
  }
  function printDoc(rx) {
    var p = patientById(rx.patientId) || { name: rx.patientName || '', phone: '' };
    var dateKey = String(rx.createdAt || new Date().toISOString()).slice(0, 10);
    var items = rx.items || [];
    var rows = items.map(function (it, i) {
      return '<tr><td class="num">' + (i + 1) + '</td>' +
        '<td><div class="m-ar">' + h(it.ar) + '</div>' +
        (txt(it.en) ? '<div class="m-en">' + h(txt(it.en)) + '</div>' : '') +
        (txt(it.form) ? '<div class="m-form">' + h(txt(it.form)) + '</div>' : '') + '</td>' +
        '<td class="dose">' + hb(txt(it.dose)) + (txt(it.duration) ? '<div class="dur">' + hb(txt(it.duration)) + '</div>' : '') + '</td></tr>';
    }).join('');
    var html = '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">' +
      '<title>روشتة ' + h(p.name || '') + '</title>' +
      '<style>' +
      '@page{size:A5;margin:10mm}' +
      '*{box-sizing:border-box}' +'html,body{direction:rtl;max-width:100%}body{font-family:"IBM Plex Sans Arabic","Segoe UI",Tahoma,sans-serif;color:#1b1530;margin:0;font-size:11pt;text-align:right}' +
      '.head{display:flex;align-items:center;justify-content:space-between;gap:12px;border-bottom:2.5px solid #0B2A5B;padding-bottom:10px}' +
      '.brand{display:flex;align-items:center;gap:10px}' +
      '.logo{width:46px;height:46px;display:block}' +
      '.clinic{font-size:15pt;font-weight:700;color:#07182F}' +
      '.clinic small{display:block;font-size:9pt;color:#6E6A80;font-weight:400}' +
      '.rx-mark{font-size:26pt;font-weight:700;color:#0B2A5B;letter-spacing:-1px}' +
      '.meta{display:block;margin:8px 0;font-size:10.5pt;color:#3B3453}' +'.meta div{margin:2px 0}' +
      '.meta b{color:#1b1530}' +
      'table{width:100%;border-collapse:collapse;margin-top:6px;direction:rtl;table-layout:fixed;page-break-after:avoid;break-after:avoid}' +'td.num,th:first-child{width:26px}' +'.sign .date{font-size:9.5pt;color:#3B3453;white-space:nowrap}' +
      'th{background:#E7EEF9;color:#07182F;font-size:9pt;padding:5px 8px;text-align:right;border-bottom:1px solid #C9D8EE}' +
      'td{padding:5px 8px;border-bottom:1px solid #ECE9F4;vertical-align:top;font-size:10.5pt;word-break:break-word}'+'tr{page-break-inside:avoid;break-inside:avoid}' +
      'td.num{width:22px;color:#9A95A8}' +
      '.m-ar{font-weight:700;display:block}.m-en{font-size:8.5pt;color:#6E6A80;display:inline}.m-form{font-size:8pt;color:#9A95A8;display:inline}.m-form:before{content:" · "}' +
      'td.dose{font-size:10.5pt;width:44%}.dur{font-size:9pt;color:#6E6A80;margin-top:2px}' +
      '.notes{margin-top:8px;page-break-inside:avoid;background:#FBFAFE;border:1px dashed #C9D8EE;border-radius:10px;padding:9px 11px;font-size:10pt;color:#3B3453}' +
      '.sign{margin-top:14px;page-break-inside:avoid;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:8px 12px;font-size:10pt;color:#3B3453}' +
      '.sign .line{width:150px;border-top:1px solid #C9C3D8;padding-top:5px;text-align:center}' +
      '.foot{margin-top:8px;page-break-inside:avoid;font-size:8.5pt;color:#9A95A8;text-align:center}' +
      '.qr{display:flex;align-items:center;gap:10px;margin-top:8px;border-top:1px solid #C9D8EE;padding-top:8px;page-break-inside:avoid;break-inside:avoid;page-break-before:avoid;break-before:avoid}' +
      '.qr svg{width:64px;height:64px;display:block}' +
      '.qr b{display:block;font-size:10.5pt;color:#07182F}' +
      '.qr small{display:block;font-size:8.5pt;color:#3B3453}' +
      '.compact td{padding:3px 6px;font-size:9.5pt}.compact th{padding:4px 6px;font-size:8.5pt}' +
      '.compact .m-en,.compact .m-form{font-size:7.5pt}.compact td.dose{font-size:9.5pt}.compact .dur{font-size:8pt;margin-top:0}' +
      '.compact .head{padding-bottom:6px}.compact .meta{margin:5px 0;font-size:9.5pt}.compact .sign{margin-top:8px}.compact .qr{margin-top:6px;padding-top:6px}.compact .foot{margin-top:5px}' +
      '.tight td{padding:2px 6px;font-size:8.5pt}.tight th{padding:3px 6px;font-size:8pt}' +
      '.tight .m-en,.tight .m-form{font-size:7pt}.tight td.dose{font-size:8.5pt}.tight .dur{font-size:7.5pt;margin-top:0}' +
      '.tight .head{padding-bottom:5px}.tight .clinic{font-size:13pt}.tight .rx-mark{font-size:20pt}.tight .meta{margin:4px 0;font-size:9pt}' +
      '.tight .sign{margin-top:6px;font-size:9pt}.tight .qr{margin-top:5px;padding-top:5px}.tight .qr svg{width:54px;height:54px}.tight .foot{margin-top:4px;font-size:7.5pt}' +
      '.ultra td{padding:1px 5px;font-size:8pt}.ultra th{padding:2px 5px;font-size:7.5pt}' +
      '.ultra .m-ar{font-size:8.5pt}.ultra .m-en,.ultra .m-form{font-size:6.5pt}.ultra td.dose{font-size:8pt}.ultra .dur{font-size:7pt;margin-top:0}' +
      '.ultra .head{padding-bottom:4px}.ultra .clinic{font-size:12pt}.ultra .rx-mark{font-size:18pt}.ultra .meta{margin:3px 0;font-size:8.5pt}' +
      '.ultra .sign{margin-top:4px;font-size:8.5pt}.ultra .qr{margin-top:4px;padding-top:4px}.ultra .qr svg{width:48px;height:48px}.ultra .qr b{font-size:9pt}.ultra .qr small{font-size:7pt}.ultra .foot{margin-top:3px;font-size:7pt}' +
      '</style></head><body class="' + (items.length > 16 ? 'ultra' : (items.length > 12 ? 'tight' : (items.length > 10 ? 'compact' : ''))) + '">' +
      '<div class="head"><div class="brand">' + LOGO_SVG + 
        '<div class="clinic">' + h(clinicName()) + '<small>عيادة أسنان · ' + h((App.state.settings || {}).clinicPhone || '') + '</small></div></div>' +
        '<div class="rx-mark">℞</div></div>' +
      '<div class="meta"><div>المريض: <b>' + h(p.name || '') + (seqTag(p) !== '—' ? ' · ' + h(seqTag(p)) : '') + '</b>' + (p.phone ? ' · ' + h(p.phone) : '') + '</div>' +
        '<div>التاريخ: <b>' + h(E.formatDateAr(dateKey, { withYear: true })) + '</b></div></div>' +
      (rx.diagnosis ? '<div class="notes" style="margin:0 0 8px"><b>التشخيص:</b> ' + h(rx.diagnosis) + '</div>' : '') +
      '<table><thead><tr><th></th><th>الدواء</th><th>الجرعة</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      (rx.notes ? '<div class="notes"><b>ملاحظات:</b> ' + h(rx.notes) + '</div>' : '') +
      '<div class="sign"><div class="line">' + h(rx.doctorName || doctorName()) + '</div>' +
        '<div class="date">' + h(E.formatDateAr(dateKey, { withYear: true })) + '</div></div>' +
      '<div class="qr">' + SITE_QR + '<div><b>موقع العيادة على الخريطة</b><small>امسح الكود يفتح مكان العيادة على جوجل ماب</small></div></div>' +
      '<div class="foot">الجرعات المكتوبة استرشادية، وتُعدّل حسب حالة المريض.</div>' +
      '</body></html>';

    var old = document.getElementById('rx-print-frame');
    if (old) old.remove();
    var f = document.createElement('iframe');
    f.id = 'rx-print-frame';
    f.style.cssText = 'position:fixed;width:0;height:0;border:0;inset-inline-start:-9999px';
    document.body.appendChild(f);
    var doc = f.contentWindow.document;
    doc.open(); doc.write(html); doc.close();
    f.contentWindow.focus();
    setTimeout(function () {
      try { f.contentWindow.print(); }
      catch (e) { App.toast('الطباعة مش متاحة على الجهاز ده — استخدم «مشاركة» أو افتح التطبيق من الكروم', 'bad'); }
    }, 350);
  }

  App.actions['rx.print'] = function (el) {
    if (!canRx()) return App.toast('الروشتات للدكتور بس', 'bad');
    if (!requireDoctor()) return;
    /* الطباعة بعد تأكيد السيرفر بس */
    if (!(el && el.getAttribute && el.getAttribute('data-id')) && queuedRxPending()) {
      return App.toast('الروشتة دي على الجهاز ولسه ما اتأكدتش على السيرفر — الطباعة بعد المزامنة', 'bad');
    }
    var savedId = (el && el.getAttribute) ? el.getAttribute('data-id') : '';
    if (!savedId) {
      var overNow = overMaxItems(draft().items);
      if (overNow.length) return App.toast('مش هينفع أطبع كده — ' + overNow.join(' ، '), 'bad');
    }
    var id = el && el.getAttribute ? el.getAttribute('data-id') : '';
    if (id) {
      listPrescriptions({ limit: 100 }).then(function (rows) {
        var r = (rows || []).filter(function (x) { return x.id === id; })[0];
        if (!r) return App.toast('مش لاقي الروشتة', 'bad');
        var overSaved = overMaxItems(r.items || []);
        if (overSaved.length) return App.toast('مش هينفع أطبع الروشتة دي — ' + overSaved.join(' ، '), 'bad');
        var rxSaved = {
          patientId: r.patient_id, patientName: (patientById(r.patient_id) || {}).name,
          doctorName: r.doctor_name, diagnosis: r.diagnosis, notes: r.notes,
          items: r.items || [], createdAt: r.created_at
        };
        if (!makeA5(rxSaved)) printDoc(rxSaved);
      });
      return;
    }
    var d = draft();
    if (!d.patientId) return App.toast('اختار المريض الأول');
    if (!d.items.length) return App.toast('ضيف دواء واحد على الأقل');
    var rxNow = { patientId: d.patientId, doctorName: doctorName(), diagnosis: d.diagnosis, notes: d.notes, items: d.items, createdAt: new Date().toISOString() };
    if (!makeA5(rxNow)) printDoc(rxNow);
  };

  /* عدد الجرعات في اليوم من نص الجرعة — لو مش واضح بنرجع null ومبنمنعش حاجة */
  function dosesPerDay(doseText) {
    var d = String(doseText || '').toLowerCase();
    if (!d) return null;
    /* مدى زي «كل 6–8 ساعات» أو «كل 8-12 ساعة»: بناخد الحد الأكبر للمدة (أقل عدد جرعات) */
    d = d.replace(/([0-9\u0660-\u0669]+)\s*[\u2013\u2014\u2212-]\s*([0-9\u0660-\u0669]+)/g, '$2');
    var per = 1;
    if (/قرصين|كبسولتين|2 قرص|2 كبسولة/.test(d)) per = 2;
    var m = d.match(/كل\s*([0-9٠-٩]+)\s*ساع/);
    if (m) {
      var hours = Number(m[1].replace(/[٠-٩]/g, function (x) { return String(x.charCodeAt(0) - 0x0660); }));
      if (!hours || hours < 1 || hours > 24) return null;
      return Math.round(24 / hours) * per;
    }
    if (/ثلاث|٣\s*مرات|3\s*مرات/.test(d)) return 3 * per;
    if (/مرتين|مرتين يومي/.test(d)) return 2 * per;
    if (/أربع|اربع|4\s*مرات/.test(d)) return 4 * per;
    if (/مرة واحدة|مرة يوم|مرة في اليوم|يوميًا|يوميا/.test(d)) return per;
    if (/كبسولة واحدة|قرص واحد|جرعة واحدة|جرعة مفردة/.test(d)) return per;
    return null;
  }

  /* أدوية تعدّت الحد اليومي المعروف */
  function overMaxItems(items) {
    var out = [];
    (items || []).forEach(function (it) {
      var lib = LIB.filter(function (m) { return m.id === it.id; })[0];
      if (!lib || !lib.maxDay) return;
      var perDay = dosesPerDay(it.dose);
      if (perDay === null) {
        out.push((it.ar || '') + ': الجرعة مش واضحة للمراجعة — اكتبها بشكل مفهوم (مثلاً: قرص كل 8 ساعات) والحد الأقصى ' + lib.maxDay);
        return;
      }
      if (perDay > lib.maxDay) {
        out.push((it.ar || '') + ': ' + perDay + ' ' + (lib.unit || 'جرعة') + ' في اليوم، والحد الأقصى ' + lib.maxDay);
      }
    });
    return out;
  }

  /* روشتة A5 PDF من التطبيق نفسه — ترقيم الصفحات هنا مش في متصفح الطباعة */
  function makeA5(rx) {
    if (!global.RxPdf || !global.RxPdf.build) return false;
    var p = patientById(rx.patientId) || { name: rx.patientName || '', phone: '' };
    var set = App.state.settings || {};
    var dateKey = String(rx.createdAt || new Date().toISOString()).slice(0, 10);
    App.toast('بنجهز الروشتة PDF…');
    global.RxPdf.build({
      clinic: clinicName(),
      phone: set.clinicPhone || '',
      doctor: rx.doctorName || doctorName(),
      patient: p.name || '',
      patientPhone: p.phone || '',
      date: E.formatDateAr(dateKey, { withYear: true }),
      items: (rx.items || []).map(function (it) {
        return { ar: it.ar, en: it.en, form: it.form, dose: txt(it.dose), duration: txt(it.duration) };
      })
    }).then(function (res) {
      var url = URL.createObjectURL(res.blob);
      var name = 'روشتة-' + String(p.name || '').trim().replace(/\s+/g, '-') + '.pdf';
      var file = null;
      try { file = new global.File([res.blob], name, { type: 'application/pdf' }); } catch (e) {}
      if (file && global.navigator && global.navigator.canShare && global.navigator.canShare({ files: [file] })) {
        global.navigator.share({ files: [file], title: name }).catch(function () { openPdf(url, name); });
      } else {
        openPdf(url, name);
      }
      App.toast('الروشتة جاهزة · A5 · ' + res.pages + ' صفحة');
      setTimeout(function () { URL.revokeObjectURL(url); }, 120000);
    }).catch(function () {
      App.toast('مش عارف أعمل PDF — هنطبع بطريقة المتصفح', 'bad');
      printDoc(rx);
    });
    return true;
  }

  function openPdf(url, name) {
    try {
      var a = document.createElement('a');
      a.href = url; a.download = name; a.rel = 'noopener';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      return;
    } catch (e) {}
    try { global.open(url, '_blank'); } catch (e2) {}
  }

  (function hookRxGate() {
    var prev = App.afterRender;
    App.afterRender = function () {
      if (prev) prev.apply(this, arguments);
      try { gateRxTab(); } catch (e) {}
    };
    setTimeout(function () { try { gateRxTab(); } catch (e) {} }, 400);
  })();

  /* ------------------------------ الحفظ ------------------------------ */
  App.actions['rx.save'] = function () {
    if (!canRx()) return App.toast('الروشتات للدكتور بس', 'bad');
    var d = draft();
    if (!d.patientId) return App.toast('اختار المريض الأول', 'bad');
    if (!d.items.length) return App.toast('ضيف دواء واحد على الأقل', 'bad');
    var over = overMaxItems(d.items);
    if (over.length) return App.toast('مش هينفع تحفظ كده — ' + over.join(' ، '), 'bad');
    var gaps = d.items.filter(function (it) { return !txt(it.dose) || !txt(it.duration); })
      .map(function (it) { return (it.ar || '') + (!txt(it.dose) ? ' (ناقصة الجرعة)' : '') + (!txt(it.duration) ? ' (ناقصة المدة)' : ''); });
    if (gaps.length && !App.pending.rxSaveAnyway) {
      App.pending.rxSaveAnyway = true;
      return App.toast('مش هينفع تحفظ كده: ' + gaps.join('، ') + ' — اكمل الجرعة والمدة، ولو مش عاوز اضغط حفظ تاني مرة للتأكيد', 'bad');
    }
    App.pending.rxSaveAnyway = false;
    var dx = $('#rx-dx'), nt = $('#rx-notes');
    if (dx) d.diagnosis = dx.value;
    if (nt) d.notes = nt.value;
    App.toast('بتحفظ…');
    var saveBtn = document.querySelector('[data-action="rx.save"]');
    if (saveBtn) saveBtn.disabled = true;
    savePrescription(d).then(function () {
      App.toast('الروشتة اتحفظت في ملف المريض');
      resetDraft('', '');
      App.pending.rxTab = 'mine';
      App.go('/rx');
    }).catch(function (e) {
      if (saveBtn) saveBtn.disabled = false;
      var msg = String((e && e.message) || '');
      TABLE_MISSING = false;
      var network = (!window.navigator || !navigator.onLine || !e || !e.status);
      if (/42P01|PGRST205|PGRST204/.test(msg)) {
        App.toast('جدول الروشتات مش متفعّل على السيرفر لسه', 'bad');
      } else if (network && queueRx(d)) {
        /* محفوظة على الجهاز وهتتزامن — مش هتضيع، ومش هتتطبع قبل تأكيد السيرفر */
        clearLocalDraft();
        App.pending.rxDraft = { id: '', patientId: '', appointmentId: '', diagnosis: '', notes: '', items: [] };
        App.toast('النت مقطوع — الروشتة اتسجلت على الجهاز وهتتزامن لوحدها');
        App.pending.rxTab = 'mine';
        App.go('/rx');
      } else if (network) {
        App.toast('النت قطع — الروشتة محفوظة كمسودة على الجهاز، اضغط حفظ تاني لما النت يرجع', 'bad');
      } else {
        App.toast('الروشتة متحفظتش: ' + msg.slice(0, 90), 'bad');
      }
    });
  };

  /* روشتة من داخل الزيارة */
  App.actions['rx.fromVisit'] = function (el) {
    if (!canRx()) return App.toast('الروشتات للدكتور بس', 'bad');
    var apptId = el.getAttribute('data-appt') || '';
    var patientId = el.getAttribute('data-patient') || '';
    try { App.closeSheet(); } catch (e) {}
    function go(pid) {
      resetDraft(pid, apptId);
      App.go('/rx/new/' + pid + (apptId ? '/' + apptId : ''));
    }
    if (patientId) return go(patientId);
    if (apptId && App.store.getAppointment) {
      return App.store.getAppointment(apptId).then(function (a) { go(a ? a.patientId : ''); });
    }
    return go('');
  };

  /* زرار روشتة جوه شيت تفاصيل الموعد */
  var origOpen = App.actions['appt.open'];
  if (typeof origOpen === 'function') {
    App.actions['appt.open'] = function (el) {
      var res = origOpen.call(App.actions, el);
      if (!canRx()) return res;   /* الاستقبال ملهوش روشتة — الزرار مش بيظهر أصلاً */
      var apptId = el.getAttribute('data-id') || '';
      var tries = 0;
      var iv = setInterval(function () {
        tries++;
        var panel = document.querySelector('.sheet:not(.hidden) .sheet-panel');
        var body = panel && panel.querySelector('.sheet-body');
        if (body && body.children.length) {
          if (!panel.querySelector('[data-action="rx.fromVisit"]')) {
            var btn = document.createElement('button');
            btn.className = 'btn btn-primary btn-block';
            btn.setAttribute('data-action', 'rx.fromVisit');
            btn.setAttribute('data-appt', apptId);
            btn.textContent = 'اكتب روشتة للزيارة دي';
            var anchor = body.querySelector('.detail');
            if (anchor && anchor.nextSibling) body.insertBefore(btn, anchor.nextSibling);
            else if (anchor) body.appendChild(btn);
            else body.insertBefore(btn, body.firstChild);
          }
          clearInterval(iv);
        }
        if (tries > 50) clearInterval(iv);
      }, 120);
      return res;
    };
  }

  App.rx = { list: listPrescriptions, save: savePrescription, print: printDoc, library: LIB };
})(window);

/* قسم الروشتات في ملف المريض */
(function (global) {
  'use strict';
  var E = global.Eyada, App = global.App;
  if (!E || !App) return;
  global.paintPatientRx = function (patientId) {
    var box = document.getElementById('pt-rx');
    if (!box) return;
    App.rx.list({ patientId: patientId, limit: 10 }).then(function (rows) {
      if (!document.getElementById('pt-rx')) return;
      if (!rows || !rows.length) {
        box.innerHTML = '<p class="hint">مفيش روشتات للمريض ده.</p>';
        return;
      }
      box.innerHTML = rows.map(function (r) {
        var items = r.items || [];
        return '<article class="card rx-card" data-action="rx.open" data-id="' + E.escapeHtml(r.id) + '">' +
          '<div class="rx-card-top"><span class="rx-patient">' + E.escapeHtml(E.formatDateAr(String(r.created_at || '').slice(0, 10), { withYear: true })) + '</span>' +
          '<span class="rx-date">' + items.length + ' دواء</span></div>' +
          '<div class="rx-line">' + E.escapeHtml(items.map(function (i) { return i.ar; }).join('، ')) + '</div>' +
        '</article>';
      }).join('');
    }).catch(function () {
      box.innerHTML = '<p class="hint">مش عارف أحمّل الروشتات دلوقتي.</p>';
    });
  };
})(window);
