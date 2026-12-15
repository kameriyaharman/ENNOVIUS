const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const { getSetting } = require('./core');

const FONTS = require('path').join(__dirname, '..', '..', 'fonts');
const BLUE ='#0B3C6F', TEAL = '#0E9F8E', GREY = '#5b6675', LIGHT = '#eef3f8';
const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
const Rs = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const SYM = { INR: '₹', USD: '$', EUR: '€', GBP: '£', AED: 'AED ' };
const money = (n, cur = 'INR') => (SYM[cur] || `${cur} `) + Number(n || 0).toLocaleString(cur === 'INR' ? 'en-IN' : 'en-US', { maximumFractionDigits: 2 });
const dt = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');

function start(res, filename) {
  const doc = new PDFDocument({ size: 'A4', margin: 40 });
  // Unicode font (₹, µ, ≥, ³ …) registered under the Helvetica names used below
  doc.registerFont('Helvetica', FONTS + '/DejaVuSans.ttf');
  doc.registerFont('Helvetica-Bold', FONTS + '/DejaVuSans-Bold.ttf');
  doc.registerFont('Helvetica-Oblique', FONTS + '/DejaVuSans-Oblique.ttf');
  doc.font('Helvetica');
  if (res.setHeader) {
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename.replace(/[^\w.-]/g, '_')}"`);
  }
  doc.pipe(res);
  return doc;
}

// ---- Ennovius letterhead (logo, company, address, GSTIN, mobile, ISO 9001:2015, dashed rule, faint logo watermark) on every page
const ASSETS = require('path').join(__dirname, '..', '..', 'assets');
const fs = require('fs');
const img = (f) => { try { return fs.readFileSync(`${ASSETS}/${f}`); } catch { return null; } };
const LOGO = img('logo.jpg'), ISO = img('iso.png'), WM = img('watermark.jpg');
function letterhead(doc, c) {
  const W = doc.page.width;
  if (WM) doc.image(WM, (W - 330) / 2, (doc.page.height - 330 * 0.87) / 2 + 20, { width: 330 });
  if (LOGO) doc.image(LOGO, 36, 18, { width: 86 });
  if (ISO) doc.image(ISO, W - 36 - 62, 18, { width: 62 });
  const cx = 130, cw = W - 260;
  doc.fillColor('#111').font('Helvetica-Bold').fontSize(13).text(String(c.legalName || c.name || '').toUpperCase().replace(/PVT\.? LTD\.?/, 'PRIVATE LIMITED'), cx, 22, { width: cw, align: 'center' });
  doc.font('Helvetica').fontSize(7.6).fillColor('#222').text(`${String(c.address || '').toUpperCase()}${c.state ? `, ${String(c.state).toUpperCase()} (INDIA)` : ''}${c.gstin ? `, GSTIN: ${c.gstin}` : ''}`, cx + 10, 40, { width: cw - 20, align: 'center' });
  doc.text(`Mob. No. ${c.phone || ''}${c.email ? `   ·   ${c.email}` : ''}`, cx, doc.y + 1, { width: cw, align: 'center' });
  doc.moveTo(36, 86).lineTo(W - 36, 86).dash(3, { space: 2 }).lineWidth(1).strokeColor('#333').stroke().undash();
  doc.fillColor('#111').lineWidth(1);
}
async function header(doc, title) {
  const c = await getSetting('company');
  letterhead(doc, c);
  doc.on('pageAdded', () => { letterhead(doc, c); doc.y = 100; doc.x = 40; });
  if (title) { doc.font('Helvetica-Bold').fontSize(12).fillColor(BLUE).text(title, 40, 94, { width: 515, align: 'center', underline: true }); }
  doc.y = title ? 116 : 100; doc.x = 40;
  return c;
}

