/* =========================================================================
   dental-chart.js — مخطط الأسنان الكامل (نسخة ١) — /test/ فقط
   -------------------------------------------------------------------------
   فم كامل: ٣٢ سن دائم + ٢٠ سن لبني (FDI)، لكل سن حالة بلون واضح، تعديل
   بضغطة، ملاحظة لكل سن، وسجل تاريخي (مين غيّر إيه وامتى) — سجل بيتراكم
   مش بيتمسح: كل تغيير صف جديد في tooth_chart.
   الصلاحيات: القراءة لكل الموظفين، والكتابة للدكتور والمدير بس — متفرضة
   على السيرفر بـ RLS على الجدول، مش على الشاشة بس.
   الأوفلاين: القراءة من الكاش (offline.js بيلف SUPA.rest)، والكتابة بتدخل
   طابور OF لو النت قطع.
   ========================================================================= */
(function (global) {
  'use strict';
  var E = global.Eyada, App = global.App;
  if (!E || !App) return;

  var TABLE = 'tooth_chart';
  var CONDS = [
    { id: 'سليم', cls: 'dc-c-ok' },
    { id: 'تسوس', cls: 'dc-c-caries' },
    { id: 'حشو', cls: 'dc-c-fill' },
    { id: 'تاج', cls: 'dc-c-crown' },
    { id: 'عصب', cls: 'dc-c-root' },
    { id: 'خلع', cls: 'dc-c-extract' },
    { id: 'مفقود', cls: 'dc-c-missing' },
    { id: 'مزروع', cls: 'dc-c-implant' }
  ];
  var ARCH = {
    permanent: {
      up: [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28],
      lo: [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38],
      label: 'أسنان دائمة'
    },
    primary: {
      up: [55, 54, 53, 52, 51, 61, 62, 63, 64, 65],
      lo: [85, 84, 83, 82, 81, 71, 72, 73, 74, 75],
      label: 'أسنان لبنية'
    }
  };
  var CURVE = [8, 7, 5, 3, 1, 0, 0, 0, 0, 0, 0, 1, 3, 5, 7, 8];

  var S = { patientId: '', dentition: 'permanent', events: [], err: '', loading: false, openTooth: 0, selCond: '', openDent: 'permanent' };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function canEdit() { return E.roleCan(App.state.role, 'clinicalNotes'); }
  function sup() { return global.SUPA; }
  function rest(p, o) { return sup().rest(p, o || {}); }
  function uid(p) { return p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function who() {
    try { return (sup() && sup().email && sup().email()) || ''; } catch (e) { return ''; }
  }
  function myName() {
    try {
      var s = JSON.parse(global.localStorage.getItem('eyada_session_v1') || 'null');
      return (s && s.name) || '';
    } catch (e) { return ''; }
  }
  function condCls(id) {
    for (var i = 0; i < CONDS.length; i++) if (CONDS[i].id === id) return CONDS[i].cls;
    return '';
  }
  function dentOf(t) { return Number(t) >= 51 ? 'primary' : 'permanent'; }
  function dentLabel(t) { return dentOf(t) === 'primary' ? 'لبني' : 'دائم'; }
  function fmtWhen(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    try {
      return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
        day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo'
      }).format(d);
    } catch (e) { return String(iso).slice(0, 16).replace('T', ' '); }
  }
  function personName(ev) {
    var n = String((ev && ev.changed_by_name) || '').trim();
    if (n) return n;
    var e = String((ev && ev.changed_by) || '');
    return e ? e.split('@')[0] : 'غير معروف';
  }

  /* ------------------------------ قراءة ------------------------------ */
  function load(pid) {
    S.loading = true; S.err = '';
    return rest(TABLE + '?patient_id=eq.' + encodeURIComponent(pid) + '&select=*&order=changed_at.asc')
      .then(function (rows) {
        S.events = rows || [];
        S.loading = false;
        return S.events;
      })
      .catch(function (e) {
        S.loading = false;
        var m = String((e && e.message) || '');
        if (e && (e.status === 404 || /42P01|PGRST205/.test(m))) S.err = 'جدول مخطط الأسنان لسه مش متظبط على السيرفر';
        else if (e && (e.status === 401 || e.status === 403)) S.err = 'مش مسموح تقرا مخطط الأسنان';
        else S.err = 'مش عارف أقرا مخطط الأسنان دلوقتي';
        S.events = [];
        return [];
      });
  }
  function queued(pid) {
    try {
      if (!global.OF || !OF.pending) return [];
      return OF.pending().filter(function (x) {
        var b = x.body && x.body[0];
        return x.kind === 'tooth_chart' && b && b.patient_id === pid;
      }).map(function (x) { var b = {}; for (var k in x.body[0]) b[k] = x.body[0][k]; b.__pending = true; return b; });
    } catch (e) { return []; }
  }
  function allEvents(pid) {
    return S.events.concat(queued(pid)).sort(function (a, b) {
      return String(a.changed_at || '').localeCompare(String(b.changed_at || ''));
    });
  }
  function latestMap(list) {
    var m = {};
    (list || []).forEach(function (r) { m[Number(r.tooth_number)] = r; });
    return m;
  }
  function historyOf(list, t) {
    return (list || []).filter(function (r) { return Number(r.tooth_number) === Number(t); });
  }

  /* ------------------------------ رسم المخطط ------------------------------ */
  function toothHtml(t, last, sel) {
    var cls = last ? condCls(last.condition) : '';
    var title = last ? (last.condition || '') + (last.note ? ' — ' + last.note : '') : 'سليم';
    return '<button class="dc-tooth ' + cls + (sel ? ' sel' : '') + '" data-action="dc.tooth" data-t="' + t + '"' +
      ' aria-label="السن ' + t + ' — ' + esc(title) + '" title="' + esc(title) + '">' +
      (last ? '<span class="dc-dot"></span>' : '') + t + '</button>';
  }
  function archHtml(kind, list, latest) {
    var half = Math.ceil(list.length / 2);
    function q(arr, from) {
      return '<div class="dc-q">' + arr.map(function (t, i) {
        var c = CURVE[from + i] || 0;
        var pad = kind === 'up' ? 'margin-bottom:' + c + 'px' : 'margin-top:' + c + 'px';
        return toothHtml(t, latest[t], Number(S.openTooth) === t).replace('style="', 'style="' + pad + ';');
      }).join('') + '</div>';
    }
    return '<div class="dc-arch ' + kind + '">' + q(list.slice(0, half), 0) +
      '<div class="dc-mid"></div>' + q(list.slice(half), half) + '</div>';
  }
  function legendHtml() {
    return '<div class="dc-legend">' + CONDS.map(function (c) {
      return '<span class="' + c.cls + '">' + c.id + '</span>';
    }).join('') + '</div>';
  }
  function cardsHtml(list, latest) {
    var teeth = Object.keys(latest).map(Number).filter(function (t) {
      return latest[t] && latest[t].condition && latest[t].condition !== 'سليم';
    }).sort(function (a, b) { return a - b; });
    if (!teeth.length) return '<div class="dc-empty">مفيش أسنان متسجلة على المريض ده لسه.</div>';
    return '<div class="dc-list">' + teeth.map(function (t) {
      var r = latest[t];
      return '<button class="dc-card" data-action="dc.tooth" data-t="' + t + '">' +
        '<b>' + t + '</b>' +
        '<span><small>' + esc(r.condition || '') + ' · ' + dentLabel(t) +
        (r.note ? ' — ' + esc(String(r.note).slice(0, 60)) : '') + '</small></span>' +
        (r.__pending ? '<small class="dc-pending">لسه ما اتزامنش</small>' : '') +
        '<span class="dc-tag ' + condCls(r.condition) + '">' + esc(r.condition || '') + '</span>' +
        '</button>';
    }).join('') + '</div>';
  }
  function render() {
    var box = document.getElementById('dc-sec');
    if (!box) return;
    var pid = S.patientId;
    var list = allEvents(pid);
    var latest = latestMap(list);
    var d = ARCH[S.dentition];
    box.innerHTML = '<div class="dc-wrap">' +
      '<div class="dc-head">' +
        '<div class="dc-toggle">' +
          '<button class="' + (S.dentition === 'permanent' ? 'on' : '') + '" data-action="dc.dent" data-d="permanent">أسنان دائمة</button>' +
          '<button class="' + (S.dentition === 'primary' ? 'on' : '') + '" data-action="dc.dent" data-d="primary">أسنان لبنية</button>' +
        '</div>' +
      '</div>' +
      '<div class="dc-hint">' + (canEdit() ? 'دوس على أي سن تغيّر حالته وتكتب ملاحظة — كل تغيير بيتسجل باسم اللي عمله.' : 'بتشوف المخطط والسجل. التعديل للدكتور أو المدير.') + '</div>' +
      (S.err ? '<div class="dc-ro">' + esc(S.err) + '</div>' : '') +
      archHtml('up', d.up, latest) +
      '<div style="height:8px"></div>' +
      archHtml('lo', d.lo, latest) +
      legendHtml() +
      cardsHtml(list, latest) +
      '</div>';
  }

  /* ------------------------------ شيت السن ------------------------------ */
  function openToothSheet(t) {
    S.openTooth = Number(t);
    S.openDent = dentOf(t);
    var list = allEvents(S.patientId);
    var hist = historyOf(list, t);
    var last = hist.length ? hist[hist.length - 1] : null;
    S.selCond = last ? last.condition : 'سليم';
    var cls = condCls(S.selCond);
    var editable = canEdit();
    var html = '<div class="dc-sheet-top">' +
        '<div class="dc-big ' + cls + '">' + t + '</div>' +
        '<div><b style="font-size:1rem">السن ' + t + ' · ' + dentLabel(t) + '</b>' +
        '<div class="dc-hint" style="margin:2px 0 0">' +
          (last ? ('آخر حالة: ' + esc(last.condition || '') + ' — ' + esc(fmtWhen(last.changed_at))) : 'مفيش تسجيل — الحالة الافتراضية سليم') +
        '</div></div></div>' +
      (editable
        ? '<div class="dc-grid">' + CONDS.map(function (c) {
            return '<button class="dc-cond ' + (c.id === S.selCond ? 'on' : '') + '" data-action="dc.cond" data-c="' + c.id + '">' +
              '<span class="dc-swatch ' + c.cls + '"></span>' + c.id + '</button>';
          }).join('') + '</div>' +
          '<textarea class="dc-note" id="dc-note" placeholder="ملاحظة على السن ده (اختياري)">' + esc(last ? last.note || '' : '') + '</textarea>'
        : '<div class="dc-ro">التعديل على الأسنان للدكتور أو المدير بس. تقدر تشوف الحالة والسجل.</div>') +
      '<div class="dc-hist"><h4>سجل السن ' + t + '</h4>' +
        (hist.length ? hist.slice().reverse().map(function (h) {
          return '<div class="dc-hrow"><b>' + esc(h.condition || '') + '</b>' +
            (h.note ? ' — ' + esc(h.note) : '') +
            '<small>' + esc(personName(h)) + ' · ' + esc(fmtWhen(h.changed_at)) +
            (h.__pending ? ' · لسه ما اتزامنش' : '') + '</small></div>';
        }).join('') : '<p class="dc-empty">مفيش تغييرات على السن ده.</p>') +
      '</div>';
    var footer = editable
      ? '<button class="btn btn-primary btn-block" data-action="dc.save" data-t="' + t + '">حفظ حالة السن</button>'
      : '';
    App.openSheet('السن ' + t, html, { footer: footer });
  }

  App.actions['dc.tooth'] = function (el) {
    var t = Number(el.getAttribute('data-t'));
    if (!t) return;
    openToothSheet(t);
  };
  App.actions['dc.dent'] = function (el) {
    var d = el.getAttribute('data-d');
    if (!ARCH[d]) return;
    S.dentition = d;
    render();
  };
  App.actions['dc.cond'] = function (el) {
    var c = el.getAttribute('data-c');
    S.selCond = c;
    var btns = document.querySelectorAll('.dc-cond');
    for (var i = 0; i < btns.length; i++) btns[i].classList.toggle('on', btns[i].getAttribute('data-c') === c);
  };
  App.actions['dc.save'] = function (el) {
    if (!canEdit()) { App.toast('التعديل للدكتور أو المدير بس', 'bad'); return; }
    var t = Number(el.getAttribute('data-t') || S.openTooth);
    var noteEl = document.getElementById('dc-note');
    var note = noteEl ? String(noteEl.value || '').trim() : '';
    var cond = S.selCond || 'سليم';
    var list = allEvents(S.patientId);
    var hist = historyOf(list, t);
    var last = hist.length ? hist[hist.length - 1] : null;
    if (last && !last.__pending && last.condition === cond && String(last.note || '') === note) {
      App.toast('مفيش تغيير في السن ده');
      App.closeSheet();
      return;
    }
    if (el) el.disabled = true;
    var row = {
      id: uid('tc'),
      patient_id: S.patientId,
      tooth_number: t,
      dentition: dentOf(t),
      condition: cond,
      note: note,
      changed_by: who(),
      changed_by_name: myName(),
      changed_at: new Date().toISOString()
    };
    var path = TABLE;   /* سجل تراكمي: إدخال جديد بس — مفيش upsert (محتاج صلاحية تحديث) */
    rest(path, { method: 'POST', body: [row], prefer: 'return=representation' })
      .then(function () {
        App.toast('السن اتسجل', 'ok');
        App.closeSheet();
        return load(S.patientId).then(render);
      })
      .catch(function (e) {
        if (el) el.disabled = false;
        var st = e && e.status;
        if (st === 401 || st === 403) { App.toast('مش مسموح تعدّل الأسنان — للدكتور أو المدير', 'bad'); return; }
        if (e && /row-level|permission|42501/i.test(String(e.message || ''))) { App.toast('مش مسموح تعدّل الأسنان — للدكتور أو المدير', 'bad'); return; }
        /* نت مقطوع أو سيرفر مش مستجيب: الطابور بدل ما التعديل يضيع */
        var q = null;
        try {
          if (global.OF && OF.enqueue) {
            q = OF.enqueue({
              kind: 'tooth_chart', path: path, method: 'POST',
              prefer: 'return=representation',
              body: [row], label: 'مخطط الأسنان · سن ' + t
            });
          }
        } catch (x) { q = null; }
        if (q) {
          App.toast('اتحفظ على الجهاز — هيتزامن أول ما النت يرجع', 'ok');
          App.closeSheet();
          load(S.patientId).then(render);
        } else {
          App.toast('مش عارف أحفظ السن دلوقتي', 'bad');
        }
      });
  };

  /* ------------------------------ الحقن في ملف المريض ------------------------------ */
  function mount(pid) {
    S.patientId = pid || '';
    var page = document.getElementById('patient-page');
    if (!page) return;
    var old = document.getElementById('dc-sec');
    if (old) old.parentNode.removeChild(old);
    var sec = document.createElement('div');
    sec.innerHTML = '<h2 class="sec">مخطط الأسنان</h2><div id="dc-sec"><div class="dc-empty">بيتحمّل…</div></div>';
    var timeline = document.getElementById('pt-timeline');
    if (timeline && timeline.parentNode === page) page.insertBefore(sec, timeline);
    else page.appendChild(sec);
    load(pid).then(render);
  }
  global.paintDentalChart = mount;

  var origPaint = global.paintPatient;
  if (typeof origPaint === 'function') {
    global.paintPatient = function (id) {
      var out = origPaint.apply(this, arguments);
      var tries = 0;
      var timer = setInterval(function () {
        tries++;
        var page = document.getElementById('patient-page');
        if (page && !document.getElementById('dc-sec') && (page.innerText || '').indexOf('لحظة') < 0) {
          clearInterval(timer);
          mount(id);
          return;
        }
        if (tries > 40) clearInterval(timer);
      }, 150);
      return out;
    };
  }
})(window);
