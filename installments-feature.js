/* الأقساط ونسبة الأطباء — بيشتغل على المشروع اللي الصفحة متوصّلة بيه (S.url)، إنتاج أو اختبار. */
(function (root) {
'use strict';
const E=root.Eyada, App=root.App, S=root.SUPA;
if (!App||!E||!S||!S.url) return;
const h=E.escapeHtml;
const rpc=(name,body)=>S.rest('rpc/'+name,{method:'POST',body});
const fmt=(n)=>new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(Number(n)/100)+' ج';
const day=x=>x?new Intl.DateTimeFormat('ar-EG-u-nu-latn',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(x+'T00:00:00Z')):'بعد تأكيد التركيب';
const arMonth=x=>new Intl.DateTimeFormat('ar-EG-u-nu-latn',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(x+'-01T00:00:00Z'));
const knownPlans=new Map();
const canBilling=()=>['manager','reception'].includes(App.state.role);
const canManager=()=>App.state.role==='manager';
const attr=(e,n)=>e.getAttribute('data-'+n);
const pill=(x)=>'<span class="badge">'+h(x)+'</span>';
const label={deposit:'مقدم التقويم',monthly:'قسط شهري',before_fitting:'قبل التركيب',after_fitting:'بعد التركيب'};
const status=(root, msg)=>{if(root?.isConnected)root.textContent=msg;};
function subject(){try{const part=S.token().split('.')[1].replace(/-/g,'+').replace(/_/g,'/'); const sub=JSON.parse(atob(part)).sub; return /^[0-9a-f-]{36}$/i.test(sub)?sub:'';}catch(_){return '';}}
const boxes=new Map();
function outbox(){const who=subject();if(!who||!root.ClinicOutbox)throw Error('سجّل دخول قبل تسجيل دفعة');if(!boxes.has(who)) boxes.set(who,root.ClinicOutbox.queue('stars-dental',who));return boxes.get(who);}
function minor(v){const s=E.toLatinDigits(v).trim().replace('٫','.');if(!/^\d{1,8}(?:\.\d{1,2})?$/.test(s))throw Error('اكتب مبلغ صحيح بالجنيه');const [p,d='']=s.split('.');const n=Number(p)*100+Number(d.padEnd(2,'0'));if(n<1)throw Error('المبلغ لازم يكون أكبر من صفر');return n;}
async function pendingMark(target){try{const q=await outbox().personal();if(!target.isConnected||!q.length)return;target.textContent='عمليات على الجهاز: '+q.filter(x=>x.state==='pending').length+' معلّقة / '+q.filter(x=>x.state==='review').length+' للمراجعة. مش داخلة في الرصيد. ';const btn=document.createElement('button');btn.type='button';btn.className='btn btn-ghost';btn.style.marginInlineStart='8px';btn.dataset.action='plan.outbox';btn.textContent='اعرض العمليات';target.appendChild(btn);}catch(_){}}
const reviewLabels={'duplicate-payment':'مبلغ زي ده متسجل قبل كده — أكّد لو دي دفعة تانية','booking-conflict':'الوقت اتحجز أو الحجز محتاج مراجعة','invoice-changed':'الفاتورة أو مبلغ الدفعة محتاج مراجعة','invalid-date':'ميعاد الحجز أو بياناته اتغيّرت','not-authorized':'الحساب مش مخوّل بتأكيد العملية'};
App.actions['plan.outbox']=async ()=>{if(!canBilling())return;try{const q=await outbox().personal();
  const rows=q.map(x=>'<div class="detail-row"><span>'+h(x.kind==='payment'?'دفعة · '+fmt(x.payload.amountMinor):'حجز · '+day(x.payload.date)+' · '+x.payload.time)+'</span><b>'+h(reviewLabels[x.reason]||'في انتظار السيرفر')+'</b></div>'+(x.state==='review'?((x.reason==='duplicate-payment'?'<button class="btn btn-ghost btn-block" data-action="plan.confirmDuplicate" data-op="'+h(x.op)+'">أيوه، دي دفعة تانية</button>':'')+'<button class="btn btn-ghost btn-block" data-action="plan.fixOp" data-op="'+h(x.op)+'" data-kind="'+h(x.kind)+'" data-inv="'+h(x.payload.invoiceId||'')+'">صحّح (افتح الشاشة وأعد العملية)</button><button class="btn btn-ghost btn-block" data-action="plan.dropOp" data-op="'+h(x.op)+'">استبعد العملية</button>'):'')).join('');
  App.openSheet('العمليات على الجهاز',rows||'<p class="hint">مفيش عمليات معلّقة.</p>',{footer:q.some(x=>x.state==='pending')?'<button class="btn btn-primary btn-block" data-action="plan.sync">جرّب المزامنة تاني</button>':''});}catch(_){App.toast('مفيش حساب متاح للمزامنة','bad');}};
App.actions['plan.confirmDuplicate']=async el=>{if(!canBilling()||el.disabled)return;el.disabled=true;try{const op=attr(el,'op');const q=outbox();const jobs=await q.personal();const job=jobs.find(x=>x.op===op);if(!job)throw Error('العملية مش موجودة');await q.markPending(op,true);App.closeSheet();const r=await flush();renderCurrent();if(r?.done)App.toast('اتسجلت دفعة تانية بعد تأكيدك');else App.toast('لسه محتاجة مراجعة','bad');}catch(e){App.toast(e.message||'مش قادر أأكد العملية','bad');}finally{el.disabled=false;}};
App.actions['plan.dropOp']=async el=>{if(!canBilling()||el.disabled)return;el.disabled=true;try{await outbox().dismiss(attr(el,'op'));App.closeSheet();App.toast('العملية اتشالت — مش هتتطبق على السيرفر');await App.actions['plan.outbox']();}catch(e){App.toast(e.message||'مش قادر أشيل العملية','bad');}finally{el.disabled=false;}};
App.actions['plan.fixOp']=async el=>{if(!canBilling())return;const inv=attr(el,'inv'),kind=attr(el,'kind');App.closeSheet();if(kind==='payment'&&inv){const fake={getAttribute:()=>inv};return App.actions['plan.open'](fake);}App.go('/book');};
App.actions['plan.sync']=async el=>{if(el.disabled)return;el.disabled=true;try{const r=await flush();renderCurrent();await App.actions['plan.outbox']();if(r?.done)App.toast('عمليات اتأكدت من السيرفر');else App.toast('مفيش تأكيد جديد لسه');}catch(_){App.toast('المزامنة مش متاحة دلوقتي','bad');}finally{el.disabled=false;}};
async function flush(){if(!navigator.onLine||!canBilling()||!subject())return null;return outbox().flush(async op=>{
  if(op.kind==='booking'){
    const v=op.payload;
    try {
      const previous=await S.rest('appointments?select=id&id=eq.'+encodeURIComponent('queued_'+op.op));
      if(previous.length) {
        const data=await Promise.all([App.store.getSettings({fresh:true}),App.store.listDoctors()]);
        const vt=(data[0].visitTypes||E.DEFAULT_VISIT_TYPES).find(t=>t.id===v.typeId);
        if(!vt) throw {review:'invalid-date'};
        const saved=await rpc('clinic_book_queued',{p_op:op.op,p_patient:v.patientId,p_doctor:v.doctorId,p_date:v.date,p_time:v.time,p_type:v.typeId,p_duration:vt.minutes,p_price:vt.price});
        return saved==='queued_'+op.op?{op:op.op,status:'confirmed'}:null;
      }
      const data=await Promise.all([App.store.getSettings({fresh:true}),App.store.listDoctors()]);
      if(!data[0]?.__ok||S.offline) return null;
      const doc=data[1].find(d=>d.id===v.doctorId&&d.active!==false);
      const vt=(data[0].visitTypes||E.DEFAULT_VISIT_TYPES).find(t=>t.id===v.typeId);
      if(!doc||!vt||E.holiday(v.date,doc,data[0])) throw {review:'invalid-date'};
      const end=E.addMinutesToTime(v.time,vt.minutes);
      const fits=E.hoursFor(doc,v.date,data[0]).some(x=>v.time>=x.start&&end.dayShift===0&&end.time<=x.end);
      if(!fits) throw {review:'invalid-date'};
      const saved=await rpc('clinic_book_queued',{p_op:op.op,p_patient:v.patientId,p_doctor:v.doctorId,p_date:v.date,p_time:v.time,p_type:v.typeId,p_duration:vt.minutes,p_price:vt.price});
      return saved==='queued_'+op.op?{op:op.op,status:'confirmed'}:null;
    }catch(e){if(e.review)throw e;if(e.status===403)throw {review:'not-authorized'};if(/محجوز|بحجز تاني/.test(e.message||''))throw {review:'booking-conflict'};if(/غير صالح|الوقت ده فات|مش متاح/.test(e.message||''))throw {review:'invalid-date'};throw e;}
  }
  if(op.kind!=='payment')return null;
  try{const key=await rpc('clinic_plan_post_payment',{p_op:op.op,p_invoice:op.payload.invoiceId,p_amount_minor:op.payload.amountMinor,p_received_at:op.recordedAt,p_confirm_duplicate:!!op.confirmDuplicate,p_method:op.payload.method||'cash'});if(key==='review_duplicate')throw {review:'duplicate-payment'};if(key!=='installment_'+op.op)return null;return {op:op.op,status:'confirmed'};}
  catch(e){if(e.status===403)throw {review:'not-authorized'};if(/(أكبر من الباقي|خطة الدفعات غير موجودة|رقم العملية مستخدم|ساعة الجهاز|متسجلة بالفعل)/.test(e.message||'')) throw {review:'invoice-changed'};throw e;}
},()=>subject());}
root.addEventListener('online',()=>{flush().then(()=>renderCurrent()).catch(()=>{});});
function planText(p){return p.kind==='ortho'?'تقويم · ٣٠٪ مقدم':'تركيبات · نص قبل ونص بعد';}
function next(plan){return (plan.due||[]).find(r=>Number(r.left_minor)>0);}
function ledgerCard(p){const r=next(p);return '<div class="card"><div class="page-head"><h2>'+h(planText(p))+'</h2>'+pill(r?'مستحق':'مكتمل')+'</div>'+
  '<div class="money-sum">'+[['إجمالي الخطة',p.total_minor],['مدفوع مؤكد',p.paid_minor],['الرصيد المتبقي',p.remaining_minor]].map(x=>'<div class="money-cell"><span>'+h(fmt(x[1]))+'</span><small>'+x[0]+'</small></div>').join('')+'</div>'+
  (r?'<p class="sub">الدفعة الجاية: '+h(label[r.kind])+' · '+h(day(r.due_on))+' · '+h(fmt(r.left_minor))+'</p>':'')+
  '<button class="btn btn-ghost btn-block" data-action="plan.open" data-invoice="'+h(p.invoice_id)+'">جدول الدفعات</button>'+
  (canManager()?'<button class="btn btn-ghost btn-block" data-action="plan.confirmActor" data-invoice="'+h(p.invoice_id)+'">تأكيد الطبيب المنفّذ (٤٠٪)</button>':'')+'</div>';}
function renderCurrent(){const page=document.getElementById('clinic-plans'), p=document.getElementById('clinic-plan-patient');if(page)paintDashboard(page);if(p)paintPatient(p,p.dataset.patient);}
function stamp(ts){try{return new Intl.DateTimeFormat('ar-EG-u-nu-latn',{hour:'2-digit',minute:'2-digit',timeZone:'Africa/Cairo'}).format(new Date(ts));}catch(_){return '';}}
const BAL_KEY='eyada_plan_bal_v1::';
function balCache(){try{return JSON.parse(localStorage.getItem(BAL_KEY+String(S&&S.url||''))||'{}')||{};}catch(_){return {};}}
function saveBalCache(m){try{localStorage.setItem(BAL_KEY+String(S&&S.url||''),JSON.stringify(m||balCache()));}catch(_){}}
async function paintPatient(box, patient){if(!canBilling())return;box.innerHTML='<h2 class="sec">خطط الدفعات</h2><div data-queue class="hint"></div><div data-balance class="skeleton sk-line"></div>'+(canManager()?'<button class="btn btn-ghost" data-action="plan.new" data-patient="'+h(patient)+'">خطة دفعات جديدة</button>':'');
  pendingMark(box.querySelector('[data-queue]')); const panel=box.querySelector('[data-balance]');
  try{const rows=await rpc('clinic_plan_balances',{p_patient:patient});if(!panel.isConnected)return;rows.forEach(p=>knownPlans.set(p.invoice_id,p));const cm=balCache();cm[patient]={ts:Date.now(),rows:rows};saveBalCache(cm);panel.className='';panel.innerHTML=rows.length?rows.map(ledgerCard).join(''):'<p class="hint">مفيش خطط دفعات للمريض ده.</p>';}catch(_){const c=balCache()[patient];panel.className='';if(c&&Array.isArray(c.rows)){panel.innerHTML='<p class="hint">آخر قراءة مؤكدة · '+h(stamp(c.ts))+'. أي دفعة جديدة تفضل معلقة لحد ما النت يرجع.</p>'+(c.rows.length?c.rows.map(ledgerCard).join(''):'<p class="hint">مفيش خطط دفعات للمريض ده.</p>');}else status(panel,'الرصيد المؤكد مش متاح حاليًا.');}}
async function paintDashboard(box){if(!canBilling())return;box.innerHTML='<h2 class="sec">الأقساط والرصيد</h2><div data-queue class="hint"></div><div data-balance class="skeleton sk-line"></div>'+(canManager()?'<div class="quick-row"><button class="btn btn-ghost" data-action="plan.report">تقرير نسبة الأطباء</button><button class="btn btn-ghost" data-action="plan.shareSetup">تحديد الطبيب الأساسي</button></div>':'');pendingMark(box.querySelector('[data-queue]'));
  const panel=box.querySelector('[data-balance]');try{const rows=await rpc('clinic_plan_balances',{});if(!panel.isConnected)return;const t=E.todayKey(), future=E.addDaysKey(t,7);let total=0,over=0,soon=0;rows.forEach(p=>{total+=Number(p.remaining_minor);for(const d of p.due||[]){if(d.due_on&&d.due_on<t)over+=Number(d.left_minor);else if(d.due_on&&d.due_on<=future)soon+=Number(d.left_minor);}});panel.className='money-sum';panel.innerHTML=[['رصيد الخطط',total],['متأخر',over],['خلال ٧ أيام',soon]].map(x=>'<div class="money-cell"><span>'+h(fmt(x[1]))+'</span><small>'+x[0]+'</small></div>').join('');}catch(_){panel.className='';status(panel,'الأرقام المؤكدة مش متاحة حاليًا.');}}
App.actions['plan.new']=async el=>{if(!canManager())return;const patient=attr(el,'patient');
  try{const invoices=await S.rest('invoices?select=id,number,total,paid,status&patient_id=eq.'+encodeURIComponent(patient)+'&status=neq.cancelled&order=created_at.desc&limit=50');
  /* الخطة بتتعمل على الباقي على الفاتورة — مش لازم تكون مدفوعة صفر */
  const leftOf=x=>Math.max(0,Number(x.total||0)-Number(x.paid||0));
  const opts=invoices.filter(x=>leftOf(x)>=1&&!knownPlans.get(x.id)).map(x=>'<option value="'+h(x.id)+'">'+h((x.number?'#'+x.number+' · ':'')+fmt(leftOf(x)*100))+'</option>').join('');
  if(!opts)return App.toast(invoices.length?'الخطة بتتعمل على فاتورة عليها باقي — الفواتير المدفوعة بالكامل أو اللي عليها خطة مش بتنفع':'اعمل فاتورة للمريض الأول قبل إضافة خطة','bad');
  App.openSheet('خطة دفعات على فاتورة', '<label class="field"><span>الفاتورة والباقي عليها</span><select id="plan-inv">'+opts+'</select></label><label class="field"><span>نوع الخطة</span><select id="plan-kind"><option value="ortho">تقويم · ٣٠٪ مقدم</option><option value="prosthetic">تركيبات · نصف قبل ونصف بعد</option></select></label><div id="plan-monthly"><label class="field"><span>عدد الأقساط الشهرية</span><input id="plan-count" type="number" min="1" max="60" inputmode="numeric"></label><label class="field"><span>تاريخ أول قسط</span><div class="plan-date-field"><output id="plan-date-ar">اختار التاريخ</output><input id="plan-first" type="date" aria-label="تاريخ أول قسط"></div></label></div><div id="plan-schedule" class="sub" aria-live="polite"></div><p class="hint">دي خطة على الفاتورة؛ مفيش دفعة بتتسجل هنا.</p>',{footer:'<button class="btn btn-primary btn-block" data-action="plan.save">أنشئ جدول الدفعات</button>'});
  const kind=document.querySelector('#plan-kind'),first=document.querySelector('#plan-first'),count=document.querySelector('#plan-count'),invoice=document.querySelector('#plan-inv');
  /* أول قسط بعد شهر من يوم الخطة — مش نفس اليوم */
  if(first&&!first.value){try{first.value=root.PlanMath.month(E.todayKey(),1);}catch(_){}}
  const redraw=()=>{document.querySelector('#plan-monthly').hidden=kind.value!=='ortho';document.querySelector('#plan-date-ar').textContent=first.value?day(first.value):'اختار التاريخ'; const invRow=invoices.find(x=>x.id===invoice.value);const total=invRow?leftOf(invRow):0;try{if(!root.PlanMath) return;document.querySelector('#plan-schedule').innerHTML=root.PlanMath.make(kind.value,Math.round(total*100),Number(count.value),first.value,E.todayKey()).map(r=>'<div class="detail-row"><span>'+h(r.name)+(r.date?' · '+h(day(r.date)):'')+'</span><b>'+h(fmt(r.amount))+'</b></div>').join('');}catch(_){document.querySelector('#plan-schedule').textContent='';}};[kind,first,count,invoice].forEach(x=>x.addEventListener('input',redraw));redraw();
  }catch(_){App.toast('الفواتير غير متاحة حاليًا','bad');}};
App.actions['plan.save']=async el=>{if(!canManager()||el.disabled)return;const kind=document.querySelector('#plan-kind')?.value;const invoice=document.querySelector('#plan-inv')?.value;const count=Number(document.querySelector('#plan-count')?.value);const first=document.querySelector('#plan-first')?.value||null;
  if(!invoice||(kind==='ortho'&&(!Number.isInteger(count)||count<1||count>60||!first)))return App.toast('اختار فاتورة وعدد وتاريخ أول قسط','bad');
  if(kind==='ortho'&&first<=E.todayKey())return App.toast('أول قسط لازم يكون بعد النهاردة — النهاردة بيتحسب مقدم التقويم','bad');
  el.disabled=true;try{await rpc('clinic_plan_create',{p_invoice:invoice,p_kind:kind,p_count:kind==='ortho'?count:null,p_first:kind==='ortho'?first:null});App.closeSheet();renderCurrent();App.toast('جدول الدفعات اتحفظ من غير تسجيل أي دفعة');}catch(e){App.toast(e.message||'الجدول ما اتحفظش','bad');}finally{el.disabled=false;}};
let curPlan=null;
App.actions['plan.open']=async el=>{if(!canBilling())return;const invoice=attr(el,'invoice');try{let p=knownPlans.get(invoice),stale=false;try{const all=await rpc('clinic_plan_balances',{});p=all.find(row=>row.invoice_id===invoice);if(p)knownPlans.set(invoice,p);}catch(e){if(!p)throw e;stale=true;}if(!p)return;curPlan=p;
  App.openSheet('جدول الدفعات', (stale?'<p class="hint">آخر قراءة مؤكدة. أي دفعة جديدة تفضل معلقة لحد ما النت يرجع.</p>':'')+(p.due||[]).map(x=>'<div class="detail-row"><span>'+h(label[x.kind]||x.kind)+' · '+h(day(x.due_on))+'</span><b>'+h(fmt(x.left_minor))+' باقي</b></div>').join('')+'<div data-queue class="hint"></div>'+(Number(p.remaining_minor)>0?'<label class="field"><span>المبلغ اللي اتقبض (جنيه)</span><input id="plan-pay-amount" inputmode="decimal"></label><label class="field"><span>طريقة الدفع</span><select id="plan-pay-method"><option value="cash">كاش</option><option value="vodafone_cash">فودافون كاش</option><option value="instapay">إنستاباي</option><option value="card">كارت</option><option value="transfer">تحويل</option></select></label>':''),{footer:(canManager()?'<button class="btn btn-ghost btn-block" data-action="plan.cancel" data-invoice="'+h(invoice)+'">إلغاء الخطة</button>':'')+(Number(p.remaining_minor)>0?'<button class="btn btn-primary btn-block" data-action="plan.pay" data-invoice="'+h(invoice)+'">سجّل الدفعة</button>':'')+((canManager()||App.state.role==='doctor')&&p.kind==='prosthetic'&&p.due?.some(x=>x.kind==='after_fitting'&&!x.due_on)?'<button class="btn btn-ghost btn-block" data-action="plan.fittingDone" data-invoice="'+h(invoice)+'">أكد إن التركيب تم</button>':'')});const queue=document.querySelector('#sheet [data-queue]');if(queue)pendingMark(queue);
  }catch(_){App.toast('مش قادر أعرض جدول الدفعات دلوقتي','bad');}};
App.actions['plan.pay']=async el=>{if(!canBilling()||el.disabled)return;el.disabled=true;try{const invoiceId=attr(el,'invoice');const amountMinor=minor(document.querySelector('#plan-pay-amount')?.value);if(!curPlan||curPlan.remaining_minor===undefined||curPlan.remaining_minor===null)throw Error('الخطة مش محمّلة — افتح جدول الدفعات تاني');const leftMinor=Number(curPlan.remaining_minor||0);if(amountMinor<=0)throw Error('اكتب مبلغ أكبر من صفر');if(amountMinor>leftMinor)throw Error('المبلغ أكبر من الباقي على الخطة — الباقي '+fmt(leftMinor)+' بس');const q=outbox();if((await q.personal()).some(j=>j.kind==='payment'&&j.payload.invoiceId===invoiceId))throw Error('فيه دفعة معلقة أو للمراجعة على نفس الفاتورة');const method=document.querySelector('#plan-pay-method')?.value||'cash';await q.put('payment',{invoiceId,amountMinor,method});App.closeSheet();App.toast('الدفعة محفوظة على الجهاز وفي انتظار تأكيد السيرفر');const r=await flush();renderCurrent();if(r?.done)App.toast('السيرفر أكد تسجيل الدفعة');}catch(e){App.toast(e.message||'مش قادر أحتفظ بالدفعة على الجهاز','bad');}finally{el.disabled=false;}};
App.actions['plan.cancel']=el=>{if(!canManager())return;const inv=attr(el,'invoice');
  App.openSheet('إلغاء الخطة','<p class="hint">الإلغاء بيرجّع الفاتورة للتعديل، وبيسيب الدفعات اللي اتسجلت زي ما هي في السجل.</p><label class="field"><span>سبب الإلغاء</span><input id="plan-cancel-reason" maxlength="120"></label>',{footer:'<button class="btn btn-primary btn-block" data-action="plan.cancelDo" data-invoice="'+h(inv)+'">ألغِ الخطة</button>'});};
App.actions['plan.cancelDo']=async el=>{if(!canManager()||el.disabled)return;const reason=(document.querySelector('#plan-cancel-reason')?.value||'').trim();if(reason.length<3)return App.toast('اكتب سبب الإلغاء','bad');el.disabled=true;try{await rpc('clinic_plan_cancel',{p_invoice:attr(el,'invoice'),p_reason:reason});App.closeSheet();renderCurrent();App.toast('الخطة اتلغت والفاتورة رجعت للتعديل');}catch(e){App.toast(e.message||'الإلغاء ما تمش','bad');}finally{el.disabled=false;}};
App.actions['plan.shareSetup']=()=>{if(!canManager())return;const options=doctorOptions();if(!options)return App.toast('مفيش دكاترة مسجلين','bad');
  App.openSheet('الطبيب الأساسي', '<p class="hint">اختيار مرة واحدة. الطبيب الأساسي مش بيتحسب له الـ٤٠٪.</p><label class="field"><span>الطبيب الأساسي</span><select id="plan-primary-doctor"><option value="">اختار دكتور</option>'+options+'</select></label>', {footer:'<button class="btn btn-primary btn-block" data-action="plan.shareSet">ثبّت اختيار الطبيب الأساسي</button>'});};
function doctorOptions(){return App.state.doctors.filter(x=>x.active!==false).map(x=>'<option value="'+h(x.id)+'">'+h(x.name)+'</option>').join('');}
App.actions['plan.shareSet']=async el=>{if(!canManager()||el.disabled)return;const id=document.querySelector('#plan-primary-doctor')?.value;if(!id)return App.toast('اختار دكتور','bad');el.disabled=true;try{await rpc('clinic_share_primary',{p_doctor:id});App.closeSheet();App.toast('الطبيب الأساسي اتحفظ');}catch(e){App.toast(e.message||'الاختيار ما اتحفظش','bad');}finally{el.disabled=false;}};
App.actions['plan.confirmActor']=el=>{if(!canManager())return;const inv=attr(el,'invoice');const opts=doctorOptions();
  App.openSheet('تأكيد منفّذ الإجراء','<p class="hint">اختار الدكتور اللي نفّذ الإجراء بالفعل، مش الدكتور المحجوز على اسمه.</p><label class="field"><span>الطبيب المنفّذ</span><select id="plan-performer"><option value="">اختار دكتور</option>'+opts+'</select></label>',{footer:'<button class="btn btn-primary btn-block" data-action="plan.saveActor" data-invoice="'+h(inv)+'">أكد الطبيب المنفّذ</button>'});};
App.actions['plan.saveActor']=async el=>{if(!canManager()||el.disabled)return;const doc=document.querySelector('#plan-performer')?.value;if(!doc)return App.toast('اختار دكتور','bad');el.disabled=true;try{await rpc('clinic_share_confirm',{p_invoice:attr(el,'invoice'),p_doctor:doc});App.closeSheet();App.toast('اتسجل الدكتور المنفّذ');}catch(e){App.toast(e.message||'المنفّذ ما اتحفظش','bad');}finally{el.disabled=false;}};
App.actions['plan.fittingDone']=async el=>{if(!['doctor','manager'].includes(App.state.role)||el.disabled)return;el.disabled=true;try{await rpc('clinic_plan_finish_fitting',{p_invoice:attr(el,'invoice')});App.closeSheet();renderCurrent();App.toast('تم تسجيل مرحلة التركيب؛ ده مش تسجيل دفعة');}catch(e){App.toast(e.message||'المرحلة ما اتحفظتش','bad');}finally{el.disabled=false;}};
/* الفواتير اللي عليها خطة وناقصها تأكيد الطبيب المنفّذ — أساس الحالة الفاضية في تقرير النسبة */
/* التأكيد على السيرفر بيقبل بس فاتورة إجراء واحد وزيارة منتهية لنفس المريض —
   فبنفلتر القايمة على نفس الشرط عشان كل زرار «تأكيد» يشتغل فعلاً */
async function eligibleMissing(rows){
  if(!rows||!rows.length)return {ok:[],blocked:0};
  try{
    const ids=rows.map(x=>x.invoice_id);
    const invs=await S.rest('invoices?select=id,appointment_id,lines,total,paid&id=in.('+ids.map(encodeURIComponent).join(',')+')');
    const apptIds=(invs||[]).map(i=>i.appointment_id).filter(Boolean);
    const appts=apptIds.length?await S.rest('appointments?select=id,status,patient_id&id=in.('+apptIds.map(encodeURIComponent).join(',')+')'):[];
    const done={};(appts||[]).forEach(a=>{if(a&&a.status==='done')done[a.id]=true;});
    const byId={};(invs||[]).forEach(i=>{byId[i.id]=i;});
    const ok=rows.filter(x=>{const i=byId[x.invoice_id];return !!i&&!!i.appointment_id&&!!done[i.appointment_id]&&Array.isArray(i.lines)&&i.lines.length===1;})
      .map(x=>{const i=byId[x.invoice_id];return Object.assign({},x,{paid:Number(i.paid||0),total:Number(i.total||0)});});
    return {ok:ok,blocked:rows.length-ok.length};
  }catch(_){return {ok:rows,blocked:0};}
}
async function paintMissing(){
  const box=document.getElementById('plan-share-missing');if(!box)return;
  status(box,'بيتحمّل…');
  try{
    const all=await rpc('clinic_share_unconfirmed',{});
    if(!box.isConnected)return;
    const res=await eligibleMissing(all||[]);
    const rows=res.ok;
    if(!rows.length){
      if(!(all||[]).length){
        box.innerHTML='<p class="hint">مفيش أرقام تتحسب الشهر ده، ومفيش أي فاتورة عليها خطة أقساط لسه. أول ما تتعمل خطة، النسبة هتتحسب من الدفعات المؤكدة اللي عليها «الطبيب المنفّذ».</p>';
        return;
      }
      box.innerHTML='<p class="hint">مفيش أرقام تتحسب الشهر ده. كل الفواتير اللي عليها خطة متأكد لها الطبيب المنفّذ — أي دفعة تتأكد بعد كده بتتحسب لصاحبها.</p>'+
        (res.blocked?('<p class="hint">فيه '+res.blocked+' فاتورة عليها خطة لسه مش جاهزة للتأكيد (الزيارة مش منتهية أو الفاتورة أكتر من إجراء).</p>'):'');
      return;
    }
    box.innerHTML=rows.map(x=>'<div class="pay-row"><span>'+h((x.invoice_number?'#'+x.invoice_number+' · ':'')+(x.patient_name||''))+'</span><small>'+(Number(x.total||0)>0?('محصّل '+h(fmt(Number(x.paid||0)*100))+' من '+h(fmt(Number(x.total||0)*100))):'')+'</small><button class="mini" data-action="plan.confirmOne" data-invoice="'+h(x.invoice_id)+'">تأكيد</button></div>').join('')+(res.blocked?('<p class="hint">فيه '+res.blocked+' فاتورة عليها خطة لسه مش جاهزة للتأكيد (الزيارة مش منتهية أو الفاتورة أكتر من إجراء).</p>'):'')+
      '<button class="btn btn-ghost btn-block" data-action="plan.confirmAll">تأكيد الجماعي</button>';
  }catch(_){
    box.innerHTML='<p class="hint">مفيش دفعة مؤكدة منسوبة لطبيب مشارك — النسبة بتتحسب من الدفعات المؤكدة اللي عليها «الطبيب المنفّذ». افتح كارت الخطة واضغط «تأكيد الطبيب المنفّذ (٤٠٪)».</p>';
  }
}
function performerSheet(title,hint,action,labelTxt){
  const opts=doctorOptions();if(!opts)return App.toast('مفيش دكاترة مسجلين','bad');
  App.openSheet(title,'<p class="hint">'+hint+'</p><label class="field"><span>الطبيب المنفّذ</span><select id="plan-performer"><option value="">اختار دكتور</option>'+opts+'</select></label>',{footer:'<button class="btn btn-primary btn-block" data-action="'+action+'">'+labelTxt+'</button>'});
}
App.actions['plan.confirmOne']=el=>{if(!canManager())return;performerSheet('تأكيد الطبيب المنفّذ','اختار الدكتور اللي نفّذ الإجراء على الفاتورة دي.','plan.confirmSave','أكد');const b=document.querySelector('#sheet [data-action="plan.confirmSave"]');if(b)b.setAttribute('data-invoice',attr(el,'invoice'));};
App.actions['plan.confirmSave']=async el=>{if(!canManager()||el.disabled)return;const doc=document.querySelector('#plan-performer')?.value;const inv=attr(el,'invoice');if(!doc)return App.toast('اختار دكتور','bad');el.disabled=true;try{await rpc('clinic_share_confirm',{p_invoice:inv,p_doctor:doc});App.closeSheet();App.toast('اتسجل الطبيب المنفّذ — التقرير اتحدّث');App.actions['plan.report']();}catch(e){App.toast(e.message||'التأكيد ما اتحفظش','bad');el.disabled=false;}};
App.actions['plan.confirmAll']=()=>{if(!canManager())return;performerSheet('تأكيد جماعي','هيتأكد نفس الطبيب لكل الفواتير اللي عليها خطة ولسه من غير تأكيد.','plan.confirmSaveAll','أكّد الكل');};
App.actions['plan.confirmSaveAll']=async el=>{if(!canManager()||el.disabled)return;const doc=document.querySelector('#plan-performer')?.value;if(!doc)return App.toast('اختار دكتور','bad');el.disabled=true;try{const all=await rpc('clinic_share_unconfirmed',{});const rows=(await eligibleMissing(all||[])).ok;if(!rows.length)throw Error('مفيش فواتير جاهزة للتأكيد');let ok=0,fail=0;for(const x of rows){try{await rpc('clinic_share_confirm',{p_invoice:x.invoice_id,p_doctor:doc});ok++;}catch(_){fail++;}}App.closeSheet();App.actions['plan.report']();App.toast(fail?('اتأكد '+ok+' · فشل '+fail):('اتأكد '+ok+' فاتورة'));}catch(e){App.toast(e.message||'التأكيد الجماعي ما اتمش','bad');el.disabled=false;}};
App.actions['plan.report']=async ()=>{if(!canManager())return;const mon=E.todayKey().slice(0,7);App.openSheet('نسبة الأطباء', '<p class="hint">٤٠٪ من الدفعات المؤكدة في الشهر · بتوقيت القاهرة.</p><label class="field"><span>شهر العرض</span><div class="plan-date-field"><output id="plan-share-month-ar">'+h(arMonth(mon))+'</output><input type="month" aria-label="شهر العرض" id="plan-share-month" value="'+mon+'"></div></label><div id="plan-share-data" class="list" aria-live="polite"></div>');const month=document.querySelector('#plan-share-month'),target=document.querySelector('#plan-share-data');let seq=0;const draw=async()=>{if(!month.value)return;document.getElementById('plan-share-month-ar').textContent=arMonth(month.value);const n=++seq;status(target,'بيتحمّل…');try{const rows=await rpc('clinic_share_report',{p_month:month.value+'-01'});if(!target.isConnected||n!==seq)return;target.innerHTML=rows.length?rows.map(x=>'<div class="card"><b>'+h(x.doctor_name)+'</b><p class="sub">محصّل '+h(fmt(x.collected*100))+' · المستحق '+h(fmt(x.share*100))+'</p></div>').join(''):'<div id="plan-share-missing" class="list" aria-live="polite"></div>';if(!rows.length)paintMissing();}catch(_){status(target,'التقرير غير متاح حاليًا.');}};month.addEventListener('input',draw);draw();};
root.queueExistingClinicBooking=async function(input){
  if(!canBilling())throw Error('الحجز مش متاح للحساب ده');
  const q=outbox();if((await q.personal()).some(x=>x.kind==='booking'&&x.payload.patientId===input.patientId&&x.payload.doctorId===input.doctorId&&x.payload.date===input.date&&x.payload.time===input.time))throw Error('الحجز ده موجود بالفعل في قائمة الانتظار');
  const saved=await q.put('booking',input);
  await flush().catch(()=>null);
  const left=(await q.personal()).find(x=>x.op===saved.op);
  return {confirmed:!left, review:left?.state==='review'};
};
root.paintPatientPlans=paintPatient;
function hideBookingForDoctors(){const on=App.state.role==='doctor';let st=document.getElementById('plan-role-css');if(on&&!st){st=document.createElement('style');st.id='plan-role-css';st.textContent='[data-action="book.new"],a[href="#/book"]{display:none!important}';document.head.appendChild(st);}else if(!on&&st)st.remove();}
function mountBoxes(){const hash=String(location.hash||'#/today');const root=document.getElementById('app');if(!root)return;if(/^#\/?(today)?$/.test(hash)){let b=document.getElementById('clinic-plans');if(!b){b=document.createElement('div');b.id='clinic-plans';b.className='clinic-plans';root.appendChild(b);}}const m=hash.match(/^#\/patient\/([^\/?]+)/);if(m){let b=document.getElementById('clinic-plan-patient');if(!b){b=document.createElement('div');b.id='clinic-plan-patient';b.className='clinic-plan-patient';root.appendChild(b);}b.dataset.patient=decodeURIComponent(m[1]);}}
const previous=App.afterRender;App.afterRender=function(){if(previous)previous.apply(this,arguments);hideBookingForDoctors();mountBoxes();const b=document.getElementById('clinic-plans');if(b)paintDashboard(b);const pb=document.getElementById('clinic-plan-patient');if(pb&&pb.dataset.patient)paintPatient(pb,pb.dataset.patient);};
// Retry confirmed-safe operations on startup after account restoration.
root.addEventListener('load',()=>{if(subject())flush().then(renderCurrent).catch(()=>{});});
})(window);