// Bill-to / ship-to blocks with name & address (used on invoice, proforma, PO, statement)
function partyBlocks(doc, left, right) {
  const y0 = doc.y, w = 255;
  const box = (x, b) => {
    if (!b) return y0;
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor(GREY).text(b.label, x + 6, y0 + 5, { width: w - 12 });
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#111').text(b.name || '—', x + 6, doc.y + 1, { width: w - 12 });
    doc.font('Helvetica').fontSize(8).fillColor('#222');
    (b.lines || []).filter(Boolean).forEach((l) => doc.text(l, x + 6, doc.y + 0.5, { width: w - 12 }));
    return doc.y + 5;
  };
  const yl = box(40, left), yr = box(300, right);
  const h = Math.max(yl, yr) - y0;
  doc.rect(40, y0, w, h).lineWidth(0.6).strokeColor('#9aa8b8').stroke();
  if (right) doc.rect(300, y0, w, h).stroke();
  doc.y = y0 + h + 8; doc.x = 40;
}
const clientLines = (cl, siteName) => {
  if (!cl) return [];
  const site = (cl.sites || []).find((s) => s.name === siteName) || (cl.sites || [])[0];
  return [cl.billingAddress || site?.address, cl.state || site?.state ? `State: ${cl.state || site?.state}` : '', cl.gstin ? `GSTIN: ${cl.gstin}` : '', cl.pan ? `PAN: ${cl.pan}` : ''];
};

function kv(doc, rows, x = 40, w = 515) {
  const col = w / 2;
  let y = doc.y;
  for (let i = 0; i < rows.length; i += 2) {
    [rows[i], rows[i + 1]].forEach((r, j) => {
      if (!r) return;
      doc.font('Helvetica').fontSize(8).fillColor(GREY).text(r[0], x + j * col, y, { width: 90 });
      doc.font('Helvetica-Bold').fontSize(9).fillColor('#111').text(String(r[1] ?? '—'), x + j * col + 92, y, { width: col - 96 });
    });
    y += 16;
  }
  doc.y = y + 4; doc.x = x;
}

function table(doc, cols, rows, { x = 40 } = {}) {
  const total = cols.reduce((s, c) => s + c.w, 0);
  let y = doc.y;
  const headH = 18;
  doc.rect(x, y, total, headH).fill(BLUE);
  let cx = x;
  cols.forEach((c) => { doc.font('Helvetica-Bold').fontSize(8).fillColor('#fff').text(c.h, cx + 4, y + 5, { width: c.w - 8, align: c.align || 'left' }); cx += c.w; });
  y += headH;
  rows.forEach((r, i) => {
    const h = Math.max(16, ...cols.map((c) => doc.font('Helvetica').fontSize(8).heightOfString(String(r[c.k] ?? ''), { width: c.w - 8 }) + 8));
    if (y + h > doc.page.height - 60) { doc.addPage(); y = doc.y; }
    if (i % 2) doc.rect(x, y, total, h).fill(LIGHT);
    cx = x;
    cols.forEach((c) => { doc.font(c.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8).fillColor(r._color?.[c.k] || '#111').text(String(r[c.k] ?? ''), cx + 4, y + 4, { width: c.w - 8, align: c.align || 'left' }); cx += c.w; });
    y += h;
  });
  doc.rect(x, doc.y, total, y - doc.y).strokeColor('#cfd8e3').stroke();
  doc.y = y + 8; doc.x = x;
}

function section(doc, t) {
  doc.moveDown(0.3);
  doc.font('Helvetica-Bold').fontSize(10).fillColor(TEAL).text(t, 40);
  doc.moveDown(0.2);
}

function footer(doc, text) {
  const range = doc.bufferedPageRange ? doc.bufferedPageRange() : null;
  doc.font('Helvetica').fontSize(7).fillColor(GREY).text(text, 40, doc.page.height - 50, { width: 515, align: 'center' });
}

