/* ============================================================
   Dento Pro — الدخول والأدوار والصلاحيات
   ============================================================ */
(function () {
  'use strict';

  var KEY = 'dentopro.session';

  var ROLES = {
    manager: { label: 'مدير', pin: '1234', desc: 'كل حاجة: تقارير، نسب الأطباء، إعدادات' },
    doctor: { label: 'دكتور', pin: '2345', desc: 'المرضى والأسنان والخطة والروشتات' },
    reception: { label: 'استقبال', pin: '3456', desc: 'المواعيد والمرضى والتحصيل — من غير نسبة الدكتور' },
    viewer: { label: 'مشاهد', pin: '4567', desc: 'قراءة فقط للمواعيد والملفات' }
  };

  var PERM = {
    manager: ['today', 'calendar', 'patients', 'patient', 'money', 'rx', 'inventory', 'lab', 'ortho', 'reports', 'more'],
    doctor: ['today', 'calendar', 'patients', 'patient', 'money', 'rx', 'inventory', 'lab', 'ortho', 'reports', 'more'],
    reception: ['today', 'calendar', 'patients', 'patient', 'money', 'rx', 'inventory', 'lab', 'more'],
    viewer: ['today', 'calendar', 'patients', 'patient', 'rx', 'inventory', 'lab', 'ortho', 'more']
  };

  function read() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (s && s.role && ROLES[s.role]) return s;
    } catch (e) {}
    return null;
  }

  var S = read();

  var AUTH = {
    ROLES: ROLES,
    session: function () { return S; },
    ok: function () { return !!S; },
    role: function () { return S ? S.role : null; },
    label: function () { return S ? ROLES[S.role].label : ''; },
    can: function (view) {
      if (!S) return false;
      return (PERM[S.role] || []).indexOf(view) >= 0;
    },
    isManager: function () { return S && S.role === 'manager'; },
    canSeeShare: function () { return S && (S.role === 'manager' || S.role === 'doctor'); },
    canWrite: function () { return S && S.role !== 'viewer'; },
    login: function (role, pin) {
      if (!ROLES[role]) return 'اختار الدور';
      if (String(pin) !== ROLES[role].pin) return 'الكود غلط';
      S = { role: role, at: Date.now() };
      try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {}
      return '';
    },
    logout: function () {
      S = null;
      try { localStorage.removeItem(KEY); } catch (e) {}
    },
    loginHTML: function () {
      var tiles = Object.keys(ROLES).map(function (k) {
        var r = ROLES[k];
        return '<button class="role-tile" data-action="pick-role" data-id="' + k + '">' +
          '<span class="rt-ico">' + roleIcon(k) + '</span>' +
          '<b>' + r.label + '</b><span>' + r.desc + '</span></button>';
      }).join('');
      return '<div class="login-wrap">' +
        '<div class="login-card">' +
        '<div class="login-logo"><svg viewBox="0 0 64 74" width="46" height="53"><path d="M32 2c6-2 13-2 18 2 6 5 9 12 9 20 0 6-2 10-4 14-2 4-2 7-1 11 2 8 1 16-3 20-4 3-7 0-9-5-2-6-4-10-6-12-1-1-3-1-4 0-2 2-4 6-6 12-2 5-5 8-9 5-4-4-5-12-3-20 1-4 1-7-1-11-2-4-4-8-4-14 0-8 3-15 9-20 5-4 12-4 18-2z" fill="#E9B44C"/></svg></div>' +
        '<div class="login-title">Dento Pro</div>' +
        '<div class="login-sub">ادخل بدورك وكود الدخول</div>' +
        '<div class="role-grid">' + tiles + '</div>' +
        '<div id="pin-box" class="pin-box hidden">' +
        '<div class="pin-role" id="pin-role"></div>' +
        '<input id="pin-input" class="pin-input" type="password" inputmode="numeric" maxlength="6" placeholder="••••" autocomplete="off">' +
        '<button class="btn gold block" data-action="do-login">دخول</button>' +
        '<div class="pin-err" id="pin-err"></div>' +
        '</div>' +
        '<div class="login-hint">أكواد التجربة: مدير 1234 · دكتور 2345 · استقبال 3456 · مشاهد 4567</div>' +
        '</div></div>';
    }
  };

  function roleIcon(k) {
    var s = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"';
    if (k === 'manager') return '<svg ' + s + '><path d="M12 3 4 7v5c0 4.4 3.4 7.6 8 9 4.6-1.4 8-4.6 8-9V7z"/><path d="m9 12 2 2 4-4"/></svg>';
    if (k === 'doctor') return '<svg ' + s + '><path d="M12 3c2-.6 4.2-.4 5.6 1 1.6 1.5 2.4 3.6 2.4 5.8 0 1.7-.5 2.9-1.1 4-.6 1.2-.7 2-.4 3.1.5 2.2.2 4.3-.9 5.1-1.2.9-2 0-2.5-1.4-.6-1.7-1.2-3-1.9-3.5-.5-.4-1.4-.4-1.9 0-.7.5-1.3 1.8-1.9 3.5-.5 1.4-1.3 2.3-2.5 1.4-1.1-.8-1.4-2.9-.9-5.1.3-1.1.2-1.9-.4-3.1-.6-1.1-1.1-2.3-1.1-4 0-2.2.8-4.3 2.4-5.8C7.8 2.6 10 2.4 12 3z"/></svg>';
    if (k === 'reception') return '<svg ' + s + '><rect x="3" y="4.5" width="18" height="16.5" rx="3.2"/><path d="M8 2.8v3.4M16 2.8v3.4M3 9.6h18"/></svg>';
    return '<svg ' + s + '><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/></svg>';
  }

  window.AUTH = AUTH;

  /* اختيار الدور وكتابة الكود */
  var pendingRole = null;
  window.AUTH.pickRole = function (role) {
    pendingRole = role;
    var box = document.getElementById('pin-box');
    var rl = document.getElementById('pin-role');
    var err = document.getElementById('pin-err');
    if (box) box.classList.remove('hidden');
    if (rl) rl.textContent = 'الدخول كـ ' + ROLES[role].label;
    if (err) err.textContent = '';
    var inp = document.getElementById('pin-input');
    if (inp) { inp.value = ''; inp.focus(); }
    Array.prototype.forEach.call(document.querySelectorAll('.role-tile'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-id') === role);
    });
  };
  window.AUTH.pendingRole = function () { return pendingRole; };
})();
