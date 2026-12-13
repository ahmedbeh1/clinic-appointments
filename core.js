/* =========================================================================
   core.js — قواعد الشغل: أرقام التليفون، توقيت مصر، الحالات، نص الرسايل
   ========================================================================= */

(function (global) {
  'use strict';

  /* ------------------------------ الأرقام ------------------------------ */
  var AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
  var FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

  function toLatinDigits(s) {
    return String(s == null ? '' : s).replace(/[٠-٩۰-۹]/g, function (ch) {
      var i = AR_DIGITS.indexOf(ch);
      if (i < 0) i = FA_DIGITS.indexOf(ch);
      return i < 0 ? ch : String(i);
    });
  }

  /**
   * تطبيع رقم التليفون المصري.
   * بيقبل: 01033525111 / +201033525111 / 00201033525111 / 0100 335 2511 / أرقام عربية
   * بيرجّع: { ok, e164: '+201033525111', display: '010 3352 5111', kind: 'mobile'|'landline'|'' }
   */
  function normalizePhone(input) {
    var raw = toLatinDigits(input).trim();
    var digits = raw.replace(/[^\d+]/g, '');
    if (digits.indexOf('+') > 0) digits = digits.replace(/\+/g, '');
    if (digits.indexOf('00') === 0) digits = digits.slice(2);
    if (digits.indexOf('+20') === 0) digits = digits.slice(3);
    else if (digits.indexOf('20') === 0 && digits.length >= 11) digits = digits.slice(2);
    if (digits.charAt(0) === '0') digits = digits.slice(1);

    var result = { ok: false, e164: '', display: raw, kind: '' };
    if (!/^\d+$/.test(digits)) return result;

    // موبايل: 1 + 9 أرقام (010/011/012/015)
    if (/^1[0125]\d{8}$/.test(digits)) {
      result.ok = true;
      result.kind = 'mobile';
      result.e164 = '+20' + digits;
      result.display = '0' + digits.slice(0, 2) + ' ' + digits.slice(2, 6) + ' ' + digits.slice(6);
      return result;
    }
    // أرضي: كود محافظة (2،3،4x،5x..) + باقي الرقم
    if (/^[2-9]\d{7,8}$/.test(digits)) {
      result.ok = true;
      result.kind = 'landline';
      result.e164 = '+20' + digits;
      result.display = '0' + digits;
      return result;
    }
    return result;
  }

  // مفتاح المقارنة: نفس الرقم بأي كتابة يبقى نفس المفتاح.
  function phoneKey(input) {
    var n = normalizePhone(input);
    return n.ok ? n.e164 : toLatinDigits(input).replace(/\D/g, '');
  }

  function waNumber(input) {
    var n = normalizePhone(input);
    return (n.ok ? n.e164 : toLatinDigits(input).replace(/\D/g, '')).replace(/\D/g, '');
  }

  /* --------------------------- توقيت مصر والتوقيت الصيفي ---------------------------
     مصر بترجع التوقيت الصيفي من آخر جمعة في أبريل الساعة 00:00
     لحد آخر خميس في أكتوبر الساعة 24:00 (قانون 34 لسنة 2023).
     UTC+2 شتوي (EET) / UTC+3 صيفي (EEST).
     كل الحسابات بتتعمل على توقيت مصر مش على توقيت جهاز المستخدم،
     عشان لو فتح التطبيق من بره مصر المواعيد تفضل صح.
  ------------------------------------------------------------------------------- */
  var CAIRO = 'Africa/Cairo';

  function lastWeekdayOfMonth(year, month, weekday) { // month: 0-11, weekday: 0=الأحد
    var d = new Date(Date.UTC(year, month + 1, 0));
    while (d.getUTCDay() !== weekday) d.setUTCDate(d.getUTCDate() - 1);
    return d.getUTCDate();
  }

  // لحظة بداية التوقيت الصيفي (UTC) لسنة معينة
  function dstStartUTC(year) {
    var day = lastWeekdayOfMonth(year, 3, 5); // آخر جمعة في أبريل
    return Date.UTC(year, 3, day, 0, 0, 0) - 2 * 3600 * 1000; // 00:00 بتوقيت EET
  }

  // لحظة نهاية التوقيت الصيفي (UTC): آخر خميس في أكتوبر 24:00 = جمعة 00:00 EEST
  function dstEndUTC(year) {
    var day = lastWeekdayOfMonth(year, 9, 4); // آخر خميس في أكتوبر
    return Date.UTC(year, 9, day + 1, 0, 0, 0) - 3 * 3600 * 1000;
  }

  function cairoOffsetMinutes(instant) {
    var t = (instant instanceof Date ? instant : new Date(instant)).getTime();
    var year = new Date(t + 2 * 3600 * 1000).getUTCFullYear();
    var start = dstStartUTC(year);
    var end = dstEndUTC(year);
    return (t >= start && t < end) ? 180 : 120;
  }

  function cairoIsDst(instant) { return cairoOffsetMinutes(instant) === 180; }

  // تحويل لحظة (Date) لأجزاء بتوقيت مصر
  function cairoParts(instant) {
    var d = instant instanceof Date ? instant : new Date(instant);
    var off = cairoOffsetMinutes(d);
    var shifted = new Date(d.getTime() + off * 60000);
    return {
      year: shifted.getUTCFullYear(),
      month: shifted.getUTCMonth() + 1,
      day: shifted.getUTCDate(),
      hour: shifted.getUTCHours(),
      minute: shifted.getUTCMinutes(),
      weekday: shifted.getUTCDay(),
      offset: off
    };
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function dateKeyFromParts(p) { return p.year + '-' + pad(p.month) + '-' + pad(p.day); }

  function todayKey(instant) { return dateKeyFromParts(cairoParts(instant || new Date())); }

  function timeKeyFromParts(p) { return pad(p.hour) + ':' + pad(p.minute); }

  // من تاريخ ووقت بتوقيت مصر للحظة UTC حقيقية
  function cairoToInstant(dateStr, timeStr) {
    var dp = dateStr.split('-').map(Number);
    var tp = (timeStr || '00:00').split(':').map(Number);
    var guessOffset = 120;
    var t = Date.UTC(dp[0], dp[1] - 1, dp[2], tp[0], tp[1], 0) - guessOffset * 60000;
    var off = cairoOffsetMinutes(t);
    t = Date.UTC(dp[0], dp[1] - 1, dp[2], tp[0], tp[1], 0) - off * 60000;
    return new Date(t);
  }

  var AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
    'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  var AR_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

  function partsFromDateKey(dateStr) {
    var dp = dateStr.split('-').map(Number);
    var wd = new Date(Date.UTC(dp[0], dp[1] - 1, dp[2])).getUTCDay();
    return { year: dp[0], month: dp[1], day: dp[2], weekday: wd };
  }

  // "الجمعة ١١ ديسمبر" بأرقام لاتينية
  function formatDateAr(dateStr, opts) {
    opts = opts || {};
    var p = partsFromDateKey(dateStr);
    var txt = AR_DAYS[p.weekday] + ' ' + p.day + ' ' + AR_MONTHS[p.month - 1];
    if (opts.withYear) txt += ' ' + p.year;
    return txt;
  }

  function formatTimeAr(timeStr) {
    var tp = (timeStr || '00:00').split(':').map(Number);
    var h = tp[0], m = tp[1];
    var suffix = h < 12 ? 'ص' : 'م';
    var h12 = h % 12; if (h12 === 0) h12 = 12;
    return h12 + ':' + pad(m) + ' ' + suffix;
  }

  function addDaysKey(dateStr, days) {
    var p = partsFromDateKey(dateStr);
    var d = new Date(Date.UTC(p.year, p.month - 1, p.day));
    d.setUTCDate(d.getUTCDate() + days);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }

  function addMinutesToTime(timeStr, minutes) {
    var tp = (timeStr || '00:00').split(':').map(Number);
    var total = tp[0] * 60 + tp[1] + minutes;
    var dayShift = Math.floor(total / 1440);
    total = ((total % 1440) + 1440) % 1440;
    return {
      time: pad(Math.floor(total / 60)) + ':' + pad(total % 60),
      dayShift: dayShift
    };
  }

  function diffMinutesFromNow(dateStr, timeStr) {
    var inst = cairoToInstant(dateStr, timeStr);
    return Math.round((inst.getTime() - Date.now()) / 60000);
  }

  function relativeDayLabel(dateStr, now) {
    var today = todayKey(now);
    if (dateStr === today) return 'النهاردة';
    if (dateStr === addDaysKey(today, 1)) return 'بكرة';
    if (dateStr === addDaysKey(today, -1)) return 'امبارح';
    return formatDateAr(dateStr);
  }

  /* ------------------------------ الحالات ------------------------------ */
  var STATUSES = [
    { id: 'booked', label: 'محجوز', short: 'محجوز', cls: 'st-booked' },
    { id: 'confirmed', label: 'مؤكد', short: 'مؤكد', cls: 'st-confirmed' },
    { id: 'arrived', label: 'وصل', short: 'وصل', cls: 'st-arrived' },
    { id: 'done', label: 'خلص', short: 'خلص', cls: 'st-done' },
    { id: 'no_show', label: 'مجاش', short: 'مجاش', cls: 'st-noshow' },
    { id: 'cancelled', label: 'ملغي', short: 'ملغي', cls: 'st-cancelled' }
  ];

  function statusMeta(id) {
    for (var i = 0; i < STATUSES.length; i++) if (STATUSES[i].id === id) return STATUSES[i];
    return STATUSES[0];
  }

  var NO_SHOW_REASONS = [
    'مردش على التليفون',
    'قال إنه مش هيجي',
    'اتأخر أكتر من نص ساعة',
    'عنده ظرف طارئ'
  ];

  /* --------------------------- أنواع الزيارة --------------------------- */
  // الأسعار والمدد افتراضية وقابلة للتعديل من الإعدادات.
  var DEFAULT_VISIT_TYPES = [
    { id: 'vt_new', name: 'كشف أول مرة', minutes: 30, price: 200 },
    { id: 'vt_follow', name: 'إعادة كشف', minutes: 20, price: 100 },
    { id: 'vt_filling', name: 'حشو', minutes: 45, price: 400 },
    { id: 'vt_clean', name: 'تنظيف جير', minutes: 40, price: 500 },
    { id: 'vt_extract', name: 'خلع', minutes: 30, price: 300 },
    { id: 'vt_root', name: 'حشو عصب', minutes: 90, price: 1200 },
    { id: 'vt_crown', name: 'تركيب تلبيسة', minutes: 60, price: 2500 },
    { id: 'vt_ortho', name: 'جلسة تقويم', minutes: 30, price: 600 },
    { id: 'vt_xray', name: 'أشعة', minutes: 15, price: 100 }
  ];

  function visitTypeById(types, id) {
    var list = types && types.length ? types : DEFAULT_VISIT_TYPES;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return list[0];
  }

  /* --------------------------- الأدوار --------------------------- */
  var ROLES = {
    reception: {
      id: 'reception',
      label: 'استقبال',
      can: { book: true, editPatients: true, changeStatus: true, message: true,
        settings: true, clinicalNotes: false, delete: true, deletePatient: false }
    },
    doctor: {
      id: 'doctor',
      label: 'دكتور',
      can: { book: false, editPatients: false, changeStatus: true, message: false,
        settings: false, clinicalNotes: true, delete: false, deletePatient: false }
    },
    manager: {
      id: 'manager',
      label: 'مدير العيادة',
      can: { book: true, editPatients: true, changeStatus: true, message: true,
        settings: true, clinicalNotes: true, delete: true, deletePatient: true }
    }
  };

  function roleCan(roleId, action) {
    var r = ROLES[roleId] || ROLES.reception;
    return !!(r.can && r.can[action]);
  }

  /* --------------------------- نص الرسايل --------------------------- */
  function clinicSignature(settings) {
    /* مفيش اسم بديل من الكود: لو الاسم مش موجود النص بيطلع من غير توقيع،
       والشاشات اللي بتبعت للمريض بتمنع الإرسال أصلاً */
    return (settings && String(settings.clinicName || '').trim()) || '';
  }

  function buildMessage(kind, ctx) {
    var s = clinicSignature(ctx.settings);
    var name = ctx.patientName || 'حضرتك';
    var doc = ctx.doctorName ? ' مع ' + ctx.doctorName : '';
    var dateTxt = ctx.date ? relativeDayLabel(ctx.date) : '';
    var timeTxt = ctx.time ? formatTimeAr(ctx.time) : '';
    var when = [dateTxt, timeTxt].filter(Boolean).join(' الساعة ');
    var typeTxt = ctx.visitType ? ' (' + ctx.visitType + ')' : '';

    if (kind === 'confirm') {
      return 'أهلاً ' + name + '، موعدك' + doc + ' ' + when + typeTxt +
        '. لو الوقت مش مناسب كلمنا نغيّره. — ' + s;
    }
    if (kind === 'reminder') {
      return 'تذكير: ' + name + '، موعدك' + doc + ' ' + when + typeTxt +
        '. مستنيينك. — ' + s;
    }
    if (kind === 'reschedule') {
      return 'أهلاً ' + name + '، اضطّرينا نغيّر موعدك' + doc + '. الموعد الجديد ' + when +
        typeTxt + '. آسفين على الإزعاج. — ' + s;
    }
    if (kind === 'followup') {
      return 'أهلاً ' + name + '، شكراً لزيارتك ' + s +
        '. لو في أي ألم أو سؤال بعد الجلسة كلمنا على نفس الرقم. — ' + s;
    }
    if (kind === 'noshow') {
      return 'أهلاً ' + name + '، كان عندك موعد' + doc + ' ' + when +
        ' ومجيتش. تحب نحجزلك موعد تاني؟ — ' + s;
    }
    return '';
  }

  var MESSAGE_KINDS = [
    { id: 'confirm', label: 'تأكيد' },
    { id: 'reminder', label: 'تذكير' },
    { id: 'reschedule', label: 'تغيير موعد' },
    { id: 'followup', label: 'متابعة' },
    { id: 'noshow', label: 'غياب' }
  ];

  function waLink(phone, text) {
    var num = waNumber(phone);
    return 'https://wa.me/' + num + '?text=' + encodeURIComponent(text || '');
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  global.Eyada = {
    CAIRO: CAIRO,
    toLatinDigits: toLatinDigits,
    normalizePhone: normalizePhone,
    phoneKey: phoneKey,
    waNumber: waNumber,
    cairoOffsetMinutes: cairoOffsetMinutes,
    cairoIsDst: cairoIsDst,
    cairoParts: cairoParts,
    cairoToInstant: cairoToInstant,
    todayKey: todayKey,
    dateKeyFromParts: dateKeyFromParts,
    timeKeyFromParts: timeKeyFromParts,
    addDaysKey: addDaysKey,
    addMinutesToTime: addMinutesToTime,
    diffMinutesFromNow: diffMinutesFromNow,
    formatDateAr: formatDateAr,
    formatTimeAr: formatTimeAr,
    relativeDayLabel: relativeDayLabel,
    STATUSES: STATUSES,
    statusMeta: statusMeta,
    NO_SHOW_REASONS: NO_SHOW_REASONS,
    DEFAULT_VISIT_TYPES: DEFAULT_VISIT_TYPES,
    visitTypeById: visitTypeById,
    ROLES: ROLES,
    roleCan: roleCan,
    MESSAGE_KINDS: MESSAGE_KINDS,
    buildMessage: buildMessage,
    waLink: waLink,
    escapeHtml: escapeHtml
  };
})(typeof window !== 'undefined' ? window : globalThis);