// ---------------- Quotation ----------------
async function quotationPdf(res, q) {
  const doc = start(res, `${q.number}.pdf`);
  await header(doc, `QUOTATION${q.revision ? ' R' + q.revision : ''}`);
  const qSite = (q.client?.sites || []).find((x) => x.name === q.site);
  partyBlocks(doc, { label: 'TO', name: q.client?.billingName || q.client?.name, lines: [...clientLines(q.client, q.site), q.kindAttn ? `Kind attn.: ${q.kindAttn}` : ''] },
    { label: 'QUOTATION DETAILS', name: q.number + (q.revision ? ` R${q.revision}` : ''), lines: [`Date: ${dt(q.date)}`, `Valid till: ${dt(q.validTill)}`, q.site ? `Site: ${q.site}${qSite?.address ? ` – ${qSite.address}` : ''}` : '', `Currency: ${q.currency || 'INR'}`] });
  section(doc, 'Scope & price');
  table(doc, [
    { h: '#', k: 'i', w: 22 }, { h: 'Service', k: 'service', w: 95 }, { h: 'Description / scope', k: 'description', w: 178 },
    { h: 'Qty', k: 'qty', w: 34, align: 'right' }, { h: 'Unit', k: 'unit', w: 40 }, { h: 'Rate', k: 'rate', w: 52, align: 'right' }, { h: 'Disc %', k: 'disc', w: 36, align: 'right' }, { h: 'Amount', k: 'amount', w: 58, align: 'right' },
  ], q.items.map((it, i) => ({ i: i + 1, ...it, rate: Number(it.rate).toLocaleString('en-IN'), amount: Math.round(it.qty * it.rate * (1 - (it.disc || 0) / 100)).toLocaleString('en-IN') })));
  const tot = [['Sub-total', q.subTotal], ['Travel / conveyance', q.travel], ['Taxable', q.taxable]];
  if (q.igst) tot.push(['IGST 18%', q.igst]); else if (q.cgst || q.sgst) tot.push(['CGST 9%', q.cgst], ['SGST 9%', q.sgst]); else tot.push(['GST', 0]);
  tot.push(['Grand total', q.total]);
  tot.forEach(([k, v], i) => {
    const last = i === tot.length - 1;
    doc.font(last ? 'Helvetica-Bold' : 'Helvetica').fontSize(last ? 10 : 9).fillColor(last ? BLUE : '#111')
      .text(k, 340, doc.y, { width: 120, continued: false }).moveUp().text(money(v, q.currency), 460, doc.y, { width: 95, align: 'right' });
  });
  section(doc, 'Terms & conditions');
  (q.terms || []).forEach((t, i) => doc.font('Helvetica').fontSize(8).fillColor('#111').text(`${i + 1}. ${t}`, 40));
  const c = await getSetting('company');
  doc.moveDown(0.5).font('Helvetica').fontSize(8).fillColor(GREY).text(c.bank);
  doc.moveDown(2).font('Helvetica-Bold').fontSize(9).fillColor('#111').text(`For ${c.name}`, 380).moveDown(2).font('Helvetica').text('Authorised signatory', 380);
  footer(doc, `${c.name} · ${c.website}`);
  doc.end();
}

