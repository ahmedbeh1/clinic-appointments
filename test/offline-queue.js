/* Draft staged module; not loaded by the live app. Server must enforce idempotency. */
(function(root){
'use strict';
const id=/^[0-9A-Za-z_-]{1,100}$/;
function validKey(s){return typeof s==='string' && id.test(s);}
function queue(scope, owner){
  if(!validKey(scope)||!validKey(owner)) throw new TypeError('scope and staff ID must be opaque identifiers');
  const dbName='clinic-outbox-v1-'+scope;
  const req=indexedDB.open(dbName,1);
  const db=new Promise((ok,bad)=>{req.onupgradeneeded=()=>req.result.createObjectStore('outbox',{keyPath:'op'});req.onsuccess=()=>ok(req.result);req.onerror=()=>bad(req.error);req.onblocked=()=>bad(Error('storage blocked'));});
  async function tx(mode,fn){const d=await db;return new Promise((ok,bad)=>{const t=d.transaction('outbox',mode);let result;const r=fn(t.objectStore('outbox'));r.onsuccess=()=>{result=r.result;};t.oncomplete=()=>ok(result);t.onabort=()=>bad(t.error||Error('storage write failed'));});}
  const personal=async()=> (await tx('readonly',s=>s.getAll())).filter(x=>x.owner===owner).sort((x,y)=>x.recordedAt.localeCompare(y.recordedAt));
  async function put(kind, p){
    let payload;
    if(kind==='payment' && validKey(p.invoiceId) && Number.isSafeInteger(p.amountMinor) && p.amountMinor>0 && ['cash','card','transfer'].includes(p.method||'cash')) payload={invoiceId:p.invoiceId,amountMinor:p.amountMinor,method:p.method||'cash'};
    else if(kind==='booking' && validKey(p.patientId) && validKey(p.doctorId) && validKey(p.typeId) && /^\d{4}-\d{2}-\d{2}$/.test(p.date) && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(p.time)) payload={patientId:p.patientId,doctorId:p.doctorId,typeId:p.typeId,date:p.date,time:p.time};
    else throw new TypeError('Invalid outbox request');
    const op={op:crypto.randomUUID(),owner,recordedAt:new Date().toISOString(),kind,payload,state:'pending'};
    // Await the transaction, not only the put request, before saying saved locally.
    if(!navigator.locks) throw Error('حفظ العملية المعلّقة مش متاح في المتصفح ده');
    return navigator.locks.request(dbName+':'+owner+':enqueue',async()=>{
      const duplicates=(await personal()).some(x=>kind==='payment'&&x.kind===kind&&x.payload.invoiceId===payload.invoiceId||kind==='booking'&&x.kind===kind&&x.payload.patientId===payload.patientId&&x.payload.doctorId===payload.doctorId&&x.payload.date===payload.date&&x.payload.time===payload.time);
      if(duplicates) throw Error('فيه عملية معلّقة أو للمراجعة لنفس الحجز أو الفاتورة');
      await tx('readwrite',s=>s.add(op));return op;
    });
  }
  async function flush(send,currentOwner){
    if(!navigator.locks) return {pending:true,reason:'lock-unavailable'};
    return navigator.locks.request(dbName+':'+owner,{ifAvailable:true},async lock=>{
      if(!lock) return {pending:true,reason:'already-syncing'};
      const jobs=await personal();let done=0;
      for(const op of jobs){
        if(op.state!=='pending')continue;
        if((await currentOwner())!==owner)return {done,pending:true,reason:'session-changed'};
        try{
          const res=await send(op);
          if(!res||res.op!==op.op||res.status!=='confirmed') return {done,pending:true,reason:'no-server-confirmation'};
          await tx('readwrite',s=>s.delete(op.op));done++;
        }catch(e){
          // Network errors, timeout, and expired sign-in remain pending. Rejected business operations need human review.
          const reason=e && e.review;
          if(['booking-conflict','invoice-changed','invalid-date','not-authorized','duplicate-payment'].includes(reason)){
            await tx('readwrite',s=>s.put({...op,state:'review',reason}));
            continue;
          }
          return {done,pending:true,reason:'retryable-or-unknown'};
        }
      }
      return {done,pending:(await personal()).length>0};
    });
  }
  async function dismiss(op){await tx('readwrite',s=>s.delete(op));return true;}
  async function retry(op){const job=(await personal()).find(x=>x.op===op);if(!job)throw Error('العملية مش موجودة');await tx('readwrite',s=>s.put(Object.assign({},job,{state:'pending',reason:null})));return true;}
  async function markPending(op,confirmDuplicate){const job=(await personal()).find(x=>x.op===op);if(!job)throw Error('العملية مش موجودة');await tx('readwrite',s=>s.put(Object.assign({},job,{state:'pending',reason:null,confirmDuplicate:!!confirmDuplicate})));}
  return {put,personal,flush,markPending,dismiss,retry};
}
root.ClinicOutbox={queue};
})(window);
