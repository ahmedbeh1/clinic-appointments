/* ============================================================
   Dento Pro — بيانات تجريبية كاملة
   كل البيانات وهمية ومولّدة حول تاريخ اليوم عشان النسخة تبان حية.
   ============================================================ */
(function () {
  'use strict';

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function addDays(d, n) { var x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }
  function rnd(seed) { var x = Math.sin(seed * 12.9898) * 43758.5453; return x - Math.floor(x); }

  var TODAY = new Date(); TODAY.setHours(0, 0, 0, 0);

  var doctors = [
    { id: 'd1', name: 'د. كريم فؤاد', spec: 'علاج جذور وتجميل', color: '#123C74', share: 0 },
    { id: 'd2', name: 'د. مريم حسن', spec: 'تقويم أسنان', color: '#6B4FBB', share: 40 },
    { id: 'd3', name: 'د. أحمد سامي', spec: 'جراحة وزراعة', color: '#0E8C8C', share: 40 }
  ];

  var visitTypes = [
    { name: 'كشف وتشخيص', dur: 30, price: 150 },
    { name: 'حشو كومبوزيت', dur: 45, price: 700 },
    { name: 'تنظيف وتلميع', dur: 40, price: 550 },
    { name: 'علاج جذور', dur: 90, price: 1800 },
    { name: 'تركيب تاج', dur: 60, price: 3500 },
    { name: 'خلع سن', dur: 30, price: 450 },
    { name: 'زراعة أسنان', dur: 120, price: 12000 },
    { name: 'متابعة تقويم', dur: 30, price: 500 },
    { name: 'أشعة بانوراما', dur: 15, price: 250 },
    { name: 'تبييض أسنان', dur: 60, price: 3000 }
  ];

  /* ---------- المرضى ---------- */
  var raw = [
    ['أحمد محمود عبد الرحمن', 'm', 1988, 'الدقي', ['بنسلين'], 'ضغط مرتفع — تحت الملاحظة'],
    ['منى سعيد إبراهيم', 'f', 1994, 'المهندسين', [], ''],
    ['يوسف خالد الشريف', 'm', 2001, 'فيصل', ['لاتكس'], 'حساسية جلدية من الكاوتش'],
    ['سارة عادل فهمي', 'f', 1990, 'العجوزة', [], ''],
    ['محمد إبراهيم حسن', 'm', 1979, 'الهرم', [], 'سكر نوع 2 — يلتزم بالعلاج'],
    ['هدى مصطفى كامل', 'f', 1985, 'إمبابة', ['أسبرين'], ''],
    ['عمر شريف الديب', 'm', 1997, 'الشيخ زايد', [], ''],
    ['نورا أشرف سليم', 'f', 1999, '6 أكتوبر', [], ''],
    ['كريم فتحي عبد الله', 'm', 1992, 'الدقي', [], ''],
    ['دينا سمير نجيب', 'f', 1987, 'المهندسين', ['بنسلين', 'سلفا'], ''],
    ['طارق حسين علي', 'm', 1974, 'الوراق', [], ''],
    ['مريم جمال زكي', 'f', 2004, 'فيصل', [], 'تقويم شفاف'],
    ['حسام الدين رفعت', 'm', 1969, 'العجوزة', ['بنسلين'], 'قلب — ياخد سيولة'],
    ['ياسمين صبري منصور', 'f', 1996, 'الدقي', [], ''],
    ['مصطفى كمال الدين', 'm', 1983, 'بولاق', [], ''],
    ['رنا وليد فؤاد', 'f', 2000, 'الشيخ زايد', [], ''],
    ['إسلام عاطف مرسي', 'm', 1991, 'الهرم', [], ''],
    ['شيماء رمضان سعد', 'f', 1989, 'إمبابة', ['بنسلين'], ''],
    ['عمرو طلعت حجازي', 'm', 1986, '6 أكتوبر', [], ''],
    ['فاطمة الزهراء أنور', 'f', 1993, 'الدقي', [], ''],
    ['زياد محسن لطفي', 'm', 2008, 'المهندسين', [], ''],
    ['آلاء عبد العزيز شاكر', 'f', 1998, 'فيصل', ['لاتكس'], ''],
    ['محمود عبد المنعم سيد', 'm', 1981, 'العجوزة', [], ''],
    ['رضوى إيهاب عثمان', 'f', 1995, 'الهرم', [], ''],
    ['أحمد سامح الجندي', 'm', 1990, 'الشيخ زايد', [], ''],
    ['سلمى هشام بدوي', 'f', 2002, '6 أكتوبر', [], 'تقويم معدني']
  ];

  var patients = raw.map(function (r, i) {
    var id = 'p' + (i + 1);
    var phone = '010' + String(11223340 + i * 137).slice(0, 8);
    var birth = r[2];
    return {
      id: id,
      name: r[0],
      phone: phone,
      gender: r[1],
      birthYear: birth,
      age: TODAY.getFullYear() - birth,
      area: r[3],
      allergies: r[4],
      chronic: r[5],
      notes: '',
      since: iso(addDays(TODAY, -(30 + Math.floor(rnd(i + 3) * 700)))),
      chart: {},
      plan: []
    };
  });

  function chart(pid, map) {
    var p = patients.filter(function (x) { return x.id === pid; })[0];
    if (p) p.chart = map;
  }

  chart('p1', { '16': 'caries', '26': 'filled', '36': 'rct', '46': 'crown' });
  chart('p2', { '11': 'filled', '21': 'filled', '14': 'caries' });
  chart('p3', { '18': 'missing', '28': 'missing', '38': 'missing', '48': 'missing', '17': 'caries' });
  chart('p4', { '46': 'implant', '45': 'missing' });
  chart('p5', { '36': 'rct', '37': 'crown', '26': 'caries', '25': 'caries' });
  chart('p6', { '11': 'crown', '21': 'crown' });
  chart('p7', { '24': 'caries' });
  chart('p9', { '35': 'filled', '34': 'filled', '33': 'caries' });
  chart('p10', { '47': 'rct', '46': 'rct', '45': 'crown' });
  chart('p12', { '13': 'crown', '23': 'crown', '14': 'filled' });
  chart('p13', { '16': 'missing', '17': 'bridge', '15': 'bridge' });
  chart('p15', { '44': 'caries', '43': 'caries' });
  chart('p18', { '27': 'rct' });
  chart('p22', { '31': 'filled', '41': 'filled' });
  chart('p26', { '12': 'crown', '22': 'crown', '11': 'filled' });

  /* ---------- المواعيد ---------- */
  var appointments = [];
  var aid = 0;
  var times = ['10:00', '10:30', '11:00', '11:30', '12:00', '12:30', '13:00', '16:00', '16:30', '17:00', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00'];

  function addAppt(dayOffset, time, patientIdx, typeIdx, status, doctorIdx) {
    var d = addDays(TODAY, dayOffset);
    var t = visitTypes[typeIdx];
    aid++;
    appointments.push({
      id: 'a' + aid,
      patientId: patients[patientIdx % patients.length].id,
      doctorId: doctors[doctorIdx % doctors.length].id,
      date: iso(d),
      time: time,
      duration: t.dur,
      type: t.name,
      price: t.price,
      status: status,
      notes: ''
    });
  }

  /* اليوم — 9 مواعيد بحالات مختلفة */
  addAppt(0, '10:00', 0, 0, 'done', 0);
  addAppt(0, '10:30', 4, 2, 'done', 0);
  addAppt(0, '11:00', 8, 1, 'done', 0);
  addAppt(0, '11:30', 12, 0, 'no_show', 0);
  addAppt(0, '12:00', 2, 6, 'done', 2);
  addAppt(0, '12:30', 11, 7, 'done', 1);
  addAppt(0, '16:00', 5, 3, 'in_chair', 0);
  addAppt(0, '17:00', 1, 4, 'waiting', 0);
  addAppt(0, '17:30', 15, 1, 'confirmed', 0);
  addAppt(0, '18:30', 19, 9, 'confirmed', 1);
  addAppt(0, '19:30', 23, 0, 'confirmed', 2);

  /* الأيام السابقة في نفس الشهر */
  for (var off = -1; off >= -21; off--) {
    var dow = addDays(TODAY, off).getDay();
    if (dow === 5) continue; /* الجمعة إجازة */
    var count = 2 + Math.floor(rnd(off + 40) * 3);
    for (var k = 0; k < count; k++) {
      var st = rnd(off * 7 + k) > 0.14 ? 'done' : 'no_show';
      addAppt(off, times[(k * 3 + Math.abs(off)) % times.length], Math.abs(off * 5 + k * 3), Math.floor(rnd(off + k + 9) * 10), st, k % 3);
    }
  }

  /* الأيام الجاية */
  for (var off2 = 1; off2 <= 16; off2++) {
    var dow2 = addDays(TODAY, off2).getDay();
    if (dow2 === 5) continue;
    var count2 = 1 + Math.floor(rnd(off2 + 90) * 3);
    for (var k2 = 0; k2 < count2; k2++) {
      addAppt(off2, times[(k2 * 4 + off2) % times.length], Math.abs(off2 * 7 + k2 * 5), Math.floor(rnd(off2 + k2 + 30) * 10), 'confirmed', k2 % 3);
    }
  }

  /* ---------- المدفوعات ---------- */
  var payments = [];
  var pidCounter = 0;
  var methods = ['cash', 'cash', 'cash', 'instapay', 'card'];
  appointments.forEach(function (a, i) {
    if (a.status !== 'done') return;
    pidCounter++;
    var method = methods[Math.floor(rnd(i + 2) * methods.length)];
    var amount = a.price;
    var partial = rnd(i + 77) > 0.78;
    if (partial) amount = Math.round(a.price * 0.5);
    payments.push({
      id: 'pay' + pidCounter,
      patientId: a.patientId,
      appointmentId: a.id,
      date: a.date,
      amount: amount,
      method: method,
      kind: partial ? 'دفعة مقدمة' : 'سداد كامل',
      note: a.type
    });
  });

  /* مقدمات ودفعات إضافية */
  payments.push({ id: 'pay-x1', patientId: 'p4', date: iso(addDays(TODAY, -9)), amount: 6000, method: 'instapay', kind: 'مقدم زراعة', note: 'زراعة سن 46 — الدفعة الأولى' });
  payments.push({ id: 'pay-x2', patientId: 'p12', date: iso(addDays(TODAY, -3)), amount: 4500, method: 'card', kind: 'قسط تقويم', note: 'القسط الشهري' });
  payments.push({ id: 'pay-x3', patientId: 'p26', date: iso(TODAY), amount: 5000, method: 'cash', kind: 'مقدم تقويم', note: 'مقدم خطة التقويم' });
  payments.push({ id: 'pay-x4', patientId: 'p10', date: iso(TODAY), amount: 1800, method: 'instapay', kind: 'سداد كامل', note: 'علاج جذور 47' });
  payments.push({ id: 'pay-x5', patientId: 'p5', date: iso(TODAY), amount: 3500, method: 'cash', kind: 'سداد كامل', note: 'تاج 37' });

  /* ---------- خطط العلاج ---------- */
  function plan(pid, items) {
    var p = patients.filter(function (x) { return x.id === pid; })[0];
    if (!p) return;
    p.plan = items.map(function (it, i) {
      return { id: pid + '-t' + (i + 1), tooth: it[0], procedure: it[1], price: it[2], status: it[3], note: it[4] || '' };
    });
  }

  plan('p1', [
    ['16', 'حشو كومبوزيت', 700, 'done'],
    ['26', 'حشو كومبوزيت', 700, 'inprogress'],
    ['36', 'علاج جذور (3 جلسات)', 1800, 'inprogress'],
    ['46', 'تركيب تاج زيركون', 3500, 'accepted']
  ]);
  plan('p2', [['14', 'حشو تجميلي', 700, 'done'], ['11', 'تبييض أسنان', 3000, 'proposed']]);
  plan('p3', [['17', 'حشو كومبوزيت', 700, 'accepted'], ['18', 'زراعة سن', 12000, 'proposed'], ['28', 'زراعة سن', 12000, 'proposed']]);
  plan('p4', [['46', 'زراعة سن (فك سفلي)', 12000, 'inprogress', 'تمت الجراحة — بانتظار التركيب'], ['45', 'جسر 3 وحدات', 6500, 'proposed']]);
  plan('p5', [['36', 'علاج جذور', 1800, 'done'], ['37', 'تاج بورسلين', 3500, 'done'], ['26', 'حشو كومبوزيت', 700, 'accepted'], ['25', 'حشو كومبوزيت', 700, 'proposed']]);
  plan('p6', [['11', 'تاج زيركون', 3500, 'done'], ['21', 'تاج زيركون', 3500, 'inprogress']]);
  plan('p10', [['47', 'علاج جذور', 1800, 'done'], ['46', 'علاج جذور', 1800, 'done'], ['45', 'تاج بورسلين', 3500, 'accepted']]);
  plan('p13', [['17', 'جسر 3 وحدات', 6500, 'accepted'], ['15', 'تاج جسر', 3500, 'proposed']]);
  plan('p12', [['13', 'تاج زيركون', 3500, 'done'], ['23', 'تاج زيركون', 3500, 'done'], ['14', 'حشو تجميلي', 700, 'done']]);

  /* ---------- الروشتات ---------- */
  var prescriptions = [
    {
      id: 'rx1', patientId: 'p1', doctorId: 'd1', date: iso(addDays(TODAY, -2)),
      diagnosis: 'التهاب حول الضرس 36 — بعد جلسة علاج جذور',
      drugs: [
        { name: 'أوجمنتين 1 جم', dose: 'قرص كل 12 ساعة', days: 5, note: 'بعد الأكل' },
        { name: 'بروفين 400 مجم', dose: 'قرص كل 8 ساعات عند الألم', days: 3, note: 'بعد الأكل' },
        { name: 'غسول كلورهيكسيدين 0.12%', dose: 'مضمضة مرتين يوميًا', days: 7, note: 'متاكلش أو تشرب بعدها نص ساعة' }
      ],
      notes: 'ممنوع المضاد الحيوي لو حصل حساسية — يرجع فورًا.'
    },
    {
      id: 'rx2', patientId: 'p4', doctorId: 'd3', date: iso(addDays(TODAY, -9)),
      diagnosis: 'بعد جراحة زراعة سن 46',
      drugs: [
        { name: 'زيثروماكس 500 مجم', dose: 'قرص مرة يوميًا', days: 3, note: 'قبل الأكل بساعة' },
        { name: 'فولتارين 50 مجم', dose: 'قرص كل 12 ساعة', days: 4, note: '' },
        { name: 'مضمضة هيبوكلوريت 0.05%', dose: 'مضمضة 3 مرات يوميًا', days: 10, note: 'بلطف بدون شطف قوي' }
      ],
      notes: 'كمادات باردة أول 48 ساعة، ممنوع التدخين أسبوعين.'
    },
    {
      id: 'rx3', patientId: 'p5', doctorId: 'd1', date: iso(addDays(TODAY, -6)),
      diagnosis: 'التهاب لثة حاد مع تكلسات',
      drugs: [
        { name: 'فلاجيل 500 مجم', dose: 'قرص كل 8 ساعات', days: 5, note: 'ممنوع مع الكحول' },
        { name: 'بانادول إكسترا', dose: 'قرص كل 8 ساعات عند اللزوم', days: 4, note: '' }
      ],
      notes: ''
    },
    {
      id: 'rx4', patientId: 'p10', doctorId: 'd1', date: iso(addDays(TODAY, -4)),
      diagnosis: 'علاج جذور 47 — جلسة أولى',
      drugs: [
        { name: 'أموكسيسيلين 500 مجم', dose: 'كبسولة كل 8 ساعات', days: 5, note: 'بعد الأكل' },
        { name: 'كاتافلام 50 مجم', dose: 'قرص كل 12 ساعة', days: 3, note: '' }
      ],
      notes: ''
    },
    {
      id: 'rx5', patientId: 'p18', doctorId: 'd1', date: iso(addDays(TODAY, -12)),
      diagnosis: 'ألم ضرس 27 — التهاب عصب',
      drugs: [
        { name: 'بروفين 600 مجم', dose: 'قرص كل 8 ساعات', days: 4, note: 'بعد الأكل' },
        { name: 'أوجمنتين 625 مجم', dose: 'قرص كل 12 ساعة', days: 5, note: '' }
      ],
      notes: 'لو الألم زاد يرجع قبل الميعاد.'
    },
    {
      id: 'rx6', patientId: 'p22', doctorId: 'd1', date: iso(addDays(TODAY, -18)),
      diagnosis: 'حشو تجميلي 31 و41',
      drugs: [{ name: 'بروفين 400 مجم', dose: 'قرص عند الألم', days: 2, note: '' }],
      notes: ''
    },
    {
      id: 'rx7', patientId: 'p13', doctorId: 'd3', date: iso(addDays(TODAY, -15)),
      diagnosis: 'خلع سن 18 — ضرس عقل',
      drugs: [
        { name: 'أوجمنتين 1 جم', dose: 'قرص كل 12 ساعة', days: 5, note: '' },
        { name: 'ميفيناميك أسيد 500', dose: 'كبسولة كل 8 ساعات', days: 3, note: 'بعد الأكل' }
      ],
      notes: 'ممنوع شفط بالمضمضة أول 24 ساعة.'
    },
    {
      id: 'rx8', patientId: 'p26', doctorId: 'd2', date: iso(addDays(TODAY, -1)),
      diagnosis: 'تركيب تقويم معدني — بعد الجلسة الأولى',
      drugs: [
        { name: 'بانادول إكسترا', dose: 'قرص كل 8 ساعات', days: 3, note: '' },
        { name: 'شمع تقويم (Ortho Wax)', dose: 'يوضع على البراكتس عند الاحتكاك', days: 14, note: '' }
      ],
      notes: 'متابعة كل 4 أسابيع.'
    }
  ];

  /* ---------- المخزون ---------- */
  var inventory = [
    { name: 'قفازات لاتكس M', cat: 'مستهلكات', qty: 6, min: 10, unit: 'علبة 100', price: 210, supplier: 'مستلزمات الشفاء', expiry: '' },
    { name: 'كمامات طبية 3 طبقات', cat: 'مستهلكات', qty: 14, min: 6, unit: 'علبة 50', price: 85, supplier: 'مستلزمات الشفاء', expiry: '' },
    { name: 'سرنجات 5 مل', cat: 'مستهلكات', qty: 220, min: 100, unit: 'قطعة', price: 2.5, supplier: 'دلتا ميديكال', expiry: '' },
    { name: 'إبر تخدير 27G', cat: 'مستهلكات', qty: 140, min: 100, unit: 'قطعة', price: 3, supplier: 'دلتا ميديكال', expiry: '2027-08-31' },
    { name: 'ليدوكايين 2% (أمبول)', cat: 'أدوية', qty: 18, min: 30, unit: 'أمبول', price: 22, supplier: 'ابن سينا فارما', expiry: '2027-03-31' },
    { name: 'كومبوزيت A2', cat: 'حشوات', qty: 8, min: 5, unit: 'سرنجة', price: 480, supplier: '3M وكيل', expiry: '2027-01-31' },
    { name: 'بوندنج (Bond)', cat: 'حشوات', qty: 3, min: 5, unit: 'زجاجة', price: 620, supplier: '3M وكيل', expiry: '2026-12-31' },
    { name: 'حشو زجاجي GIC', cat: 'حشوات', qty: 11, min: 6, unit: 'علبة', price: 390, supplier: 'دلتا ميديكال', expiry: '2027-06-30' },
    { name: 'أوجينول', cat: 'حشوات', qty: 4, min: 3, unit: 'زجاجة', price: 110, supplier: 'دلتا ميديكال', expiry: '2027-05-31' },
    { name: 'كوتن رول', cat: 'مستهلكات', qty: 38, min: 20, unit: 'كيس 1000', price: 160, supplier: 'مستلزمات الشفاء', expiry: '' },
    { name: 'ألجينات (قوالب)', cat: 'معمل', qty: 5, min: 4, unit: 'كيس', price: 240, supplier: 'معمل النخبة', expiry: '2027-02-28' },
    { name: 'جبس أسنان', cat: 'معمل', qty: 9, min: 5, unit: 'كيس 1 كجم', price: 95, supplier: 'معمل النخبة', expiry: '' },
    { name: 'أكواب بلاستيك', cat: 'مستهلكات', qty: 300, min: 100, unit: 'قطعة', price: 0.75, supplier: 'مستلزمات الشفاء', expiry: '' },
    { name: 'جلوتارالدهيد (تعقيم)', cat: 'تعقيم', qty: 2, min: 3, unit: 'لتر', price: 320, supplier: 'كلين شوب', expiry: '2026-12-28' },
    { name: 'أكياس تعقيم', cat: 'تعقيم', qty: 480, min: 200, unit: 'قطعة', price: 1.2, supplier: 'كلين شوب', expiry: '' },
    { name: 'شمع أسنان', cat: 'معمل', qty: 7, min: 4, unit: 'علبة', price: 60, supplier: 'معمل دنتال آرت', expiry: '' },
    { name: 'سلك تقويم NiTi', cat: 'تقويم', qty: 12, min: 8, unit: 'لفة', price: 180, supplier: 'أورثو سبلاي', expiry: '' },
    { name: 'براكتس تقويم معدنية', cat: 'تقويم', qty: 32, min: 20, unit: 'طقم', price: 450, supplier: 'أورثو سبلاي', expiry: '' },
    { name: 'إسمنت زجاجي (سيراميك)', cat: 'حشوات', qty: 6, min: 4, unit: 'علبة', price: 275, supplier: 'دلتا ميديكال', expiry: '2027-04-30' },
    { name: 'جوتا بيركا (علاج عصب)', cat: 'علاج جذور', qty: 9, min: 6, unit: 'علبة', price: 210, supplier: 'دلتا ميديكال', expiry: '2027-09-30' },
    { name: 'محلول هيبوكلوريت 5%', cat: 'علاج جذور', qty: 7, min: 5, unit: 'لتر', price: 130, supplier: 'كلين شوب', expiry: '2027-01-15' },
    { name: 'أقنعة تبييض', cat: 'تجميل', qty: 4, min: 3, unit: 'طقم', price: 340, supplier: 'وايت لاين', expiry: '' },
    { name: 'شاش طبي', cat: 'مستهلكات', qty: 55, min: 30, unit: 'علبة', price: 45, supplier: 'مستلزمات الشفاء', expiry: '' },
    { name: 'مصل فسيولوجي 500 مل', cat: 'مستهلكات', qty: 12, min: 10, unit: 'زجاجة', price: 35, supplier: 'دلتا ميديكال', expiry: '2027-11-30' }
  ].map(function (x, i) { return Object.assign({ id: 'inv' + (i + 1) }, x); });

  /* ---------- المعمل ---------- */
  var labCases = [
    { id: 'lab1', patientId: 'p1', lab: 'معمل النخبة', work: 'تاج زيركون', tooth: '46', sent: iso(addDays(TODAY, -6)), due: iso(addDays(TODAY, 1)), status: 'ready', price: 1200, notes: 'درجة A2' },
    { id: 'lab2', patientId: 'p6', lab: 'معمل النخبة', work: 'تاج زيركون', tooth: '21', sent: iso(addDays(TODAY, -4)), due: iso(addDays(TODAY, 3)), status: 'sent', price: 1200, notes: '' },
    { id: 'lab3', patientId: 'p13', lab: 'معمل دنتال آرت', work: 'جسر 3 وحدات', tooth: '15-17', sent: iso(addDays(TODAY, -9)), due: iso(addDays(TODAY, -1)), status: 'ready', price: 2600, notes: 'متأخر يوم' },
    { id: 'lab4', patientId: 'p10', lab: 'معمل دنتال آرت', work: 'تاج بورسلين', tooth: '45', sent: iso(addDays(TODAY, -2)), due: iso(addDays(TODAY, 5)), status: 'sent', price: 900, notes: '' },
    { id: 'lab5', patientId: 'p4', lab: 'معمل الأمانة', work: 'دعامة زرعة (Abutment)', tooth: '46', sent: iso(addDays(TODAY, -11)), due: iso(addDays(TODAY, 2)), status: 'sent', price: 1800, notes: 'مقاس مأخوذ بعد الجراحة' },
    { id: 'lab6', patientId: 'p12', lab: 'أورثو لاب', work: 'ريتينر شفاف', tooth: '—', sent: iso(addDays(TODAY, -14)), due: iso(addDays(TODAY, -4)), status: 'delivered', price: 700, notes: '' },
    { id: 'lab7', patientId: 'p26', lab: 'أورثو لاب', work: 'مصفوفة تقويم شفاف', tooth: '—', sent: iso(addDays(TODAY, -20)), due: iso(addDays(TODAY, -8)), status: 'delivered', price: 3500, notes: 'المرحلة الأولى' },
    { id: 'lab8', patientId: 'p11', lab: 'معمل النخبة', work: 'طقم جزئي متحرك', tooth: '—', sent: iso(addDays(TODAY, -15)), due: iso(addDays(TODAY, 4)), status: 'sent', price: 4200, notes: '' },
    { id: 'lab9', patientId: 'p19', lab: 'معمل الأمانة', work: 'فينير خزفي', tooth: '11-13', sent: iso(addDays(TODAY, -3)), due: iso(addDays(TODAY, 8)), status: 'sent', price: 4800, notes: '3 وحدات' },
    { id: 'lab10', patientId: 'p24', lab: 'معمل دنتال آرت', work: 'تاج خزفي معدني', tooth: '36', sent: iso(addDays(TODAY, -7)), due: iso(TODAY), status: 'ready', price: 850, notes: '' },
    { id: 'lab11', patientId: 'p7', lab: 'معمل النخبة', work: 'حشو مؤقت معمل', tooth: '24', sent: iso(addDays(TODAY, -1)), due: iso(addDays(TODAY, 6)), status: 'sent', price: 400, notes: '' }
  ];

  /* ---------- حالات التقويم ---------- */
  var orthoCases = [
    { id: 'ort1', patientId: 'p12', doctorId: 'd2', start: iso(addDays(TODAY, -210)), months: 18, total: 22000, paid: 9000, next: iso(addDays(TODAY, 6)), appliance: 'تقويم شفاف', status: 'active' },
    { id: 'ort2', patientId: 'p26', doctorId: 'd2', start: iso(addDays(TODAY, -35)), months: 20, total: 18000, paid: 5000, next: iso(addDays(TODAY, 12)), appliance: 'معدني', status: 'active' },
    { id: 'ort3', patientId: 'p16', doctorId: 'd2', start: iso(addDays(TODAY, -400)), months: 24, total: 24000, paid: 20000, next: iso(addDays(TODAY, 3)), appliance: 'معدني', status: 'active' },
    { id: 'ort4', patientId: 'p8', doctorId: 'd2', start: iso(addDays(TODAY, -120)), months: 16, total: 20000, paid: 7500, next: iso(addDays(TODAY, 9)), appliance: 'شفاف', status: 'active' },
    { id: 'ort5', patientId: 'p21', doctorId: 'd2', start: iso(addDays(TODAY, -520)), months: 18, total: 21000, paid: 21000, next: '', appliance: 'معدني', status: 'finished' },
    { id: 'ort6', patientId: 'p20', doctorId: 'd2', start: iso(addDays(TODAY, -75)), months: 22, total: 26000, paid: 11000, next: iso(addDays(TODAY, 2)), appliance: 'معدني', status: 'active' },
    { id: 'ort7', patientId: 'p3', doctorId: 'd2', start: iso(addDays(TODAY, -300)), months: 20, total: 19000, paid: 14000, next: iso(addDays(TODAY, 15)), appliance: 'شفاف', status: 'active' }
  ];

  /* ---------- مكتبة الأدوية ---------- */
  var drugLibrary = [
    'أوجمنتين 1 جم', 'أوجمنتين 625 مجم', 'أموكسيسيلين 500 مجم', 'زيثروماكس 500 مجم',
    'فلاجيل 500 مجم', 'دالاسين 300 مجم', 'بروفين 400 مجم', 'بروفين 600 مجم',
    'فولتارين 50 مجم', 'كاتافلام 50 مجم', 'بانادول إكسترا', 'ميفيناميك أسيد 500',
    'غسول كلورهيكسيدين 0.12%', 'مضمضة هيبوكلوريت 0.05%', 'جل ليدوكايين 2%',
    'شمع تقويم (Ortho Wax)', 'أقراص كالسيوم + فيتامين د', 'مضاد حيوي موضعي (ميترونيدازول جل)'
  ];

  /* ---------- المصاريف ---------- */
  var expenses = [
    { id: 'ex1', date: iso(addDays(TODAY, -16)), cat: 'إيجار', title: 'إيجار العيادة — الشهر', amount: 9000 },
    { id: 'ex2', date: iso(addDays(TODAY, -15)), cat: 'مرتبات', title: 'مرتبات الفريق (3 أفراد)', amount: 14500 },
    { id: 'ex3', date: iso(addDays(TODAY, -12)), cat: 'مستلزمات', title: 'مستلزمات من دلتا ميديكال', amount: 4200 },
    { id: 'ex4', date: iso(addDays(TODAY, -10)), cat: 'معمل', title: 'معمل النخبة — دفعة', amount: 3800 },
    { id: 'ex5', date: iso(addDays(TODAY, -8)), cat: 'كهرباء ومياه', title: 'فواتير المرافق', amount: 1250 },
    { id: 'ex6', date: iso(addDays(TODAY, -7)), cat: 'إنترنت', title: 'خط الإنترنت', amount: 380 },
    { id: 'ex7', date: iso(addDays(TODAY, -5)), cat: 'صيانة', title: 'صيانة كرسي الأسنان', amount: 900 },
    { id: 'ex8', date: iso(addDays(TODAY, -3)), cat: 'تسويق', title: 'إعلانات فيسبوك', amount: 1500 },
    { id: 'ex9', date: iso(addDays(TODAY, -2)), cat: 'مستلزمات', title: 'تعقيم وأكياس', amount: 1350 },
    { id: 'ex10', date: iso(addDays(TODAY, -1)), cat: 'متنوعة', title: 'نثريات العيادة', amount: 450 }
  ];

  window.DENTO_DEMO = {
    version: 1,
    generatedAt: new Date().toISOString(),
    settings: {
      clinicName: 'Dento Pro',
      clinicSub: 'عيادة أسنان — نسخة تجريبية',
      address: '١٥ شارع التحرير، الدقي، الجيزة',
      phone: '0233456789',
      hours: 'السبت – الخميس: 10 ص – 9 م',
      currency: 'ج.م',
      plan: 'مفعّل بالكامل — بدون اشتراك'
    },
    doctors: doctors,
    visitTypes: visitTypes,
    patients: patients,
    appointments: appointments,
    payments: payments,
    prescriptions: prescriptions,
    inventory: inventory,
    labCases: labCases,
    orthoCases: orthoCases,
    drugLibrary: drugLibrary,
    expenses: expenses
  };
})();