// ---------------- Certificate ----------------
async function certificatePdf(res, cert, baseUrl) {
  const doc = start(res, `${cert.number}.pdf`);
  const c = await header(doc, `${(cert.service || '').toUpperCase()} REPORT\n${(cert.test || '').toUpperCase()}`);
  kv(doc, [['Certificate no.', cert.number + (cert.version ? ` R${cert.version}` : '')], ['Date of test', dt(cert.testDate)], ['Client', `${cert.client?.name || ''}${cert.site ? ', ' + cert.site : ''}`], ['Date of issue', dt(cert.issueDate)],
    ['Area / Room', `${cert.area || ''} · ${cert.assetTag || ''} ${cert.assetName || ''}`], ['Next due', dt(cert.nextDue)], ['Class', cert.isoClass || '—'], ['Reference std.', cert.standard || cert.reading?.standard || '—']]);
  section(doc, 'Instruments used');
  table(doc, [{ h: 'Instrument', k: 'name', w: 170 }, { h: 'ID / Sr.', k: 'id', w: 120 }, { h: 'Cal. cert', k: 'calCertNo', w: 110 }, { h: 'Valid till', k: 'valid', w: 115 }],
    (cert.instruments || []).map((i) => ({ name: i.name, id: `${i.code}${i.serial ? ' / ' + i.serial : ''}`, calCertNo: i.calCertNo || '—', valid: dt(i.validTill) })));
  section(doc, 'Results');
  resultTable(doc, cert);
  if (cert.observation) doc.font('Helvetica-Oblique').fontSize(8).fillColor('#111').text(`Observation: ${cert.observation}`, 40).moveDown(0.3);
  doc.font('Helvetica-Bold').fontSize(9).fillColor(cert.pass ? TEAL : '#c0392b').text(`Conclusion: ${cert.pass ? 'Complies with acceptance criteria.' : 'Does NOT comply with acceptance criteria.'}`, 40);
  // signatures + QR
  const y = Math.min(doc.y + 20, doc.page.height - 170);
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#111').text(cert.testedBy || '—', 40, y + 30).font('Helvetica').fontSize(8).fillColor(GREY).text('Tested by', 40);
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#111').text(cert.approvedBy || '—', 220, y + 30).font('Helvetica').fontSize(8).fillColor(GREY).text('Reviewed & approved by (QA)', 220);
  const url = `${baseUrl}/verify/${cert.verifyCode}`;
  const png = await QRCode.toBuffer(url, { margin: 0, width: 160 });
  doc.image(png, 470, y, { width: 80 });
  doc.font('Helvetica').fontSize(7).fillColor(GREY).text('Scan to verify', 470, y + 84, { width: 80, align: 'center' });
  footer(doc, `This report relates only to the items tested. Not to be reproduced except in full without written approval of ${c.name}.`);
  doc.end();
}

