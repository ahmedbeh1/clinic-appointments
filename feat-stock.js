/* feat-stock.js — الصلاحيات لكل موظف + PIN + المخزون (أصناف، دفعات، حركات)
   -------------------------------------------------------------------------
   ملف مستقل: بيضيف شاشة المخزون (#/stock)، وكارت «الصلاحيات» في الإعدادات،
   وتبديل الموظف بالـPIN على الجهاز المشترك.
   الحماية الحقيقية على السيرفر: RLS بيسأل has_perm(وحدة، مستوى) لكل جدول.
   الـPIN بيغيّر مين شغال على الجهاز (العرض والاسم في السجل) — مش بديل عن حساب كل موظف.
   ========================================================================= */
(function (global) {
  'use strict';
  var E = global.Eyada, App = global.App;
  if (!E || !App) return;
  var h = App.h;

  var MODULES = [
    { id: 'patients', label: 'المرضى' },
    { id: 'appointments', label: 'المواعيد' },
    { id: 'money', label: 'الفلوس' },
    { id: 'chart', label: 'خريطة الأسنان' },
    { id: 'media', label: 'الصور والأشعة' },
    { id: 'inventory', label: 'المخزون' },
    { id: 'lab', label: 'المعمل' },
    { id: 'ortho', label: 'التقويم' },
    { id: 'reports', label: 'التقارير' },
    { id: 'settings', label: 'الإعدادات' }
  ];
  var LEVEL_AR = { '': 'ممنوع', view: 'يشوف', manage: 'يتحكم' };

  function rest(path, opts) { return global.SUPA.rest(path, opts || {}); }
  function num(v) { var n = parseFloat(String(v == null ? '' : v).replace(/[^\d.-]/g, '')); return isNaN(n) ? 0 : n; }
  function money(n) { return (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-US'); }
  function errText(e, fb) {
    var m = String((e && (e.message || e.msg)) || '');
    var ar = m.match(/[\u0600-\u06FF][\u0600-\u06FF\s0-9%().،:\-]*/);
    if (ar && ar[0] && ar[0].trim().length > 3) return ar[0].trim();
    if (e && e.status === 403) return 'مش مسموح بالعملية دي';
    return fb;
  }
  function dayAr(d) {
    if (!d) return '—';
    try { return new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Africa/Cairo' }).format(new Date(d + 'T00:00:00')); }
    catch (e) { return String(d); }
  }
  function todayKey() { return E.todayKey(); }
  function daysTo(d) {
    if (!d) return null;
    var a = new Date(todayKey() + 'T00:00:00Z').getTime();
    var b = new Date(String(d).slice(0, 10) + 'T00:00:00Z').getTime();
    return Math.round((b - a) / 86400000);
  }

  /* ------------------------------ الصلاحيات ------------------------------ */
  function perms() { return App.state.perm || {}; }
  function role() { return App.state.role || 'reception'; }
  function can(mod, level) {
    if (role() === 'manager') return true;
    var lv = perms()[mod] || '';
    if (level === 'manage') return lv === 'manage';
    return lv === 'view' || lv === 'manage';
  }
  function loadPerms() {
    if (!(global.SUPA && SUPA.enabled && SUPA.rest)) { App.state.perm = {}; return Promise.resolve({}); }
    var email = (SUPA.email && SUPA.email()) || '';
    if (!email) return Promise.resolve({});
    return rest('staff?select=role,permissions,active,name&email=eq.' + encodeURIComponent(email)).then(function (rows) {
      var r = (rows || [])[0] || {};
      if (r.active === false) {
        /* حساب موقوف: الجلسة المحفوظة على الجهاز لازم تتقفل، مش تفضل شغالة */
        App.state.perm = {};
        App.state.inactive = true;
        try { if (global.OF && OF.drop) {} } catch (e) {}
        try { localStorage.removeItem('eyada_staff_sessions_v1'); } catch (e) {}
        try { if (global.SUPA && SUPA.signOut) SUPA.signOut(); } catch (e) {}
        try { App.toast('حسابك موقوف — كلّم مدير العيادة', 'bad'); } catch (e) {}
        setTimeout(function () { try { location.reload(); } catch (e) {} }, 1200);
        return {};
      }
      App.state.perm = r.permissions || {};
      if (r.name) App.state.staffName = r.name;
      return App.state.perm;
    }).catch(function () { return App.state.perm || {}; });
  }

  /* ------------------------------ المخزون ------------------------------ */
  var STOCK = { items: null, at: 0 };
  function loadItems(fresh) {
    if (!fresh && STOCK.items && (Date.now() - STOCK.at) < 20000) return Promise.resolve(STOCK.items);
    return rest('rpc/inventory_list', { method: 'POST', body: {} }).then(function (rows) {
      var list = Array.isArray(rows) ? rows : (rows && rows.inventory_list) || [];
      if (Array.isArray(rows) && rows[0] && rows[0].inventory_list) list = rows[0].inventory_list;
      STOCK.items = list || [];
      STOCK.at = Date.now();
      return STOCK.items;
    }).catch(function (e) {
      /* لو الدالة مش موجودة بعد، نقرا الجدول مباشرة ونحسب الرصيد من الدفعات */
      return rest('inventory_items?select=*&order=name.asc').then(function (items) {
        STOCK.items = (items || []).map(function (i) { return Object.assign({}, i, { qty: null }); });
        STOCK.at = Date.now();
        return STOCK.items;
      }).catch(function () { throw e; });
    });
  }

  App.views.stock = function () {
    if (!can('inventory', 'view')) return '<div class="card"><h2 class="sec">المخزون</h2><p class="hint">المخزون مش من صلاحياتك — كلّم المدير.</p></div>';
    var box = '<section class="card"><h2 class="sec">المخزون</h2>' +
      '<p class="hint">الرصيد = مجموع الدفعات − الصادر. كل صرف بيتسجل حركة باسم اللي عملها، فمفيش رصيد بيتعدل بالإيد.</p>' +
      '<div id="stock-list"><p class="hint">بيتحمّل…</p></div>' +
      (can('inventory', 'manage') ? '<button class="btn btn-primary btn-block" data-action="stock.new">+ صنف جديد</button>' : '') +
      '</section>';
    setTimeout(paintStock, 30);
    return box;
  };

  function paintStock() {
    var box = document.getElementById('stock-list');
    if (!box) return;
    loadItems().then(function (items) {
      if (!items.length) { box.innerHTML = '<p class="hint">مفيش أصناف لسه. ابدأ بصنف واحد.</p>'; return; }
      box.innerHTML = items.map(function (i) {
        var qty = i.qty == null ? '—' : money(i.qty);
        var low = i.qty != null && Number(i.qty) <= Number(i.min_qty || 0);
        var exp = i.nearest_expiry ? daysTo(i.nearest_expiry) : null;
        var expTxt = exp == null ? '' : (exp < 0 ? ' · صلاحية فاتت' : (exp <= 30 ? (' · باقي ' + exp + ' يوم للصلاحية') : ''));
        return '<div class="pay-row" style="flex-wrap:wrap;row-gap:6px">' +
          '<div style="flex:1 1 100%;min-width:0"><span>' + h(i.name) + (i.unit ? ' <small>(' + h(i.unit) + ')</small>' : '') + '</span>' +
          '<small style="display:block;margin-top:2px">' +
          'الرصيد ' + h(qty) + (low ? ' · <b style="color:#B45309">تحت الحد الأدنى (' + money(i.min_qty) + ')</b>' : '') + h(expTxt) +
          '</small></div>' +
          (can('inventory', 'manage') ? '<button class="mini" data-action="stock.in" data-id="' + h(i.id) + '">استلام</button>' +
            '<button class="mini" data-action="stock.out" data-id="' + h(i.id) + '">صرف</button>' +
            '<button class="mini" data-action="stock.edit" data-id="' + h(i.id) + '">تعديل</button>' : '') +
          '</div>';
      }).join('');
    }).catch(function (e) {
      box.innerHTML = '<p class="hint hint-bad">' + h(errText(e, 'مش قادر أقرا المخزون')) + '</p>';
    });
  }

  function itemOf(id) {
    return (STOCK.items || []).filter(function (i) { return i.id === id; })[0] || null;
  }

  App.actions['stock.new'] = function () {
    if (!can('inventory', 'manage')) return App.toast('مش مسموح', 'bad');
    App.openSheet('صنف جديد',
      '<label class="field"><span>الاسم</span><input id="st-name" placeholder="مثال: مخدر موضعي"></label>' +
      '<label class="field"><span>الوحدة</span><input id="st-unit" value="علبة"></label>' +
      '<label class="field"><span>الحد الأدنى للتنبيه</span><input id="st-min" type="number" inputmode="decimal" min="0" step="1" value="0"></label>' +
      '<label class="field"><span>سعر الشراء (ج)</span><input id="st-cost" type="number" inputmode="decimal" min="0" step="1" value="0"></label>' +
      '<label class="field"><span>سعر البيع (ج)</span><input id="st-sale" type="number" inputmode="decimal" min="0" step="1" value="0"></label>',
      { footer: '<button class="btn btn-primary btn-block" data-action="stock.save">حفظ الصنف</button>' });
  };

  App.actions['stock.save'] = function (el) {
    if (!can('inventory', 'manage')) return App.toast('مش مسموح', 'bad');
    var name = String((document.getElementById('st-name') || {}).value || '').trim();
    if (!name) return App.toast('اكتب اسم الصنف', 'bad');
    var row = {
      id: (global.crypto && crypto.randomUUID) ? crypto.randomUUID() : ('it_' + Date.now()),
      name: name,
      unit: String((document.getElementById('st-unit') || {}).value || '').trim() || 'علبة',
      min_qty: num((document.getElementById('st-min') || {}).value),
      cost_price: num((document.getElementById('st-cost') || {}).value),
      sale_price: num((document.getElementById('st-sale') || {}).value)
    };
    if (el) el.disabled = true;
    rest('inventory_items?on_conflict=id', { method: 'POST', body: [row], prefer: 'resolution=merge-duplicates,return=representation' })
      .then(function () { App.closeSheet(); App.toast('الصنف اتحفظ'); STOCK.at = 0; paintStock(); })
      .catch(function (e) { if (el) el.disabled = false; App.toast(errText(e, 'مش قادر أحفظ الصنف'), 'bad'); });
  };

  function itemSheet(id, mode) {
    var it = itemOf(id) || {};
    var t = mode === 'in' ? 'استلام دفعة' : (mode === 'out' ? 'صرف من المخزون' : 'تعديل صنف');
    var body = '<p class="hint">' + h(it.name || '') + ' · الرصيد ' + (it.qty == null ? '—' : money(it.qty)) + '</p>' +
      (mode === 'in'
        ? '<label class="field"><span>الكمية</span><input id="st-qty" type="number" inputmode="decimal" min="1" step="1" value="1"></label>' +
          '<label class="field"><span>تاريخ الصلاحية</span><input id="st-exp" type="date"></label>' +
          '<label class="field"><span>رقم التشغيلة (اختياري)</span><input id="st-batch"></label>' +
          '<label class="field"><span>سعر الوحدة (ج)</span><input id="st-ucost" type="number" inputmode="decimal" min="0" step="1" value="' + (it.cost_price || 0) + '"></label>'
        : mode === 'out'
          ? '<label class="field"><span>الكمية</span><input id="st-qty" type="number" inputmode="decimal" min="1" step="1" value="1"></label>' +
            '<label class="field"><span>السبب (اختياري)</span><input id="st-reason" placeholder="استخدام في جلسة"></label>'
          : '<label class="field"><span>الاسم</span><input id="st-name" value="' + h(it.name || '') + '"></label>' +
            '<label class="field"><span>الحد الأدنى</span><input id="st-min" type="number" inputmode="decimal" min="0" step="1" value="' + (it.min_qty || 0) + '"></label>' +
            '<label class="field"><span>سعر البيع (ج)</span><input id="st-sale" type="number" inputmode="decimal" min="0" step="1" value="' + (it.sale_price || 0) + '"></label>');
    App.openSheet(t, body, {
      footer: '<button class="btn btn-primary btn-block" data-action="stock.do" data-id="' + h(id) + '" data-mode="' + h(mode) + '">' +
        (mode === 'in' ? 'سجّل الاستلام' : mode === 'out' ? 'سجّل الصرف' : 'احفظ') + '</button>'
   -------------------------------------------------------------------------
   ملف مستقل: بيضيف شاشة المخزون (#/stock)، وكارت «الصلاحيات» في الإعدادات،
   وتبديل الموظف بالـPIN على الجهاز المشترك.
   الحماية الحقيقية على السيرفر: RLS بيسأل has_perm(وحدة، مستوى) لكل جدول.
   الـPIN بيغيّر مين شغال على الجهاز (العرض والاسم في السجل) — مش بديل عن حساب كل موظف.
   ========================================================================= */
(function (global) {
  'use strict';
  var E = global.Eyada, App = global.App;
  if (!E || !App) return;
  var h = App.h;

  var MODULES = [
    { id: 'patients', label: 'المرضى' },
    { id: 'appointments', label: 'المواعيد' },
    { id: 'money', label: 'الفلوس' },
    { id: 'chart', label: 'خريطة الأسنان' },
    { id: 'media', label: 'الصور والأشعة' },
    { id: 'inventory', label: 'المخزون' },
    { id: 'lab', label: 'المعمل' },
    { id: 'ortho', label: 'التقويم' },
    { id: 'reports', label: 'التقارير' },
    { id: 'settings', label: 'الإعدادات' }
  ];
  var LEVEL_AR = { '': 'ممنوع', view: 'يشوف', manage: 'يتحكم' };

  function rest(path, opts) { return global.SUPA.rest(path, opts || {}); }
  function num(v) { var n = parseFloat(String(v == null ? '' : v).replace(/[^\d.-]/g, '')); return isNaN(n) ? 0 : n; }
  function money(n) { return (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-US'); }
  function errText(e, fb) {
    var m = String((e && (e.message || e.msg)) || '');
    var ar = m.match(/[\u0600-\u06FF][\u0600-\u06FF\s0-9%().،:\-]*/);
    if (ar && ar[0] && ar[0].trim().length > 3) return ar[0].trim();
    if (e && e.status === 403) return 'مش مسموح بالعملية دي';
    return fb;
  }
  function dayAr(d) {
    if (!d) return '—';
    try { return new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Africa/Cairo' }).format(new Date(d + 'T00:00:00')); }
    catch (e) { return String(d); }
  }
  function todayKey() { return E.todayKey(); }
  function daysTo(d) {
    if (!d) return null;
    var a = new Date(todayKey() + 'T00:00:00Z').getTime();
    var b = new Date(String(d).slice(0, 10) + 'T00:00:00Z').getTime();
    return Math.round((b - a) / 86400000);
  }

  /* ------------------------------ الصلاحيات ------------------------------ */
  function perms() { return App.state.perm || {}; }
  function role() { return App.state.role || 'reception'; }
  function can(mod, level) {
    if (role() === 'manager') return true;
    var lv = perms()[mod] || '';
    if (level === 'manage') return lv === 'manage';
    return lv === 'view' || lv === 'manage';
  }
  function loadPerms() {
    if (!(global.SUPA && SUPA.enabled && SUPA.rest)) { App.state.perm = {}; return Promise.resolve({}); }
    var email = (SUPA.email && SUPA.email()) || '';
    if (!email) return Promise.resolve({});
    return rest('staff?select=role,permissions,active,name&email=eq.' + encodeURIComponent(email)).then(function (rows) {
      var r = (rows || [])[0] || {};
      if (r.active === false) {
        /* حساب موقوف: الجلسة المحفوظة على الجهاز لازم تتقفل، مش تفضل شغالة */
        App.state.perm = {};
        App.state.inactive = true;
        try { if (global.OF && OF.drop) {} } catch (e) {}
        try { localStorage.removeItem('eyada_staff_sessions_v1'); } catch (e) {}
        try { if (global.SUPA && SUPA.signOut) SUPA.signOut(); } catch (e) {}
        try { App.toast('حسابك موقوف — كلّم مدير العيادة', 'bad'); } catch (e) {}
        setTimeout(function () { try { location.reload(); } catch (e) {} }, 1200);
        return {};
      }
      App.state.perm = r.permissions || {};
      if (r.name) App.state.staffName = r.name;
      return App.state.perm;
    }).catch(function () { return App.state.perm || {}; });
  }

  /* ------------------------------ المخزون ------------------------------ */
  var STOCK = { items: null, at: 0 };
  function loadItems(fresh) {
    if (!fresh && STOCK.items && (Date.now() - STOCK.at) < 20000) return Promise.resolve(STOCK.items);
    return rest('rpc/inventory_list', { method: 'POST', body: {} }).then(function (rows) {
      var list = Array.isArray(rows) ? rows : (rows && rows.inventory_list) || [];
      if (Array.isArray(rows) && rows[0] && rows[0].inventory_list) list = rows[0].inventory_list;
      STOCK.items = list || [];
      STOCK.at = Date.now();
      return STOCK.items;
    }).catch(function (e) {
      /* لو الدالة مش موجودة بعد، نقرا الجدول مباشرة ونحسب الرصيد من الدفعات */
      return rest('inventory_items?select=*&order=name.asc').then(function (items) {
        STOCK.items = (items || []).map(function (i) { return Object.assign({}, i, { qty: null }); });
        STOCK.at = Date.now();
        return STOCK.items;
      }).catch(function () { throw e; });
    });
  }

  App.views.stock = function () {
    if (!can('inventory', 'view')) return '<div class="card"><h2 class="sec">المخزون</h2><p class="hint">المخزون مش من صلاحياتك — كلّم المدير.</p></div>';
    var box = '<section class="card"><h2 class="sec">المخزون</h2>' +
      '<p class="hint">الرصيد = مجموع الدفعات − الصادر. كل صرف بيتسجل حركة باسم اللي عملها، فمفيش رصيد بيتعدل بالإيد.</p>' +
      '<div id="stock-list"><p class="hint">بيتحمّل…</p></div>' +
      (can('inventory', 'manage') ? '<button class="btn btn-primary btn-block" data-action="stock.new">+ صنف جديد</button>' : '') +
      '<button class="btn btn-ghost btn-block" data-action="stock.report">تقارير المخزون</button>' +
      '<button class="btn btn-ghost btn-block" data-action="stock.log">سجل الحركات</button>' +
      (can('inventory', 'manage') ? '<button class="btn btn-ghost btn-block" data-action="stock.suppliers">الموردين</button>' : '') +
      '</section>';
    setTimeout(paintStock, 30);
    return box;
  };

  function paintStock() {
    var box = document.getElementById('stock-list');
    if (!box) return;
    loadItems().then(function (items) {
      if (!items.length) { box.innerHTML = '<p class="hint">مفيش أصناف لسه. ابدأ بصنف واحد.</p>'; return; }
      box.innerHTML = items.map(function (i) {
        var qty = i.qty == null ? '—' : money(i.qty);
        var low = i.qty != null && Number(i.qty) <= Number(i.min_qty || 0);
        var exp = i.nearest_expiry ? daysTo(i.nearest_expiry) : null;
        var expTxt = exp == null ? '' : (exp < 0 ? ' · صلاحية فاتت' : (exp <= 30 ? (' · باقي ' + exp + ' يوم للصلاحية') : ''));
        return '<div class="pay-row" style="flex-wrap:wrap;row-gap:6px">' +
          '<div style="flex:1 1 100%;min-width:0"><span>' + h(i.name) + (i.unit ? ' <small>(' + h(i.unit) + ')</small>' : '') + '</span>' +
          '<small style="display:block;margin-top:2px">' +
          'الرصيد ' + h(qty) + (low ? ' · <b style="color:#B45309">تحت الحد الأدنى (' + money(i.min_qty) + ')</b>' : '') + h(expTxt) +
          '</small></div>' +
          '<button class="mini" data-action="stock.open" data-id="' + h(i.id) + '">تفاصيل</button>' +
          (can('inventory', 'manage') ? '<button class="mini" data-action="stock.in" data-id="' + h(i.id) + '">استلام</button>' +
            '<button class="mini" data-action="stock.out" data-id="' + h(i.id) + '">صرف</button>' +
            '<button class="mini" data-action="stock.edit" data-id="' + h(i.id) + '">تعديل</button>' : '') +
          '</div>';
      }).join('');
    }).catch(function (e) {
      box.innerHTML = '<p class="hint hint-bad">' + h(errText(e, 'مش قادر أقرا المخزون')) + '</p>';
    });
  }

  function itemOf(id) {
    return (STOCK.items || []).filter(function (i) { return i.id === id; })[0] || null;
  }

  App.actions['stock.new'] = function () {
    if (!can('inventory', 'manage')) return App.toast('مش مسموح', 'bad');
    App.openSheet('صنف جديد',
      '<label class="field"><span>الاسم</span><input id="st-name" placeholder="مثال: مخدر موضعي"></label>' +
      '<label class="field"><span>الوحدة</span><input id="st-unit" value="علبة"></label>' +
      '<label class="field"><span>الحد الأدنى للتنبيه</span><input id="st-min" type="number" inputmode="decimal" min="0" step="1" value="0"></label>' +
      '<label class="field"><span>سعر الشراء (ج)</span><input id="st-cost" type="number" inputmode="decimal" min="0" step="1" value="0"></label>' +
      '<label class="field"><span>سعر البيع (ج)</span><input id="st-sale" type="number" inputmode="decimal" min="0" step="1" value="0"></label>',
      { footer: '<button class="btn btn-primary btn-block" data-action="stock.save">حفظ الصنف</button>' });
  };

  App.actions['stock.save'] = function (el) {
    if (!can('inventory', 'manage')) return App.toast('مش مسموح', 'bad');
    var name = String((document.getElementById('st-name') || {}).value || '').trim();
    if (!name) return App.toast('اكتب اسم الصنف', 'bad');
    var row = {
      id: (global.crypto && crypto.randomUUID) ? crypto.randomUUID() : ('it_' + Date.now()),
      name: name,
      unit: String((document.getElementById('st-unit') || {}).value || '').trim() || 'علبة',
      min_qty: num((document.getElementById('st-min') || {}).value),
      cost_price: num((document.getElementById('st-cost') || {}).value),
      sale_price: num((document.getElementById('st-sale') || {}).value)
    };
    if (el) el.disabled = true;
    rest('inventory_items?on_conflict=id', { method: 'POST', body: [row], prefer: 'resolution=merge-duplicates,return=representation' })
      .then(function () { App.closeSheet(); App.toast('الصنف اتحفظ'); STOCK.at = 0; paintStock(); })
      .catch(function (e) { if (el) el.disabled = false; App.toast(errText(e, 'مش قادر أحفظ الصنف'), 'bad'); });
  };

  function itemSheet(id, mode) {
    var it = itemOf(id) || {};
    loadSups().then(function (sups) {
    var supOpts = '<option value="">— بدون —</option>' + (sups || []).map(function (sp) {
      return '<option value="' + h(sp.id) + '"' + (it.supplier_id === sp.id ? ' selected' : '') + '>' + h(sp.name) + '</option>';
    }).join('');
    var t = mode === 'in' ? 'استلام دفعة' : (mode === 'out' ? 'صرف من المخزون' : 'تعديل صنف');
    var body = '<p class="hint">' + h(it.name || '') + ' · الرصيد ' + (it.qty == null ? '—' : money(it.qty)) + '</p>' +
      (mode === 'in'
        ? '<label class="field"><span>الكمية</span><input id="st-qty" type="number" inputmode="decimal" min="1" step="1" value="1"></label>' +
          '<label class="field"><span>تاريخ الصلاحية</span><input id="st-exp" type="date"></label>' +
          '<label class="field"><span>رقم التشغيلة (اختياري)</span><input id="st-batch"></label>' +
          '<label class="field"><span>سعر الوحدة (ج)</span><input id="st-ucost" type="number" inputmode="decimal" min="0" step="1" value="' + (it.cost_price || 0) + '"></label>' +
          '<label class="field"><span>المورد</span><select id="st-supplier">' + supOpts + '</select></label>'
        : mode === 'out'
          ? '<label class="field"><span>الكمية</span><input id="st-qty" type="number" inputmode="decimal" min="1" step="1" value="1"></label>' +
            '<label class="field"><span>السبب (اختياري)</span><input id="st-reason" placeholder="استخدام في جلسة"></label>'
          : '<label class="field"><span>الاسم</span><input id="st-name" value="' + h(it.name || '') + '"></label>' +
            '<label class="field"><span>التصنيف</span><input id="st-cat" value="' + h(it.category || '') + '"></label>' +
            '<label class="field"><span>الحد الأدنى</span><input id="st-min" type="number" inputmode="decimal" min="0" step="1" value="' + (it.min_qty || 0) + '"></label>' +
            '<label class="field"><span>سعر الشراء (ج)</span><input id="st-cost" type="number" inputmode="decimal" min="0" step="1" value="' + (it.cost_price || 0) + '"></label>' +
            '<label class="field"><span>سعر البيع (ج)</span><input id="st-sale" type="number" inputmode="decimal" min="0" step="1" value="' + (it.sale_price || 0) + '"></label>' +
            '<label class="field"><span>المورد</span><select id="st-supplier">' + supOpts + '</select></label>');
    App.openSheet(t, body, {
      footer: '<button class="btn btn-primary btn-block" data-action="stock.do" data-id="' + h(id) + '" data-mode="' + h(mode) + '">' +
        (mode === 'in' ? 'سجّل الاستلام' : mode === 'out' ? 'سجّل الصرف' : 'احفظ') + '</button>' +
        (mode === 'edit' ? '<button class="btn btn-ghost btn-block" data-action="stock.archive" data-id="' + h(id) + '">أرشفة الصنف (يختفي من القائمة)</button>' : '')
    });
    });
  }
  App.actions['stock.in'] = function (el) { itemSheet(el.getAttribute('data-id'), 'in'); };
  App.actions['stock.out'] = function (el) { itemSheet(el.getAttribute('data-id'), 'out'); };
  App.actions['stock.edit'] = function (el) { itemSheet(el.getAttribute('data-id'), 'edit'); };

  App.actions['stock.do'] = function (el) {
    if (!can('inventory', 'manage')) return App.toast('مش مسموح', 'bad');
    var id = el.getAttribute('data-id'), mode = el.getAttribute('data-mode');
    if (el) el.disabled = true;
    var p;
    if (mode === 'in') {
      var qty = num((document.getElementById('st-qty') || {}).value);
      if (!(qty > 0)) { if (el) el.disabled = false; return App.toast('اكتب كمية أكبر من صفر', 'bad'); }
      var batch = {
        id: (global.crypto && crypto.randomUUID) ? crypto.randomUUID() : ('bt_' + Date.now()),
        item_id: id, qty: qty,
        expiry_date: (document.getElementById('st-exp') || {}).value || null,
        batch_no: (document.getElementById('st-batch') || {}).value || null,
        unit_cost: num((document.getElementById('st-ucost') || {}).value),
        supplier_id: (document.getElementById('st-supplier') || {}).value || null,
        received_at: todayKey()
      };
      p = rest('stock_batches?on_conflict=id', { method: 'POST', body: [batch], prefer: 'resolution=merge-duplicates,return=representation' })
        .then(function () {
          return rest('stock_movements', { method: 'POST', body: [{ item_id: id, kind: 'in', qty: qty, reason: 'استلام', created_by: (SUPA.email && SUPA.email()) || '' }], prefer: 'return=minimal' });
        });
    } else if (mode === 'out') {
      var q2 = num((document.getElementById('st-qty') || {}).value);
      if (!(q2 > 0)) { if (el) el.disabled = false; return App.toast('اكتب كمية أكبر من صفر', 'bad'); }
      p = rest('stock_movements', {
        method: 'POST',
        body: [{ item_id: id, kind: 'out', qty: q2, reason: (document.getElementById('st-reason') || {}).value || '', created_by: (SUPA.email && SUPA.email()) || '' }],
        prefer: 'return=minimal'
      });
    } else {
      var patch = {
        name: String((document.getElementById('st-name') || {}).value || '').trim(),
        category: String((document.getElementById('st-cat') || {}).value || '').trim() || null,
        min_qty: num((document.getElementById('st-min') || {}).value),
        cost_price: num((document.getElementById('st-cost') || {}).value),
        sale_price: num((document.getElementById('st-sale') || {}).value),
        supplier_id: (document.getElementById('st-supplier') || {}).value || null
      };
      if (!patch.name) { if (el) el.disabled = false; return App.toast('الاسم مينفعش يبقى فاضي', 'bad'); }
      p = rest('inventory_items?id=eq.' + encodeURIComponent(id), { method: 'PATCH', body: patch, prefer: 'return=representation' });
    }
    p.then(function () { App.closeSheet(); App.toast('اتحفظ'); STOCK.at = 0; paintStock(); })
      .catch(function (e) { if (el) el.disabled = false; App.toast(errText(e, 'مش قادر أحفظ الحركة'), 'bad'); });
  };

  /* ------------------------------ تفاصيل الصنف وسجله ------------------------------ */
  function batchesOf(id) {
    return rest('stock_batches?select=*&item_id=eq.' + encodeURIComponent(id) + '&order=expiry_date.asc.nullslast&limit=100');
  }
  function movesOf(id, limit) {
    return rest('stock_movements?select=*&item_id=eq.' + encodeURIComponent(id) + '&order=created_at.desc&limit=' + (limit || 20));
  }
  var KIND_AR = { in: 'استلام', out: 'صرف', adjust: 'تسوية', return: 'مرتجع', damaged: 'تالف' };

  App.actions['stock.open'] = function (el) {
    var id = el.getAttribute('data-id');
    var it = itemOf(id);
    if (!it) return App.toast('الصنف مش موجود', 'bad');
    Promise.all([batchesOf(id), movesOf(id, 12)]).then(function (r) {
      var batches = r[0] || [], moves = r[1] || [];
      var val = (Number(it.qty) || 0) * (Number(it.cost_price) || 0);
      App.openSheet('صنف · ' + (it.name || ''),
        '<p class="hint">الرصيد ' + h(it.qty == null ? '—' : money(it.qty)) + ' ' + h(it.unit || '') +
        (it.min_qty ? ' · الحد الأدنى ' + money(it.min_qty) : '') +
        ' · قيمة الرصيد ' + money(val) + ' ج</p>' +
        '<h3 class="sec">الدفعات (' + batches.length + ')</h3>' +
        (batches.length ? batches.map(function (b) {
          var d = b.expiry_date ? daysTo(b.expiry_date) : null;
          return '<div class="pay-row"><span>دفعة ' + h(b.batch_no || '—') + ' · ' + money(b.qty) + '</span>' +
            '<small>' + (b.expiry_date ? 'صلاحية ' + h(dayAr(b.expiry_date)) + (d != null && d < 0 ? ' · <b style="color:#B00020">فاتت</b>' : (d != null && d <= 30 ? ' · باقي ' + d + ' يوم' : '')) : 'بدون صلاحية') +
            ' · استلام ' + h(dayAr(b.received_at)) + '</small></div>';
        }).join('') : '<p class="hint">مفيش دفعات.</p>') +
        '<h3 class="sec">آخر الحركات</h3>' +
        (moves.length ? moves.map(function (m) {
          return '<div class="pay-row"><span>' + h(KIND_AR[m.kind] || m.kind) + ' · ' + money(m.qty) + '</span>' +
            '<small>' + h(dayAr(String(m.created_at || '').slice(0, 10))) + (m.reason ? ' · ' + h(m.reason) : '') + (m.created_by ? ' · ' + h(m.created_by) : '') + '</small></div>';
        }).join('') : '<p class="hint">مفيش حركات.</p>'),
        { footer: can('inventory', 'manage')
          ? '<button class="btn btn-ghost btn-block" data-action="stock.in" data-id="' + h(id) + '">استلام دفعة</button>' +
            '<button class="btn btn-ghost btn-block" data-action="stock.out" data-id="' + h(id) + '">صرف</button>' +
            '<button class="btn btn-ghost btn-block" data-action="stock.edit" data-id="' + h(id) + '">تعديل الصنف</button>'
          : '' });
    }).catch(function (e) { App.toast(errText(e, 'مش قادر أقرا تفاصيل الصنف'), 'bad'); });
  };

  App.actions['stock.log'] = function () {
    if (!can('inventory', 'view')) return App.toast('مش مسموح', 'bad');
    rest('stock_movements?select=*&order=created_at.desc&limit=100').then(function (rows) {
      loadItems().then(function (items) {
        var byId = {}; (items || []).forEach(function (i) { byId[i.id] = i.name; });
        var list = rows || [];
        App.openSheet('سجل حركات المخزون',
          '<p class="hint">آخر ' + list.length + ' حركة. كل حركة مربوطة بصنف وباللي عملها.</p>' +
          (list.length ? list.map(function (m) {
            return '<div class="pay-row"><span>' + h(byId[m.item_id] || 'صنف') + ' · ' + h(KIND_AR[m.kind] || m.kind) + ' ' + money(m.qty) + '</span>' +
              '<small>' + h(dayAr(String(m.created_at || '').slice(0, 10))) + (m.reason ? ' · ' + h(m.reason) : '') + (m.created_by ? ' · ' + h(m.created_by) : '') + '</small></div>';
          }).join('') : '<p class="hint">مفيش حركات لسه.</p>'));
      });
    }).catch(function (e) { App.toast(errText(e, 'مش قادر أقرا الحركات'), 'bad'); });
  };

  App.actions['stock.report'] = function () {
    if (!can('inventory', 'view')) return App.toast('مش مسموح', 'bad');
    loadItems(true).then(function (items) {
      var low = [], expSoon = [], expGone = [], value = 0, saleValue = 0;
      (items || []).forEach(function (i) {
        var q = Number(i.qty) || 0;
        value += q * (Number(i.cost_price) || 0);
        saleValue += q * (Number(i.sale_price) || 0);
        if (i.qty != null && q <= Number(i.min_qty || 0)) low.push(i);
        if (i.nearest_expiry) {
          var d = daysTo(i.nearest_expiry);
          if (d != null && d < 0) expGone.push(i);
          else if (d != null && d <= 30) expSoon.push(i);
        }
      });
      function line(i, extra) {
        return '<div class="pay-row"><span>' + h(i.name) + '</span><small>الرصيد ' + money(i.qty) + (extra ? ' · ' + extra : '') + '</small></div>';
      }
      App.openSheet('تقارير المخزون',
        '<h3 class="sec">قيمة المخزون</h3>' +
        '<p class="hint">بسعر الشراء ' + money(value) + ' ج · بسعر البيع ' + money(saleValue) + ' ج · عدد الأصناف ' + (items || []).length + '</p>' +
        '<h3 class="sec">تحت الحد الأدنى (' + low.length + ')</h3>' +
        (low.length ? low.map(function (i) { return line(i, 'الحد ' + money(i.min_qty)); }).join('') : '<p class="hint">كله فوق الحد.</p>') +
        '<h3 class="sec">قربت تنتهي — ٣٠ يوم (' + expSoon.length + ')</h3>' +
        (expSoon.length ? expSoon.map(function (i) { return line(i, 'صلاحية ' + dayAr(i.nearest_expiry)); }).join('') : '<p class="hint">مفيش.</p>') +
        '<h3 class="sec">صلاحيتها فاتت (' + expGone.length + ')</h3>' +
        (expGone.length ? expGone.map(function (i) { return line(i, 'صلاحية ' + dayAr(i.nearest_expiry)); }).join('') : '<p class="hint">مفيش.</p>'));
    }).catch(function (e) { App.toast(errText(e, 'مش قادر أعمل التقرير'), 'bad'); });
  };

  /* ------------------------------ الموردين ------------------------------ */
  var SUPS = { list: null, at: 0 };
  function loadSups(fresh) {
    if (!fresh && SUPS.list && (Date.now() - SUPS.at) < 30000) return Promise.resolve(SUPS.list);
    return rest('suppliers?select=*&order=name.asc').then(function (r) { SUPS.list = r || []; SUPS.at = Date.now(); return SUPS.list; });
  }
  App.actions['stock.suppliers'] = function () {
    if (!can('inventory', 'manage')) return App.toast('مش مسموح', 'bad');
    loadSups(true).then(function (list) {
      App.openSheet('الموردين',
        '<p class="hint">المورد بيتحدد على الصنف أو على دفعة الاستلام.</p>' +
        (list.length ? list.map(function (s) {
          return '<div class="pay-row"><span>' + h(s.name) + '</span>' +
            '<small>' + h(s.phone || 'بدون تليفون') + '</small>' +
            '<button class="mini" data-action="stock.supEdit" data-id="' + h(s.id) + '">تعديل</button>' +
            '<button class="mini" data-action="stock.supDel" data-id="' + h(s.id) + '">حذف</button></div>';
        }).join('') : '<p class="hint">مفيش موردين.</p>'),
        { footer: '<button class="btn btn-primary btn-block" data-action="stock.supNew">+ مورد جديد</button>' });
    }).catch(function (e) { App.toast(errText(e, 'مش قادر أقرا الموردين'), 'bad'); });
  };
  App.actions['stock.supNew'] = function () {
    App.openSheet('مورد جديد',
      '<label class="field"><span>الاسم</span><input id="sup-name"></label>' +
      '<label class="field"><span>التليفون</span><input id="sup-phone" inputmode="tel"></label>' +
      '<label class="field"><span>ملاحظات</span><input id="sup-notes"></label>',
      { footer: '<button class="btn btn-primary btn-block" data-action="stock.supSave">حفظ</button>' });
  };
  App.actions['stock.supEdit'] = function (el) {
    var id = el.getAttribute('data-id');
    loadSups().then(function (list) {
      var s = list.filter(function (x) { return x.id === id; })[0];
      if (!s) return App.toast('المورد مش موجود', 'bad');
      App.openSheet('تعديل مورد',
        '<label class="field"><span>الاسم</span><input id="sup-name" value="' + h(s.name || '') + '"></label>' +
        '<label class="field"><span>التليفون</span><input id="sup-phone" inputmode="tel" value="' + h(s.phone || '') + '"></label>' +
        '<label class="field"><span>ملاحظات</span><input id="sup-notes" value="' + h(s.notes || '') + '"></label>',
        { footer: '<button class="btn btn-primary btn-block" data-action="stock.supSave" data-id="' + h(id) + '">حفظ</button>' });
    });
  };
  App.actions['stock.supSave'] = function (el) {
    if (!can('inventory', 'manage')) return App.toast('مش مسموح', 'bad');
    var id = el.getAttribute('data-id');
    var name = String((document.getElementById('sup-name') || {}).value || '').trim();
    if (!name) return App.toast('اكتب اسم المورد', 'bad');
    var row = { name: name, phone: String((document.getElementById('sup-phone') || {}).value || '').trim(), notes: String((document.getElementById('sup-notes') || {}).value || '').trim() };
    if (el) el.disabled = true;
    var req = id
      ? rest('suppliers?id=eq.' + encodeURIComponent(id), { method: 'PATCH', body: row, prefer: 'return=representation' })
      : rest('suppliers', { method: 'POST', body: [row], prefer: 'return=representation' });
    req.then(function () { App.closeSheet(); App.toast('المورد اتحفظ'); SUPS.at = 0; App.actions['stock.suppliers'](); })
      .catch(function (e) { if (el) el.disabled = false; App.toast(errText(e, 'مش قادر أحفظ المورد'), 'bad'); });
  };
  App.actions['stock.supDel'] = function (el) {
    if (!can('inventory', 'manage')) return App.toast('مش مسموح', 'bad');
    var id = el.getAttribute('data-id');
    rest('suppliers?id=eq.' + encodeURIComponent(id), { method: 'DELETE', prefer: 'return=minimal' })
      .then(function () { App.toast('المورد اتحذف'); SUPS.at = 0; App.actions['stock.suppliers'](); })
      .catch(function (e) { App.toast(errText(e, 'مش قادر أحذف المورد'), 'bad'); });
  };

  App.actions['stock.archive'] = function (el) {
    if (!can('inventory', 'manage')) return App.toast('مش مسموح', 'bad');
    var id = el.getAttribute('data-id');
    rest('inventory_items?id=eq.' + encodeURIComponent(id), { method: 'PATCH', body: { active: false }, prefer: 'return=representation' })
      .then(function () { App.closeSheet(); App.toast('الصنف اتأرشف'); STOCK.at = 0; paintStock(); })
      .catch(function (e) { App.toast(errText(e, 'مش قادر أأرشف الصنف'), 'bad'); });
  };

  /* ------------------------------ الصلاحيات: شاشة المدير ------------------------------ */
  function staffCard() {
    if (!can('settings', 'manage')) return '';
    return '<section class="card" id="perm-card"><h2 class="sec">الصلاحيات والموظفين</h2>' +
      '<p class="hint">كل موظف ليه صلاحية لكل وحدة: ممنوع / يشوف / يتحكم. المدير دايمًا معاه كل حاجة. الـPIN بيستخدم للتبديل السريع على جهاز الاستقبال.</p>' +
      '<div id="perm-list"><p class="hint">بيتحمّل…</p></div></section>';
  }
  function paintPermCard() {
    var box = document.getElementById('perm-list');
    if (!box) return;
    rest('rpc/staff_list', { method: 'POST', body: {} }).then(function (r) {
      var list = Array.isArray(r) ? r : (r && r.staff_list) || [];
      if (!list.length) { box.innerHTML = '<p class="hint">مفيش موظفين مسجلين.</p>'; return; }
      box.innerHTML = list.map(function (s) {
        var pm = s.permissions || {};
        var rows = MODULES.map(function (m) {
          var lv = s.role === 'manager' ? 'manage' : (pm[m.id] || '');
          return '<label class="field" style="margin:0"><span style="font-size:.8rem">' + h(m.label) + '</span>' +
            '<select data-perm-email="' + h(s.email) + '" data-perm-mod="' + h(m.id) + '"' + (s.role === 'manager' ? ' disabled' : '') + '>' +
            ['', 'view', 'manage'].map(function (k) { return '<option value="' + k + '"' + (lv === k ? ' selected' : '') + '>' + LEVEL_AR[k] + '</option>'; }).join('') +
            '</select></label>';
        }).join('');
        return '<div class="pay-row" style="flex-wrap:wrap;row-gap:6px;border-bottom:1px solid #eee;padding-bottom:8px">' +
          '<div style="flex:1 1 100%;min-width:0"><span>' + h(s.name || s.email) + '</span>' +
          '<small style="display:block;margin-top:2px">' + h(s.email) + ' · ' + h(s.role === 'manager' ? 'مدير' : s.role === 'doctor' ? 'دكتور' : 'استقبال') +
          (s.active === false ? ' · <b style="color:#B00020">موقوف</b>' : '') + (s.has_pin ? ' · عنده PIN' : ' · مفيش PIN') + '</small></div>' +
          '<div style="flex:1 1 100%;display:grid;grid-template-columns:1fr 1fr;gap:6px">' + rows + '</div>' +
          '<button class="mini" data-action="perm.save" data-email="' + h(s.email) + '">حفظ صلاحياته</button>' +
          '<button class="mini" data-action="perm.pin" data-email="' + h(s.email) + '">' + (s.has_pin ? 'تغيير PIN' : 'تحديد PIN') + '</button>' +
          '<button class="mini" data-action="perm.toggle" data-email="' + h(s.email) + '" data-active="' + (s.active === false ? '0' : '1') + '">' +
          (s.active === false ? 'تفعيل' : 'إيقاف') + '</button></div>';
      }).join('');
    }).catch(function (e) {
      box.innerHTML = '<p class="hint hint-bad">' + h(errText(e, 'مش قادر أقرا الموظفين')) + '</p>';
    });
  }

  App.actions['perm.save'] = function (el) {
    if (!can('settings', 'manage')) return App.toast('مش مسموح', 'bad');
    var email = el.getAttribute('data-email');
    var out = {};
    Array.prototype.forEach.call(document.querySelectorAll('[data-perm-email="' + email.replace(/"/g, '') + '"]'), function (sel) {
      var mod = sel.getAttribute('data-perm-mod');
      var v = sel.value;
      if (v) out[mod] = v;
    });
    if (el) el.disabled = true;
    rest('staff?email=eq.' + encodeURIComponent(email), { method: 'PATCH', body: { permissions: out }, prefer: 'return=representation' })
      .then(function () { App.toast('الصلاحيات اتحفظت'); if (el) el.disabled = false; loadPerms(); })
      .catch(function (e) { if (el) el.disabled = false; App.toast(errText(e, 'مش قادر أحفظ الصلاحيات'), 'bad'); });
  };

  App.actions['perm.toggle'] = function (el) {
    if (!can('settings', 'manage')) return App.toast('مش مسموح', 'bad');
    var email = el.getAttribute('data-email');
    var makeActive = el.getAttribute('data-active') === '0';
    rest('staff?email=eq.' + encodeURIComponent(email), { method: 'PATCH', body: { active: makeActive }, prefer: 'return=representation' })
      .then(function () { App.toast(makeActive ? 'اتفعّل' : 'اتوقف'); paintPermCard(); })
      .catch(function (e) { App.toast(errText(e, 'مش قادر أعدّل'), 'bad'); });
  };

  App.actions['perm.pin'] = function (el) {
    var email = el.getAttribute('data-email');
    App.openSheet('PIN · ' + email,
      '<label class="field"><span>PIN (٤ أرقام على الأقل)</span><input id="pin-val" inputmode="numeric" type="password" autocomplete="new-password"></label>' +
      '<p class="hint">الـPIN بيتخزن مشفّر على السيرفر. بيستخدم للتبديل السريع بين الموظفين على نفس الجهاز.</p>',
      { footer: '<button class="btn btn-primary btn-block" data-action="perm.pinSave" data-email="' + h(email) + '">حفظ الـPIN</button>' });
  };
  App.actions['perm.pinSave'] = function (el) {
    var email = el.getAttribute('data-email');
    var pin = String((document.getElementById('pin-val') || {}).value || '').trim();
    if (!/^[0-9]{4,}$/.test(pin)) return App.toast('الـPIN لازم ٤ أرقام على الأقل', 'bad');
    if (el) el.disabled = true;
    rest('rpc/set_staff_pin', { method: 'POST', body: { p_email: email, p_pin: pin } })
      .then(function () { App.closeSheet(); App.toast('الـPIN اتحفظ'); paintPermCard(); })
      .catch(function (e) { if (el) el.disabled = false; App.toast(errText(e, 'مش قادر أحفظ الـPIN'), 'bad'); });
  };

  /* ------------------------------ جلسة الموظف الحقيقية ------------------------------
     كل موظف بيدخل بكلمة السر مرة واحدة على الجهاز، وبنحفظ الـrefresh token بتاعه.
     بعد كده الـPIN بيفتح جلسة الموظف نفسه (مش تبديل اسم): السيرفر بيرجع توكن بحساب
     الموظف ده، فـRLS بيحمي بجده لأن الجلسة جلسة الموظف. */
  var SESS_KEY = 'eyada_staff_sessions_v1';
  function sessAll() { try { return JSON.parse(localStorage.getItem(SESS_KEY) || '{}'); } catch (e) { return {}; } }
  function sessSave(email, refresh) {
    if (!email || !refresh) return;
    try { var m = sessAll(); m[String(email).toLowerCase()] = refresh; localStorage.setItem(SESS_KEY, JSON.stringify(m)); } catch (e) {}
  }
  function sessGet(email) { var m = sessAll(); return m[String(email).toLowerCase()] || ''; }
  function hookTokens() {
    if (!global.SUPA || SUPA.__sessHooked) return;
    var orig = SUPA.setTokens;
    SUPA.setTokens = function (j) {
      var out = orig.apply(SUPA, arguments);
      try {
        var em = (SUPA.email && SUPA.email()) || '';
        /* وقت الدخول الإيميل بيتحفظ بعد التوكن، فبنقراه من التوكن نفسه */
        if (!em && j && j.access_token) {
          try {
            var pl = JSON.parse(atob(String(j.access_token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
            em = pl.email || '';
          } catch (e2) {}
        }
        if (em && j && j.refresh_token) sessSave(em, j.refresh_token);
      } catch (e) {}
      return out;
    };
    SUPA.__sessHooked = true;
  }
  function openStaffSession(email) {
    var rt = sessGet(email);
    if (!rt) return Promise.reject({ noSession: true });
    return fetch(SUPA.url + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPA.key },
      body: JSON.stringify({ refresh_token: rt })
    }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok || !j || !j.access_token) throw new Error('الجلسة انتهت — الموظف يدخل بكلمة السر مرة واحدة');
        SUPA.setTokens(j);
        /* التوكن بيتغير مع كل تجديد — بنحفظ الجديد وإلا التبديل الجاي يفشل */
        sessSave(email, j.refresh_token);
        try { localStorage.setItem('eyada_supa_email', email); } catch (e) {}
        return j;
      });
    });
  }

  /* ------------------------------ مين شغال؟ (PIN) ------------------------------ */
  App.actions['who.open'] = function () {
    /* بنحفظ توكن الموظف الحالي دلوقتي: لو دخل بكلمة السر، الجلسة دي بتاعته وبتبقى متاحة للتبديل بالـPIN */
    try {
      var me = (global.SUPA && SUPA.email && SUPA.email()) || '';
      var rt = localStorage.getItem('eyada_supa_refresh') || '';
      if (me && rt) sessSave(me, rt);
    } catch (e) {}
    rest('rpc/staff_pin_list', { method: 'POST', body: {} }).then(function (r) {
      var list = Array.isArray(r) ? r : (r && r.staff_pin_list) || [];
      if (!list.length) return App.toast('مفيش موظفين مسجلين', 'bad');
      App.openSheet('مين شغال دلوقتي؟',
        '<label class="field"><span>الموظف</span><select id="who-email">' +
        list.filter(function (s) { return s.active !== false; }).map(function (s) {
          return '<option value="' + h(s.email) + '">' + h(s.name || s.email) + ' · ' + h(s.role === 'manager' ? 'مدير' : s.role === 'doctor' ? 'دكتور' : 'استقبال') + '</option>';
        }).join('') + '</select></label>' +
        '<label class="field"><span>PIN</span><input id="who-pin" inputmode="numeric" type="password" autocomplete="off"></label>' +
        '<p class="hint">الـPIN بيفتح جلسة الموظف نفسه على السيرفر، فالصلاיחيات بتتطبق بحسابه. أول مرة على الجهاز ده الموظف يدخل بكلمة السر مرة واحدة، وبعدها الـPIN يكفي.</p>',
        { footer: '<button class="btn btn-primary btn-block" data-action="who.check">تأكيد</button>' });
    }).catch(function (e) { App.toast(errText(e, 'مش قادر أقرا الموظفين'), 'bad'); });
  };
  App.actions['who.check'] = function (el) {
    var email = (document.getElementById('who-email') || {}).value || '';
    var pin = String((document.getElementById('who-pin') || {}).value || '').trim();
    if (!pin) return App.toast('اكتب الـPIN', 'bad');
    if (el) el.disabled = true;
    rest('rpc/verify_staff_pin', { method: 'POST', body: { p_email: email, p_pin: pin } }).then(function (r) {
      var res = Array.isArray(r) ? r[0] : r;
      if (!res || !res.ok) {
        if (el) el.disabled = false;
        var why = res && res.reason;
        return App.toast(why === 'no_pin' ? 'الموظف ده مفيش له PIN — المدير يحدده' : why === 'inactive' ? 'الموظف موقوف' : 'الـPIN غلط', 'bad');
      }
      /* الـPIN اتأكد من السيرفر — بنفتح جلسة الموظف نفسه بدل ما نبدّل الاسم بس */
      App.toast('بيتم فتح جلسة ' + (res.name || res.email) + '…');
      openStaffSession(res.email).then(function () {
        /* اسم الموظف في الواجهة لازم يتبع الجلسة الجديدة، مش يفضل اسم اللي قبله */
        try {
          var so = JSON.parse(localStorage.getItem('eyada_session_v1') || '{}');
          if (so && typeof so === 'object') {
            if (res.name) so.name = res.name;
            if (res.role) so.role = res.role;
            localStorage.setItem('eyada_session_v1', JSON.stringify(so));
          }
        } catch (e) {}
        App.closeSheet();
        location.reload();
      }).catch(function (e) {
        if (el) el.disabled = false;
        if (e && e.noSession) {
          return App.toast('الموظف ده ما دخلش بكلمة السر على الجهاز ده قبل كده — يدخل مرة واحدة وبعدها الـPIN يكفي', 'bad');
        }
        App.toast(errText(e, 'مش قادر أفتح جلسة الموظف'), 'bad');
      });
    }).catch(function (e) { if (el) el.disabled = false; App.toast(errText(e, 'مش قادر أتحقق من الـPIN'), 'bad'); });
  };

  /* ------------------------------ الحقن ------------------------------ */
  function injectSettings() {
    if (String(location.hash || '').indexOf('#/settings') !== 0) return;
    var host = document.querySelector('main') || document.body;
    if (!host) return;
    var old = document.getElementById('perm-card');
    if (old) old.parentNode.removeChild(old);
    var wrap = document.createElement('div');
    wrap.innerHTML = staffCard() +
      '<section class="card"><h2 class="sec">الوحدات</h2>' +
      '<p class="hint">المخزون والمعمل والتقويم ليهم شاشات لوحدهم.</p>' +
      '<button class="btn btn-ghost btn-block" data-action="go.stock">المخزون</button>' +
      '<button class="btn btn-ghost btn-block" data-action="go.lab">المعمل</button>' +
      '<button class="btn btn-ghost btn-block" data-action="go.ortho">التقويم</button>' +
      '<button class="btn btn-ghost btn-block" data-action="who.open">مين شغال دلوقتي؟</button></section>';
    host.appendChild(wrap);
    paintPermCard();
  }
  App.actions['go.stock'] = function () { App.go('/stock'); };
  App.actions['go.lab'] = function () { App.go('/lab'); };
  App.actions['go.ortho'] = function () { App.go('/ortho'); };

  function boot() {
    hookTokens();
    loadPerms().then(function () { try { if (App.render) App.render(); } catch (e) {} });
    var prev = App.afterRender;
    App.afterRender = function () {
      if (prev) prev.apply(this, arguments);
      try { injectSettings(); } catch (e) {}
    };
  }
  if (App.booted) setTimeout(boot, 0); else setTimeout(boot, 400);

  global.ClinicPerm = { can: can, loadPerms: loadPerms, modules: MODULES };
})(window);
