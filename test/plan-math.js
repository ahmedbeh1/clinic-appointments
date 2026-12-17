(function (root) {
  'use strict';
  function parse(text) {
    const s = String(text).trim().replace(/[٠-٩]/g, x => '٠١٢٣٤٥٦٧٨٩'.indexOf(x)).replace('٫', '.');
    if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(s)) throw new Error('اكتب إجمالي صحيح بالجنيه (لحد رقمين بعد العلامة).');
    const [major, minor = ''] = s.split('.');
    const cents = Number(major) * 100 + Number(minor.padEnd(2, '0'));
    if (cents < 100) throw new Error('إجمالي الخطة لازم يكون جنيه واحد على الأقل.');
    return cents;
  }
  function month(first, offset) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(first)) throw new Error('اختار تاريخ أول قسط.');
    const dt = new Date(first + 'T00:00:00Z');
    if (!Number.isFinite(+dt) || dt.toISOString().slice(0,10) !== first) throw new Error('اختار تاريخ صالح.');
    const y = dt.getUTCFullYear(), m = dt.getUTCMonth() + offset, d = dt.getUTCDate();
    return new Date(Date.UTC(y, m, Math.min(d, new Date(Date.UTC(y,m+1,0)).getUTCDate()))).toISOString().slice(0,10);
  }
  function make(kind, total, count, first, planDate) {
    if (kind !== 'ortho' && kind !== 'prosthetic') throw new Error('اختار نوع خطة.');
    if (!Number.isSafeInteger(total) || total < 100) throw new Error('الإجمالي مش صالح.');
    const initial = Math.round(total * (kind === 'ortho' ? 30 : 50) / 100);
    const remainder = total - initial;
    if (kind === 'prosthetic') return [{name:'قبل التركيب', amount:initial}, {name:'بعد التركيب', amount:remainder}];
    if (!Number.isInteger(count) || count < 1 || count > 60) throw new Error('اختار عدد أقساط من ١ لـ٦٠ في المعاينة.');
    if (first <= planDate) throw new Error('أول قسط لازم يكون بعد يوم الخطة (المقدم) — بعد شهر على الأقل.');
    const base = Math.floor(remainder/count), extra = remainder%count;
    return [{name:'مقدم التقويم', amount:initial, date:planDate}].concat(Array.from({length:count}, (_,i)=>({name:'قسط '+(i+1), amount:base+(i===count-1?extra:0), date:month(first,i)})));
  }
  root.PlanMath = {parse,month,make};
  if (typeof module !== 'undefined') module.exports=root.PlanMath;
})(typeof window === 'undefined' ? globalThis : window);
