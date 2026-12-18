/* feat-book.js — حجز بالجريد + ملخص المريض + ورقة الموعد (تأجيل/إلغاء/تحصيل) */
(function(g){
'use strict';
var E=g.Eyada,App=g.App,h=App.h;
/* ---------- مساعدات ---------- */
var DEF_TPL={
 confirm:'أهلاً {patient}، موعدك مع {doctor} يوم {date} الساعة {time} ({type}). لو الوقت مش مناسب كلمنا نغيّره. — {clinic}',
 reminder:'تذكير: {patient}، موعدك مع {doctor} {day} الساعة {time}. مستنيينك. — {clinic}',
 reschedule:'أهلاً {patient}، اضطّرينا نغيّر موعدك مع {doctor}. الموعد الجديد {date} الساعة {time}. آسفين على الإزعاج. — {clinic}',
 followup:'أهلاً {patient}، شكراً لزيارتك {clinic}. لو في أي ألم أو سؤال بعد الجلسة كلمنا. — {clinic}',
 noshow:'أهلاً {patient}، كان عندك موعد مع {doctor} {day} الساعة {time} ومجيتش. تحب نحجزلك موعد تاني؟ — {clinic}'
};
E.tpls=function(s){var t=(s&&s.templates)||{},o={};Object.keys(DEF_TPL).forEach(function(k){o[k]=(t[k]&&String(t[k]).trim())?t[k]:DEF_TPL[k];});return o;};
E.renderTpl=function(kind,c){
 var tpl=E.tpls(c.settings)[kind]||DEF_TPL[kind]||'';
 var m={patient:c.patientName||'حضرتك',doctor:c.doctorName||'',date:c.date?E.formatDateAr(c.date):'',
  day:c.date?E.relativeDayLabel(c.date):'',time:c.time?E.formatTimeAr(c.time):'',type:c.visitType||'',
  clinic:(c.settings&&c.settings.clinicName)||'العيادة',phone:(c.settings&&c.settings.clinicPhone)||'',
  address:(c.settings&&c.settings.clinicAddress)||''};
 /* القوالب المحفوظة على السيرفر بتستخدم {{name}} {{when}} {{clinic}} — بنفهم الاتنين */
 return String(tpl)
  .replace(/\{\{name\}\}/g,m.patient)
  .replace(/\{\{when\}\}/g,[m.date?'يوم '+m.date:'',m.time?'الساعة '+m.time:''].filter(Boolean).join(' '))
  .replace(/\{\{clinic\}\}/g,m.clinic)
  .replace(/\{\{link\}\}/g,(c&&c.link)||'')
  .replace(/\{\{google\}\}/g,((c&&c.settings&&c.settings.googleReviewUrl)||''))
  .replace(/\{(\w+)\}/g,function(x,k){return m[k]!=null?m[k]:x;}).replace(/\s{2,}/g,' ').trim();
};
E.defaultHours=function(){var h={};for(var d=0;d<7;d++)h[d]={on:d!==5,from:'16:00',to:'22:00',breakFrom:'',breakTo:''};return h;};
function wd(dateStr){var p=E.cairoParts(new Date(E.cairoToInstant(dateStr,'12:00')));return p.weekday;}
function hoursUsable(h){try{return (h&&typeof h==='object'&&Object.keys(h).length)?h:null;}catch(e){return null;}}
E.hoursFor=function(doc,date,s){
 var hrs=hoursUsable(doc&&doc.hours)||hoursUsable(s&&s.hours)||E.defaultHours(),day=hrs[wd(date)]||{on:false};
 if(day.on===false)return[];
 var f=day.from||'16:00',t=day.to||'22:00';
 if(!day.breakFrom||!day.breakTo||day.breakFrom>=day.breakTo)return[{start:f,end:t}];
 return[{start:f,end:day.breakFrom},{start:day.breakTo,end:t}];
};
E.holiday=function(date,doc,s){
 var l=[].concat((s&&s.holidays)||[],(doc&&doc.leave)||[]);
 for(var i=0;i<l.length;i++){var x=l[i];if(!x)continue;if(typeof x==='string'&&x===date)return'إجازة';if(x.date===date)return x.reason||'إجازة';}
 return'';
};
E.slotGrid=function(o){
 var s=o.settings||{},doc=o.doctor||{},date=o.date,dur=Number(o.durationMin)||30,
  step=Number(o.stepMin||s.slotStep)||30,ap=(o.appointments||[]).filter(function(a){return a.status!=='cancelled';});
 var hol=E.holiday(date,doc,s);if(hol)return{closed:true,reason:hol,slots:[]};
 var wins=E.hoursFor(doc,date,s);if(!wins.length)return{closed:true,reason:'الدكتور مش بيشتغل اليوم ده',slots:[]};
 var out=[];
 wins.forEach(function(w){
  var cur=w.start,guard=0;
  while(cur<w.end&&guard++<200){
   var e=E.addMinutesToTime(cur,dur),et=e.dayShift===0?e.time:'23:59';
   if(et>w.end)break;
   var busy=false;
   for(var i=0;i<ap.length;i++){var a=ap[i],ae=E.addMinutesToTime(a.time,a.durationMin||30).time;
    if(cur<ae&&a.time<et){busy=true;break;}}
   out.push({time:cur,free:!busy});cur=E.addMinutesToTime(cur,step).time;
  }});
 return{closed:false,reason:'',slots:out};
};
E.nextFree=function(o){var g=E.slotGrid(o);for(var i=0;i<g.slots.length;i++)if(g.slots[i].free)return g.slots[i].time;return'';};
E.balanceFor=function(list){var due=0,paid=0,last='';((list)||[]).forEach(function(a){
 if(a.status==='done'){due+=Number(a.price)||0;if(a.paid)paid+=Number(a.price)||0;if(!last||a.date>last)last=a.date;}});
 return{due:due,paid:paid,outstanding:Math.max(0,due-paid),lastVisit:last};};
/* ---------- حالة ---------- */
function refresh(){var s=App.state;return Promise.all([App.store.getSettings(),App.store.listDoctors(),App.store.listPatients()])
 .then(function(r){s.settings=r[0]||{};s.doctors=r[1]||[];s.patients=r[2]||[];s.role=s.settings.role||s.role;});}
function types(s){var t=s.settings.visitTypes;return(t&&t.length)?t:E.DEFAULT_VISIT_TYPES;}
function docById(id){return App.state.doctors.filter(function(d){return d.id===id;})[0];}
/* ---------- طابور الحجز على الجهاز (نفس offline-queue بتاع دفعات الأقساط) ---------- */
var BQ = null;
function tokenSubject() {
  try {
    var t = g.SUPA && SUPA.token ? SUPA.token() : '';
    var part = String(t).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    var sub = JSON.parse(atob(part)).sub;
    if (/^[0-9a-f-]{36}$/i.test(sub)) return sub;
  } catch (e) {}
  /* جلسة أوفلاين: مفيش توكن سيرفر — بناخد نفس معرّف الحساب من طبقة الأوفلاين */
  try {
    if (g.OF && OF.owner) {
      var o = String(OF.owner() || '');
      if (/^[0-9a-f-]{36}$/i.test(o)) return o;
    }
  } catch (e2) {}
  return '';
}
function bookQueue() {
  if (!g.ClinicOutbox) return null;
  var who = tokenSubject();
  if (!who) return null;
  if (!BQ) BQ = g.ClinicOutbox.queue('clinic-booking', who);
  return BQ;
}
function enqueueBooking(payload) {
  var q = bookQueue();
  if (!q) return Promise.reject(new Error('طابور الحجز مش متاح في المتصفح ده'));
  return q.put('booking', payload);
}
function flushBookings() {
  var q = bookQueue();
  if (!q || !navigator.onLine || !g.SUPA) return Promise.resolve(null);
  /* المريض الجديد لازم يتسجل على السيرفر قبل الموعد اللي بيشاور عليه */
  var pre = (g.OF && g.OF.flush) ? g.OF.flush().catch(function () {}) : Promise.resolve();
  return pre.then(function () { return q.flush(function (op) {
    if (op.kind !== 'booking') return Promise.reject(new Error('نوع غير معروف'));
    var v = op.payload || {};
    var vt = E.visitTypeById((App.state.settings || {}).visitTypes, v.typeId) || {};
    return SUPA.rest('rpc/clinic_book_queued', { method: 'POST', body: {
      p_op: op.op, p_patient: v.patientId, p_doctor: v.doctorId, p_date: v.date, p_time: v.time,
      p_type: v.typeId, p_duration: vt.minutes || 30, p_price: vt.price || 0
    } }).then(function (saved) {
      return saved === 'queued_' + op.op ? { op: op.op, status: 'confirmed' } : null;
    }).catch(function (e) {
      /* تعارض حقيقي بيتعرض للموظف بدل ما يفضل معلّق للأبد */
      var msg = String((e && e.message) || '');
      if (/محجوز|بحجز تاني/.test(msg)) throw { review: 'booking-conflict' };
      if (/غير صالح|فات|مش متاح|مش في ميعاد/.test(msg)) throw { review: 'invalid-date' };
      if (e && e.status === 403) throw { review: 'not-authorized' };
      throw e;
    });
  }, function () { return tokenSubject(); }).then(function (r) {
    if (r && r.done) { App.toast('حجز كان مستني النت اتسجل على السيرفر'); if (App.render) App.render(); }
    if (r && r.pending) setTimeout(function () { flushBookings(); }, 30000);
    return r;
  }).catch(function () { return null; });
  });
}
/* الحجز اللي لسه على الجهاز بيظهر كصف باهت في جدول اليوم — عشان محدش يحجز فوقه */
function paintGhosts() {
  var list = document.getElementById('today-list');
  if (!list) return;
  var q = bookQueue();
  if (!q) return;
  var day = (App.state && App.state.date) || E.todayKey();
  q.personal().then(function (items) {
    var mine = (items || []).filter(function (x) { return x.state === 'pending' && x.payload && x.payload.date === day; });
    Array.prototype.slice.call(list.querySelectorAll('.appt.ghost')).forEach(function (n) { n.remove(); });
    mine.forEach(function (it) {
      var p = (App.state.patients || []).filter(function (x) { return x.id === it.payload.patientId; })[0] || { name: 'مريض جديد' };
      var d = (App.state.doctors || []).filter(function (x) { return x.id === it.payload.doctorId; })[0] || { name: '—' };
      var vt = E.visitTypeById((App.state.settings || {}).visitTypes, it.payload.typeId) || {};
      var el = document.createElement('article');
      el.className = 'appt ghost';
      el.style.opacity = '.55';
      el.style.borderStyle = 'dashed';
      el.innerHTML = '<div class="appt-time">' + h(E.formatTimeAr(it.payload.time)) +
        '<span class="dur">' + (vt.minutes || 30) + 'د</span></div>' +
        '<div class="appt-main"><div class="appt-name">' + h(p.name) + '</div>' +
        '<div class="appt-meta">' + h(vt.name || '') + ' · ' + h(d.name) + ' · ' + (vt.price || 0) + ' ج</div>' +
        '<div class="appt-meta" style="color:#B45309;font-weight:700">لسه على الجهاز — هيتسجل لما النت يرجع</div></div>';
      list.appendChild(el);
    });
  }).catch(function () {});
}
if (App && App.afterRender) {
  var _prevAR = App.afterRender;
  App.afterRender = function () { if (_prevAR) _prevAR.apply(this, arguments); try { paintGhosts(); } catch (e) {} };
}
window.addEventListener('online', function () { setTimeout(flushBookings, 1200); });
setTimeout(function () { flushBookings(); }, 4000);

/* مسودة الحجز: الكلام اللي اتكتب في الفورم بيفضل بعد إعادة تحميل الصفحة */
var DRAFT_KEY_BASE='eyada_book_draft_v1';
function DRAFT_KEY(){try{return DRAFT_KEY_BASE+'::'+((g.OF&&g.OF.owner)?g.OF.owner():'anon');}catch(e){return DRAFT_KEY_BASE+'::anon';}}
function loadDraft(){try{var raw=localStorage.getItem(DRAFT_KEY());if(!raw)return null;var o=JSON.parse(raw);return o&&typeof o==='object'?o:null;}catch(e){return null;}}
function saveDraft(){try{localStorage.setItem(DRAFT_KEY(),JSON.stringify(App.pending.book||{}));}catch(e){}}
function clearDraft(){try{localStorage.removeItem(DRAFT_KEY());}catch(e){}}
function bs(){if(!App.pending.book||!Object.keys(App.pending.book).length){var d=loadDraft();App.pending.book=d||{};}var b=App.pending.book;
 if(!b.typeId)b.typeId=types(App.state)[0]?types(App.state)[0].id:'';
 if(!b.date)b.date=App.state.date||E.todayKey();saveDraft();return b;}
/* ---------- شاشة الحجز ---------- */
var bookOpen=false; /* جلسة حجز مفتوحة — أي خروج منها بيمسح الحالة المعلقة */
App.views.book=function(s,params){
 if(!bookOpen){App.pending.book={};}
 bookOpen=true;
 var b=bs(),pre=params&&params[0]?s.patients.filter(function(p){return p.id===params[0];})[0]:null;
 if(pre&&!b.patientId)b.patientId=pre.id;
 var activeDocs=(s.doctors||[]).filter(function(d){return d.active!==false;});
 var docs=activeDocs.length?activeDocs:[{id:'',name:(s.dataReady?'مفيش دكاترة مسجلين':'بنجهّز الدكاترة…')}],tps=types(s),today=E.todayKey();
 return '<div class="page-head"><div class="page-title"><h1>حجز موعد</h1>'+
  '<p class="sub">المريض، الدكتور، والوقت من المواعيد المتاحة</p></div></div>'+
 '<form id="book-form" class="form" autocomplete="off" data-action="book.submit">'+
  '<label class="field"><span>رقم التليفون (هو الهوية)</span><input id="f-phone" type="tel" inputmode="tel" dir="ltr" placeholder="01xxxxxxxxx" value="'+h(b.phone||(pre?pre.phone:''))+'" required><small id="phone-hint" class="hint">اكتب الرقم، وأي حد من العيلة على نفس الرقم هيظهر</small></label>'+
  '<div id="family-box"></div><div id="pat-summary"></div>'+
  '<label class="field"><span>اسم المريض</span><input id="f-name" type="text" placeholder="الاسم بالكامل" value="'+h(b.name||(pre?pre.name:''))+'" required></label>'+
  '<label class="field"><span>تنبيه طبي</span><input id="f-alert" type="text" placeholder="حساسية، ضغط، سكر… (اختياري)" value="'+h(b.alert||(pre?pre.medicalAlert:'')||'')+'"></label>'+
  '<label class="field"><span>الدكتور</span><select id="f-doctor">'+docs.map(function(d,i){
    return '<option value="'+h(d.id)+'"'+(i===0?' selected':'')+'>'+h(d.name)+(d.title?' — '+h(d.title):'')+'</option>';}).join('')+'</select></label>'+
  '<div class="field"><span>اليوم</span><div class="chips" id="date-chips">'+
   [[today,'النهاردة'],[E.addDaysKey(today,1),'بكرة'],[E.addDaysKey(today,2),'بعد بكرة']].map(function(p){
    return '<button type="button" class="chip '+(b.date===p[0]?'chip-active':'')+'" data-action="book.date" data-date="'+p[0]+'">'+p[1]+'<small>'+h(E.formatDateAr(p[0]))+'</small></button>';}).join('')+
   '</div><label class="field"><span>التاريخ</span><input type="date" id="f-date" value="'+h(b.date)+'" style="margin-top:8px"><small class="hint ar-when" id="f-date-ar"></small></label></div>'+
  '<div class="field"><span>نوع الزيارة</span><div class="chips" id="type-chips">'+tps.map(function(t){
    return '<button type="button" class="chip '+(t.id===b.typeId?'chip-active':'')+'" data-action="book.type" data-id="'+h(t.id)+'">'+
     '<span class="type-dot" style="background:'+h(t.color||'#0d3b66')+'"></span>'+h(t.name)+'<small>'+t.minutes+'د · '+t.price+' ج</small></button>';}).join('')+
   '</div><input type="hidden" id="f-type" value="'+h(b.typeId)+'"></div>'+
  '<div class="field"><span>الوقت</span><div class="chips quick-slots">'+
    '<button type="button" class="chip chip-sm" data-action="book.now">دلوقتي</button>'+
    '<button type="button" class="chip chip-sm" data-action="book.nextfree">أقرب فاضي</button>'+
    '<button type="button" class="chip chip-sm" data-action="book.walkin">بدون موعد</button></div>'+
   '<label class="field"><span>الوقت</span><input type="time" id="f-time" value="'+h(b.time||'')+'" required style="margin-top:8px"><small class="hint ar-when" id="f-time-ar"></small></label><div id="slot-grid" class="slot-grid"></div></div>'+
  '<label class="field"><span>ملاحظة على الموعد</span><input id="f-note" type="text" placeholder="اختياري" value="'+h(b.note||'')+'"></label>'+
  '<div id="book-queue-note"></div>'+
  '<div class="form-foot"><div class="sum" id="book-sum"></div><button class="btn btn-primary btn-block" type="submit">حفظ الموعد</button></div>'+
 '</form>';
};
App.afterRender=(function(orig){return function(){if(orig)orig();
 if((location.hash||'').indexOf('#/book')===0){paintGrid();paintFamily();paintSummary();try{paintQueueNote();}catch(e){}}
 try{paintArWhen();}catch(e){}
 setTimeout(function(){try{paintArWhen();}catch(e){}},200);};})(App.afterRender);
/* التاريخ والوقت بصيغة عربية مقروءة جنب الحقول الأصلية */
function arDate(d){if(!d)return '';var p=String(d).split('-');return p.length===3?(p[2]+'/'+p[1]+'/'+p[0]):d;}
function arClock(t){if(!t)return '';var p=String(t).split(':');var hh=Number(p[0]);if(!isFinite(hh))return t;var ap=hh<12?'ص':'م';var h12=hh%12||12;return h12+':'+(p[1]||'00')+' '+ap;}
function paintArWhen(){
 var pairs=[['f-date','f-date-ar'],['f-time','f-time-ar'],['rs-date','rs-date-ar'],['rs-time','rs-time-ar']];
 pairs.forEach(function(pr){
  var inp=document.getElementById(pr[0]),out=document.getElementById(pr[1]);
  if(!inp||!out)return;
  var v=inp.value||'';
  if(!v){out.textContent='';return;}
  if(pr[0].indexOf('date')>=0){out.textContent=arDate(v)+(E.formatDateAr?' · '+E.formatDateAr(v):'');}
  else{out.textContent=arClock(v);}
 });
}
document.addEventListener('change',function(e){if(e.target&&/^(f|rs)-(date|time)$/.test(e.target.id))paintArWhen();});
/* اختيار الميعاد من الشبكة أو أزرار «دلوقتي/أقرب فاضي» بيحدّث سطر القراءة فورًا */
document.addEventListener('click',function(e){
 var t=e.target;
 if(t&&t.closest&&(t.closest('#slot-grid')||t.closest('[data-action="book.now"]')||t.closest('[data-action="book.nextfree"]'))){
  setTimeout(paintArWhen,0); setTimeout(paintArWhen,120);
 }
},true);
document.addEventListener('input',function(e){if(e.target&&/^(f|rs)-(date|time)$/.test(e.target.id))paintArWhen();});
function vals(){return{phone:(document.getElementById('f-phone')||{}).value||'',name:(document.getElementById('f-name')||{}).value||'',
 alert:(document.getElementById('f-alert')||{}).value||'',doctorId:(document.getElementById('f-doctor')||{}).value||'',
 date:(document.getElementById('f-date')||{}).value||E.todayKey(),time:(document.getElementById('f-time')||{}).value||'',
 typeId:(document.getElementById('f-type')||{}).value||'',note:(document.getElementById('f-note')||{}).value||''};}
function paintGrid(){
 var box=document.getElementById('slot-grid'),sum=document.getElementById('book-sum');if(!box)return;
 var s=App.state,v=vals(),vt=E.visitTypeById(s.settings.visitTypes,v.typeId);
 if(sum)sum.innerHTML='<b>'+h(vt.name)+'</b> · '+vt.minutes+' دقيقة · '+vt.price+' ج'+(v.time?' · '+h(E.formatTimeAr(v.time)):' · اختار وقت');
 App.store.listAppointments({date:v.date,doctorId:v.doctorId}).then(function(ap){
  var g=E.slotGrid({settings:s.settings,doctor:docById(v.doctorId),date:v.date,durationMin:vt.minutes,stepMin:s.settings.slotStep,appointments:ap});
  if(g.closed){box.innerHTML='<p class="hint hint-bad">'+h(g.reason)+'</p>';return;}
  var free=g.slots.filter(function(x){return x.free;}).length;
  box.innerHTML='<div class="slot-grid-head"><span class="hint">'+g.slots.length+' ميعاد · '+free+' فاضي</span>'+
   (v.time?'<span class="hint hint-ok">المختار '+h(E.formatTimeAr(v.time))+'</span>':'')+'</div>'+
   '<div class="slot-grid-body">'+g.slots.map(function(x){
    var cls='slot-cell'+(x.free?'':' slot-busy')+(v.time===x.time?' slot-active':'');
    return '<button type="button" class="'+cls+'" '+(x.free?'data-action="book.slot" data-time="'+x.time+'"':'disabled')+'>'+
     h(E.formatTimeAr(x.time).replace(' ','<br>'))+'</button>';}).join('')+'</div>';
 });
}
function paintFamily(){
 var box=document.getElementById('family-box'),hint=document.getElementById('phone-hint');if(!box)return;
 var raw=(document.getElementById('f-phone')||{}).value||'',n=E.normalizePhone(raw);
 /* بدون نت: أرقام التليفون مش متخزنة على الجهاز، فالاختيار من الملفات المحمّلة بالاسم */
 if(!navigator.onLine){
  var nameQ=((document.getElementById('f-name')||{}).value||'').trim();
  var all=(App.state.patients||[]);
  var list=nameQ?all.filter(function(x){return (x.name||'').indexOf(nameQ)>=0;}):(raw.trim()?all:[]);
  if(hint){hint.textContent=nameQ||raw.trim()?'بدون نت — اختار المريض من الملفات المحمّلة على الجهاز':'بدون نت — اكتب اسم المريض عشان تختار من الملفات المحمّلة';hint.className='hint';}
  if(!list.length){box.innerHTML='';return;}
  box.innerHTML='<div class="family"><div class="family-title">بدون نت — '+list.length+' ملف محمّل على الجهاز:</div>'+
   list.slice(0,8).map(function(p){return '<button type="button" class="family-item" data-action="book.pickPatient" data-id="'+p.id+'">'+
    '<span>'+h(p.name)+'</span><small>ملف موجود</small></button>';}).join('')+'</div>';
  return;
 }
 if(hint){hint.textContent=raw.trim()?(n.ok?'الرقم صح: '+n.display:'الرقم لسه مش مظبوط — لازم ١١ رقم يبدأوا بـ 01'):'اكتب الرقم، وأي حد من العيلة على نفس الرقم هيظهر';
  hint.className='hint'+(raw.trim()?(n.ok?' hint-ok':' hint-bad'):'');}
 if(!raw.trim()||!n.ok){box.innerHTML='';return;}
 (App.store.patientsByPhone(E.phoneKey(raw)).catch(function(){
   /* بدون نت: بنبحث في المرضى المحمّلين على الجهاز بدل ما الشاشة تفضل فاضية */
   var key=E.phoneKey(raw);
   return (App.state.patients||[]).filter(function(x){return (x.phoneKey||E.phoneKey(x.phone))===key;});
 })).then(function(rows){
  if(!rows.length){box.innerHTML='';return;}
  box.innerHTML='<div class="family"><div class="family-title">على الرقم ده '+rows.length+' مريض — اختار واحد أو كمّل باسم جديد:</div>'+
   rows.map(function(p){return '<button type="button" class="family-item" data-action="book.pickPatient" data-id="'+p.id+'">'+
    '<span>'+h(p.name)+'</span><small>'+(p.medicalAlert?'⚠ '+h(p.medicalAlert):'ملف موجود')+'</small></button>';}).join('')+'</div>';
 });
}
function paintSummary(){
 var box=document.getElementById('pat-summary');if(!box)return;
 var b=bs();if(!b.patientId){box.innerHTML='';return;}
 Promise.all([App.store.listAppointments({patientId:b.patientId}),App.store.getPatient(b.patientId)]).then(function(r){
  var ap=r[0],p=r[1];if(!p){box.innerHTML='';return;}
  var up=ap.filter(function(a){return a.status==='booked'||a.status==='confirmed';}).length;
  box.innerHTML='<div class="pat-strip">'+
   '<div class="pat-cell"><span>آخر زيارة</span><b>'+(function(){var last='';ap.forEach(function(a){if(a.status==='done'&&(!last||a.date>last))last=a.date;});return last?h(E.formatDateAr(last)):'أول مرة';})()+'</b></div>'+
   '<div class="pat-cell"><span>مواعيد جاية</span><b>'+up+'</b></div></div>';
 });
}
/* ---------- أفعال الحجز ---------- */
App.actions['book.type']=function(el){var b=bs();b.typeId=el.getAttribute('data-id');
 document.getElementById('f-type').value=b.typeId;
 App.$$('#type-chips .chip').forEach(function(c){c.classList.toggle('chip-active',c===el);});paintGrid();};
App.actions['book.slot']=function(el){var b=bs();b.time=el.getAttribute('data-time');
 document.getElementById('f-time').value=b.time;paintGrid();};
App.actions['book.date']=function(el){var b=bs();b.date=el.getAttribute('data-date');
 document.getElementById('f-date').value=b.date;
 App.$$('#date-chips .chip').forEach(function(c){c.classList.toggle('chip-active',c===el);});paintGrid();};
function setTime(t){bs().time=t;document.getElementById('f-time').value=t;paintGrid();App.toast('اتحدد '+E.formatTimeAr(t));}
App.actions['book.now']=function(){var p=E.cairoParts(new Date()),step=Number(App.state.settings.slotStep)||30;
 setTime(E.addMinutesToTime(E.timeKeyFromParts(p),step-(p.minute%step)).time);};
App.actions['book.nextfree']=function(){var s=App.state,v=vals(),vt=E.visitTypeById(s.settings.visitTypes,v.typeId);
 App.store.listAppointments({date:v.date,doctorId:v.doctorId}).then(function(ap){
  var t=E.nextFree({settings:s.settings,doctor:docById(v.doctorId),date:v.date,durationMin:vt.minutes,stepMin:s.settings.slotStep,appointments:ap});
  if(t)setTime(t);else App.toast('مفيش مواعيد فاضية في اليوم ده','bad');});};
App.actions['book.walkin']=function(){var p=E.cairoParts(new Date()),t=E.timeKeyFromParts(p);bs().walkin=true;setTime(t);
 var n=document.getElementById('f-note');if(n&&!n.value)n.value='بدون موعد — زيارة بدون حجز';};
/* الحجوزات اللي في الطابور: عدّاد + مراجعة (جرّب تاني / استبعد) */
function paintQueueNote(){
  var box=document.getElementById('book-queue-note');
  if(!box) return;
  var q=bookQueue();
  if(!q){ box.innerHTML=''; return; }
  q.personal().then(function(list){
    if(!box.isConnected) return;
    var pend=list.filter(function(x){return x.state==='pending';}).length;
    var rev=list.filter(function(x){return x.state==='review';}).length;
    if(!pend&&!rev){ box.innerHTML=''; return; }
    box.innerHTML='<p class="hint">'+(pend?('في '+pend+' حجز على الجهاز مستني النت. '):'')+(rev?('و'+rev+' محتاج مراجعة (الوقت اتاخد أو البيانات اتغيرت).'):'')+
      ' <button class="link" data-action="book.review">راجع</button></p>';
  }).catch(function(){});
}
App.actions['book.review']=function(){
  var q=bookQueue();
  if(!q) return App.toast('الطابور مش متاح','bad');
  q.personal().then(function(list){
    if(!list.length) return App.toast('مفيش حجوزات على الجهاز');
    var rows=list.map(function(x){
      var p=(App.state.patients||[]).filter(function(y){return y.id===x.payload.patientId;})[0]||{};
      var st=x.state==='review'?'محتاج مراجعة':(x.state==='pending'?'مستني النت':'اتأكد');
      return '<div class="pay-row"><span>'+h(p.name||'مريض')+' · '+h(x.payload.date)+' '+h(x.payload.time)+'</span><small>'+h(st)+'</small>'+
        '<button class="link" data-action="book.retryOp" data-op="'+h(x.op)+'">جرّب تاني</button>'+
        '<button class="link danger" data-action="book.dropOp" data-op="'+h(x.op)+'">استبعد</button></div>';
    }).join('');
    App.openSheet('حجوزات على الجهاز', rows + '<p class="hint">«جرّب تاني» بيحاول التسجيل تاني. «استبعد» بيلغي الحجز من الجهاز.</p>');
  });
};
App.actions['book.retryOp']=function(el){
  var q=bookQueue(); if(!q) return;
  var op=el.getAttribute('data-op');
  q.retry(op).then(function(){ App.closeSheet(); return flushBookings(); }).then(function(){ paintQueueNote(); App.toast('اتحاول تاني'); }).catch(function(){ App.toast('مش قادر','bad'); });
};
App.actions['book.dropOp']=function(el){
  var q=bookQueue(); if(!q) return;
  var op=el.getAttribute('data-op');
  q.dismiss(op).then(function(){ App.closeSheet(); paintQueueNote(); App.toast('الحجز اتشال من الجهاز'); });
};

App.actions['book.pickPatient']=function(el){var id=el.getAttribute('data-id'),
 p=App.state.patients.filter(function(x){return x.id===id;})[0];if(!p)return;
 bs().patientId=id;document.getElementById('f-name').value=p.name;
 document.getElementById('f-alert').value=p.medicalAlert||'';bs().alertTouched=false;paintSummary();App.toast('اتختار: '+p.name);};
App.actions['book.submit']=function(el,ev){
 if(ev)ev.preventDefault();
 var s=App.state,v=vals(),b=bs(),n=E.normalizePhone(v.phone);
 /* أوفلاين: المريض بيتاخد من الملف المحمّل، فالرقم مش شرط (الرقم مش متخزن على الجهاز) */
 var offlinePick=!navigator.onLine&&!!b.patientId;
 if(!offlinePick&&!n.ok){App.toast(String(v.phone||'').trim()?'رقم التليفون مش مظبوط':'اكتب رقم التليفون','bad');return;}
 if(!v.name.trim()){App.toast('اكتب اسم المريض','bad');return;}
 if(!v.time){App.toast('اختار وقت من المواعيد المتاحة','bad');return;}
 if(!v.doctorId){App.toast('مفيش دكتور مسجل','bad');return;}
 var vt=E.visitTypeById(s.settings.visitTypes,v.typeId),key=E.phoneKey(v.phone),alert=v.alert.trim();
 /* الموعد لازم يكون في يوم شغل، جوه مواعيد العمل، ومش في الماضي */
 var doc=docById(v.doctorId);
 var hol=E.holiday(v.date,doc,s.settings);
 if(hol){App.toast('اليوم ده إجازة ('+hol+') — اختار يوم تاني','bad');return;}
 var wins=E.hoursFor(doc,v.date,s.settings);
 if(!wins.length){App.toast('الدكتور مش بيشتغل اليوم ده — اختار يوم تاني','bad');return;}
 var ends=E.addMinutesToTime(v.time,vt.minutes);
 var fits=wins.some(function(w){return v.time>=w.start&&ends.dayShift===0&&ends.time<=w.end;});
 if(!fits){App.toast('الوقت ده بره مواعيد شغل العيادة','bad');return;}
 var tk=E.todayKey();
 if(v.date<tk){App.toast('اليوم ده فات — اختار النهاردة أو بعده','bad');return;}
 if(v.date===tk){var nowT=E.timeKeyFromParts(E.cairoParts(new Date()));if(v.time<nowT){App.toast('الوقت ده عدّى','bad');return;}}
 /* بدون نت: الحجز بيدخل طابور على الجهاز ويتسجل لوحده أول ما النت يرجع */
 if (!navigator.onLine) {
  var pid = b.patientId;
  if (!pid) {
    /* مريض جديد والنت مقطوع: المريض بيتسجل في الطابور الأول، والموعد بعده — بنفس الترتيب */
    pid = 'pat_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    var row = { id: pid, name: v.name.trim(), phone: n.display || v.phone, phone_key: key, medical_alert: alert, notes: '' };
    var queued = (g.OF && OF.queueRow) ? OF.queueRow('patient', 'patients', row, 'مريض جديد: ' + row.name) : null;
    if (!queued) { App.toast('مش قادر أسجل المريض على الجهاز — جرّب تاني', 'bad'); return; }
    var fresh = { id: pid, name: row.name, phone: row.phone, phoneKey: row.phone_key, medicalAlert: alert, notes: '' };
    var ps = App.state.patients || (App.state.patients = []);
    ps.push(fresh);
    try { if (g.OF && OF.snapshot) OF.snapshot(App.state); } catch (e0) {}
  }
  enqueueBooking({ patientId: pid, doctorId: v.doctorId, typeId: v.typeId, date: v.date, time: v.time }).then(function () {
   App.pending.book = {}; clearDraft();
   App.toast('الموعد اتحفظ على الجهاز — هيتسجل أول ما النت يرجع');
   App.go('/today');
  }).catch(function (e) { App.toast(App.friendlyErr?App.friendlyErr(e,'مش عارف أحفظ الموعد على الجهاز'):(e&&e.message)||'مش عارف أحفظ الموعد على الجهاز', 'bad'); });
  return;
 }
 /* المريض المختار من الشاشة بيتاخد بس لو الفورم لسه على نفس الرقم والاسم */
 var chosen=b.patientId?App.store.getPatient(b.patientId):Promise.resolve(null);
 chosen.then(function(p){
  if(p&&(E.phoneKey(p.phone)!==key||(p.name||'').trim()!==v.name.trim()))p=null;
  if(p)return keepAlert(p,alert,!!b.alertTouched);
  return App.store.patientsByPhone(key).then(function(rows){
   var m=rows.filter(function(x){return (x.name||'').trim()===v.name.trim();})[0];
   if(m)return keepAlert(m,alert,!!b.alertTouched);
   return App.store.savePatient({name:v.name.trim(),phone:n.display,phoneKey:key,medicalAlert:alert,notes:''});});
 }).then(function(patient){
  return App.store.listAppointments({date:v.date,doctorId:v.doctorId}).then(function(ap){
   var clash=ap.filter(function(a){return a.status!=='cancelled';}).some(function(a){
    var ae=E.addMinutesToTime(a.time,a.durationMin).time,ne=E.addMinutesToTime(v.time,vt.minutes).time;
    return v.time<ae&&a.time<ne;});
   if(clash)throw new Error('الوقت ده محجوز — اختار ميعاد تاني من المواعيد المتاحة');
   return App.store.saveAppointment({patientId:patient.id,doctorId:v.doctorId,date:v.date,time:v.time,typeId:vt.id,
    durationMin:vt.minutes,price:vt.price,status:'booked',note:v.note,walkin:!!b.walkin,paid:false,createdBy:s.role});
  }).then(function(appt){App.pending.book={};clearDraft();App.state.date=v.date;
   return refresh().then(function(){App.go('/today');setTimeout(function(){showSaved(appt,patient);},120);});});
 }).catch(function(e){App.toast(App.friendlyErr?App.friendlyErr(e,'مش عارف أحفظ'):(e&&e.message)||'مش عارف أحفظ','bad');});
};
function showSaved(appt,patient){
 var s=App.state,vt=E.visitTypeById(s.settings.visitTypes,appt.typeId),doc=docById(appt.doctorId)||{};
 E.patientMsg(appt.id,patient.id,'confirm').then(function(text){
  var foot=text?'<a class="btn btn-ghost btn-block" target="_blank" rel="noopener" href="'+h(E.waLink(patient.phone,text))+
   '" data-action="msg.sent" data-patient="'+patient.id+'" data-appt="'+appt.id+'" data-kind="confirm" data-text="'+h(text)+'">ابعت تأكيد على واتساب</a>':'';
  App.openSheet('الموعد اتحفظ','<div class="ok-big">✓</div><p class="center">'+h(patient.name)+' — '+h(E.formatDateAr(appt.date))+
   ' الساعة '+h(E.formatTimeAr(appt.time))+'</p><p class="hint center">'+h(vt.name)+' · '+appt.durationMin+' دقيقة · '+appt.price+' ج</p>',
   {footer:foot+'<button class="btn btn-primary btn-block" data-action="sheet.close">تمام</button>'});
  if(!text)App.toast('الموعد اتحفظ — بس مفيش قالب تأكيد محفوظ، فمفيش زرار واتساب. تقدر تكتبه من الإعدادات › القوالب');
 });
}
/* ---------- ورقة الموعد ---------- */
var CANCEL=['المريض طلب التأجيل','الموعد اتلغى من العيادة','الدكتور عنده ظرف','اتحجز بالغلط'];
App.actions['appt.open']=function(el){
 App.store.getAppointment(el.getAttribute('data-id')).then(function(a){
  if(!a)return;
  var p=App.state.patients.filter(function(x){return x.id===a.patientId;})[0]||{},
   d=docById(a.doctorId)||{},vt=E.visitTypeById(App.state.settings.visitTypes,a.typeId),st=E.statusMeta(a.status);
  var log=(a.statusLog||[]).slice().reverse().map(function(l){
   return '<div class="log-row"><span>'+h(E.statusMeta(l.status).label)+'</span><small>'+
    h(new Date(l.at).toLocaleString('ar-EG'))+(l.reason?' — '+h(l.reason):'')+'</small></div>';}).join('');
  App.openSheet('تفاصيل الموعد',
   '<div class="detail">'+
    '<div class="detail-row"><span>المريض</span><b>'+h(p.name||'—')+'</b></div>'+
    '<div class="detail-row"><span>التليفون</span><b dir="ltr">'+(p.phone?('<a class="tel" href="tel:'+h(E.phoneKey(p.phone))+'">'+h(p.phone)+'</a>'):'—')+'</b></div>'+
    '<div class="detail-row"><span>الدكتور</span><b>'+h(d.name||'—')+'</b></div>'+
    '<div class="detail-row"><span>الميعاد</span><b>'+h(E.formatDateAr(a.date,{withYear:true}))+' · '+h(E.formatTimeAr(a.time))+'</b></div>'+
    '<div class="detail-row"><span>الزيارة</span><b>'+h(vt.name)+' · '+a.durationMin+'د · '+a.price+' ج</b></div>'+
    '<div class="detail-row"><span>الحالة</span><b><span class="badge '+st.cls+'">'+h(st.label)+'</span></b></div>'+
    (a.note?'<div class="detail-row"><span>ملاحظة</span><b>'+h(a.note)+'</b></div>':'')+'</div>'+
   '<h3 class="sec">تغيير الحالة</h3><div class="chips">'+
    E.STATUSES.filter(function(x){return x.id!=='no_show'&&x.id!=='cancelled';}).map(function(x){
     return '<button class="chip '+(a.status===x.id?'chip-active':'')+'" data-action="appt.status" data-id="'+a.id+'" data-status="'+x.id+'">'+h(x.label)+'</button>';}).join('')+
    '<button class="chip" data-action="noshow.open" data-id="'+a.id+'">مجاش</button>'+
    '<button class="chip" data-action="appt.cancel" data-id="'+a.id+'">إلغاء</button></div>'+
   (E.roleCan(App.state.role,'clinicalNotes')?'<div id="visit-note-block" class="visit-clinical"><p class="hint">بنجهّز الملاحظة…</p></div>':'')+
   '<h3 class="sec">تأجيل</h3><div class="field-row">'+
    '<label class="field"><span>يوم جديد</span><input id="rs-date" type="date" value="'+h(a.date)+'"><small class="hint ar-when" id="rs-date-ar"></small></label>'+
    '<label class="field"><span>وقت جديد</span><input id="rs-time" type="time" value="'+h(a.time)+'"><small class="hint ar-when" id="rs-time-ar"></small></label></div>'+
   '<button class="btn btn-ghost btn-block" data-action="appt.reschedule" data-id="'+a.id+'">تأجيل وإرسال رسالة</button>'+
   '<h3 class="sec">سجل الحالة</h3><div class="log">'+log+'</div>',
   {footer:'<button class="btn btn-ghost btn-block" data-action="msg.open" data-id="'+a.id+'">رسالة واتساب</button>'+
    (App.state.role==='manager'?'<button class="btn btn-danger btn-block" data-action="appt.delete" data-id="'+a.id+'">حذف الموعد</button>':'')});
 });
};
App.actions['appt.cancel']=function(el){var id=el.getAttribute('data-id');
 App.openSheet('سبب الإلغاء','<div class="chips col">'+CANCEL.map(function(r){
  return '<button class="chip" data-action="appt.cancel-pick" data-id="'+id+'" data-reason="'+h(r)+'">'+h(r)+'</button>';}).join('')+
  '</div><label class="field"><span>أو اكتب سبب</span><input id="cancel-reason" type="text" placeholder="اختياري"></label>',
  {footer:'<button class="btn btn-danger btn-block" data-action="appt.cancel-pick" data-id="'+id+'" data-reason="">تأكيد الإلغاء</button>'});};
/* فشل تغيير الحالة: طابور على الجهاز لو النت مقطوع، وإلا رسالة واضحة — مفيش فشل صامت */
function statusFail(id,status,reason,e){
 var network=(!navigator||!navigator.onLine||!e||!e.status);
 if(network&&g.OF&&OF.queueApptStatus){
  var a=null;try{a=OF.findCachedAppt?OF.findCachedAppt(id):null;}catch(x){}
  var it=OF.queueApptStatus(a||{id:id},status,reason);
  if(it){App.closeSheet();App.toast('النت مقطوع — الحالة اتسجلت على الجهاز وهتتزامن لوحدها');App.render();return;}
 }
 App.toast(network?'مفيش نت — الحالة ماتسجلتش، جرّب تاني لما النت يرجع':'مش عارف أغيّر الحالة — جرّب تاني','bad');
}
App.actions['appt.cancel-pick']=function(el){
 var id=el.getAttribute('data-id'),r=el.getAttribute('data-reason')||(document.getElementById('cancel-reason')||{}).value||'ملغي';
 if(el)el.disabled=true;
 App.store.setAppointmentStatus(id,'cancelled',r).then(function(){App.closeSheet();App.toast('اتلغى: '+r);App.render();})
  .catch(function(e){if(el)el.disabled=false;statusFail(id,'cancelled',r,e);});};
App.actions['appt.reschedule']=function(el){
 var id=el.getAttribute('data-id'),date=(document.getElementById('rs-date')||{}).value,time=(document.getElementById('rs-time')||{}).value;
 if(!date||!time){App.toast('اختار يوم ووقت','bad');return;}
 App.store.getAppointment(id).then(function(a){
  if(!a)return;
  return App.store.listAppointments({date:date,doctorId:a.doctorId}).then(function(ap){
   var clash=ap.filter(function(x){return x.id!==id&&x.status!=='cancelled';}).some(function(x){
    var xe=E.addMinutesToTime(x.time,x.durationMin).time,ne=E.addMinutesToTime(time,a.durationMin).time;
    return time<xe&&x.time<ne;});
   if(clash)throw new Error('الوقت الجديد محجوز');
   var old=a.date+' '+a.time;a.date=date;a.time=time;
   a.statusLog=(a.statusLog||[]).concat([{status:a.status,at:new Date().toISOString(),reason:'تأجيل من '+old}]);
   return App.store.saveAppointment(a).then(function(){return a;});
  });
 }).then(function(a){
  if(!a)return;
  var p=App.state.patients.filter(function(x){return x.id===a.patientId;})[0]||{},d=docById(a.doctorId)||{},
   vt=E.visitTypeById(App.state.settings.visitTypes,a.typeId);
  App.closeSheet();App.toast('اتأجل');App.render();
  E.patientMsg(a.id,a.patientId,'reschedule').then(function(text){
   var foot=text?'<a class="btn btn-ghost btn-block" target="_blank" rel="noopener" href="'+h(E.waLink(p.phone,text))+
    '" data-action="msg.sent" data-patient="'+a.patientId+'" data-appt="'+a.id+'" data-kind="reschedule" data-text="'+h(text)+'">ابعت على واتساب</a>':'';
   App.openSheet('اتأجل — ابعت للمريض','<p class="hint">الموعد الجديد: '+h(E.formatDateAr(a.date))+' الساعة '+h(E.formatTimeAr(a.time))+
    '</p><label class="field"><span>نص الرسالة</span><textarea id="msg-text" rows="4">'+h(text||'')+'</textarea></label>',
    {footer:foot});
   if(!text)App.toast('اتأجل — بس مفيش قالب لتغيير الموعد، فمفيش زرار واتساب. تقدر تكتبه من الإعدادات › القوالب');
  });
 }).catch(function(e){App.toast(App.friendlyErr?App.friendlyErr(e,'مش عارف أأجل'):(e&&e.message)||'مش عارف أأجل','bad');});
};
document.addEventListener('input',function(e){
 if(e.target&&e.target.closest&&e.target.closest('#book-form')){
  var b=bs();
  if(e.target.id==='f-name'){b.name=e.target.value;if(!navigator.onLine)paintFamily();}
  else if(e.target.id==='f-time')b.time=e.target.value;
  else if(e.target.id==='f-date')b.date=e.target.value;
  else if(e.target.id==='f-alert'){b.alert=e.target.value;b.alertTouched=true;}
  else if(e.target.id==='f-note')b.note=e.target.value;
  saveDraft();
 }
 if(e.target&&e.target.id==='f-phone'){bs().phone=e.target.value;saveDraft();paintFamily();}
 if(e.target&&(e.target.id==='f-note'||e.target.id==='f-time')){bs();saveDraft();}});
document.addEventListener('change',function(e){if(!e.target)return;
 if(e.target.id==='f-doctor')paintGrid();
 if(e.target.id==='f-date'){bs().date=e.target.value;paintGrid();}});
/* تنبيه طبي متكتبش فاضية فوق تنبيه موجود */
function keepAlert(p,alert,touched){
 /* الخانة بتتملى تلقائيًا بتنبيه المريض، فلو المستخدم مسحها بنفسه يبقى قاصد يمسحه.
    لو ما لمسهاش، التنبيه القديم بيفضل زي ما هو */
 if(touched||!p.medicalAlert){p.medicalAlert=alert;}
 return App.store.savePatient(p);
}
/* أي خروج من شاشة الحجز بيمسح الحالة المعلقة (المريض/الوقت/الواك إن) */
window.addEventListener('hashchange',function(){
 if((location.hash||'').indexOf('#/book')!==0){bookOpen=false;App.pending.book={};clearDraft();}
});
})(window);
