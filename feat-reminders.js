/* =========================================================================
   feat-reminders.js — التذكيرات: طابور رسايل جاهز، شاشة شغل، وباب للتوصيل
   -------------------------------------------------------------------------
   الرسايل بتتولد على السيرفر (trigger على المواعيد) وتتخزن في message_queue.
   الشاشة دي بتشتغل الطابور بس — مفيش رسالة بتتبعت من الصفحة مباشرة.

   التوصيل: دالة واحدة deliver(row) هي الباب الوحيد. النهاردة بترجع 'manual'
   والصفحة بتفتح واتساب بالنص جاهز. لما يبقى فيه حساب Meta للعيادة، بيتحط
   مرسل Cloud API مكانها من غير أي تغيير في الشاشة ولا في الطابور.

   اللي محتاجه مسار Cloud API (واتساب بيزنس):
   - phone_number_id بتاع رقم العيادة على Meta، وتوكن دائم (System user token).
   - اسم تمبلت معتمد (template name) ولغة (language code، مثلاً ar) لكل نوع
     رسالة: reminder / review / followup. الرسالة اللي برّه نافذة الـ24 ساعة
     لازم تتبعت كـ template مش كنص حر.
   - نافذة الـ24 ساعة: لو المريض باعت للعيادة خلال آخر 24 ساعة ينفع نص حر،
     وغير كده لازم تمبلت معتمد.
   - الرد بيرجع message id — يتخزن في العمود provider_ref، والفشل في error.
   ========================================================================= */