function resultTable(doc, cert) {
  const r = cert.reading || {};
  const res = r.result || {};
  switch (r.calc) {
    case 'velocity':
      table(doc, [{ h: 'Filter', k: 'id', w: 100 }, { h: 'Avg velocity (fpm)', k: 'avg', w: 110, align: 'right' }, { h: 'Velocity (m/s)', k: 'mps', w: 100, align: 'right' }, { h: 'CFM', k: 'cfm', w: 100, align: 'right' }, { h: '', k: 'x', w: 105 }], (res.filters || []).map((f) => ({ ...f })));
      doc.font('Helvetica').fontSize(9).fillColor('#111').text(`Total CFM: ${res.totalCfm ?? '—'} · ACPH: ${res.acph ?? '—'} · Acceptance: ${res.limit}`, 40);
      break;
    case 'pao':
      table(doc, [{ h: 'Filter', k: 'id', w: 90 }, { h: 'Upstream conc.', k: 'up', w: 100 }, { h: 'Max leak %', k: 'final', w: 90, align: 'right' }, { h: 'Acceptance', k: 'lim', w: 120 }, { h: 'Result', k: 'res', w: 115 }],
        (res.filters || []).map((f) => ({ id: f.id + (f.repaired ? '*' : ''), up: `${res.upstream ?? ''} µg/L`, final: f.final, lim: res.limit, res: f.pass ? 'Complies' : 'Does not comply', _color: { res: f.pass ? TEAL : '#c0392b' } })));
      break;
    case 'nvpc':
      table(doc, [{ h: 'Location', k: 'id', w: 120 }, { h: '≥0.5 µm /m³', k: 'p05', w: 150, align: 'right' }, { h: '≥5.0 µm /m³', k: 'p50', w: 150, align: 'right' }, { h: '', k: 'x', w: 95 }], (r.data?.locations || []));
      doc.font('Helvetica').fontSize(9).fillColor('#111').text(`Min. locations (ISO 14644-1): ${res.requiredLocations} · Max 0.5 µm: ${res.max05} (limit ${res.limit05}) · Max 5.0 µm: ${res.max50} (limit ${res.limit50 ?? 'n/a'})`, 40);
      break;
    case 'calibration':
      table(doc, [{ h: 'Standard', k: 'std', w: 100, align: 'right' }, { h: 'UUC ↑', k: 'up', w: 100, align: 'right' }, { h: 'UUC ↓', k: 'down', w: 100, align: 'right' }, { h: 'Error', k: 'error', w: 100, align: 'right' }, { h: 'Result', k: 'res', w: 115 }],
        (res.points || []).map((p) => ({ ...p, res: p.pass ? 'Within tolerance' : 'Out of tolerance', _color: { res: p.pass ? TEAL : '#c0392b' } })));
      doc.font('Helvetica').fontSize(9).fillColor('#111').text(`Tolerance: ±${res.tolerance} · Max error: ${res.maxError} · Outcome: ${res.outcome}`, 40);
      break;
    case 'checks':
      table(doc, [{ h: 'Parameter', k: 'param', w: 200 }, { h: 'Observed', k: 'value', w: 100, align: 'right' }, { h: 'Acceptance', k: 'lim', w: 110 }, { h: 'Result', k: 'res', w: 105 }],
        (res.checks || []).map((c) => ({ ...c, lim: `${c.op} ${c.limit}`, res: c.pass ? 'Complies' : 'Does not comply', _color: { res: c.pass ? TEAL : '#c0392b' } })));
      break;
    case 'mapping':
      table(doc, [{ h: 'Logger', k: 'id', w: 100 }, { h: 'Min', k: 'min', w: 90, align: 'right' }, { h: 'Max', k: 'max', w: 90, align: 'right' }, { h: 'Avg', k: 'avg', w: 90, align: 'right' }, { h: 'Excursion', k: 'ex', w: 145 }],
        (res.loggers || []).map((l) => ({ ...l, ex: l.excursion ? 'Yes' : 'No' })));
      doc.font('Helvetica').fontSize(9).fillColor('#111').text(`Range: ${res.range?.tMin} to ${res.range?.tMax} °C · Excursions: ${res.excursions}`, 40);
      break;
    case 'dp':
      table(doc, [{ h: 'From', k: 'from', w: 150 }, { h: 'To', k: 'to', w: 150 }, { h: 'DP (Pa)', k: 'pa', w: 100, align: 'right' }, { h: 'Result', k: 'res', w: 115 }], (res.pairs || []).map((p) => ({ ...p, res: p.pass ? 'Complies' : 'Does not comply' })));
      break;
    default:
      doc.font('Helvetica').fontSize(9).fillColor('#111').text(JSON.stringify(res).slice(0, 800), 40);
  }
}

