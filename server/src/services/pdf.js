const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const { getSetting } = require('./core');

const FONTS = require('path').join(__dirname, '..', '..', 'fonts');
const BLUE ='#0B3C6F', TEAL = '#0E9F8E', GREY = '#5b6675', LIGHT = '#eef3f8';
const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
const Rs = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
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

async function header(doc, title) {
  const c = await getSetting('company');
  doc.rect(0, 0, doc.page.width, 6).fill(TEAL);
  doc.fillColor(BLUE).font('Helvetica-Bold').fontSize(18).text('ENNOVIUS', 40, 24);
  doc.font('Helvetica').fontSize(8).fillColor(GREY).text(c.name, 40, 45).text(c.address).text(`GSTIN ${c.gstin} · ${c.phone} · ${c.email}`);
  doc.font('Helvetica-Bold').fontSize(11).fillColor(BLUE).text(title, 300, 28, { width: 255, align: 'right' });
  doc.moveTo(40, 92).lineTo(555, 92).strokeColor('#cfd8e3').lineWidth(1).stroke();
  doc.y = 102; doc.x = 40;
  return c;
}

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
    if (y + h > doc.page.height - 60) { doc.addPage(); y = 50; }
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
  kv(doc, [['Quotation no.', q.number + (q.revision ? ` R${q.revision}` : '')], ['Date', dt(q.date)], ['Client', q.client?.name], ['Valid till', dt(q.validTill)], ['Site', q.site], ['Kind attn.', q.kindAttn], ['GSTIN', q.client?.gstin], ['Place of supply', q.client?.state]]);
  section(doc, 'Scope & price');
  table(doc, [
    { h: '#', k: 'i', w: 22 }, { h: 'Service', k: 'service', w: 95 }, { h: 'Description / scope', k: 'description', w: 178 },
    { h: 'Qty', k: 'qty', w: 34, align: 'right' }, { h: 'Unit', k: 'unit', w: 40 }, { h: 'Rate', k: 'rate', w: 52, align: 'right' }, { h: 'Disc %', k: 'disc', w: 36, align: 'right' }, { h: 'Amount', k: 'amount', w: 58, align: 'right' },
  ], q.items.map((it, i) => ({ i: i + 1, ...it, rate: Number(it.rate).toLocaleString('en-IN'), amount: Math.round(it.qty * it.rate * (1 - (it.disc || 0) / 100)).toLocaleString('en-IN') })));
  const tot = [['Sub-total', q.subTotal], ['Travel / conveyance', q.travel], ['Taxable', q.taxable]];
  if (q.igst) tot.push(['IGST 18%', q.igst]); else tot.push(['CGST 9%', q.cgst], ['SGST 9%', q.sgst]);
  tot.push(['Grand total', q.total]);
  tot.forEach(([k, v], i) => {
    const last = i === tot.length - 1;
    doc.font(last ? 'Helvetica-Bold' : 'Helvetica').fontSize(last ? 10 : 9).fillColor(last ? BLUE : '#111')
      .text(k, 340, doc.y, { width: 120, continued: false }).moveUp().text(Rs(v), 460, doc.y, { width: 95, align: 'right' });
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

// ---------------- Invoice ----------------
async function invoicePdf(res, inv) {
  const doc = start(res, `${inv.number}.pdf`);
  const c = await header(doc, 'TAX INVOICE');
  kv(doc, [['Invoice no.', inv.number], ['Date', dt(inv.date)], ['Bill to', inv.client?.billingName || inv.client?.name], ['Due date', dt(inv.dueDate)], ['GSTIN', inv.client?.gstin], ['Place of supply', inv.placeOfSupply], ['Against', `${inv.workOrder?.number || ''} ${inv.poRef ? '· PO ' + inv.poRef : ''}`], ['SAC', inv.sac]]);
  table(doc, [{ h: '#', k: 'i', w: 25 }, { h: 'Description', k: 'description', w: 240 }, { h: 'SAC', k: 'sac', w: 60 }, { h: 'Qty', k: 'qty', w: 40, align: 'right' }, { h: 'Rate', k: 'rate', w: 70, align: 'right' }, { h: 'Amount', k: 'amount', w: 80, align: 'right' }],
    inv.items.map((it, i) => ({ i: i + 1, ...it, sac: it.sac || inv.sac, rate: Number(it.rate).toLocaleString('en-IN'), amount: Number(it.amount).toLocaleString('en-IN') })));
  const tot = [['Taxable', inv.taxable]];
  if (inv.igst) tot.push(['IGST 18%', inv.igst]); else tot.push(['CGST 9%', inv.cgst], ['SGST 9%', inv.sgst]);
  tot.push(['Total', inv.total], ['Received', inv.received], ['TDS', inv.tds], ['Balance', inv.balance]);
  tot.forEach(([k, v]) => doc.font(k === 'Total' || k === 'Balance' ? 'Helvetica-Bold' : 'Helvetica').fontSize(9).fillColor('#111').text(k, 340, doc.y, { width: 120 }).moveUp().text(Rs(v), 460, doc.y, { width: 95, align: 'right' }));
  if (inv.certificates?.length) doc.moveDown(0.5).font('Helvetica').fontSize(8).fillColor(GREY).text(`Certificates attached: ${inv.certificates.length}`, 40);
  doc.moveDown(0.5).font('Helvetica').fontSize(8).fillColor(GREY).text(c.bank, 40);
  doc.moveDown(2).font('Helvetica-Bold').fontSize(9).fillColor('#111').text(`For ${c.name}`, 380).moveDown(2).font('Helvetica').text('Authorised signatory', 380);
  footer(doc, 'This is a computer generated invoice.');
  doc.end();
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

module.exports = { quotationPdf, certificatePdf, invoicePdf, serviceReportPdf, inr };