(function (global) {
  'use strict';
  var E = global.Eyada, App = global.App;
  if (!E || !App) return;
  var h = App.h;

  function injectCss() {
    if (document.getElementById('rem-css')) return;
    var st = document.createElement('style');
    st.id = 'rem-css';
    st.textContent = [
      ".rem-day { margin: 14px 0 6px; font-weight: 700; color: var(--ink-soft); font-size: .86rem; }",
      ".rem-row { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 10px 12px; margin-bottom: 8px; }",
      ".rem-top { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }",
      ".rem-time { font-weight: 700; font-variant-numeric: tabular-nums; }",
      ".rem-name { flex: 1; font-weight: 600; }",
      ".rem-body { color: var(--ink-soft); font-size: .86rem; line-height: 1.6; white-space: pre-wrap; }",
      ".rem-acts { display: flex; gap: 8px; margin-top: 8px; }",
      ".rem-acts .btn { flex: 1; }",
      ".rem-st { font-size: .72rem; padding: 3px 8px; border-radius: 999px; background: var(--line); color: var(--ink-soft); white-space: nowrap; }",
      ".rem-st.s-queued { background: var(--warn-soft); color: var(--warn); }",
      ".rem-st.s-opened { background: var(--info-soft, #e8f1fb); color: var(--info, #2563eb); }",
      ".rem-st.s-sent { background: var(--ok-soft); color: var(--ok); }",
      ".rem-st.s-failed { background: var(--bad-soft); color: var(--bad); }",
      ".rem-st.s-cancelled { background: var(--line); color: var(--ink-soft); }",
      ".rem-empty { color: var(--ink-soft); text-align: center; padding: 22px 0; }",
      ".rem-sec { margin: 18px 0 4px; font-weight: 700; }"
    ].join("\n");
    document.head.appendChild(st);
  }

  function sup() { return global.SUPA; }
  function rest(path, opts) { return sup().rest(path, opts || {}); }
  function isManager() { return App.state.role === 'manager'; }
  function who() { return (global.SUPA && SUPA.email && SUPA.email()) || App.state.role || ''; }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function dayKey(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function addDays(key, n) { var d = new Date(key + 'T00:00:00'); d.setDate(d.getDate() + n); return dayKey(d); }
  function hhmm(iso) {
    var d = new Date(iso);
    var hh = d.getHours(), mm = d.getMinutes();
    var ap = hh < 12 ? 'ص' : 'م';
    var h12 = hh % 12; if (h12 === 0) h12 = 12;
    return h12 + ':' + pad2(mm) + ' ' + ap;
  }
  function dayLabel(key) {
    var t = E.todayKey();
    if (key === t) return 'النهاردة';
    if (key === addDays(t, 1)) return 'بكرة';
    return key;
  }
  function waPhone(p) {
    var d = String(p || '').replace(/[^\d]/g, '');
    if (!d) return '';
    if (d.indexOf('00') === 0) d = d.slice(2);
    if (d.charAt(0) === '0') d = '20' + d.slice(1);
    return d;
  }

  /* ------------------------------ التوصيل ------------------------------ */
  /* الباب الوحيد للتوصيل. بيرجع {mode:'manual'} النهاردة، و'cloud' لما يتحط مرسل. */
  function deliver(row) {
    var provider = row.provider || 'manual';
    if (provider === 'manual') return Promise.resolve({ mode: 'manual' });
    return Promise.reject(new Error('provider_not_configured'));
  }

  /* ------------------------------ قراءة ------------------------------ */
  function listQueue(q) {
    q = q || {};
    var qs = ['select=*'];
    if (q.from) qs.push('scheduled_at=gte.' + encodeURIComponent(q.from));
    if (q.to) qs.push('scheduled_at=lt.' + encodeURIComponent(q.to));
    if (q.appointmentId) qs.push('appointment_id=eq.' + encodeURIComponent(q.appointmentId));
    if (q.statuses) qs.push('status=in.(' + q.statuses.join(',') + ')');
    qs.push('order=scheduled_at.asc');
    return rest('message_queue?' + qs.join('&'));
  }
  function patchRow(id, patch) {
    return rest('message_queue?id=eq.' + encodeURIComponent(id), {
      method: 'PATCH', body: patch, prefer: 'return=representation'
    }).then(function (rows) { return rows && rows[0]; });
  }

  function errText(e, fallback) {
    var m = (e && e.message) || '';
    if (/row-level|permission|not allowed|42501/.test(m)) return 'مش من حقك تعمل كده';
    if (m.indexOf('الإلغاء') >= 0) return 'إلغاء الرسالة للمدير بس';
    return fallback;
  }

  function patientName(id, map) { return (map && map[id]) || 'مريض محذوف'; }

  /* ------------------------------ الشاشة ------------------------------ */
  App.views.reminders = function () {
    return '<div class="page-head"><div class="page-title"><h1>التذكيرات</h1>' +
        '<p class="sub">' + (App.pending.remTab === 'sent' ? 'سجل الرسايل اللي اتبعتت — تقدر تفتح أي رسالة تاني' : 'رسايل مستنية تتبعت — افتح واتساب بالنص جاهز، وبعدها أكّد الإرسال') + '</p></div></div>' +
      '<div class="segmented" id="rem-tabs">' +
        '<button class="seg seg-active" data-action="rem.tab" data-tab="waiting">مستنية</button>' +
        '<button class="seg" data-action="rem.tab" data-tab="sent">اتبعتت</button>' +
      '</div>' +
      '<div id="rem-body"><div class="rem-empty">بنجهّز…</div></div>';
  };

  App.pending.remTab = App.pending.remTab || 'waiting';

  App.actions['rem.tab'] = function (el) {
    App.pending.remTab = el.getAttribute('data-tab');
    var segs = document.querySelectorAll('#rem-tabs .seg');
    for (var i = 0; i < segs.length; i++) segs[i].classList.toggle('seg-active', segs[i] === el);
    paint();
  };

  function paint() {
    var box = document.getElementById('rem-body');
    if (!box) return;
    var tab = App.pending.remTab || 'waiting';
    var today = E.todayKey();
    var to = addDays(today, 2);
    var jobs = [
      listQueue(tab === 'waiting'
        ? { from: addDays(today, -7) + 'T00:00:00', to: to + 'T00:00:00', statuses: ['queued', 'opened', 'failed'] }
        : { from: addDays(today, -30) + 'T00:00:00', statuses: ['sent', 'cancelled'] }),
      Promise.resolve(null)
    ];
    Promise.all(jobs).then(function (res) {
      var rows = res[0] || [];
      var ids = [];
      rows.forEach(function (r0) { if (r0.patient_id && ids.indexOf(r0.patient_id) < 0) ids.push(r0.patient_id); });
      var names = {};
      if (!ids.length) { render(box, rows, names, tab); return; }
      return rest('patients?select=id,name&id=in.(' + ids.map(encodeURIComponent).join(',') + ')')
        .then(function (pats) {
          (pats || []).forEach(function (p) { names[p.id] = p.name; });
          render(box, rows, names, tab);
        })
        .catch(function () { render(box, rows, names, tab); });
    }).catch(function (e) {
      box.innerHTML = '<div class="rem-empty">' + ((global.OFFLINE_MSG && OFFLINE_MSG.on()) ? OFFLINE_MSG.text() : errText(e, 'مش عارف أقرا التذكيرات')) + '</div>';
    });
  }

  function render(box, rows, names, tab) {
    if (!rows.length) {
      box.innerHTML = '<div class="rem-empty">' + (tab === 'waiting' ? 'مفيش رسايل مستنية' : 'مفيش رسايل اتبعتت') + '</div>';
      return;
    }
    var html = '', lastDay = '';
    rows.forEach(function (r) {
      var key = dayKey(new Date(r.scheduled_at));
      if (key !== lastDay) { html += '<div class="rem-day">' + dayLabel(key) + '</div>'; lastDay = key; }
      var st = r.status || 'queued';
      var acts = '';
      if (st === 'queued' || st === 'failed') {
        acts = '<div class="rem-acts">' +
          '<button class="btn btn-primary" data-action="rem.open" data-id="' + r.id + '">افتح واتساب</button>' +
          (isManager() ? '<button class="btn btn-ghost btn-danger-text" data-action="rem.cancel" data-id="' + r.id + '">إلغاء</button>' : '') +
          (isManager() ? '<button class="btn btn-ghost btn-danger-text" data-action="rem.del" data-id="' + r.id + '">حذف</button>' : '') +
          '</div>';
      } else if (st === 'sent' || st === 'cancelled') {
        acts = isManager() ? '<div class="rem-acts"><button class="btn btn-ghost btn-danger-text" data-action="rem.del" data-id="' + r.id + '">حذف</button></div>' : '';
      } else if (st === 'opened') {
        acts = '<div class="rem-acts">' +
          '<button class="btn btn-primary" data-action="rem.sent" data-id="' + r.id + '">اتبعتت</button>' +
          '<button class="btn btn-ghost" data-action="rem.open" data-id="' + r.id + '">افتح تاني</button>' +
          (isManager() ? '<button class="btn btn-ghost btn-danger-text" data-action="rem.cancel" data-id="' + r.id + '">إلغاء</button>' : '') +
          '</div>';
      }
      html += '<div class="rem-row">' +
        '<div class="rem-top"><span class="rem-time">' + hhmm(r.scheduled_at) + '</span>' +
          '<span class="rem-name">' + (patientName(r.patient_id, names)) + '</span>' +
          '<span class="rem-st s-' + st + '">' + statusLabel(st) + '</span></div>' +
        '<div class="rem-body">' + escapeHtml(r.body || '') + '</div>' +
        acts +
        '</div>';
    });
    box.innerHTML = html;
  }

  function statusLabel(s) {
    return ({ queued: 'مستنية', opened: 'اتفتحت', sent: 'اتبعتت', failed: 'فشلت', cancelled: 'ملغية' })[s] || s;
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c];
    });
  }

  function rowById(id) {
    return rest('message_queue?select=*&id=eq.' + encodeURIComponent(id)).then(function (rows) {
      return (rows && rows[0]) || null;
    });
  }

  App.actions['rem.open'] = function (el) {
    var id = el.getAttribute('data-id');
    rowById(id).then(function (row) {
      if (!row) return;
      deliver(row).then(function (mode) {
        var phone = '';
        return App.store.getPatient(row.patient_id).then(function (p) {
          phone = waPhone(p && p.phone);
          var url = 'https://wa.me/' + phone + '?text=' + encodeURIComponent(row.body || '');
          if (phone) global.open(url, '_blank');
          else App.toast('مفيش رقم للمريض', 'bad');
          return patchRow(row.id, { status: 'opened', opened_at: new Date().toISOString(), opened_by: who() });
        }).then(function () {
          var manual = (mode && mode.mode === 'manual') || mode === 'manual';
          App.toast(manual ? 'واتساب اتفتح — ابعت الرسالة وبعدين اضغط اتبعتت' : 'اتبعتت', 'ok');
          paint();
        });
      }).catch(function (e) { App.toast(errText(e, 'مش عارف أفتح الرسالة'), 'bad'); });
    }).catch(function (e) { App.toast(errText(e, 'مش عارف أفتح الرسالة'), 'bad'); });
  };

  App.actions['rem.sent'] = function (el) {
    var id = el.getAttribute('data-id');
    patchRow(id, { status: 'sent', sent_at: new Date().toISOString(), sent_by: who() })
      .then(function () { App.toast('اتسجلت اتبعتت', 'ok'); paint(); })
      .catch(function (e) { App.toast(errText(e, 'مش عارف أسجل الإرسال'), 'bad'); });
  };

  App.actions['rem.del'] = function (el) {
    if (!isManager()) { App.toast('حذف الرسالة للمدير بس', 'bad'); return; }
    if (!el.getAttribute('data-ok')) {
      App.askDelete('حذف الرسالة', 'الرسالة هتتشال من طابور الإرسال نهائي ومش هتتبعت.', 'أيوه، احذف الرسالة',
        function () { el.setAttribute('data-ok', '1'); App.actions['rem.del'](el); });
      return;
    }
    rest('message_queue?id=eq.' + encodeURIComponent(el.getAttribute('data-id')), { method: 'DELETE' })
      .then(function () { App.toast('اتحذفت', 'ok'); paint(); })
      .catch(function (e) { App.toast(errText(e, 'مش عارف أحذف الرسالة'), 'bad'); });
  };

  App.actions['rem.cancel'] = function (el) {
    var id = el.getAttribute('data-id');
    patchRow(id, { status: 'cancelled', updated_at: new Date().toISOString() })
      .then(function () { App.toast('اتلغت', 'ok'); paint(); })
      .catch(function (e) { App.toast(errText(e, 'مش عارف ألغي الرسالة'), 'bad'); });
  };

  /* أول رسم للشاشة: الرسم بيحصل بعد ما الشاشة تتحط في الصفحة */
  function maybePaint() {
    var box = document.getElementById('rem-body');
    if (!box || box.getAttribute('data-painted') === '1') return;
    box.setAttribute('data-painted', '1');
    paint();
  }
  var origRender = App.render;
  App.render = function () {
    var out = origRender.apply(this, arguments);
    setTimeout(maybePaint, 0);
    setTimeout(maybePaint, 250);
    return out;
  };
  if (typeof App.afterRender === 'function') {
    var origAfter = App.afterRender;
    App.afterRender = function () {
      var r = origAfter.apply(this, arguments);
      maybePaint();
      return r;
    };
  }
  setInterval(maybePaint, 500);

  injectCss();
})(window);