// ---------------- Tax invoice / Proforma invoice ----------------
async function invoicePdf(res, inv, { proforma = false } = {}) {
  const no = `${inv.number}${inv.revision ? ` (Rev. ${inv.revision})` : ''}`;
  const doc = start(res, `${inv.number}.pdf`);
  const c = await header(doc, proforma ? 'PROFORMA INVOICE' : inv.revision ? 'TAX INVOICE (REVISED)' : 'TAX INVOICE');
  partyBlocks(doc, { label: 'BILL TO', name: inv.client?.billingName || inv.client?.name, lines: clientLines(inv.client, inv.site) },
    { label: proforma ? 'PROFORMA DETAILS' : 'INVOICE DETAILS', name: no, lines: [`Date: ${dt(inv.date)}`, proforma ? (inv.validTill ? `Valid till: ${dt(inv.validTill)}` : '') : `Due date: ${dt(inv.dueDate)}`, `Place of supply: ${inv.placeOfSupply || inv.client?.state || ''}`, inv.workOrder?.number || inv.poRef ? `Against: ${inv.workOrder?.number || ''}${inv.poRef ? ` · PO ${inv.poRef}` : ''}` : '', inv.quotation?.number ? `Quotation: ${inv.quotation.number}` : '', `SAC: ${inv.sac || '998346'}`] });
  table(doc, [{ h: '#', k: 'i', w: 25 }, { h: 'Description', k: 'description', w: 240 }, { h: 'SAC', k: 'sac', w: 60 }, { h: 'Qty', k: 'qty', w: 40, align: 'right' }, { h: 'Rate', k: 'rate', w: 70, align: 'right' }, { h: 'Amount', k: 'amount', w: 80, align: 'right' }],
    (inv.items || []).map((it, i) => ({ i: i + 1, ...it, sac: it.sac || inv.sac, rate: Number(it.rate).toLocaleString('en-IN'), amount: Number(it.amount).toLocaleString('en-IN') })));
  const tot = [['Taxable', inv.taxable]];
  if (inv.igst) tot.push(['IGST 18%', inv.igst]); else if (inv.cgst || inv.sgst) tot.push(['CGST 9%', inv.cgst], ['SGST 9%', inv.sgst]);
  tot.push(['Total', inv.total]);
  if (!proforma) tot.push(['Received', inv.received], ['TDS', inv.tds], ['Balance', inv.balance]);
  if (doc.y > 680) doc.addPage();
  tot.forEach(([k, v]) => doc.font(k === 'Total' || k === 'Balance' ? 'Helvetica-Bold' : 'Helvetica').fontSize(9).fillColor('#111').text(k, 340, doc.y, { width: 120 }).moveUp().text(Rs(v), 460, doc.y, { width: 95, align: 'right' }));
  doc.moveDown(0.3).font('Helvetica-Oblique').fontSize(8).fillColor('#111').text(`Amount in words: ${words(inv.total)}`, 40, doc.y, { width: 515 });
  if (inv.revision && inv.revisionReason) doc.moveDown(0.3).font('Helvetica').fontSize(8).fillColor(GREY).text(`Revised: ${inv.revisionReason}`, 40);
  if (inv.certificates?.length) doc.moveDown(0.3).font('Helvetica').fontSize(8).fillColor(GREY).text(`Certificates attached: ${inv.certificates.length}`, 40);
  if (inv.notes) doc.moveDown(0.3).font('Helvetica').fontSize(8).fillColor('#111').text(inv.notes, 40, doc.y, { width: 515 });
  doc.moveDown(0.5).font('Helvetica').fontSize(8).fillColor(GREY).text(c.bank, 40);
  if (doc.y > 700) doc.addPage();
  doc.moveDown(2).font('Helvetica-Bold').fontSize(9).fillColor('#111').text(`For ${c.name}`, 380).moveDown(2).font('Helvetica').text('Authorised signatory', 380);
  footer(doc, proforma ? 'This is a proforma invoice and not a tax invoice. Tax invoice will be issued on completion / payment.' : 'This is a computer generated invoice.');
  doc.end();
}

