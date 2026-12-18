/* feat-settings.js — إعدادات العيادة: ساعات عمل لكل دكتور، إجازات، أنواع بلون، قوالب، مستخدمين */
(function(g){
'use strict';
var E=g.Eyada,App=g.App,h=App.h;
var DAYS=['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
function refresh(){var s=App.state;return Promise.all([App.store.getSettings({fresh:true}),App.store.listDoctors(),App.store.listPatients()])
 .then(function(r){s.settings=r[0]||{};s.settingsOk=!!(r[0]&&r[0].__ok);s.settingsError=!s.settingsOk;s.dataReady=true;if(s.settingsOk)s._setRetry=false;s.doctors=r[1]||[];s.patients=r[2]||[];s.role=s.settings.role||s.role;});}
/* مفيش حفظ ولا عرض لبيانات العيادة لو الصف مش مقروء */
function saveSettingsGuarded(patch){
 if(!App.state.settingsOk){App.toast('مش قادر أقرأ إعدادات العيادة — مش هحفظ','bad');return Promise.reject(new Error('settings_unreadable'));}
 return App.store.saveSettings(patch);
}
/* أي حفظ يترفض من السيرفر لازم يبان سببه، والشاشة ترجع للقيمة الحقيقية */
function saveErr(e){
 var m=(e&&e.message)?String(e.message):'';
 if(/settings_unreadable/.test(m))return;
 App.toast(m||'مش عارف أحفظ — جرّب تاني','bad');
 return refresh().then(function(){App.render();}).catch(function(){});
}
function types(s){var t=s.settings.visitTypes;return(t&&t.length)?t:E.DEFAULT_VISIT_TYPES;}
function hoursOf(d){var h=(d&&d.hours);if(h&&typeof h==='object'&&Object.keys(h).length)return h;var c=App.state.settings.hours;if(c&&typeof c==='object'&&Object.keys(c).length)return c;return E.defaultHours();}
function docById(id){return App.state.doctors.filter(function(x){return x.id===id;})[0];}
function hasRealName(s){
 return !!(s && s.settingsOk && String(((s.settings||{}).clinicName)||'').trim());
}
App.views.settings=function(s){
 if(!hasRealName(s)){
  /* محاولة قراءة تلقائية واحدة قبل أي رسالة — سواء لسه بنقرا أو القراءة فشلت */
  if(!s._setRetry){s._setRetry=true;
   setTimeout(function(){refresh().then(function(){if(App.render)App.render();if(App.afterRender)App.afterRender();}).catch(function(){});},60);}
  /* لسه بنقرا: سكيلتون هادي — رسالة «مش قادر أقرأ» للفشل الحقيقي بس */
  if(!s.dataReady){
   return '<div class="page-head"><div class="page-title"><h1>الإعدادات</h1></div></div>'+
    '<section class="card"><p class="hint">بنجهّز الإعدادات…</p></section>';
  }
  var le=s.lastError||{}, why='';
  if(le.endpoint||le.status){
   why=(le.status?('الطلب: '+le.endpoint+' — HTTP '+le.status+(le.message?' — '+le.message:'')):('الطلب: '+le.endpoint+' — مفيش رد من السيرفر (شبكة)'+(le.message?' — '+le.message:'')));
  }
  return '<div class="page-head"><div class="page-title"><h1>الإعدادات</h1></div></div>'+
  '<section class="card"><div class="alert-box">مش قادر أقرأ إعدادات العيادة — مش هعرض ولا أحفظ أي بيانات لحد ما القراءة تنجح. حدّث الصفحة، ولو المشكلة فضلت ابعت الرسالة دي للمدير.'+
  (why?'<br><small dir="ltr">'+h(why)+'</small>':'')+'</div>'+
  '<button class="btn btn-primary btn-block" data-action="app.retry">حدّث وحاول تاني</button></section>';}
 var mgr=(s.role==='manager')||((window.SUPA&&SUPA.email&&((SUPA.email()||'').indexOf('manager')===0)));
 var ro=mgr?'':' disabled style="background:#f1f1f4;color:#6f6f78"';
 var lockNote='<p class="hint">الحقول دي للمدير بس — ظاهرة للمراجعة ومش بتتعدل من حساب الاستقبال.</p>';
 var users=(s.settings.users&&s.settings.users.length)?s.settings.users:[{id:'u1',name:'استقبال',role:'reception'}];
 var savedTpl=(s.settings&&s.settings.templates)||{},tpl={};
 E.MESSAGE_KINDS.forEach(function(k){tpl[k.id]=(savedTpl[k.id]&&String(savedTpl[k.id]).trim())?savedTpl[k.id]:SRV_TPL[k.id];});
 var tps=types(s),hol=s.settings.holidays||[];
 return '<div class="page-head"><div class="page-title"><h1>الإعدادات</h1><p class="sub">'+((window.SUPA&&SUPA.enabled)?'البيانات على السيرفر':'كل حاجة محفوظة على الجهاز ده')+'</p></div></div>'+
 '<section class="card"><h2 class="sec">بيانات العيادة</h2>'+
  '<label class="field"><span>اسم العيادة (بيظهر في الرسايل)</span><input id="set-clinic" type="text" value="'+h(s.settings.clinicName||'')+'"'+ro+'></label>'+
  '<label class="field"><span>اسم الطبيب (بيظهر في توقيع الروشتة)</span><input id="set-doctor" type="text" value="'+h(s.settings.doctorName||'')+'"'+ro+'></label>'+
  '<label class="field"><span>رقم واتساب العيادة</span><input id="set-phone" type="tel" dir="ltr" placeholder="01xxxxxxxxx" value="'+h(s.settings.clinicPhone||'')+'"'+ro+'></label>'+
  '<label class="field"><span>العنوان</span><input id="set-address" type="text" placeholder="الشارع، المنطقة" value="'+h(s.settings.clinicAddress||'')+'"'+ro+'></label>'+
  '<label class="field"><span>لينك التقييم على جوجل</span><input id="set-review" type="url" dir="ltr" placeholder="https://search.google.com/local/writereview?placeid=..." value="'+h(s.settings.googleReviewUrl||'')+'"'+ro+'></label>'+
  '<div class="field-row"><label class="field"><span>بداية العمل</span><input id="set-start" type="time" value="'+h(s.settings.workStart||'16:00')+'"'+ro+'></label>'+
   '<label class="field"><span>نهاية العمل</span><input id="set-end" type="time" value="'+h(s.settings.workEnd||'22:00')+'"'+ro+'></label></div>'+
  '<label class="field"><span>الفاصل بين المواعيد (دقيقة)</span><input id="set-step" type="number" min="5" step="5" value="'+(s.settings.slotStep||30)+'"'+ro+'></label>'+
  (mgr?'<button class="btn btn-primary btn-block" data-action="settings.save2">حفظ بيانات العيادة</button>':lockNote)+'</section>'+
 '<section class="card"><h2 class="sec">الحسابات والدور</h2>'+
  ((window.SUPA&&SUPA.enabled)
    ? '<p class="hint">كل موظف ليه حساب على السيرفر بيدخل بيه من أي جهاز. '+
      'الدور بيجي من الحساب نفسه، ومش بيتحفظ في إعدادات العيادة.</p>'+
      '<p class="hint">الحساب اللي داخل بيه دلوقتي: <b dir="ltr">'+h(SUPA.email()||'—')+'</b></p>'+
      (((SUPA.email()||'').indexOf('manager')===0)?'<p class="hint">لإضافة موظف جديد استخدم زر «إضافة موظف» في كارت «حسابك» تحت.</p>':'')
    : '<p class="hint">التطبيق شغال على تخزين المتصفح — الأدوار تنظيمية بس، مفيش حسابات على سيرفر.</p>')+
 '</section>'+
 '<section class="card"><h2 class="sec">الدكاترة ومواعيد عملهم</h2><div id="doctor-list">'+
  s.doctors.map(function(d){var hrs=hoursOf(d),on=Object.keys(hrs).filter(function(k){return hrs[k]&&hrs[k].on;}).length,lv=(d.leave||[]).length;
   return '<div class="doc-row"><div class="doc-main"><b>'+h(d.name)+'</b><small>'+h(d.title||'')+' · '+on+' يوم عمل'+(lv?' · '+lv+' إجازة':'')+(d.active===false?' · متوقف':'')+'</small></div>'+
    (mgr?'<button class="mini" data-action="doctor.hours" data-id="'+d.id+'">المواعيد</button>'+
         '<button class="mini" data-action="doctor.remove" data-id="'+d.id+'">حذف</button>':'<span class="hint">—</span>')+'</div>';}).join('')+'</div>'+
  (mgr?'<div class="field-row"><input id="doc-name" type="text" placeholder="اسم الدكتور"><button class="btn btn-ghost" data-action="doctor.add2">إضافة</button></div>':lockNote)+'</section>'+
 '<section class="card"><h2 class="sec">إجازات العيادة</h2><div id="holiday-list">'+
  (hol.length?hol.map(function(x,i){return '<div class="edit-row"><span class="hint">'+h(E.formatDateAr(x.date,{withYear:true}))+' — '+h(x.reason||'إجازة')+
   '</span><button class="mini" data-action="holiday.remove" data-i="'+i+'">حذف</button></div>';}).join(''):'<p class="hint">مفيش إجازات مسجلة.</p>')+'</div>'+
  (mgr?'<div class="field-row"><input id="holiday-date" type="date"><input id="holiday-reason" type="text" placeholder="السبب"><button class="btn btn-ghost" data-action="holiday.add">إضافة</button></div>':lockNote)+'</section>'+
 '<section class="card"><h2 class="sec">أنواع الزيارات (المدة والسعر واللون)</h2>'+
  '<div class="type-head"><span></span><span class="th-name">الخدمة</span>'+
   '<span class="th-min">المدة<small>دقيقة</small></span><span class="th-price">السعر<small>جنيه</small></span><span></span></div>'+
  '<div id="type-list">'+
  tps.map(function(t){return '<div class="type-row"><input type="color" value="'+h(t.color||'#0d3b66')+'" data-type-color="'+t.id+'"'+ro+'>'+
   '<input type="text" value="'+h(t.name)+'" data-type-name="'+t.id+'"'+ro+'>'+
   '<input type="number" value="'+t.minutes+'" data-type-min="'+t.id+'"'+ro+'>'+
   '<input type="number" value="'+t.price+'" data-type-price="'+t.id+'"'+ro+'>'+
   (mgr?'<button class="mini" data-action="type.save2" data-id="'+t.id+'">حفظ</button>':'<span class="hint">—</span>')+'</div>';}).join('')+'</div>'+
  (mgr?'<div class="field-row three"><input id="type-name" type="text" placeholder="نوع جديد"><input id="type-min" type="number" placeholder="دقيقة"><input id="type-price" type="number" placeholder="جنيه"></div>'+
  '<button class="btn btn-ghost btn-block" data-action="type.add2">إضافة نوع</button>':lockNote)+'</section>'+
 '<section class="card"><h2 class="sec">قوالب الرسايل</h2>'+
  '<p class="hint">متغيّرات: {{name}} {{when}} {{clinic}} {{link}} — النص اللي بيتحفظ هنا هو نفسه اللي المريض بياخده على واتساب.</p>'+
  E.MESSAGE_KINDS.map(function(k){return '<label class="field"><span>'+h(k.label)+'</span><textarea rows="3" data-tpl="'+k.id+'"'+(mgr?'':' readonly')+'>'+h(tpl[k.id]||SRV_TPL[k.id]||'')+'</textarea></label>';}).join('')+
  (mgr?'<button class="btn btn-primary btn-block" data-action="tpl.save">حفظ القوالب</button>':'<p class="hint">قوالب الرسايل للمدير بس — تقدر تقراها هنا، والتعديل من حسابه.</p>')+'</section>'+
 '<section class="card"><h2 class="sec">حسابك</h2>'+
  '<p class="hint">'+(window.SUPA&&SUPA.enabled?'مسجّل دخول بحساب: '+h(SUPA.email()||'—'):'التطبيق شغال على تخزين المتصفح.')+'</p>'+
  ((window.SUPA&&SUPA.enabled)?'<button class="btn btn-ghost btn-block" data-action="pass.open">تغيير كلمة السر</button>':'')+
  ((window.SUPA&&SUPA.enabled&&(SUPA.email()||'').indexOf('manager')===0)?'<button class="btn btn-ghost btn-block" data-action="staff.open">إضافة موظف</button>':'')+
 '</section>'+
 '<section class="card"><h2 class="sec">نسخة احتياطية</h2><p class="hint">'+
  ((window.SUPA&&SUPA.enabled)?'البيانات على السيرفر. النسخة دي بتنزل على الجهاز كاحتياط.':'البيانات على الجهاز ده بس.')+'</p>'+
  (mgr?'<button class="btn btn-ghost btn-block" data-action="backup.export">تنزيل نسخة (JSON)</button>':'<p class="hint">تنزيل نسخة البيانات للمدير بس.</p>')+
  '<p class="hint">الاسترجاع من التطبيق مقفول على قاعدة فيها بيانات حقيقية — الاسترجاع من لوحة Supabase بس، وبعد نسخة احتياطية.</p></section>'+
 '<p class="foot-note">'+((window.SUPA&&SUPA.enabled)?'البيانات محفوظة على السيرفر · متزامنة بين الأجهزة':'البيانات على الجهاز ده بس')+'</p>';
};
/* القوالب بتتقرأ من جدول message_templates — نفس اللي الرسايل بتتبني منه */
function loadServerTemplates(){
 if(!(window.SUPA&&SUPA.rest))return;
 SUPA.rest('message_templates?select=key,body').then(function(rows){
  (rows||[]).forEach(function(r){
   var el=document.querySelector('[data-tpl="'+r.key+'"]');
   if(el&&!el.dataset.touched)el.value=r.body||'';
  });
 }).catch(function(){});
}
document.addEventListener('input',function(e){
 if(e.target&&e.target.getAttribute&&e.target.getAttribute('data-tpl'))e.target.dataset.touched='1';
});
App.afterRender=(function(orig){return function(){if(orig)orig.apply(this,arguments);
 if((location.hash||'').indexOf('/settings')>=0)loadServerTemplates();};})(App.afterRender);

var PLACEHOLDER_NAMES=['العيادة','عيادة تجريبية'];
/* القوالب بتتحفظ على السيرفر وبتترجم بـ {{name}} {{when}} {{clinic}} — الافتراضي هنا لازم بنفس الصيغة */
var SRV_TPL={
 confirm:'أهلاً {{name}}، موعدك في {{clinic}} اتأكد: {{when}}. لو محتاج تغيّره كلّمنا.',
 reminder:'تذكير: موعدك في {{clinic}} {{when}}. مستنيينك.',
 reschedule:'{{name}}، موعدك في {{clinic}} اتغيّر لـ {{when}}. لو الوقت مش مناسب كلّمنا.',
 followup:'{{name}}، ازيك بعد الزيارة؟ لو في أي ألم أو سؤال بعد {{when}} كلّمنا في {{clinic}}.',
 noshow:'أهلاً {{name}}، كان عندك موعد في {{clinic}} {{when}} ومجيتش. تحب نحجزلك موعد تاني؟'
};
App.actions['settings.save2']=function(){
 var nm=((document.getElementById('set-clinic')||{}).value||'').trim();
 if(!hasRealName(App.state)){App.toast('مش قادر أقرأ إعدادات العيادة — مش هحفظ','bad');return;}
 if(!nm){App.toast('اكتب اسم العيادة الأول','bad');return;}
 var loaded=String(((App.state.settings||{}).clinicName)||'').trim();
 if(PLACEHOLDER_NAMES.indexOf(nm)>=0 && nm===loaded){App.toast('اسم العيادة «'+nm+'» مش اسم حقيقي — اكتب اسم العيادة الصح في خانة «اسم العيادة»','bad');return;}
 var ph=(document.getElementById('set-phone')||{}).value||'',n=E.normalizePhone(ph);
 saveSettingsGuarded({clinicName:nm,
  clinicPhone:n.ok?n.display:ph,clinicAddress:(document.getElementById('set-address')||{}).value||'',
  googleReviewUrl:((document.getElementById('set-review')||{}).value||'').trim(),
  doctorName:((document.getElementById('set-doctor')||{}).value||'').trim(),
  workStart:(document.getElementById('set-start')||{}).value||'16:00',
  workEnd:(document.getElementById('set-end')||{}).value||'22:00',
  slotStep:Number((document.getElementById('set-step')||{}).value)||30})
 .then(refresh).then(function(){App.toast('اتحفظ');App.render();}).catch(saveErr);
};
App.actions['user.add']=function(){
 var nm=(document.getElementById('user-name')||{}).value||'';
 if(!nm.trim()){App.toast('اكتب الاسم','bad');return;}
 var us=(App.state.settings.users||[]).slice();us.push({id:'u'+Date.now().toString(36),name:nm.trim(),role:'reception'});
 saveSettingsGuarded({users:us}).then(refresh).then(function(){App.toast('اتضاف');App.render();}).catch(saveErr);
};
App.actions['user.save']=function(el){
 var id=el.getAttribute('data-id'),us=(App.state.settings.users||[]).slice();
 us.forEach(function(u){if(u.id!==id)return;var a=document.querySelector('[data-user-name="'+id+'"]'),b=document.querySelector('[data-user-role="'+id+'"]');
  if(a)u.name=a.value;if(b)u.role=b.value;});
 saveSettingsGuarded({users:us}).then(refresh).then(function(){App.toast('اتحفظ');App.render();}).catch(saveErr);
};
App.actions['doctor.add2']=function(){
 var nm=(document.getElementById('doc-name')||{}).value||'';
 if(!nm.trim()){App.toast('اكتب اسم الدكتور','bad');return;}
 App.store.saveDoctor({name:nm.trim(),title:'',active:true,hours:E.defaultHours(),leave:[]}).then(refresh)
  .then(function(){App.toast('اتضاف');App.render();});
};
App.actions['doctor.hours']=function(el){
 var id=el.getAttribute('data-id'),d=docById(id);if(!d)return;
 var hrs=hoursOf(d);App.pending.hoursDoctor=id;
 App.openSheet('مواعيد عمل '+d.name,
  DAYS.map(function(day,i){var x=hrs[i]||{on:false,from:'16:00',to:'22:00'};
   return '<div class="hours-row"><label class="switch"><input type="checkbox" data-hours-on="'+i+'"'+(x.on?' checked':'')+'><span>'+day+'</span></label>'+
    '<input type="time" data-hours-from="'+i+'" value="'+h(x.from||'16:00')+'"><span class="hint">لـ</span>'+
    '<input type="time" data-hours-to="'+i+'" value="'+h(x.to||'22:00')+'">'+
    '<div class="hours-break"><input type="time" data-hours-bf="'+i+'" value="'+h(x.breakFrom||'')+'"><input type="time" data-hours-bt="'+i+'" value="'+h(x.breakTo||'')+'"></div></div>';}).join('')+
  '<p class="hint">سيب البريك فاضي لو مفيش. اليوم من غير علامة = إجازة.</p>'+
  '<h3 class="sec">إجازات الدكتور</h3><div id="leave-list">'+((d.leave||[]).length?
   (d.leave||[]).map(function(x,i){return '<div class="edit-row"><span class="hint">'+h(E.formatDateAr(x.date,{withYear:true}))+
    '</span><button class="mini" data-action="leave.remove" data-i="'+i+'">حذف</button></div>';}).join(''):'<p class="hint">مفيش إجازات.</p>')+'</div>'+
  '<div class="field-row"><input id="leave-date" type="date"><button class="btn btn-ghost" data-action="leave.add">إضافة إجازة</button></div>',
  {footer:'<button class="btn btn-primary btn-block" data-action="hours.save">حفظ مواعيد العمل</button>'});
};
App.actions['hours.save']=function(){
 if(!App.isManager()){App.toast('مواعيد العمل للمدير بس','bad');return;}
 var d=docById(App.pending.hoursDoctor);if(!d)return;
 var hours={};
 for(var i=0;i<7;i++){
  var on=document.querySelector('[data-hours-on="'+i+'"]'),f=document.querySelector('[data-hours-from="'+i+'"]'),
   t=document.querySelector('[data-hours-to="'+i+'"]'),bf=document.querySelector('[data-hours-bf="'+i+'"]'),bt=document.querySelector('[data-hours-bt="'+i+'"]');
  hours[i]={on:!!(on&&on.checked),from:(f&&f.value)||'16:00',to:(t&&t.value)||'22:00',
   breakFrom:(bf&&bf.value)||'',breakTo:(bt&&bt.value)||''};
 }
 d.hours=hours;
 App.store.saveDoctor(d).then(refresh).then(function(){App.closeSheet();App.toast('مواعيد العمل اتحفظت');App.render();});
};
App.actions['leave.add']=function(){
 if(!App.isManager()){App.toast('إجازات الدكتور للمدير بس','bad');return;}
 var dt=(document.getElementById('leave-date')||{}).value;if(!dt){App.toast('اختار تاريخ','bad');return;}
 var d=docById(App.pending.hoursDoctor);if(!d)return;
 d.leave=(d.leave||[]).concat([{date:dt,reason:'إجازة'}]);
 App.store.saveDoctor(d).then(refresh).then(function(){App.toast('اتضافت');App.actions['doctor.hours']({getAttribute:function(){return d.id;}});});
};
App.actions['leave.remove']=function(el){
 if(!App.isManager()){App.toast('إجازات الدكتور للمدير بس','bad');return;}
 var i=Number(el.getAttribute('data-i')),d=docById(App.pending.hoursDoctor);if(!d)return;
 d.leave=(d.leave||[]).filter(function(x,idx){return idx!==i;});
 App.store.saveDoctor(d).then(refresh).then(function(){App.toast('اتشالت');App.actions['doctor.hours']({getAttribute:function(){return d.id;}});});
};
App.actions['doctor.remove']=function(el){
 if(!App.isManager()){App.toast('ده للمدير بس','bad');return;}
 var id=el.getAttribute('data-id'),d=docById(id);
 if(!d)return;
 if(!el.getAttribute('data-ok')){App.askDelete('حذف الدكتور', 'لو عليه مواعيد هيتوقف عن الحجز بدل ما يتمسح، ومش هينفع نرجّعه.', 'أيوه، احذف الدكتور', function(){el.setAttribute('data-ok','1');App.actions['doctor.remove'](el);});return;}
 if(App.store.mode==='supa'&&window.SUPA){
  SUPA.rest('rpc/delete_doctor',{method:'POST',body:{p_id:id}}).then(function(r){
   App.toast(r&&r.deactivated?'الدكتور اتوقف — عليه مواعيد':'الدكتور اتحذف');
   return refresh();
  }).then(function(){App.render();}).catch(function(){App.toast('مش عارف','bad');});
  return;
 }
 App.store.deleteDoctor(id).then(refresh).then(function(){App.toast('الدكتور اتحذف');App.render();});
};
App.actions['holiday.add']=function(){
 if(!App.isManager()){App.toast('إجازات العيادة للمدير بس','bad');return;}
 var dt=(document.getElementById('holiday-date')||{}).value;if(!dt){App.toast('اختار تاريخ','bad');return;}
 var rs=(document.getElementById('holiday-reason')||{}).value||'إجازة';
 var l=(App.state.settings.holidays||[]).concat([{date:dt,reason:rs}]);
 saveSettingsGuarded({holidays:l}).then(refresh).then(function(){App.toast('اتضافت');App.render();}).catch(saveErr);
};
App.actions['holiday.remove']=function(el){
 if(!App.isManager()){App.toast('إجازات العيادة للمدير بس','bad');return;}
 var i=Number(el.getAttribute('data-i'));
 var l=(App.state.settings.holidays||[]).filter(function(x,idx){return idx!==i;});
 saveSettingsGuarded({holidays:l}).then(refresh).then(function(){App.toast('اتشالت');App.render();}).catch(saveErr);
};
/* تحقق قبل أي حفظ: الاسم مش فاضي، السعر صفر أو أكتر، المدة ٥ دقايق على الأقل */
function badType(name, minRaw, priceRaw){
 if(!String(name||'').trim())return 'اسم الخدمة مينفعش يفضل فاضي';
 if(String(priceRaw).trim()===''||!(Number(priceRaw)>=0))return 'السعر لازم يكون رقم صفر أو أكتر';
 if(String(minRaw).trim()===''||!(Number(minRaw)>=5))return 'المدة لازم تكون ٥ دقايق على الأقل';
 return '';
}
App.actions['type.save2']=function(el){
 var id=el.getAttribute('data-id'),list=types(App.state).map(function(t){return Object.assign({},t);});
 var t=list.filter(function(x){return x.id===id;})[0];if(!t)return;
 var a=document.querySelector('[data-type-name="'+id+'"]'),b=document.querySelector('[data-type-min="'+id+'"]'),
  c=document.querySelector('[data-type-price="'+id+'"]'),d=document.querySelector('[data-type-color="'+id+'"]');
 var why=badType(a&&a.value,b&&b.value,c&&c.value);
 if(why){App.toast(why,'bad');return;}
 t.name=String(a.value).trim();t.minutes=Number(b.value);t.price=Number(c.value);if(d)t.color=d.value;
 saveSettingsGuarded({visitTypes:list}).then(refresh).then(function(){App.toast('اتحفظ');App.render();}).catch(saveErr);
};
App.actions['type.add2']=function(){
 var nm=(document.getElementById('type-name')||{}).value||'';
 var minRaw=(document.getElementById('type-min')||{}).value;
 var priceRaw=(document.getElementById('type-price')||{}).value;
 var why=badType(nm, minRaw, priceRaw);
 if(why){App.toast(why,'bad');return;}
 var list=types(App.state).map(function(t){return Object.assign({},t);});
 list.push({id:'vt_'+Date.now().toString(36),name:String(nm).trim(),
  minutes:Number(minRaw),
  price:Number(priceRaw),color:'#0d3b66'});
 saveSettingsGuarded({visitTypes:list}).then(refresh).then(function(){App.toast('اتضاف');App.render();}).catch(saveErr);
};
App.actions['tpl.save']=function(){
 if(!((App.state&&App.state.role==='manager')||(window.SUPA&&SUPA.email&&String(SUPA.email()||'').indexOf('manager')===0)))return App.toast('قوالب الرسايل للمدير بس','bad');
 var out={};E.MESSAGE_KINDS.forEach(function(k){var el=document.querySelector('[data-tpl="'+k.id+'"]');
  if(el&&el.value.trim())out[k.id]=el.value.trim();});
 /* القوالب بتتحفظ في جدول message_templates — الرسايل بتتبني منه على السيرفر */
 var p=(window.SUPA&&SUPA.rest)?SUPA.rest('rpc/mq_save_templates',{method:'POST',body:{p_patch:out}}):Promise.resolve(0);
 p.then(function(){return saveSettingsGuarded({templates:out});})
  .then(refresh)
  .then(function(){App.toast('القوالب اتحفظت');App.render();})
  .catch(function(e){App.toast(App.friendlyErr?App.friendlyErr(e,'مش عارف أحفظ القوالب'):(e&&e.message)||'مش عارف أحفظ القوالب','bad');});
};
})(window);
