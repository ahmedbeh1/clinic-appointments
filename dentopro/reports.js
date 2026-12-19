/* ============================================================
   Dento Pro — التقارير الشهرية
   ============================================================ */
(function () {
  'use strict';
  var D = window.DP;

  function monthOf(iso) { return String(iso).slice(0, 7); }

  function monthLabel(mk) {
    var y = mk.slice(0, 4), m = +mk.slice(5, 7) - 1;
    return D.AR_MONTHS[m] + ' ' + y;
  }

  function shiftMonth(mk, delta) {
    var y = +mk.slice(0, 4), m = +mk.slice(5, 7) - 1 + delta;
    var d = new Date(y, m, 1);
    return d.getFullYear() + '-' + D.pad(d.getMonth() + 1);
  }

  window.viewReports = function () {
    var mk = D.UI.repMonth || D.todayKey();
    var role = window.AUTH ? window.AUTH.role() : 'manager';
    var showExpenses = window.AUTH ? window.AUTH.isManager() : true;
    var showShare = window.AUTH ? window.AUTH.canSeeShare() : true;

    var pays = D.DB.payments.filter(function (p) { return monthOf(p.date) === mk; });
    var revenue = D.sumBy(pays, function (p) { return p.amount; });
    var exps = (D.DB.expenses || []).filter(function (e) { return monthOf(e.date) === mk; });
    var expenses = D.sumBy(exps, function (e) { return e.amount; });
    var net = revenue - expenses;

    /* أسابيع الشهر */
    var y = +mk.slice(0, 4), m = +mk.slice(5, 7) - 1;
    var days = new Date(y, m + 1, 0).getDate();
    var weeks = [0, 0, 0, 0, 0];
    pays.forEach(function (p) {
      var day = +p.date.slice(8, 10);
      var w = Math.min(4, Math.floor((day - 1) / 7));
      weeks[w] += (+p.amount || 0);
    });
    var maxW = Math.max.apply(null, weeks.concat([1]));

    /* أداء الأطباء */
    var apptsMonth = D.DB.appointments.filter(function (a) { return monthOf(a.date) === mk; });
    var docRows = D.DB.doctors.map(function (doc) {
      var visits = apptsMonth.filter(function (a) { return a.doctorId === doc.id && a.status === 'done'; });
      var ids = {};
      visits.forEach(function (a) { ids[a.id] = 1; });
      var collected = D.sumBy(pays.filter(function (p) { return p.appointmentId && ids[p.appointmentId]; }), function (p) { return p.amount; });
      var share = Math.round(collected * ((doc.share || 0) / 100));
      return { doc: doc, visits: visits.length, collected: collected, share: share };
    }).filter(function (r) { return role !== 'doctor' || r.visits > 0; });

    /* الإجراءات الأكثر */
    var byType = {};
    apptsMonth.forEach(function (a) {
      if (a.status !== 'done') return;
      byType[a.type] = byType[a.type] || { n: 0, v: 0 };
      byType[a.type].n++;
      byType[a.type].v += (+a.price || 0);
    });
    var topTypes = Object.keys(byType).map(function (k) { return { name: k, n: byType[k].n, v: byType[k].v }; })
      .sort(function (a, b) { return b.n - a.n; }).slice(0, 5);

    /* مصاريف حسب النوع */
    var byCat = {};
    exps.forEach(function (e) { byCat[e.cat] = (byCat[e.cat] || 0) + (+e.amount || 0); });

    var newPatients = D.DB.patients.filter(function (p) { return monthOf(p.since) === mk; }).length;
    var debtors = D.DB.patients.map(function (p) { return { p: p, b: D.balanceOf(p.id) }; })
      .filter(function (x) { return x.b > 0; }).sort(function (a, b) { return b.b - a.b; }).slice(0, 4);

    return '' +
      '<div class="page-head"><div><h1>التقارير</h1><div class="sub">ملخّص شهري للعيادة</div></div></div>' +

      '<div class="cal-head" style="margin-bottom:12px">' +
      '<button class="btn sm ghost" data-action="rep-prev">›</button>' +
      '<div class="bold">' + monthLabel(mk) + '</div>' +
      '<button class="btn sm ghost" data-action="rep-next">‹</button>' +
      '</div>' +

      '<div class="card" style="background:linear-gradient(150deg,#16457F,#0B2A5B);color:#fff;border:0">' +
      '<div class="small" style="color:rgba(255,255,255,.65)">إيراد الشهر</div>' +
      '<div style="font-size:1.7rem;font-weight:700">' + D.fmtNum(revenue) + ' <span style="font-size:.9rem;color:var(--gold-2)">ج.م</span></div>' +
      '<div class="hr" style="background:rgba(255,255,255,.14)"></div>' +
      (showExpenses ? '<div class="flex-between"><span class="small" style="color:rgba(255,255,255,.7)">المصاريف</span><b class="num">' + D.moneyTxt(expenses) + '</b></div>' +
        '<div class="flex-between" style="margin-top:6px"><span class="small" style="color:rgba(255,255,255,.7)">الصافي</span><b class="num" style="color:' + (net >= 0 ? '#9BE7C4' : '#FFB4B4') + '">' + D.moneyTxt(net) + '</b></div>' : '') +
      '<div class="flex-between" style="margin-top:6px"><span class="small" style="color:rgba(255,255,255,.7)">عدد الدفعات</span><b class="num">' + pays.length + '</b></div>' +
      '</div>' +

      '<div class="sec-title">الإيراد بالأسبوع</div>' +
      '<div class="card"><div class="bars">' + weeks.map(function (v, i) {
        var h = Math.max(4, Math.round(v / maxW * 84));
        return '<div class="b"><i style="height:' + h + 'px"></i><span>أسبوع ' + (i + 1) + '</span></div>';
      }).join('') + '</div></div>' +

      '<div class="sec-title">أداء الأطباء</div>' +
      '<div class="card"><table class="tbl"><thead><tr><th>الطبيب</th><th>زيارات</th><th>تحصيل</th>' + (showShare ? '<th>نسبته</th>' : '') + '</tr></thead><tbody>' +
      docRows.map(function (r) {
        return '<tr><td><b>' + D.esc(r.doc.name) + '</b><div class="tiny muted">' + D.esc(r.doc.spec) + '</div></td>' +
          '<td class="num">' + r.visits + '</td><td class="num">' + D.fmtNum(r.collected) + '</td>' +
          (showShare ? '<td class="num">' + (r.doc.share ? D.fmtNum(r.share) + ' (' + r.doc.share + '%)' : '—') + '</td>' : '') + '</tr>';
      }).join('') + '</tbody></table>' +
      (showShare ? '' : '<div class="tiny muted" style="margin-top:8px">نسب الأطباء مش ظاهرة لدورك.</div>') +
      '</div>' +

      (showExpenses ? '<div class="sec-title">المصاريف حسب النوع</div><div class="card">' +
        (Object.keys(byCat).length ? Object.keys(byCat).sort(function (a, b) { return byCat[b] - byCat[a]; }).map(function (c) {
          var pct = expenses ? Math.round(byCat[c] / expenses * 100) : 0;
          return '<div class="stat-line"><span class="l">' + D.esc(c) + '</span><span class="v num">' + D.moneyTxt(byCat[c]) + ' <span class="tiny muted">' + pct + '%</span></span></div>';
        }).join('') : '<div class="muted small">مفيش مصاريف مسجلة الشهر ده</div>') +
        '</div>' : '') +

      '<div class="sec-title">أكثر الإجراءات</div>' +
      '<div class="card"><table class="tbl"><thead><tr><th>الإجراء</th><th>عدد</th><th>قيمة</th></tr></thead><tbody>' +
      (topTypes.length ? topTypes.map(function (t) {
        return '<tr><td>' + D.esc(t.name) + '</td><td class="num">' + t.n + '</td><td class="num">' + D.fmtNum(t.v) + '</td></tr>';
      }).join('') : '<tr><td colspan="3" class="muted small">مفيش زيارات مكتملة الشهر ده</td></tr>') +
      '</tbody></table></div>' +

      '<div class="kpis" style="margin-top:12px">' +
      '<div class="kpi"><div class="k-top"><div class="k-ico gold"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="9" cy="8" r="3.4"/><path d="M2.8 20c.6-3.4 3.2-5.4 6.2-5.4s5.6 2 6.2 5.4"/></svg></div></div>' +
      '<div class="k-val num">' + newPatients + '</div><div class="k-lab">مرضى جدد الشهر ده</div></div>' +
      '<div class="kpi"><div class="k-top"><div class="k-ico red"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M12 2.5v19M17 6.5H9.6a3.6 3.6 0 0 0 0 7.2h4.8a3.6 3.6 0 0 1 0 7.2H6.5"/></svg></div></div>' +
      '<div class="k-val num">' + D.fmtNum(D.totalOutstanding()) + '</div><div class="k-lab">إجمالي المتأخرات (ج.م)</div></div>' +
      '</div>' +

      '<div class="sec-title">أكبر المتأخرات</div>' +
      '<div class="list">' + debtors.map(function (x) {
        return '<div class="row" data-action="go" data-val="#/patient/' + x.p.id + '">' +
          '<div class="avatar ' + D.avatarClass(x.p.id) + '">' + D.esc(D.initials(x.p.name)) + '</div>' +
          '<div class="r-main"><div class="r-title">' + D.esc(x.p.name) + '</div><div class="r-sub">' + D.esc(x.p.phone) + '</div></div>' +
          '<div class="r-end"><span class="pill no">' + D.fmtNum(x.b) + ' ج.م</span></div></div>';
      }).join('') + '</div>' +

      (showExpenses ? '<div style="height:12px"></div><div class="card"><div class="small muted">المصاريف المسجلة الشهر ده</div>' +
        (exps.length ? exps.slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; }).slice(0, 8).map(function (e) {
          return '<div class="stat-line"><span class="l">' + D.esc(e.title) + '<span class="tiny muted"> · ' + D.fmtDateShort(e.date) + '</span></span><span class="v num">' + D.moneyTxt(e.amount) + '</span></div>';
        }).join('') : '<div class="tiny muted" style="margin-top:6px">لا يوجد</div>') +
        '<div style="height:10px"></div><button class="btn block ghost" data-action="add-expense">+ تسجيل مصروف</button></div>' : '');
  };
})();