// ---------------- Purchase order (to vendor) ----------------
async function purchaseOrderPdf(res, po) {
  const doc = start(res, `${po.number}.pdf`);
  const c = await header(doc, 'PURCHASE ORDER');
  const v = po.vendor || {};
  partyBlocks(doc, { label: 'TO (VENDOR)', name: v.name, lines: [v.address, v.state ? `State: ${v.state}` : '', v.gstin ? `GSTIN: ${v.gstin}` : '', v.contact ? `Contact: ${v.contact}${v.mobile ? ` · ${v.mobile}` : ''}` : v.mobile, v.email] },
    { label: 'PO DETAILS', name: po.number, lines: [`Date: ${dt(po.date)}`, po.deliveryDate ? `Delivery by: ${dt(po.deliveryDate)}` : '', po.deliverTo ? `Deliver to: ${po.deliverTo}` : `Deliver to: ${c.address}`, po.reference ? `Ref.: ${po.reference}` : '', po.workOrder?.number ? `For WO: ${po.workOrder.number}` : ''] });
  table(doc, [{ h: '#', k: 'i', w: 25 }, { h: 'Item / description', k: 'description', w: 230 }, { h: 'HSN/SAC', k: 'hsn', w: 60 }, { h: 'Qty', k: 'qty', w: 40, align: 'right' }, { h: 'Unit', k: 'unit', w: 40 }, { h: 'Rate', k: 'rate', w: 55, align: 'right' }, { h: 'Amount', k: 'amount', w: 65, align: 'right' }],
    (po.items || []).map((it, i) => ({ i: i + 1, ...it, rate: Number(it.rate).toLocaleString('en-IN'), amount: Number(it.amount).toLocaleString('en-IN') })));
  const tot = [['Taxable', po.taxable]];
  if (po.igst) tot.push([`IGST ${po.gstRate ?? 18}%`, po.igst]); else if (po.cgst) tot.push([`CGST ${(po.gstRate ?? 18) / 2}%`, po.cgst], [`SGST ${(po.gstRate ?? 18) / 2}%`, po.sgst]);
  tot.push(['Total', po.total]);
  tot.forEach(([k, val]) => doc.font(k === 'Total' ? 'Helvetica-Bold' : 'Helvetica').fontSize(9).fillColor('#111').text(k, 340, doc.y, { width: 120 }).moveUp().text(Rs(val), 460, doc.y, { width: 95, align: 'right' }));
  doc.moveDown(0.3).font('Helvetica-Oblique').fontSize(8).text(`Amount in words: ${words(po.total)}`, 40, doc.y, { width: 515 });
  if ((po.terms || []).length) { section(doc, 'Terms & conditions'); po.terms.forEach((t, i) => doc.font('Helvetica').fontSize(8).fillColor('#111').text(`${i + 1}. ${t}`, 40)); }
  if (doc.y > 700) doc.addPage();
  doc.moveDown(2).font('Helvetica-Bold').fontSize(9).fillColor('#111').text(`For ${c.name}`, 380).moveDown(2).font('Helvetica').text('Authorised signatory', 380);
  footer(doc, 'Please quote our PO number on your invoice and delivery challan.');
  doc.end();
}

// ---------------- Party ledger / statement of account ----------------
async function ledgerPdf(res, { client, from, to, opening, rows, closing, title = 'STATEMENT OF ACCOUNT' }) {
  const doc = start(res, `Ledger-${client?.name || ''}.pdf`);
  await header(doc, title);
  partyBlocks(doc, { label: 'PARTY', name: client?.billingName || client?.name, lines: clientLines(client) },
    { label: 'PERIOD', name: `${dt(from)} to ${dt(to)}`, lines: [`Opening balance: ${Rs(opening)} ${opening >= 0 ? 'Dr' : 'Cr'}`, `Closing balance: ${Rs(Math.abs(closing))} ${closing >= 0 ? 'Dr' : 'Cr'}`] });
  table(doc, [{ h: 'Date', k: 'date', w: 62 }, { h: 'Particulars', k: 'particulars', w: 180 }, { h: 'Voucher no.', k: 'ref', w: 98 }, { h: 'Debit', k: 'dr', w: 58, align: 'right' }, { h: 'Credit', k: 'cr', w: 58, align: 'right' }, { h: 'Balance', k: 'bal', w: 59, align: 'right' }],
    [{ date: dt(from), particulars: 'Opening balance', ref: '', dr: '', cr: '', bal: `${Math.abs(opening).toLocaleString('en-IN')} ${opening >= 0 ? 'Dr' : 'Cr'}` },
      ...rows.map((r) => ({ date: dt(r.date), particulars: r.particulars, ref: r.ref, dr: r.dr ? Number(r.dr).toLocaleString('en-IN') : '', cr: r.cr ? Number(r.cr).toLocaleString('en-IN') : '', bal: `${Math.abs(r.bal).toLocaleString('en-IN')} ${r.bal >= 0 ? 'Dr' : 'Cr'}` })),
      { date: dt(to), particulars: 'Closing balance', ref: '', dr: '', cr: '', bal: `${Math.abs(closing).toLocaleString('en-IN')} ${closing >= 0 ? 'Dr' : 'Cr'}`, _color: {} }]);
  doc.moveDown(0.5).font('Helvetica').fontSize(8).fillColor(GREY).text('Dr = amount receivable from party · Cr = advance / excess received. Please report any difference within 15 days.', 40, doc.y, { width: 515 });
  footer(doc, 'This is a computer generated statement.');
  doc.end();
}

