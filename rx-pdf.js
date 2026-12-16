/* rx-pdf.js — روشتة A5 PDF من التطبيق نفسه
   الرسم على canvas مقاس A5 حقيقي (148×210 مم) ثم تجميع PDF بمقاس A5 بالظبط،
   وترقيم الصفحات بيتحسب هنا مش في متصفح الطباعة. الـQR بينزل مع آخر دواء على نفس الصفحة دايماً.
   مفيش أي مكتبة خارجية. */
(function (global) {
  'use strict';

  var DPI = 150;                       /* 150 نقطة في البوصة كفاية للطباعة وواضحة */
  var PX_PER_MM = DPI / 25.4;
  var PAGE_W_MM = 148, PAGE_H_MM = 210;
  var PAGE_W = Math.round(PAGE_W_MM * PX_PER_MM);   /* 874 */
  var PAGE_H = Math.round(PAGE_H_MM * PX_PER_MM);   /* 1240 */
  var PT_PER_MM = 72 / 25.4;
  var MARGIN = Math.round(8 * PX_PER_MM);           /* 8 مم هامش */

  var NAVY = '#0B2A5B', GOLD = '#B58A2B', INK = '#1b1530', SOFT = '#5b5568', LINE = '#d7d2e2';
  var BAND = '#eef2f9', WARN = '#B91C1C';

  var FONT = '"IBM Plex Sans Arabic","Segoe UI",Tahoma,Arial,sans-serif';

  function px(pt) { return Math.round(pt * DPI / 72); }
  function setFont(ctx, sizePt, bold) { ctx.font = (bold ? '700 ' : '400 ') + px(sizePt) + 'px ' + FONT; }
  function ar(ctx) { ctx.direction = 'rtl'; }

  /* تقسيم النص لسطور بحيث ميتعديش العرض */
  function wrap(ctx, text, maxW) {
    text = String(text == null ? '' : text);
    if (!text) return [''];
    var words = text.split(/\s+/), lines = [], cur = '';
    for (var i = 0; i < words.length; i++) {
      var test = cur ? cur + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width <= maxW || !cur) cur = test;
      else { lines.push(cur); cur = words[i]; }
    }
    if (cur) lines.push(cur);
    return lines;
  }

  function newPage(ctx) {
    var c = ctx.canvas;
    var cv = document.createElement('canvas');
    cv.width = PAGE_W; cv.height = PAGE_H;
    return cv.getContext('2d');
  }

  /* ------------------------------ الرسم ------------------------------ */
  function drawHeader(ctx, o, pageNo) {
    var y = MARGIN;
    ctx.textBaseline = 'alphabetic';
    ar(ctx);
    ctx.textAlign = 'right';
    setFont(ctx, 15, true); ctx.fillStyle = NAVY;
    ctx.fillText(o.clinic || 'عيادة أسنان', PAGE_W - MARGIN, y + px(15));
    setFont(ctx, 9, false); ctx.fillStyle = SOFT;
    var sub = 'عيادة أسنان' + (o.phone ? ' · ' + o.phone : '');
    ctx.fillText(sub, PAGE_W - MARGIN, y + px(15) + px(11));

    /* علامة ℞ على الشمال */
    ctx.textAlign = 'left';
    setFont(ctx, 24, true); ctx.fillStyle = NAVY;
    ctx.fillText('\u211E', MARGIN, y + px(19));

    y += px(15) + px(13);
    ctx.strokeStyle = NAVY; ctx.lineWidth = Math.max(2, Math.round(PX_PER_MM * 0.6));
    ctx.beginPath(); ctx.moveTo(MARGIN, y); ctx.lineTo(PAGE_W - MARGIN, y); ctx.stroke();
    ctx.strokeStyle = GOLD; ctx.lineWidth = Math.max(1, Math.round(PX_PER_MM * 0.22));
    ctx.beginPath(); ctx.moveTo(MARGIN, y + 3); ctx.lineTo(PAGE_W - MARGIN, y + 3); ctx.stroke();

    if (pageNo > 1) {
      ctx.textAlign = 'left'; setFont(ctx, 8.5, false); ctx.fillStyle = SOFT;
      ctx.fillText('صفحة ' + pageNo, MARGIN, y + px(11));
      y += px(11);
    }
    return y + px(4);
  }

  function drawMeta(ctx, o, y) {
    ar(ctx);
    ctx.textAlign = 'right';
    setFont(ctx, 10, false); ctx.fillStyle = INK;
    var l1 = 'المريض: ' + (o.patient || '') + (o.patientPhone ? ' · ' + o.patientPhone : '');
    ctx.fillText(l1, PAGE_W - MARGIN, y + px(10));
    y += px(13);
    ctx.fillStyle = SOFT;
    ctx.fillText('التاريخ: ' + (o.date || ''), PAGE_W - MARGIN, y + px(10));
    return y + px(15);
  }

  function drawTableHead(ctx, y) {
    var h = px(15);
    ctx.fillStyle = BAND;
    ctx.fillRect(MARGIN, y, PAGE_W - 2 * MARGIN, h);
    ctx.fillStyle = NAVY;
    setFont(ctx, 9, true);
    ar(ctx); ctx.textAlign = 'right';
    ctx.fillText('الدواء', PAGE_W - MARGIN - 6, y + px(10.5));
    ctx.textAlign = 'right';
    ctx.fillText('الجرعة', MARGIN + 322 - 6, y + px(10.5));
    return y + h;
  }

  function rowLayout(ctx, it, cols) {
    var arSize = 11.5, enSize = 8.5, doseSize = 10;
    setFont(ctx, arSize, true);
    var nameLines = wrap(ctx, it.ar || '', cols.nameW - 8);
    var sub = [it.en, it.form].filter(Boolean).join(' · ');
    setFont(ctx, enSize, false);
    var subLines = sub ? wrap(ctx, sub, cols.nameW - 8) : [];
    /* الجرعة والمدة في سطر واحد عشان تدخل أدوية أكتر في الصفحة */
    var doseTxt = [it.dose, it.duration].filter(Boolean).join(' · ');
    setFont(ctx, doseSize, false);
    var doseLines = doseTxt ? wrap(ctx, doseTxt, cols.doseW - 8) : [];
    var nameH = nameLines.length * px(arSize + 1.2);
    var subH = subLines.length * px(enSize + 0.9);
    var doseH = doseLines.length * px(doseSize + 1.2);
    var h = px(2) + nameH + subH + Math.max(doseH, px(arSize)) + px(2);
    return { h: Math.max(h, px(18)), nameLines: nameLines, subLines: subLines, doseLines: doseLines, arSize: arSize, enSize: enSize, doseSize: doseSize };
  }

  function drawRow(ctx, it, idx, y, L, cols) {
    var xRight = PAGE_W - MARGIN;
    /* الرقم */
    ctx.textAlign = 'right'; setFont(ctx, 8.5, false); ctx.fillStyle = '#9a95a8';
    ar(ctx);
    ctx.fillText(String(idx + 1), xRight - 4, y + px(11));

    var nameRight = xRight - cols.numW;
    ctx.textAlign = 'right'; ctx.fillStyle = INK;
    setFont(ctx, L.arSize, true);
    var yy = y + px(2) + px(L.arSize);
    L.nameLines.forEach(function (line) { ctx.fillText(line, nameRight - 4, yy); yy += px(L.arSize + 1.2); });
    if (L.subLines.length) {
      setFont(ctx, L.enSize, false); ctx.fillStyle = SOFT;
      L.subLines.forEach(function (line) { yy += px(0.6); ctx.fillText(line, nameRight - 4, yy); yy += px(L.enSize + 0.9); });
    }

    var doseRight = nameRight - cols.nameW;
    setFont(ctx, L.doseSize, false); ctx.fillStyle = INK;
    var dy = y + px(2) + px(L.doseSize);
    L.doseLines.forEach(function (line) { ctx.fillText(line, doseRight - 4, dy); dy += px(L.doseSize + 1.2); });

    ctx.strokeStyle = LINE; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(MARGIN, y + L.h); ctx.lineTo(xRight, y + L.h); ctx.stroke();
    return y + L.h;
  }

  function drawTail(ctx, o, y, bottom) {
    var xRight = PAGE_W - MARGIN;
    /* خط التوقيع */
    y += px(10);
    ctx.strokeStyle = '#c9c3d8'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(MARGIN, y); ctx.lineTo(xRight, y); ctx.stroke();
    y += px(10);
    ar(ctx); ctx.textAlign = 'right'; setFont(ctx, 10, false); ctx.fillStyle = INK;
    if (o.doctor) ctx.fillText(o.doctor, xRight, y + px(9));
    ctx.textAlign = 'left'; ctx.fillStyle = SOFT; setFont(ctx, 9, false);
    ctx.fillText(o.date || '', MARGIN, y + px(9));

    /* الـQR + اللافتة */
    y += px(16);
    ctx.strokeStyle = LINE; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(MARGIN, y); ctx.lineTo(xRight, y); ctx.stroke();
    y += px(7);
    var qrSize = Math.round(18 * PX_PER_MM);
    if (o.qr) {
      try { ctx.drawImage(o.qr, xRight - qrSize, y, qrSize, qrSize); } catch (e) {}
    }
    ar(ctx); ctx.textAlign = 'right'; ctx.fillStyle = NAVY;
    setFont(ctx, 10, true);
    ctx.fillText('احجز ميعادك أونلاين', xRight - qrSize - px(8), y + px(11));
    setFont(ctx, 8.5, false); ctx.fillStyle = SOFT;
    ctx.fillText('امسح الكود بكاميرا الموبايل', xRight - qrSize - px(8), y + px(22));
    y += qrSize + px(4);

    /* سطر أخير */
    ctx.textAlign = 'center'; setFont(ctx, 8, false); ctx.fillStyle = '#9a95a8';
    ctx.fillText('الجرعات المكتوبة استرشادية، وتُعدّل حسب حالة المريض.', PAGE_W / 2, Math.min(y + px(9), bottom));
    return y;
  }

  /* ------------------------------ الـPDF ------------------------------ */
  function u16(n) { return String.fromCharCode((n >> 8) & 255, n & 255); }
  function u32(n) { return String.fromCharCode((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255); }

  function b64ToBytes(b64) {
    var bin = global.atob(b64), n = bin.length, out = new Uint8Array(n);
    for (var i = 0; i < n; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function buildPdf(pages) {
    /* pages: [{jpegBytes, w, h}] بمقاس A5 بالنقاط */
    var wPt = PAGE_W_MM * PT_PER_MM, hPt = PAGE_H_MM * PT_PER_MM;
    var chunks = [], offsets = [], len = 0;
    function push(s) {
      var b = (typeof s === 'string') ? null : s;
      chunks.push(b || s);
      len += (b ? b.length : s.length);
    }
    function byteLen() { return len; }

    push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

    var nPages = pages.length;
    var objCount = 2 + nPages * 3;      /* catalog, pages, then per page: page, contents, image */
    function obj(num, body) {
      offsets[num] = byteLen();
      push(num + ' 0 obj\n' + body + '\nendobj\n');
    }

    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    var kids = [];
    for (var i = 0; i < nPages; i++) kids.push((3 + i * 3) + ' 0 R');
    obj(2, '<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + nPages + ' >>');

    for (var p = 0; p < nPages; p++) {
      var pageNum = 3 + p * 3, contNum = pageNum + 1, imgNum = pageNum + 2;
      obj(pageNum, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + wPt.toFixed(2) + ' ' + hPt.toFixed(2) + '] ' +
        '/Resources << /XObject << /Im0 ' + imgNum + ' 0 R >> >> /Contents ' + contNum + ' 0 R >>');
      var content = 'q ' + wPt.toFixed(2) + ' 0 0 ' + hPt.toFixed(2) + ' 0 0 cm /Im0 Do Q';
      obj(contNum, '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream');
      var pg = pages[p];
      offsets[imgNum] = byteLen();
      push(imgNum + ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + pg.w + ' /Height ' + pg.h +
        ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + pg.bytes.length + ' >>\nstream\n');
      push(pg.bytes);
      push('\nendstream\nendobj\n');
    }

    var xrefPos = byteLen();
    var xref = 'xref\n0 ' + (objCount + 1) + '\n0000000000 65535 f \n';
    for (var o = 1; o <= objCount; o++) {
      var off = offsets[o] || 0;
      xref += ('0000000000' + off).slice(-10) + ' 00000 n \n';
    }
    push(xref);
    push('trailer\n<< /Size ' + (objCount + 1) + ' /Root 1 0 R >>\nstartxref\n' + xrefPos + '\n%%EOF\n');

    /* تجميع */
    var total = 0;
    chunks.forEach(function (c) { total += (typeof c === 'string') ? c.length : c.length; });
    var out = new Uint8Array(total), pos = 0;
    chunks.forEach(function (c) {
      if (typeof c === 'string') {
        for (var i = 0; i < c.length; i++) out[pos++] = c.charCodeAt(i) & 255;
      } else {
        out.set(c, pos); pos += c.length;
      }
    });
    return new Blob([out], { type: 'application/pdf' });
  }

  /* ------------------------------ الواجهة ------------------------------ */
  var SITE_QR = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 37 37" shape-rendering="crispEdges"><rect width="37" height="37" fill="#fff"/><path d="M2,2h7v1h-7zM13,2h1v1h-1zM15,2h1v1h-1zM18,2h5v1h-5zM25,2h1v1h-1zM28,2h7v1h-7zM2,3h1v1h-1zM8,3h1v1h-1zM11,3h1v1h-1zM15,3h5v1h-5zM24,3h1v1h-1zM26,3h1v1h-1zM28,3h1v1h-1zM34,3h1v1h-1zM2,4h1v1h-1zM4,4h3v1h-3zM8,4h1v1h-1zM10,4h1v1h-1zM12,4h1v1h-1zM15,4h1v1h-1zM19,4h2v1h-2zM22,4h2v1h-2zM28,4h1v1h-1zM30,4h3v1h-3zM34,4h1v1h-1zM2,5h1v1h-1zM4,5h3v1h-3zM8,5h1v1h-1zM10,5h1v1h-1zM12,5h1v1h-1zM14,5h1v1h-1zM16,5h3v1h-3zM22,5h1v1h-1zM24,5h1v1h-1zM26,5h1v1h-1zM28,5h1v1h-1zM30,5h3v1h-3zM34,5h1v1h-1zM2,6h1v1h-1zM4,6h3v1h-3zM8,6h1v1h-1zM10,6h1v1h-1zM13,6h1v1h-1zM15,6h1v1h-1zM17,6h1v1h-1zM19,6h2v1h-2zM23,6h3v1h-3zM28,6h1v1h-1zM30,6h3v1h-3zM34,6h1v1h-1zM2,7h1v1h-1zM8,7h1v1h-1zM10,7h5v1h-5zM16,7h3v1h-3zM20,7h1v1h-1zM22,7h1v1h-1zM28,7h1v1h-1zM34,7h1v1h-1zM2,8h7v1h-7zM10,8h1v1h-1zM12,8h1v1h-1zM14,8h1v1h-1zM16,8h1v1h-1zM18,8h1v1h-1zM20,8h1v1h-1zM22,8h1v1h-1zM24,8h1v1h-1zM26,8h1v1h-1zM28,8h7v1h-7zM10,9h5v1h-5zM17,9h1v1h-1zM20,9h1v1h-1zM23,9h1v1h-1zM2,10h1v1h-1zM4,10h5v1h-5zM14,10h4v1h-4zM19,10h1v1h-1zM22,10h1v1h-1zM24,10h1v1h-1zM26,10h1v1h-1zM28,10h5v1h-5zM4,11h1v1h-1zM6,11h2v1h-2zM9,11h1v1h-1zM12,11h1v1h-1zM18,11h1v1h-1zM21,11h3v1h-3zM25,11h1v1h-1zM28,11h2v1h-2zM31,11h2v1h-2zM34,11h1v1h-1zM4,12h2v1h-2zM8,12h2v1h-2zM11,12h2v1h-2zM17,12h2v1h-2zM20,12h1v1h-1zM22,12h3v1h-3zM27,12h2v1h-2zM30,12h1v1h-1zM32,12h2v1h-2zM3,13h1v1h-1zM6,13h1v1h-1zM9,13h1v1h-1zM12,13h1v1h-1zM14,13h1v1h-1zM16,13h1v1h-1zM18,13h1v1h-1zM23,13h1v1h-1zM27,13h2v1h-2zM30,13h4v1h-4zM3,14h2v1h-2zM7,14h2v1h-2zM10,14h5v1h-5zM20,14h2v1h-2zM24,14h1v1h-1zM26,14h2v1h-2zM29,14h3v1h-3zM34,14h1v1h-1zM2,15h2v1h-2zM5,15h3v1h-3zM9,15h3v1h-3zM13,15h6v1h-6zM22,15h4v1h-4zM28,15h1v1h-1zM32,15h3v1h-3zM2,16h3v1h-3zM6,16h3v1h-3zM10,16h1v1h-1zM12,16h1v1h-1zM15,16h1v1h-1zM21,16h1v1h-1zM23,16h2v1h-2zM27,16h3v1h-3zM31,16h1v1h-1zM33,16h1v1h-1zM2,17h1v1h-1zM4,17h4v1h-4zM9,17h1v1h-1zM11,17h1v1h-1zM14,17h2v1h-2zM18,17h1v1h-1zM21,17h4v1h-4zM27,17h3v1h-3zM32,17h1v1h-1zM2,18h1v1h-1zM5,18h5v1h-5zM12,18h1v1h-1zM19,18h1v1h-1zM21,18h1v1h-1zM24,18h4v1h-4zM29,18h2v1h-2zM34,18h1v1h-1zM2,19h1v1h-1zM10,19h1v1h-1zM13,19h1v1h-1zM15,19h2v1h-2zM19,19h5v1h-5zM25,19h1v1h-1zM28,19h2v1h-2zM31,19h2v1h-2zM34,19h1v1h-1zM4,20h1v1h-1zM6,20h1v1h-1zM8,20h2v1h-2zM12,20h1v1h-1zM15,20h5v1h-5zM22,20h1v1h-1zM28,20h3v1h-3zM32,20h2v1h-2zM2,21h1v1h-1zM5,21h1v1h-1zM12,21h2v1h-2zM15,21h2v1h-2zM18,21h7v1h-7zM27,21h1v1h-1zM29,21h4v1h-4zM34,21h1v1h-1zM2,22h1v1h-1zM4,22h2v1h-2zM7,22h2v1h-2zM11,22h3v1h-3zM15,22h2v1h-2zM18,22h1v1h-1zM22,22h1v1h-1zM25,22h3v1h-3zM30,22h2v1h-2zM33,22h2v1h-2zM2,23h1v1h-1zM5,23h1v1h-1zM9,23h1v1h-1zM14,23h1v1h-1zM16,23h2v1h-2zM20,23h1v1h-1zM25,23h1v1h-1zM28,23h1v1h-1zM31,23h1v1h-1zM34,23h1v1h-1zM2,24h1v1h-1zM5,24h1v1h-1zM8,24h2v1h-2zM11,24h2v1h-2zM14,24h7v1h-7zM22,24h2v1h-2zM26,24h1v1h-1zM29,24h1v1h-1zM31,24h3v1h-3zM2,25h1v1h-1zM4,25h3v1h-3zM9,25h2v1h-2zM14,25h4v1h-4zM20,25h1v1h-1zM23,25h1v1h-1zM27,25h1v1h-1zM29,25h1v1h-1zM31,25h2v1h-2zM2,26h1v1h-1zM5,26h4v1h-4zM11,26h1v1h-1zM13,26h1v1h-1zM17,26h1v1h-1zM19,26h2v1h-2zM26,26h5v1h-5zM10,27h2v1h-2zM13,27h2v1h-2zM16,27h1v1h-1zM18,27h1v1h-1zM20,27h3v1h-3zM24,27h1v1h-1zM26,27h1v1h-1zM30,27h1v1h-1zM32,27h1v1h-1zM34,27h1v1h-1zM2,28h7v1h-7zM14,28h1v1h-1zM16,28h3v1h-3zM20,28h1v1h-1zM24,28h3v1h-3zM28,28h1v1h-1zM30,28h1v1h-1zM32,28h2v1h-2zM2,29h1v1h-1zM8,29h1v1h-1zM10,29h2v1h-2zM14,29h4v1h-4zM21,29h6v1h-6zM30,29h4v1h-4zM2,30h1v1h-1zM4,30h3v1h-3zM8,30h1v1h-1zM10,30h3v1h-3zM15,30h1v1h-1zM20,30h2v1h-2zM23,30h1v1h-1zM26,30h6v1h-6zM34,30h1v1h-1zM2,31h1v1h-1zM4,31h3v1h-3zM8,31h1v1h-1zM10,31h1v1h-1zM13,31h2v1h-2zM16,31h4v1h-4zM22,31h2v1h-2zM26,31h2v1h-2zM30,31h1v1h-1zM32,31h3v1h-3zM2,32h1v1h-1zM4,32h3v1h-3zM8,32h1v1h-1zM10,32h2v1h-2zM13,32h1v1h-1zM19,32h1v1h-1zM21,32h1v1h-1zM23,32h1v1h-1zM28,32h2v1h-2zM31,32h2v1h-2zM2,33h1v1h-1zM8,33h1v1h-1zM11,33h1v1h-1zM13,33h3v1h-3zM18,33h1v1h-1zM20,33h6v1h-6zM27,33h2v1h-2zM30,33h3v1h-3zM2,34h7v1h-7zM10,34h2v1h-2zM13,34h1v1h-1zM15,34h2v1h-2zM19,34h1v1h-1zM21,34h1v1h-1zM25,34h2v1h-2zM28,34h2v1h-2zM31,34h1v1h-1zM33,34h1v1h-1z"/></svg>';

  function loadQr() {
    return new Promise(function (resolve) {
      try {
        /* من غير width/height متعينين المتصفح مبيرسمش الصورة على canvas */
        var svg = SITE_QR.replace('<svg ', '<svg width="296" height="296" ');
        var img = new global.Image();
        img.onload = function () { resolve(img); };
        img.onerror = function () { resolve(null); };
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      } catch (e) { resolve(null); }
    });
  }

  function build(o) {
    o = o || {};
    var items = (o.items || []).filter(function (x) { return x && (x.ar || x.en); });
    return loadQr().then(function (qrImg) {
      o.qr = qrImg;
      var cols = { numW: Math.round(8 * PX_PER_MM), nameW: Math.round(72 * PX_PER_MM), doseW: 0 };
      cols.doseW = PAGE_W - 2 * MARGIN - cols.numW - cols.nameW;
      var bottom = PAGE_H - MARGIN;

      var probe = document.createElement('canvas').getContext('2d');
      var rows = items.map(function (it) { return rowLayout(probe, it, cols); });
      var qrPx = Math.round(18 * PX_PER_MM);
      var tailH = qrPx + px(10 + 10 + 16 + 7 + 4 + 9);

      function render(capRows) {
        var pages = [], counts = [], ctx = null, y = 0, pageNo = 0, rowsOnPage = 0, lastY = 0;
        function startPage() {
          var cv = document.createElement('canvas');
          cv.width = PAGE_W; cv.height = PAGE_H;
          ctx = cv.getContext('2d');
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, PAGE_W, PAGE_H);
          pageNo++;
          y = drawHeader(ctx, o, pageNo);
          y = drawMeta(ctx, o, y);
          y = drawTableHead(ctx, y);
          pages.push(cv); counts.push(0); rowsOnPage = 0;
        }
        startPage();
        for (var i = 0; i < rows.length; i++) {
          var L = rows[i], isLast = (i === rows.length - 1);
          var reserve = isLast ? tailH : 0;
          var soft = capRows && rowsOnPage >= capRows && i < rows.length - 1;
          if (soft || y + L.h + reserve > bottom) startPage();
          y = drawRow(ctx, items[i], i, y, L, cols);
          counts[counts.length - 1]++; rowsOnPage++;
        }
        if (y + tailH > bottom) startPage();
        drawTail(ctx, o, y, bottom);
        lastY = y;
        return { pages: pages, counts: counts, lastY: lastY };
      }

      var res = render(0);
      if (res.pages.length > 1) {
        var cap = Math.ceil(rows.length / res.pages.length);
        var balanced = render(cap);
        if (balanced.pages.length <= res.pages.length) res = balanced;
      }

      var out = res.pages.map(function (cv) {
        var data = cv.toDataURL('image/jpeg', 0.9);
        var b64 = data.slice(data.indexOf(',') + 1);
        return { bytes: b64ToBytes(b64), w: cv.width, h: cv.height };
      });
      return { blob: buildPdf(out), pages: out.length, stats: { rowsPerPage: res.counts, lastY: Math.round(res.lastY), bottom: bottom } };
    });
  }

  global.RxPdf = { build: build, PAGE_W: PAGE_W, PAGE_H: PAGE_H, SITE_QR: SITE_QR };
})(typeof window !== 'undefined' ? window : globalThis);