// Indian-system amount in words (Rupees … and … Paise only)
function words(n) {
  n = Math.round(Number(n || 0) * 100) / 100;
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const two = (x) => (x < 20 ? a[x] : `${b[Math.floor(x / 10)]}${x % 10 ? ' ' + a[x % 10] : ''}`);
  const three = (x) => `${x >= 100 ? a[Math.floor(x / 100)] + ' Hundred' + (x % 100 ? ' ' : '') : ''}${x % 100 ? two(x % 100) : ''}`;
  const conv = (x) => { if (!x) return 'Zero'; const p = []; const cr = Math.floor(x / 1e7); x %= 1e7; const l = Math.floor(x / 1e5); x %= 1e5; const t = Math.floor(x / 1e3); x %= 1e3; if (cr) p.push(conv(cr) + ' Crore'); if (l) p.push(two(l) + ' Lakh'); if (t) p.push(two(t) + ' Thousand'); if (x) p.push(three(x)); return p.join(' '); };
  const r = Math.floor(n), ps = Math.round((n - r) * 100);
  return `Rupees ${conv(r)}${ps ? ` and ${two(ps)} Paise` : ''} Only`;
}

// ---------------- Service report (client sign-off) ----------------
async function serviceReportPdf(res, job) {
  const doc = start(res, `${job.number}-service-report.pdf`);
  await header(doc, 'SERVICE REPORT');
  const passed = job.readings.filter((r) => r.pass).length;
  kv(doc, [['Job no.', job.number], ['Client', job.client?.name], ['Site', job.site], ['Service', job.service], ['Start', job.checkIn?.at ? new Date(job.checkIn.at).toLocaleString('en-IN') : '—'], ['End', job.checkOut?.at ? new Date(job.checkOut.at).toLocaleString('en-IN') : '—'], ['Tests', job.readings.length], ['Passed', passed]]);
  table(doc, [{ h: 'Asset', k: 'asset', w: 150 }, { h: 'Test', k: 'test', w: 200 }, { h: 'Result', k: 'res', w: 165 }], job.readings.map((r) => ({ asset: r.asset?.tag || '', test: r.test, res: r.pass ? 'Pass' : 'Fail' })));
  const y = doc.y + 10;
  if (job.clientSign?.image?.startsWith('data:image')) try { doc.image(Buffer.from(job.clientSign.image.split(',')[1], 'base64'), 40, y, { width: 140, height: 60 }); } catch {}
  if (job.engineerSign?.image?.startsWith('data:image')) try { doc.image(Buffer.from(job.engineerSign.image.split(',')[1], 'base64'), 320, y, { width: 140, height: 60 }); } catch {}
  doc.font('Helvetica').fontSize(8).fillColor(GREY).text(`Client: ${job.clientSign?.name || ''}`, 40, y + 66).text(`Engineer: ${job.engineerSign?.name || ''}`, 320, y + 66);
  footer(doc, 'Final certificates will be issued after QA review.');
  doc.end();
}

module.exports = { quotationPdf, certificatePdf, invoicePdf, purchaseOrderPdf, ledgerPdf, serviceReportPdf, inr, words };
