// Ennovius report PDF — follows the company's own formats (AREA / EQUIP / COMPRESSED AIR / Val-mapping):
// boxed pages, "Page No. x of y", Report No., customer box, equipment-used table, observation tables
// with acceptance criteria + conclusion, ISO 14644 limit table, Done / Reviewed / Approved block on every page.
// Optional cover page and graphs ("with graph" formats).
const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const path = require('path');
const { getSetting } = require('./core');
const { ISO_LIMITS } = require('./calc');

const FONTS = path.join(__dirname, '..', '..', 'fonts');
const GREY = '#d9d9d9', DARK = '#000000', MID = '#444444';
const L = 30, R = 565, W = R - L;          // content box
const SIG_H = 62;                          // signature block height
const BOTTOM = 842 - 28 - SIG_H - 8;       // last y for content
const d8 = (d) => (d ? new Date(d).toLocaleDateString('en-GB') : '—');
const ft3 = (m3) => (m3 ? Math.round(m3 * 35.3147 * 10) / 10 : null);
const ORDER = ['HV-VEL', 'HV-PAO', 'HV-NVPC', 'HV-REC', 'HV-DP', 'HV-LUX'];
const TITLE = { velocity: 'Air Velocity Test', pao: 'Filter Integrity Test', nvpc: 'Non Viable Particle Count', recovery: 'Recovery Test', dp: 'Differential Pressure Test', luxsound: 'Light Intensity & Sound Level Test', calibration: 'Calibration', checks: 'OBSERVATION TABLE', mapping: 'Temperature Mapping', checklist: 'Verification Checklist' };

function kindOf(assets) {
  const a = assets[0] || {};
  if (a.type === 'Room') return 'area';
  if (a.type === 'Utility') return 'utility';
  if (a.type === 'Instrument') return 'instrument';
  return 'equipment';
}

async function reportPdf(out, { reportNo, certs, assets, client, site, job, approvedBy, testedBy, graphs = false, baseUrl }) {
  const company = await getSetting('company');
  const doc = new PDFDocument({ size: 'A4', margin: 0, bufferPages: true, autoFirstPage: false });
  doc.registerFont('R', FONTS + '/DejaVuSans.ttf');
  doc.registerFont('B', FONTS + '/DejaVuSans-Bold.ttf');
  if (out.setHeader) {
    out.setHeader('Content-Type', 'application/pdf');
    out.setHeader('Content-Disposition', `inline; filename="${String(reportNo).replace(/[^\w.-]/g, '_')}.pdf"`);
  }
  doc.pipe(out);

  const kind = kindOf(assets);
  if (certs.length && certs.every((c) => c.reading?.calc === 'mapping') && certs.some((c) => (c.reading?.data?.cycles || []).length)) return validationPages(doc, { reportNo, certs, assets, client, site, testedBy, approvedBy, baseUrl, company });
  if (certs.length && certs.every((c) => c.reading?.calc === 'calibration')) return calibrationPages(doc, { reportNo, certs, assets, client, site, testedBy, approvedBy, baseUrl, company });
  const siteObj = (client?.sites || []).find((s) => s.name === site);
  const customer = [client?.billingName || client?.name, siteObj?.address || site].filter(Boolean).join(', ');
  const clientShort = client?.name || 'Client';
  const first = assets[0] || {};
  const dates = certs.map((c) => new Date(c.testDate)).sort((a, b) => a - b);
  const testStart = job?.checkIn?.at || dates[0];
  const testEnd = job?.checkOut?.at || dates[dates.length - 1];
  const nextDue = certs.map((c) => new Date(c.nextDue)).sort((a, b) => a - b)[0];
  const verify = certs[0]?.verifyCode ? `${baseUrl}/verify/${certs[0].verifyCode}` : null;
  const qr = verify ? await QRCode.toBuffer(verify, { margin: 0, width: 120 }) : null;

  let y = 0;
  const page = () => {
    doc.addPage({ size: 'A4', margin: 0 });
    doc.rect(22, 22, 551, 798).lineWidth(1.2).strokeColor(DARK).stroke();
    y = 30;
  };
  const header = () => {
    y = 44;
    doc.font('B').fontSize(10).fillColor(DARK).text(`Report No.: ${reportNo}`, L, y, { width: W, align: 'center', underline: true });
    y += 18;
    doc.rect(L, y, W, 38).lineWidth(0.7).stroke();
    doc.font('B').fontSize(8.5).text('Customer Name and Address', L + 5, y + 5, { continued: true }).font('R').text(`   :  ${customer}`);
    y += 46;
  };
  const ensure = (h) => { if (y + h > BOTTOM) { page(); header(); } };
  const lbl = (t, x, yy, w) => doc.font('B').fontSize(8).fillColor(DARK).text(t, x, yy, { width: w });

  // ---- generic table: cols [{h, w, k|r, align, span}] rows [] ----
  function table(cols, rows, { headH = 16, rowH = 13, size = 7.5, sub } = {}) {
    const x0 = L;
    const totalW = cols.reduce((a, c) => a + c.w, 0);
    const heights = rows.map((r) => Math.max(rowH, ...cols.filter((c) => !c.span).map((c) => doc.font('R').fontSize(size).heightOfString(String(c.r ? c.r(r) : r[c.k] ?? ''), { width: c.w - 6 }) + 5)));
    const subH = sub ? 12 : 0;
    ensure(headH + subH + Math.min(heights.reduce((a, b) => a + b, 0), 200));
    // header
    let x = x0;
    doc.rect(x0, y, totalW, headH + subH).fillAndStroke(GREY, DARK);
    cols.forEach((c) => {
      if (sub && c.group) { x += c.w; return; }
      doc.fillColor(DARK).font('B').fontSize(size).text(c.h, x + 2, y + (headH + subH) / 2 - 5, { width: c.w - 4, align: 'center' });
      doc.moveTo(x + c.w, y).lineTo(x + c.w, y + headH + subH).stroke();
      x += c.w;
    });
    if (sub) { // grouped header (e.g. Obs. Rdg 1..5, ≥0.5µm/≥5.0µm)
      sub.forEach((g) => {
        const gx = x0 + cols.slice(0, g.from).reduce((a, c) => a + c.w, 0);
        const gw = cols.slice(g.from, g.to + 1).reduce((a, c) => a + c.w, 0);
        doc.rect(gx, y, gw, headH).fillAndStroke(GREY, DARK);
        doc.fillColor(DARK).font('B').fontSize(size).text(g.h, gx + 2, y + 4, { width: gw - 4, align: 'center' });
        let sx = gx;
        cols.slice(g.from, g.to + 1).forEach((c) => {
          doc.rect(sx, y + headH, c.w, subH).fillAndStroke(GREY, DARK);
          doc.fillColor(DARK).font('B').fontSize(size).text(c.h, sx + 1, y + headH + 2, { width: c.w - 2, align: 'center' });
          sx += c.w;
        });
      });
    }
    y += headH + subH;
    const spanTop = y;
    rows.forEach((r, i) => {
      const h = heights[i];
      if (y + h > BOTTOM) { page(); header(); }
      let cx = x0;
      cols.forEach((c) => {
        if (!c.span) {
          doc.rect(cx, y, c.w, h).lineWidth(0.5).stroke();
          doc.fillColor(DARK).font(c.bold ? 'B' : 'R').fontSize(size).text(String(c.r ? c.r(r) : r[c.k] ?? ''), cx + 3, y + 3, { width: c.w - 6, align: c.align || 'center' });
        }
        cx += c.w;
      });
      y += h;
    });
    // spanning columns drawn once over all body rows
    let cx = x0;
    cols.forEach((c) => {
      if (c.span) {
        doc.rect(cx, spanTop, c.w, y - spanTop).lineWidth(0.5).stroke();
        doc.fillColor(DARK).font('R').fontSize(size).text(String(c.span), cx + 2, spanTop + (y - spanTop) / 2 - 8, { width: c.w - 4, align: 'center' });
      }
      cx += c.w;
    });
    y += 3;
  }
  const kv = (pairs, { cols = 2 } = {}) => {
    const colW = W / cols;
    const rowsN = Math.ceil(pairs.length / cols);
    for (let i = 0; i < rowsN; i++) {
      for (let c = 0; c < cols; c++) {
        const p = pairs[i + c * rowsN];
        if (!p) continue;
        const x = L + c * colW;
        doc.rect(x, y, colW * 0.36, 12).lineWidth(0.5).stroke();
        doc.rect(x + colW * 0.36, y, colW * 0.64, 12).stroke();
        doc.font('B').fontSize(7.5).fillColor(DARK).text(p[0], x + 3, y + 2.5, { width: colW * 0.36 - 6 });
        doc.font('R').fontSize(7.5).text(`:  ${p[1] ?? '—'}`, x + colW * 0.36 + 3, y + 2.5, { width: colW * 0.64 - 6 });
      }
      y += 12;
    }
    y += 8;
  };
  const obsTitle = (title, criteria) => {
    ensure(40);
    doc.font('B').fontSize(8.5).fillColor(DARK).text(`Observation Table: (${title})`, L, y, { width: W * 0.6 });
    if (criteria) doc.text(`Acceptance Criteria: - ${criteria}`, L + W * 0.45, y, { width: W * 0.55, align: 'right' });
    y += 13;
  };
  const dateLine = (d) => { ensure(30); doc.font('B').fontSize(8.5).text(`Date: ${d8(d)}`, L, y, { underline: true }); y += 14; };
  const roomLine = (a) => {
    ensure(60);
    doc.rect(L, y, W * 0.3, 13).lineWidth(0.7).stroke(); doc.rect(L + W * 0.3, y, W * 0.7, 13).stroke();
    doc.font('B').fontSize(8.5).text(a.type === 'Room' ? 'Room Name' : 'Equipment / ID', L + 4, y + 2.5);
    doc.text(`:  ${a.name || ''}${a.tag && a.type === 'Room' ? ` (${a.tag})` : ''}`, L + W * 0.3 + 4, y + 2.5);
    y += 20;
  };
  const conclusion = (t) => { ensure(16); doc.font('B').fontSize(8).text('Conclusion: ', L, y, { continued: true }).font('R').text(t, { width: W }); y += 16; };
  const isoTable = (cls, with10) => {
    ensure(95);
    doc.font('B').fontSize(8.5).text('LIMIT AS PER ISO-14644-1,2,3', L, y, { width: W, align: 'right' }); y += 12;
    const lim10 = { 'ISO 5': 832, 'ISO 6': 8320, 'ISO 7': 83200, 'ISO 8': 832000 };
    const cols = [{ h: 'Class', w: 70, k: 'c', bold: true }, { h: '≥0.5µm', w: with10 ? 165 : 230, k: 'a' }];
    if (with10) cols.push({ h: '≥1.0µm', w: 135, k: 'b' });
    cols.push({ h: '≥5.0µm', w: W - 70 - (with10 ? 300 : 230), k: 'e' });
    const rows = ['ISO 5', 'ISO 6', 'ISO 7', 'ISO 8'].map((c) => ({ c: c.replace(' ', ' – '), a: ISO_LIMITS[c]['0.5'], b: lim10[c], e: c === 'ISO 5' ? 29 : ISO_LIMITS[c]['5.0'], hl: c === cls }));
    doc.font('B').fontSize(7).text('Maximum concentration limits (particles/m³ of air) for particles equal to and larger than the considered sizes shown below', L + 70, y, { width: W - 70, align: 'center' });
    y += 10;
    table(cols, rows, { headH: 12, rowH: 11, size: 7 });
  };

  // ---- bar chart for "with graph" formats ----
  const chart = (title, labels, values, { yLabel = '', xLabel = '', fmt = (v) => v } = {}) => {
    const h = 150; ensure(h + 30);
    doc.font('B').fontSize(8.5).text(`Graphical Representation for ${title}:`, L, y); y += 13;
    const bx = L + 40, by = y + 8, bw = W - 80, bh = h - 40;
    doc.rect(L + 10, y, W - 20, h).lineWidth(0.6).stroke();
    const max = Math.max(...values.map(Number).filter((v) => !isNaN(v)), 0) || 1;
    doc.moveTo(bx, by).lineTo(bx, by + bh).lineTo(bx + bw, by + bh).stroke();
    for (let i = 0; i <= 4; i++) { const gy = by + bh - (bh * i) / 4; doc.moveTo(bx, gy).lineTo(bx + bw, gy).lineWidth(0.2).strokeColor('#bbbbbb').stroke(); doc.fillColor(MID).font('R').fontSize(6).text(fmt(Math.round((max * i) / 4 * 10000) / 10000), L + 10, gy - 3, { width: 28, align: 'right' }); }
    doc.strokeColor(DARK).lineWidth(0.5);
    const n = Math.max(values.length, 1), slot = bw / n, barW = Math.min(40, slot * 0.6);
    values.forEach((v, i) => {
      const val = Number(v) || 0, bhv = (val / max) * bh, x = bx + slot * i + (slot - barW) / 2;
      doc.rect(x, by + bh - bhv, barW, bhv).fill('#555555');
      doc.fillColor(DARK).font('R').fontSize(6).text(fmt(v), x - 10, by + bh - bhv - 8, { width: barW + 20, align: 'center' });
      doc.text(String(labels[i] ?? ''), bx + slot * i, by + bh + 3, { width: slot, align: 'center' });
    });
    doc.font('B').fontSize(6.5).text(xLabel, bx, by + bh + 14, { width: bw, align: 'center' });
    doc.save().rotate(-90, { origin: [L + 16, by + bh / 2] }).font('B').fontSize(6.5).text(yLabel, L - 14, by + bh / 2 - 3, { width: 60, align: 'center' }).restore();
    y += h + 8;
  };

  // ================= Cover (graph formats & compressed air) =================
  if (graphs || kind === 'utility') {
    page();
    doc.font('B').fontSize(9).text('Customer Name and Address:', L + 10, 50).font('R').text(customer, L + 10, 62, { width: W - 20 });
    doc.rect(70, 150, 455, 6).fill('#999999');
    const what = kind === 'area' ? 'HVAC System Performance Qualification' : kind === 'utility' ? `${first.service?.includes('Steam') ? 'Pure Steam' : 'Compressed Air'} Performance Qualification` : kind === 'instrument' ? 'Calibration Report' : `${first.name || 'Equipment'} Performance Qualification`;
    doc.fillColor(DARK).font('B').fontSize(16).text(what, L, 260, { width: W, align: 'center' });
    doc.fontSize(14).text('By:', L, 290, { width: W, align: 'center' });
    doc.fontSize(26).text(company.name.replace(' Pvt. Ltd.', ''), L, 315, { width: W, align: 'center' });
    doc.fontSize(26).text('Pvt. Ltd.', L, 348, { width: W, align: 'center' });
    doc.rect(140, 560, 315, 40).lineWidth(1.5).stroke();
    doc.font('B').fontSize(11).text(`Report No.: ${reportNo}`, 140, 574, { width: 315, align: 'center' });
    doc.rect(22, 790, 551, 8).fill('#999999');
    doc.fillColor(DARK);
  }

  // ================= Page 1: details =================
  page(); header();
  if (kind === 'area') kv([['AHU No.', first.ahu || first.tag], ['Department', first.department || first.area || '—'], ['Occupancy State', first.occupancy || 'At Rest'], ['Test Performed Date', d8(testStart)], ['Test End Date', d8(testEnd)], ['Next Due Date', d8(nextDue)]]);
  else if (kind === 'utility') kv([['Location ID', first.tag], ['Department', first.department || '—'], ['Location', first.area || first.name], ['Test Performed Date', d8(testStart)], ['Test End Date', d8(testEnd)], ['Next Due Date', d8(nextDue)]]);
  else if (kind === 'instrument') kv([['Instrument', first.name], ['Make / Model', [first.make, first.model].filter(Boolean).join(' / ') || '—'], ['ID No.', first.tag], ['Range', first.range || '—'], ['Location', first.area || '—'], ['Calibration Date', d8(testStart)], ['Next Due Date', d8(nextDue)], ['Department', first.department || '—']]);
  else kv([['Equipment', first.name], ['Make', first.make || '—'], ['Code No./ ID No.', first.tag], ['Sr. No.', first.serial || '---'], ['Location', first.area || '—'], ['Test Performed Date', d8(testStart)], ['Test End Date', d8(testEnd)], ['Next Due Date', d8(nextDue)], ['Occupancy State', first.occupancy || 'At Rest'], ['Department', first.department || '—']]);

  doc.font('B').fontSize(9).text('Details of Equipment Used:', L, y); y += 13;
  const instr = [];
  certs.forEach((c) => (c.instruments || []).forEach((i) => { if (!instr.some((x) => x.code === i.code)) instr.push(i); }));
  table([{ h: 'Name', w: 120, k: 'name' }, { h: 'Make', w: 80, k: 'make' }, { h: 'Model No.', w: 75, k: 'model' }, { h: 'Serial No./ID No.', w: 95, k: 'serial' }, { h: 'Calibration Date', w: 80, k: 'cal' }, { h: 'Next Due Date', w: W - 450, k: 'due' }],
    instr.length ? instr.map((i) => ({ name: i.name, make: i.make || '---', model: i.model || '---', serial: i.serial || i.code, cal: d8(i.calDate), due: d8(i.validTill) })) : [{ name: '—' }], { headH: 22 });
  y += 8;
  const rooms = assets.filter((a) => a.type === 'Room');
  if (kind === 'area' && rooms.length) {
    doc.font('B').fontSize(9).text('Room Name & Volume:', L, y); y += 13;
    table([{ h: 'Sr. No.', w: 60, r: (r) => r.i }, { h: 'Room Name', w: 360, r: (r) => `${r.name}${r.tag ? ` (${r.tag})` : ''}`, align: 'left' }, { h: 'Room Volume (ft³)', w: W - 420, r: (r) => ft3((r.roomArea || 0) * (r.roomHeight || 0)) ?? '—' }],
      rooms.map((r, i) => ({ ...r, i: i + 1 })));
  }

  // ================= Observation sections =================
  const tplOrder = (c) => { const i = ORDER.indexOf(c.template); return i < 0 ? 99 : i; };
  const sorted = [...certs].sort((a, b) => tplOrder(a) - tplOrder(b) || assets.findIndex((x) => String(x._id) === String(a.asset)) - assets.findIndex((x) => String(x._id) === String(b.asset)));
  let lastTpl = null;
  for (const c of sorted) {
    const a = assets.find((x) => String(x._id) === String(c.asset)) || {};
    const calc = c.reading?.calc;
    const res = c.reading?.result || {};
    const data = c.reading?.data || {};
    if (c.template !== lastTpl && kind === 'area') { page(); header(); lastTpl = c.template; } else if (c.template !== lastTpl) { lastTpl = c.template; y += 10; ensure(calc === 'nvpc' ? 260 : 150); } else { y += 10; ensure(calc === 'nvpc' ? Math.min(650, (data.locations || []).length * 13 + 190) : calc === 'recovery' ? 260 : 130); }
    if (kind === 'area') roomLine(a);
    dateLine(c.testDate);

    if (calc === 'velocity') {
      const fl = (data.filters || []).map((f, i) => ({ ...f, i: i + 1, ...(res.filters?.[i] || {}) }));
      if (res.unidirectional || kind !== 'area') {
        obsTitle('Air Velocity Test', res.limit);
        table([{ h: 'Sr. No.', w: 45, r: (r) => `${r.i}.` }, { h: 'Filter Tag No.', w: 120, k: 'id' },
          ...[0, 1, 2, 3, 4].map((k) => ({ h: String(k + 1), w: 52, r: (r) => r.readings?.[k] ?? '', group: true })), { h: 'Avg. Velocity (ft/min)', w: W - 425, k: 'avg' }],
        fl, { sub: [{ h: 'Obs. Rdg. (ft/min)', from: 2, to: 6 }] });
      } else {
        obsTitle('Air Velocity Test', `NLT ${String(res.limit || '').replace(/[^\d.]/g, '')} ACPH`);
        const vol = data.roomVolume || ((a.roomArea || 0) * (a.roomHeight || 0)) || null;
        const acph = res.acph ?? (vol ? Math.round(((res.totalCfm * 60) / (vol * 35.3147)) * 100) / 100 : '—');
        table([{ h: 'Sr. No.', w: 28, r: (r) => r.i }, { h: 'Filter Tag No.', w: 75, k: 'id' },
          ...[0, 1, 2, 3, 4].map((k) => ({ h: String(k + 1), w: 28, r: (r) => r.readings?.[k] ?? '', group: true })),
          { h: 'Avg. Velocity (ft/min)', w: 48, k: 'avg' }, { h: 'Filter Area (ft²)', w: 38, k: 'areaFt2' }, { h: 'CFM', w: 42, k: 'cfm' },
          { h: 'Total CFM', w: 46, span: res.totalCfm }, { h: 'Room Volume (ft³)', w: 52, span: ft3(vol) ?? '—' }, { h: 'ACPH', w: W - 469, span: acph }],
        fl, { sub: [{ h: 'Obs. Rdg. (ft/min)', from: 2, to: 6 }] });
      }
      conclusion(res.pass ? 'Certified As Per Design Qualification.' : 'Does not meet design qualification — refer observation.');
      if (graphs && fl.length) chart('Air Velocity Test', fl.map((f) => f.id), fl.map((f) => (res.unidirectional ? f.avg : f.cfm)), { yLabel: res.unidirectional ? 'ft/min' : 'CFM', xLabel: 'Filter No.' });
    } else if (calc === 'pao') {
      obsTitle('Filter Integrity Test', `NMT ${String(res.limit || '0.01').replace(/[^\d.]/g, '')}%`);
      const fl = (res.filters || []).map((f, i) => ({ ...f, i: i + 1 }));
      table([{ h: 'Sr. No.', w: 40, r: (r) => r.i }, { h: 'Filter Tag No.', w: 120, k: 'id' }, { h: 'Upstream Conc. %', w: 90, r: () => (data.upstream ? `${data.upstream}/100%` : '100%') },
        { h: 'Leak in %', w: 80, r: (r) => (r.retest != null ? `${r.leak} → ${r.retest}` : r.leak) }, { h: 'PAO Test Result', w: 90, r: (r) => (r.pass ? 'PASS' : 'FAIL') }, { h: 'Remark', w: W - 420, r: (r) => (r.repaired ? 'Repaired & re-tested' : r.pass ? 'OK' : 'Not OK') }], fl);
      conclusion(res.pass ? `Results found satisfactory.${res.repaired ? ` ${res.repaired} filter(s) failed at first test, repaired by client and re-tested.` : ''}` : 'Results not satisfactory — refer observation.');
      if (graphs && fl.length) chart('Filter Integrity Test', fl.map((f) => f.id), fl.map((f) => f.final), { yLabel: 'Leak in %', xLabel: 'Filter No.' });
    } else if (calc === 'nvpc') {
      obsTitle('Non Viable Particle Count', null);
      const with10 = (data.locations || []).some((l) => l.p10 != null && l.p10 !== '');
      const locs = (data.locations || []).map((l, i) => ({ ...l, n: String(i + 1).padStart(3, '0') }));
      const cls = data.isoClass || a.isoClass;
      const cols = [{ h: 'Location No.', w: 70, r: (r) => r.n, bold: true }, { h: '≥0.5µm', w: with10 ? 110 : 160, k: 'p05', group: true }];
      if (with10) cols.push({ h: '≥1.0µm', w: 110, k: 'p10', group: true });
      cols.push({ h: '≥5.0µm', w: with10 ? 110 : 160, k: 'p50', group: true }, { h: 'Remark', w: W - (with10 ? 400 : 390), span: `${res.pass ? 'Confirmed' : 'Does not confirm'} ${(cls || '').replace(' ', '-')} ${a.occupancy || 'At Rest'} Condition` });
      table(cols, locs, { sub: [{ h: 'No. of Particles Per m³', from: 1, to: with10 ? 3 : 2 }] });
      isoTable(cls, with10);
      conclusion(res.pass ? 'Certified as per ISO 14644-1,2,3.' : 'Not within ISO class limits — refer observation.');
      if (graphs && locs.length) {
        chart('≥0.5µm Non Viable Particle Count Test', locs.map((l) => l.n), locs.map((l) => l.p05), { yLabel: '≥0.5µm count', xLabel: 'Location' });
        chart('≥5.0µm Non Viable Particle Count Test', locs.map((l) => l.n), locs.map((l) => l.p50), { yLabel: '≥5.0µm count', xLabel: 'Location' });
      }
    } else if (calc === 'recovery') {
      obsTitle('Recovery Test', res.limit || 'NMT 15 Min.');
      const rows = data.rows?.length ? data.rows : [{ status: '—', time: '—', p05: '—', p50: '—' }];
      table([{ h: 'AHU Status', w: 70, k: 'status' }, { h: 'Time', w: 80, k: 'time' }, { h: '≥0.5µm', w: 120, k: 'p05', group: true }, { h: '≥5.0µm', w: 120, k: 'p50', group: true },
        { h: 'Remark', w: W - 390, span: `${res.pass ? 'Confirmed' : 'Not confirmed'} ${(a.isoClass || '').replace(' ', '-')} Class ${a.occupancy || 'At Rest'} Condition` }], rows, { sub: [{ h: 'No. of Particles Per m³', from: 2, to: 3 }] });
      conclusion(res.pass ? `Room Particles Achieved Acceptance Criteria within ${String(res.minutes).padStart(2, '0')} minute(s).` : `Recovery took ${res.minutes} minutes — exceeds acceptance criteria.`);
      isoTable(a.isoClass, false);
      if (graphs && data.rows?.length) chart('≥0.5µm Recovery Test', data.rows.map((r) => r.time), data.rows.map((r) => r.p05), { yLabel: 'Particle count', xLabel: 'Time' });
    } else if (calc === 'dp') {
      obsTitle('Differential Pressure Test', res.limit?.replace('≥', 'NLT'));
      table([{ h: 'Sr. No.', w: 45, r: (r) => r.i }, { h: 'From (Room)', w: 160, k: 'from' }, { h: 'To (Room)', w: 160, k: 'to' }, { h: 'DP (Pa)', w: 70, k: 'pa' }, { h: 'Result', w: W - 435, r: (r) => (r.pass ? 'PASS' : 'FAIL') }], (res.pairs || []).map((p, i) => ({ ...p, i: i + 1 })));
      conclusion(res.pass ? 'Results found satisfactory.' : 'Results not satisfactory.');
    } else if (calc === 'luxsound') {
      obsTitle(TITLE.luxsound, res.limit);
      table([{ h: 'Parameter', w: 200, k: 'p', align: 'left' }, { h: 'Readings', w: 200, k: 'r' }, { h: 'Result', w: W - 400, k: 'v' }],
        [{ p: 'Light intensity (Lux) — average', r: (data.lux || []).join(', '), v: res.luxAvg }, { p: 'Sound level (dB) — maximum', r: (data.sound || []).join(', '), v: res.soundMax }]);
      conclusion(res.pass ? 'Results found satisfactory.' : 'Results not satisfactory.');
    } else if (calc === 'calibration') {
      obsTitle('Calibration', `± ${res.tolerance}${data.accuracyPct ? ` (${data.accuracyPct}% of FS)` : ''}`);
      table([{ h: 'Sr. No.', w: 45, r: (r) => r.i }, { h: 'Standard Reading', w: 110, k: 'std' }, { h: 'UUC Reading ↑', w: 100, k: 'up' }, { h: 'UUC Reading ↓', w: 100, k: 'down' }, { h: 'Error', w: 80, k: 'error' }, { h: 'Result', w: W - 435, r: (r) => (r.pass ? 'Within limit' : 'Out of limit') }],
        (res.points || []).map((p, i) => ({ ...p, i: i + 1 })));
      if (data.ambientT || data.ambientRH) { doc.font('R').fontSize(7.5).text(`Ambient: ${data.ambientT ?? '—'} °C · ${data.ambientRH ?? '—'} %RH`, L, y); y += 12; }
      conclusion(res.outcome === 'Adjusted' ? 'Instrument adjusted and found within limits after adjustment.' : res.pass ? 'Instrument found within the acceptance criteria.' : 'Instrument found out of acceptance criteria — not fit for use.');
    } else if (calc === 'checks') {
      ensure(40); doc.font('B').fontSize(9.5).text('OBSERVATION TABLE', L, y, { width: W, align: 'center' }); y += 15;
      table([{ h: 'Sr. No.', w: 35, r: (r) => r.i }, { h: 'ID', w: 60, span: a.tag }, { h: 'Testing Parameter', w: 120, k: 'param', bold: true }, { h: 'Acceptance Criteria', w: 85, r: (r) => `${r.op === '>=' ? '≥' : '≤'} ${r.limit}` },
        { h: 'Observed Reading', w: 80, r: (r) => (r.value === 0 && /oil|co|so|no|hydro/i.test(r.param) ? 'Not Detected' : r.value) }, { h: 'Gas Detector Tube (Batch / QC No. / Expiry)', w: 100, r: (r) => r.tube || '—' }, { h: 'Results', w: W - 480, r: (r) => (r.pass ? 'Pass' : 'Fail') }],
      (res.checks || []).map((ch, i) => ({ ...ch, tube: data.checks?.[i]?.tube, i: i + 1 })), { headH: 26 });
      doc.font('R').fontSize(7.5).text(first.service?.includes('Steam') ? 'Acceptance Criteria: As per BS EN 285 / HTM 2010.' : 'Acceptance Criteria: As per ISO 8573-1:2010.', L, y); y += 12;
      conclusion(res.pass ? (first.service?.includes('Steam') ? 'Results found satisfactory as per BS EN 285.' : 'Results found satisfactory ISO 8573 & Pharmacopeia European – 1238.') : 'Results not satisfactory — refer observation.');
    } else if (calc === 'mapping') {
      ensure(60); doc.rect(L, y, W, 16).fillAndStroke(GREY, DARK); doc.fillColor(DARK).font('B').fontSize(9).text('SUMMARY REPORT', L, y + 4, { width: W, align: 'center' }); y += 18;
      kv([['Equipment / Area', a.name], ['Set point / Range', `${res.range?.tMin} to ${res.range?.tMax} °C`], ['Mapping Duration', data.hours ? `${data.hours} Hours` : '—'], ['Frequency of Reading', data.interval ? `${data.interval} minutes` : '—'], ['No. of Channels', (res.loggers || []).length], ['Overall Min / Max', `${res.overallMin} / ${res.overallMax} °C`]]);
      table([{ h: 'Data Logger Position', w: 120, r: (r) => r.pos || r.id }, { h: 'Logger ID', w: 100, k: 'id' }, { h: 'Min. Temp (°C)', w: 90, k: 'min' }, { h: 'Max. Temp (°C)', w: 90, k: 'max' }, { h: 'Average (°C)', w: 70, k: 'avg' }, { h: 'Excursion', w: W - 470, r: (r) => (r.excursion ? 'Yes' : 'No') }], res.loggers || []);
      conclusion(res.pass ? `Based on the Summary Report, it is concluded that the ${a.name} is operating within the acceptance criteria.` : `${res.excursions} excursion(s) observed — refer summary report.`);
      if (graphs && res.loggers?.length) chart('Temperature (Max) per Logger', res.loggers.map((l) => l.pos || l.id), res.loggers.map((l) => l.max), { yLabel: '°C', xLabel: 'Logger position' });
    } else if (calc === 'checklist') {
      obsTitle(TITLE.checklist, 'All items complied');
      table([{ h: 'Sr. No.', w: 45, r: (r) => r.i }, { h: 'Verification item', w: 380, k: 'text', align: 'left' }, { h: 'Result', w: W - 425, r: (r) => (r.ok ? 'Complies' : 'Does not comply') }], (data.items || []).map((x, i) => ({ ...x, i: i + 1 })));
      conclusion(res.pass ? 'System verified and found satisfactory.' : 'One or more items did not comply.');
    }
    if (c.observation) { ensure(14); doc.font('B').fontSize(7.5).text('Observation: ', L, y, { continued: true }).font('R').text(c.observation, { width: W }); y += 12; }
  }

  // ================= page numbers, signature block, QR on every page =================
  const range = doc.bufferedPageRange();
  const coverPages = graphs || kind === 'utility' ? 1 : 0;
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    doc.font('B').fontSize(7.5).fillColor(DARK).text(`Page No.   :   ${i + 1} of ${range.count}`, R - 140, 30, { width: 140, align: 'right' });
    if (i < coverPages) continue;
    // signature block
    const sy = 842 - 28 - SIG_H;
    const cw = [95, 190, 130, W - 415];
    const rowsY = [sy, sy + 14, sy + 34, sy + 48];
    doc.lineWidth(0.6);
    const cells = [['', 'Done By', 'Reviewed By', 'Approved By'], ['Signature / Date', '', '', ''], ['Name', testedBy || '', approvedBy || '', '']];
    cells.forEach((row, ri) => {
      let x = L; const h = ri === 1 ? 20 : 14;
      row.forEach((t, ci) => { doc.rect(x, rowsY[ri], cw[ci], h).stroke(); doc.font(ri === 0 || ci === 0 ? 'B' : 'R').fontSize(7.5).text(t, x + 3, rowsY[ri] + 3.5, { width: cw[ci] - 6, align: ci === 0 ? 'left' : 'center' }); x += cw[ci]; });
    });
    doc.rect(L, rowsY[3], cw[0], 14).stroke(); doc.font('B').fontSize(7.5).text('Company Name', L + 3, rowsY[3] + 3.5);
    doc.rect(L + cw[0], rowsY[3], cw[1] + cw[2], 14).stroke(); doc.text(`For (${company.name.toUpperCase()})`, L + cw[0], rowsY[3] + 3.5, { width: cw[1] + cw[2], align: 'center' });
    doc.rect(L + cw[0] + cw[1] + cw[2], rowsY[3], cw[3], 14).stroke(); doc.text(`For (${clientShort})`, L + cw[0] + cw[1] + cw[2], rowsY[3] + 3.5, { width: cw[3], align: 'center' });
    if (qr && i === coverPages) { doc.image(qr, L + 4, 25, { width: 30 }); doc.font('R').fontSize(5).text('Scan to verify', L, 56, { width: 38, align: 'center' }); }
  }
  doc.end();
}

// ===================== CALIBRATION REPORT (Formats Calibration / Magnehelic Gauge) =====================
// One page per instrument: CERTIFICATE NO: IS12532627/MB-TIS-003, info grid, results table
// (single UUC/STD/±ERROR, ascending+descending for gauges, set/reset for switches), standards used, remark, notes.
async function calibrationPages(doc, { reportNo, certs, assets, client, site, testedBy, approvedBy, baseUrl, company }) {
  const CL = 48, CR = 547, CW = CR - CL;
  const siteObj = (client?.sites || []).find((s) => s.name === site);
  const customer = [client?.billingName || client?.name, siteObj?.address || site].filter(Boolean).join(', ');
  const n = (v) => (v === null || v === undefined || v === '' ? '—' : v);
  const fmtNum = (v, dp) => (v === null || v === undefined || v === '' ? '—' : dp != null && !isNaN(Number(v)) ? Number(v).toFixed(dp) : String(v));
  const decs = (arr) => Math.min(3, Math.max(0, ...arr.filter((v) => v !== null && v !== undefined && v !== '').map((v) => (String(v).split('.')[1] || '').length)));
  let y = 0, pageIdx = 0;
  const total = certs.length;

  for (const c of certs) {
    const a = assets.find((x) => String(x._id) === String(c.asset)) || {};
    const data = c.reading?.data || {};
    const res = c.reading?.result || {};
    const unit = res.unit || data.unit || '';
    const mode = res.mode || ((res.points || []).some((p) => p.down !== null && p.down !== undefined) ? 'updown' : 'single');
    doc.addPage({ size: 'A4', margin: 0 });
    pageIdx++;
    y = 40;
    doc.fillColor(DARK).font('B').fontSize(14).text('CALIBRATION REPORT', CL, y, { width: CW, align: 'center' }); y += 24;
    doc.font('B').fontSize(9).text(`CERTIFICATE NO: ${c.reportNo || reportNo}`, CL, y); y += 16;
    // customer box
    doc.lineWidth(0.8).strokeColor(DARK);
    doc.rect(CL, y, CW * 0.42, 34).stroke(); doc.rect(CL + CW * 0.42, y, CW * 0.58, 34).stroke();
    doc.font('B').fontSize(8.5).text('CUSTOMER NAME & ADDRESS:', CL + 5, y + 12);
    doc.font('B').fontSize(8).text(customer, CL + CW * 0.42 + 5, y + 5, { width: CW * 0.58 - 10, height: 28 });
    y += 42;
    // info grid
    const cw = [CW * 0.2, CW * 0.25, CW * 0.2, CW * 0.35];
    const cell = (x, w, h, t, bold) => { doc.rect(x, y, w, h).lineWidth(0.6).stroke(); doc.font(bold ? 'B' : 'R').fontSize(7.8).text(String(t ?? ''), x + 4, y + (h > 16 ? 4 : 4.5), { width: w - 8 }); };
    const rowH = (vals) => Math.max(16, ...vals.map((v, i) => doc.font(i % 2 ? 'R' : 'B').fontSize(7.8).heightOfString(String(v ?? ''), { width: cw[i] - 8 }) + 8));
    const row4 = (k1, v1, k2, v2) => { const h = rowH([k1, v1, k2, v2]); let x = CL; [[k1, 1], [v1, 0], [k2, 1], [v2, 0]].forEach(([t, b], i) => { cell(x, cw[i], h, t, b); x += cw[i]; }); y += h; };
    const row2 = (k1, v1) => { const h = 16; cell(CL, cw[0], h, k1, 1); cell(CL + cw[0], CW - cw[0], h, v1, 0); y += h; };
    row4('INSTRUMENT:', a.name, 'INSTRUMENT ID:', a.tag);
    row4('MAKE:', n(a.make), 'TYPE:', n(data.instType || a.model));
    row4('RANGE:', n(data.range || a.range), 'LEAST COUNT:', n(data.leastCount || a.leastCount));
    const acc = data.accuracyText || a.accuracy || (data.accuracyPct ? `± ${data.accuracyPct} % F.S.` : res.tolerance ? `± ${res.tolerance} ${unit}` : '—');
    row4('ACCURACY / ACCEPTANCE CRITERIA:', acc, 'EQUIPMENT:', n(data.equipment || 'NA'));
    row4('DEPARTMENT/SECTION:', n(data.department || a.department), 'EQUIPMENT ID:', n(data.equipmentId || 'NA'));
    row2('LOCATION:', n(data.location || a.area || a.site));
    row4('CALIBRATION DATE:', d8(c.testDate), 'NEXT CALIBRATION DUE:', d8(c.nextDue));
    { const h = 16; doc.rect(CL, y, CW, h).stroke(); doc.font('B').fontSize(7.8).text('ENVIRONMENTAL CONDITIONS:', CL + 4, y + 4.5, { continued: true }).font('R').text(`        TEMPERATURE:  ${data.ambientT != null && data.ambientT !== '' ? `${data.ambientT}°C` : '—'}                        RELATIVE HUMIDITY:  ${data.ambientRH != null && data.ambientRH !== '' ? `${data.ambientRH} % RH` : '—'}`); y += h; }
    y += 14;
    doc.font('B').fontSize(10).text('CALIBRATION RESULTS:', CL, y); y += 16;

    // results table
    const u = unit ? `(${unit})` : '';
    const grid = (cols, rows, headH = 34) => {
      const tx = CL + 6, tw = CW - 12;
      const ws = cols.map((c) => c.w * tw);
      let x = tx;
      cols.forEach((col, i) => { doc.rect(x, y, ws[i], headH).lineWidth(0.6).stroke(); doc.font('B').fontSize(7.5).text(col.h, x + 2, y + headH / 2 - doc.heightOfString(col.h, { width: ws[i] - 4 }) / 2, { width: ws[i] - 4, align: 'center' }); x += ws[i]; });
      y += headH;
      rows.forEach((r) => {
        x = tx;
        cols.forEach((col, i) => { doc.rect(x, y, ws[i], 17).stroke(); doc.font('R').fontSize(7.8).text(String(r[i] ?? ''), x + 2, y + 5, { width: ws[i] - 4, align: 'center' }); x += ws[i]; });
        y += 17;
      });
    };
    const pts = res.points || [];
    if (mode === 'switch') {
      const dp = decs(pts.flatMap((p) => [p.set, p.reset]));
      grid([{ h: 'SR. NO.', w: 0.12 }, { h: `Set Point\n${u}`, w: 0.3 }, { h: `Reset Point\n${u}`, w: 0.3 }, { h: `±ERROR\n${u}`, w: 0.28 }],
        pts.map((p, i) => [`${i + 1}.`, fmtNum(p.set, dp), fmtNum(p.reset, dp), fmtNum(p.error, dp)]));
    } else if (mode === 'updown') {
      const dpU = decs(pts.flatMap((p) => [p.up, p.down])), dpS = decs(pts.flatMap((p) => [p.std, p.stdDown]));
      const dpE = Math.max(dpU, dpS);
      grid([{ h: 'SR. NO.', w: 0.08 }, { h: `UUC READING\n${u}`, w: 0.14 }, { h: `STANDARD READING\n${u}`, w: 0.16 }, { h: `±ERROR\n${u}`, w: 0.12 }, { h: `UUC READING\n${u}`, w: 0.14 }, { h: `STANDARD READING\n${u}`, w: 0.16 }, { h: `±ERROR\n${u}`, w: 0.2 }],
        pts.map((p, i) => [`${i + 1}.`, fmtNum(p.up, dpU), fmtNum(p.std, dpS), fmtNum(p.errUp, dpE), fmtNum(p.down, dpU), fmtNum(p.stdDown, dpS), fmtNum(p.errDown, dpE)]), 40);
    } else {
      const dp = decs(pts.flatMap((p) => [p.up, p.std]));
      grid([{ h: 'SR. NO.', w: 0.12 }, { h: `UUC READING\n${u}`, w: 0.3 }, { h: `STANDARD READING\n${u}`, w: 0.3 }, { h: `± ERROR\n${u}`, w: 0.28 }],
        pts.map((p, i) => [`${i + 1}.`, fmtNum(p.up, dp), fmtNum(p.std, dp), fmtNum(p.errUp ?? p.error, dp)]));
    }
    y += 16;

    // standards used
    doc.font('B').fontSize(10).text('DETAILS OF CALIBRATION STANDARDS USED:', CL, y); y += 15;
    const sw = [0.08, 0.32, 0.17, 0.13, 0.15, 0.15].map((k) => k * CW);
    const sh = ['SR.\nNO.', 'IDENTIFICATION', 'RANGE', 'ID NO.', 'CAL DATE', 'DUE DATE'];
    let x = CL;
    sh.forEach((t, i) => { doc.rect(x, y, sw[i], 26).lineWidth(0.6).stroke(); doc.font('B').fontSize(7.5).text(t, x + 2, y + (t.includes('\n') ? 4 : 9), { width: sw[i] - 4, align: 'center' }); x += sw[i]; });
    y += 26;
    const stds = (c.instruments || []).length ? c.instruments : [{ name: '—' }];
    stds.forEach((s, i) => {
      const ident = `NAME: ${s.name || '—'}${s.calCertNo ? `\nCER. NO.: ${s.calCertNo}` : ''}`;
      const h = Math.max(30, doc.font('R').fontSize(7.5).heightOfString(ident, { width: sw[1] - 8 }) + 12);
      const vals = [`${i + 1}.`, ident, n(s.range), n(s.code || s.serial), d8(s.calDate), d8(s.validTill || s.dueDate)];
      x = CL;
      vals.forEach((t, k) => { doc.rect(x, y, sw[k], h).stroke(); const th = doc.font('R').fontSize(7.5).heightOfString(String(t), { width: sw[k] - 8 }); doc.text(String(t), x + 4, y + (h - th) / 2, { width: sw[k] - 8, align: 'center' }); x += sw[k]; });
      y += h;
    });
    y += 8;
    doc.font('B').fontSize(7.8).text('The Standard(s) used for calibration is /are calibrated by using reference Standards traceable to National / International Standards.', CL, y, { width: CW }); y += 30;
    const remark = res.outcome === 'Adjusted' ? 'THE INSTRUMENT CALIBRATED IS WITHIN THE SPECIFIED ACCURACY LIMITS AFTER ADJUSTMENT.'
      : c.pass === false || res.pass === false ? 'THE INSTRUMENT CALIBRATED IS NOT WITHIN THE SPECIFIED ACCURACY LIMITS.' : 'THE INSTRUMENT CALIBRATED IS WITHIN THE SPECIFIED ACCURACY LIMITS.';
    doc.font('B').fontSize(7.8).text(`REMARK: ${remark}`, CL, y, { width: CW }); y += 12;
    doc.font('R').fontSize(7.3).text('NOTE:', CL + 22, y); y += 10;
    for (const t of ['UUC: Unit Under Calibration.', 'ERROR: UUC READING – STANDARD READING', 'This report refers only to the particular item calibrated at site / Laboratory.', 'Any correction in this certificate invalidates the certificate.']) {
      doc.rect(CL + 30, y + 2, 4, 4).lineWidth(0.4).stroke(); doc.text(t, CL + 42, y, { width: CW - 42 }); y += 10;
    }
    // signatures (bottom)
    const sy = Math.max(y + 18, 842 - 130);
    const third = CW / 3;
    doc.font('B').fontSize(7.8);
    doc.text('CALIBRATED BY:', CL + 10, sy); doc.text('CHECKED BY:', CL + third + 20, sy); doc.text('VERIFIED BY:', CL + 2 * third + 20, sy);
    doc.font('R').fontSize(7.5);
    if (testedBy) doc.text(testedBy, CL + 10, sy + 28);
    if (approvedBy) doc.text(`Reviewed: ${approvedBy}`, CL + 10, sy + 38);
    doc.font('B').fontSize(7.5).text('(User Dept.)', CL + third + 20, sy + 40); doc.text('(Quality Assurance)', CL + 2 * third + 20, sy + 40);
    doc.font('B').fontSize(7.8).text(company.name.toUpperCase().replace('PVT. LTD.', 'PVT. LTD'), CL, sy + 54, { width: third + 20 });
    doc.text(client?.name || '', CL + third + 20, sy + 54, { width: third });
    doc.font('B').fontSize(7.5).text(`PAGE NO-${pageIdx}/${total}`, CL, 842 - 48, { width: CW, align: 'center' });
    if (c.verifyCode && baseUrl) {
      const qr = await QRCode.toBuffer(`${baseUrl}/verify/${c.verifyCode}`, { margin: 0, width: 100 });
      doc.image(qr, CR - 34, 30, { width: 32 }); doc.font('R').fontSize(5).text('Scan to verify', CR - 40, 64, { width: 44, align: 'center' });
    }
  }
  doc.end();
}

// ===================== VALIDATION REPORT (Val-Equipment / Val-Autoclave / Val-Room Mapping formats) =====================
// Landscape A4. Cover → Index → Mapping details & data loggers → sensor diagram → per cycle: details + Temp v/s Time graph
// (+ RH graph for rooms) → autoclave: min/max during hold, F0 table, F0 graph + summary → summary report & conclusion → annexure.
const COLORS = ['#3b5bdb', '#c2255c', '#2b8a3e', '#e8590c', '#6741d9', '#0c8599', '#a61e4d', '#5c940d', '#1864ab', '#d9480f', '#495057', '#862e9c'];
async function validationPages(doc, { reportNo, certs, assets, client, site, testedBy, approvedBy, baseUrl, company }) {
  const PW = 842, PH = 595, VL = 34, VR = 808, VW = VR - VL, TOP = 92, VB = PH - 34;
  const c0 = certs[0];
  const a = assets.find((x) => String(x._id) === String(c0.asset)) || assets[0] || {};
  const data = c0.reading?.data || {};
  const res = c0.reading?.result || {};
  const format = res.format || data.format || 'room';
  const isRoom = format === 'room', isAC = format === 'autoclave';
  const clientName = client?.name || 'Client';
  const co = company.name;
  const rg = res.range || data.range || {};
  const unitT = '°C';
  const f0Acc = (res.cycles || []).find((x) => x.f0Min != null)?.f0Min;
  const accBase = isRoom ? `${data.setPoint ? `${data.setPoint}${unitT} ± ${data.tolerance ?? ''}${unitT}` : `${rg.tMin}${unitT} to ${rg.tMax}${unitT}`}` : data.setPoint && data.tolerance ? `± ${data.tolerance}${unitT}` : `${rg.tMin} ${unitT} to ${rg.tMax} ${unitT}`;
  const acc = isAC && f0Acc != null ? `${accBase}; F0 NLT ${f0Acc}` : accBase;
  const accRH = rg.rhMax != null && rg.rhMax !== '' ? `NMT ${rg.rhMax} %RH` : rg.rhMin != null && rg.rhMin !== '' ? `NLT ${rg.rhMin} %RH` : '—';
  const freq = data.interval ? (Number(data.interval) < 1 ? `${Math.round(Number(data.interval) * 60)} Seconds` : `${String(data.interval).padStart(2, '0')} minutes`) : '—';
  const nCh = String((data.loggers || []).length || (res.cycles?.[0]?.stats || []).length || '').padStart(2, '0');
  const loggers = (data.loggers || []).length ? data.loggers : (res.cycles?.find((x) => !x.event)?.stats || []).map((x) => ({ pos: x.ch, ch: x.ch }));
  const cycles = (data.cycles || []).map((cy, i) => ({ ...cy, res: (res.cycles || [])[i] || {} }));
  const cycleTypes = cycles.map((c) => c.type).filter(Boolean).join(', ');
  const sections = [];
  let y = 0;
  const pageNo = () => doc.bufferedPageRange().count;
  const watermark = () => { doc.save().rotate(-35, { origin: [PW / 2, PH / 2] }).font('B').fontSize(110).fillColor('#000000').fillOpacity(0.045).text('ENNOVIUS', 0, PH / 2 - 60, { width: PW, align: 'center' }).restore(); doc.fillOpacity(1).fillColor(DARK); };
  const newPage = (title) => {
    doc.addPage({ size: 'A4', layout: 'landscape', margin: 0 });
    doc.rect(22, 22, PW - 44, PH - 44).lineWidth(1.2).strokeColor(DARK).stroke();
    watermark();
    // header box
    const hy = 46;
    doc.lineWidth(0.6);
    doc.rect(VL, hy, VW * 0.55, 14).stroke(); doc.rect(VL + VW * 0.55, hy, VW * 0.45, 14).stroke(); doc.rect(VL, hy + 14, VW, 14).stroke();
    doc.fillColor(DARK).font('B').fontSize(8).text('Customer Name', VL + 4, hy + 3.5, { continued: true }).text(`      :   ${clientName}`);
    doc.text('Validated By', VL + VW * 0.55 + 4, hy + 3.5, { continued: true }).text(`      :   ${co}`);
    doc.text('Report No.', VL + 4, hy + 17.5, { continued: true }).text(`             :   ${reportNo}`);
    y = TOP - 14;
    if (title) sections.push({ title, page: pageNo() });
  };
  const addSection = (title) => sections.push({ title, page: pageNo() });
  const ensure = (h, title) => { if (y + h > VB) { newPage(); if (title) { heading(title); } } };
  const heading = (t, opts = {}) => { doc.font('B').fontSize(opts.size || 9.5).fillColor(opts.color || DARK).text(t, VL, y, { width: VW, align: opts.align || 'left', underline: !!opts.underline }); doc.fillColor(DARK); y += (opts.size || 9.5) + 6; };
  // kv grid: columns of [label, value]; colsW fractions
  const kvGrid = (cols, { lw = 0.42 } = {}) => {
    const n = Math.max(...cols.map((c) => c.length));
    const cw = VW / cols.length;
    for (let i = 0; i < n; i++) {
      cols.forEach((col, ci) => {
        const p = col[i]; const x = VL + ci * cw;
        doc.rect(x, y, cw * lw, 13).lineWidth(0.5).stroke(); doc.rect(x + cw * lw, y, cw * (1 - lw), 13).stroke();
        if (!p) return;
        doc.font('B').fontSize(7.5).text(p[0], x + 3, y + 3, { width: cw * lw - 6, lineBreak: false, ellipsis: true });
        doc.font('R').fontSize(7.5).text(`:  ${p[1] ?? '—'}`, x + cw * lw + 3, y + 3, { width: cw * (1 - lw) - 6, lineBreak: false, ellipsis: true });
      });
      y += 13;
    }
  };
  const fullRow = (k, v) => { doc.rect(VL, y, VW * 0.42 / 3, 13).lineWidth(0.5).stroke(); doc.rect(VL + VW * 0.14, y, VW * 0.86, 13).stroke(); doc.font('B').fontSize(7.5).text(k, VL + 3, y + 3); doc.font('R').text(`:  ${v ?? '—'}`, VL + VW * 0.14 + 3, y + 3, { width: VW * 0.86 - 6, lineBreak: false, ellipsis: true }); y += 13; };
  // grid table
  const grid = (cols, rows, { x0 = VL, headH = 16, rowH = 12, size = 7.2, title } = {}) => {
    const tw = cols.reduce((s, c) => s + c.w, 0);
    const head = () => { let x = x0; cols.forEach((c) => { doc.rect(x, y, c.w, headH).fillAndStroke(GREY, DARK); doc.fillColor(DARK).font('B').fontSize(size).text(c.h, x + 2, y + headH / 2 - doc.heightOfString(c.h, { width: c.w - 4 }) / 2, { width: c.w - 4, align: 'center' }); x += c.w; }); y += headH; };
    ensure(headH + rowH * Math.min(rows.length, 3), title); head();
    rows.forEach((r) => {
      const h = Math.max(rowH, ...cols.map((c, i) => doc.font('R').fontSize(size).heightOfString(String(r[i] ?? ''), { width: c.w - 4 }) + 4));
      if (y + h > VB) { newPage(); if (title) heading(title); head(); }
      let x = x0;
      cols.forEach((c, i) => { doc.rect(x, y, c.w, h).lineWidth(0.5).stroke(); doc.font(c.bold ? 'B' : 'R').fontSize(size).fillColor(DARK).text(String(r[i] ?? ''), x + 2, y + (h - doc.heightOfString(String(r[i] ?? ''), { width: c.w - 4 })) / 2, { width: c.w - 4, align: c.align || 'center' }); x += c.w; });
      y += h;
    });
    return tw;
  };
  // multi-series line chart
  const lineChart = (title, times, series, { h = 300, yLabel = 'Temperature °C', band } = {}) => {
    ensure(h + 14);
    doc.font('B').fontSize(9).fillColor('#1c7ed6').text(`Graphical Representation: [${title}]`, VL, y, { width: VW, align: 'center' }); doc.fillColor(DARK); y += 14;
    const bx = VL + 60, by = y + 10, bw = VW - 100, bh = h - 70;
    doc.rect(VL + 10, y, VW - 20, h - 10).lineWidth(0.6).stroke();
    const all = series.flatMap((s) => s.vals).map(Number).filter((v) => !isNaN(v));
    if (band) all.push(...band.filter((v) => v !== null && !isNaN(v)));
    let mn = all.length ? Math.min(...all) : 0, mx = all.length ? Math.max(...all) : 1;
    const pad = (mx - mn) * 0.1 || 1; mn -= pad; mx += pad;
    const step = (mx - mn) / 6;
    for (let i = 0; i <= 6; i++) { const v = mn + step * i, gy = by + bh - (bh * i) / 6; doc.moveTo(bx, gy).lineTo(bx + bw, gy).lineWidth(0.2).strokeColor('#cccccc').stroke(); doc.fillColor(MID).font('R').fontSize(6.5).text(v.toFixed(1), bx - 34, gy - 3, { width: 30, align: 'right' }); }
    doc.strokeColor(DARK).lineWidth(0.6).moveTo(bx, by).lineTo(bx, by + bh).lineTo(bx + bw, by + bh).stroke();
    const n = times.length, X = (i) => bx + (n <= 1 ? 0 : (bw * i) / (n - 1)), Y = (v) => by + bh - ((v - mn) / (mx - mn)) * bh;
    if (band) band.forEach((b) => { if (b === null || b === undefined || isNaN(b)) return; doc.moveTo(bx, Y(b)).lineTo(bx + bw, Y(b)).dash(3, { space: 2 }).lineWidth(0.7).strokeColor('#e03131').stroke().undash(); });
    const ticks = Math.min(7, n);
    for (let k = 0; k < ticks; k++) { const i = Math.round(((n - 1) * k) / Math.max(ticks - 1, 1)); doc.fillColor(MID).font('R').fontSize(6.5).text(String(times[i] ?? ''), X(i) - 30, by + bh + 4, { width: 60, align: 'center' }); }
    series.forEach((s, si) => {
      const col = COLORS[si % COLORS.length]; let started = false;
      s.vals.forEach((v, i) => { const nv = Number(v); if (v === '' || v === null || isNaN(nv)) { started = false; return; } if (!started) { doc.moveTo(X(i), Y(nv)); started = true; } else doc.lineTo(X(i), Y(nv)); });
      doc.lineWidth(0.9).strokeColor(col).stroke();
    });
    doc.strokeColor(DARK);
    doc.font('B').fontSize(7).fillColor(DARK).text('Time (HH:MM:SS)', bx, by + bh + 14, { width: bw, align: 'center' });
    doc.save().rotate(-90, { origin: [VL + 22, by + bh / 2] }).font('B').fontSize(7).text(yLabel, VL - 30, by + bh / 2 - 3, { width: 104, align: 'center' }).restore();
    // legend
    let lx = bx + bw / 2 - (series.length * 52) / 2; const ly = by + bh + 28;
    series.forEach((s, si) => { doc.moveTo(lx, ly + 3).lineTo(lx + 16, ly + 3).lineWidth(1.4).strokeColor(COLORS[si % COLORS.length]).stroke(); doc.fillColor(DARK).font('R').fontSize(6.5).text(s.name, lx + 19, ly, { width: 32 }); lx += 52; });
    doc.strokeColor(DARK).lineWidth(0.6);
    y += h + 4;
  };
  const barChart = (title, labels, values) => {
    const h = 190; ensure(h + 20);
    doc.font('B').fontSize(9).fillColor('#1c7ed6').text(`Graphical Representation: ${title}`, VL, y, { width: VW, align: 'center' }); doc.fillColor(DARK); y += 14;
    const bx = VL + 80, by = y + 12, bw = VW - 160, bh = h - 50;
    doc.rect(VL + 60, y, VW - 120, h - 10).lineWidth(0.6).stroke();
    const max = Math.max(...values.map(Number).filter((v) => !isNaN(v)), 1) * 1.15;
    for (let i = 0; i <= 5; i++) { const gy = by + bh - (bh * i) / 5; doc.moveTo(bx, gy).lineTo(bx + bw, gy).lineWidth(0.2).strokeColor('#cccccc').stroke(); doc.fillColor(MID).font('R').fontSize(6.5).text(((max * i) / 5).toFixed(1), bx - 30, gy - 3, { width: 26, align: 'right' }); }
    doc.strokeColor(DARK).lineWidth(0.6).moveTo(bx, by).lineTo(bx, by + bh).lineTo(bx + bw, by + bh).stroke();
    const slot = bw / Math.max(values.length, 1), barW = Math.min(46, slot * 0.55);
    values.forEach((v, i) => { const hv = ((Number(v) || 0) / max) * bh, x = bx + slot * i + (slot - barW) / 2; doc.rect(x, by + bh - hv, barW, hv).fill(COLORS[i % COLORS.length]); doc.fillColor(DARK).font('B').fontSize(7).text(String(v), x - 10, by + bh - hv - 10, { width: barW + 20, align: 'center' }); doc.font('R').text(labels[i], bx + slot * i, by + bh + 4, { width: slot, align: 'center' }); });
    y += h + 4;
  };
  // sensor-position diagram (schematic)
  const diagram = (title, mark = {}, img) => {
    newPage(title); heading(`${title}:`, { color: '#1c7ed6' });
    if (img && /^data:image\/(png|jpe?g);base64,/.test(img)) {
      try {
        const note = Object.keys(mark).length ? Object.entries(mark).map(([k, v]) => `${v === 'min' ? 'Minimum' : 'Maximum'} Temperature Location: ${k}`).join('     ') : '';
        const ih = VB - y - (note ? 22 : 6);
        doc.image(Buffer.from(img.split(',')[1], 'base64'), VL, y, { fit: [VW, ih], align: 'center', valign: 'center' });
        if (note) doc.font('B').fontSize(8.5).fillColor(DARK).text(note, VL, VB - 14, { width: VW, align: 'center' });
        y = VB; return;
      } catch (e) { /* fall back to schematic */ }
    }
    const bx = VL + 120, by = y + 10, bw = VW - 300, bh = VB - y - 30;
    if (isRoom) {
      doc.rect(bx, by, bw, bh).lineWidth(1.4).stroke();
      doc.rect(bx + bw - 60, by - 4, 50, 8).fill('#999999'); doc.fillColor(DARK).font('B').fontSize(7).text('Door', bx + bw - 60, by + 8, { width: 50, align: 'center' });
      doc.rect(bx + 30, by + 20, 60, 14).lineWidth(0.6).stroke(); doc.font('R').fontSize(6.5).text('AHU Supply', bx + 30, by + 24, { width: 60, align: 'center' });
      doc.rect(bx + 30, by + bh - 34, 60, 14).stroke(); doc.text('AHU Return', bx + 30, by + bh - 30, { width: 60, align: 'center' });
    } else {
      doc.roundedRect(bx + 60, by, bw - 120, bh, 14).lineWidth(1.4).stroke();
      ['Top', 'Middle', 'Bottom'].forEach((lv, i) => { const ly = by + (bh * (i + 1)) / 3; if (i < 2) doc.moveTo(bx + 60, ly).lineTo(bx + bw - 60, ly).dash(3, { space: 3 }).lineWidth(0.4).stroke().undash(); doc.font('B').fontSize(8).text(lv, bx + bw - 40, by + (bh * i) / 3 + bh / 6 - 4); });
      if (isAC) { doc.rect(VL + 10, by, 92, 16).lineWidth(0.6).stroke(); doc.font('R').fontSize(7).text('Reference Sensor', VL + 14, by + 5); }
    }
    const lv = (l, i) => { const t = String(l.level || '').toLowerCase(); if (t.startsWith('t')) return 0; if (t.startsWith('m')) return 1; if (t.startsWith('b')) return 2; return Math.min(2, Math.floor((i * 3) / Math.max(loggers.length, 1))); };
    const byLevel = [[], [], []]; loggers.forEach((l, i) => byLevel[isRoom ? Math.min(2, Math.floor((i * 3) / Math.max(loggers.length, 1))) : lv(l, i)].push(l));
    byLevel.forEach((arr, li) => arr.forEach((l, k) => {
      const cx = bx + (isRoom ? 0 : 60) + ((bw - (isRoom ? 0 : 120)) * (k + 1)) / (arr.length + 1), cy = by + (bh * li) / 3 + bh / 6;
      const name = l.pos || l.ch || l.id;
      const hl = mark[name];
      doc.circle(cx, cy, 11).lineWidth(0.8).fillAndStroke(hl === 'min' ? '#74c0fc' : hl === 'max' ? '#ff8787' : '#b2f2bb', DARK);
      doc.fillColor(DARK).font('B').fontSize(7).text(name, cx - 14, cy - 3.5, { width: 28, align: 'center' });
    }));
    if (Object.keys(mark).length) {
      const lx = VR - 110;
      doc.circle(lx, by + 20, 7).fillAndStroke('#74c0fc', DARK); doc.fillColor(DARK).font('R').fontSize(7).text('Minimum Temperature', lx + 12, by + 16);
      doc.circle(lx, by + 42, 7).fillAndStroke('#ff8787', DARK); doc.fillColor(DARK).text('Maximum Temperature', lx + 12, by + 38);
    }
    y = VB;
  };
  const cycleDetails = (cy) => {
    heading('Equipment & Mapping Details:'.replace('Equipment', isRoom ? 'Room' : 'Equipment'));
    if (isAC) kvGrid([[['Equipment', a.name], ['Frequency of Reading', freq], ['Acceptance Criteria', acc]], [['Mapping Date', cy.date ? d8(cy.date) : d8(c0.testDate)], ['Sterilization Period', data.sterMinutes ? `${data.sterMinutes} minutes` : '—']], [['Cycle Start Time', cy.start || '—'], ['Sterilization Start', cy.sterStart || '—'], ['Sterilization End', cy.sterEnd || '—'], ['Cycle End Time', cy.end || '—']]]);
    else if (isRoom) kvGrid([[['Room Name', a.name], ['Room ID', a.tag || '---'], ['Mapping Duration', data.hours ? `${data.hours} Hours` : '—'], ['Frequency of Reading', freq]], [['Acceptance (Temp.)', acc], ['Acceptance (RH)', accRH], ['No. of Channels', nCh]], [['Mapping Start Date', cy.date ? d8(cy.date) : d8(c0.testDate)], ['Mapping End Date', cy.endDate ? d8(cy.endDate) : '—'], ['Start Time', cy.start || '—'], ['End Time', cy.end || '—']]]);
    else kvGrid([[['Equipment Name', a.name], ['Equipment ID', a.tag], ['Frequency of Reading', freq]], [['Set Point', data.setPoint ? `${data.setPoint}${unitT}` : '—'], ['Acceptance Criteria', acc], ['Mapping Duration', data.hours ? `${data.hours} Hours` : '—']], [['Mapping Start Date', cy.date ? d8(cy.date) : d8(c0.testDate)], ['Mapping End Date', cy.endDate ? d8(cy.endDate) : '—'], ['Start Time', cy.start || '—'], ['End Time', cy.end || '—']]]);
    if (!isRoom) fullRow('Cycle Type', cy.type);
    y += 6;
  };

  // ---------- 1. cover ----------
  doc.addPage({ size: 'A4', layout: 'landscape', margin: 0 });
  doc.rect(22, 22, PW - 44, PH - 44).lineWidth(1.2).strokeColor(DARK).stroke();
  doc.font('B').fontSize(15).fillColor(DARK).text(`Customer Name: ${clientName}`, 120, 150);
  doc.fontSize(14).text(isRoom ? `Temperature & Relative Humidity Mapping of ${a.name}` : `Performance Qualification of ${a.name}`, 120, 215, { width: 600 });
  doc.text(`${isRoom ? 'Room' : 'Equipment'} ID: ${a.tag || '---'}`, 120, 265);
  doc.text(`Report No.: ${reportNo}`, 120, 315);
  doc.fontSize(10).text(`Validated by ${co}`, 120, 365);
  if (c0.verifyCode && baseUrl) { const qr = await QRCode.toBuffer(`${baseUrl}/verify/${c0.verifyCode}`, { margin: 0, width: 140 }); doc.image(qr, PW - 150, 60, { width: 70 }); doc.font('R').fontSize(6.5).text('Scan to verify', PW - 158, 134, { width: 86, align: 'center' }); }
  // ---------- 2. index (filled at the end) ----------
  newPage('Index');
  const indexPage = pageNo() - 1;
  // ---------- 3. details ----------
  newPage(`${isRoom ? 'Room' : 'Equipment'} & Mapping Details And Details of Data Logger${isAC ? ' & Sensors' : ''} Used`);
  heading(`${isRoom ? 'Room' : 'Equipment'} & Mapping Details:`);
  const first = cycles[0] || {};
  if (isRoom) kvGrid([[['Room Name', a.name], ['Room ID', a.tag || '---'], ['Department', a.department || '—'], ['Mapping Duration', data.hours ? `${data.hours} Hours` : '—']], [['Acceptance (Temp.)', acc], ['Acceptance (RH)', accRH], ['Frequency of Reading', freq], ['AHU No.', a.ahu || '—']], [['Mapping Start Date', d8(first.date || c0.testDate)], ['Next Due Date', d8(c0.nextDue)], ['No. of Channels', nCh]]]);
  else {
    kvGrid([[['Equipment', a.name], ['Equipment ID', a.tag], ['Serial No.', a.serial || 'NA'], ['Make', a.make || 'NA']], [['Set Point', data.setPoint ? `${data.setPoint} ${unitT}` : '—'], ['Acceptance Criteria', acc], ['Location', a.area || '---'], ['Frequency of Reading', freq]], [['Mapping Start Date', d8(first.date || c0.testDate)], ['Next Due Date', d8(c0.nextDue)], [isAC ? 'Sterilization Period' : 'Mapping Duration', isAC ? (data.sterMinutes ? `${data.sterMinutes} minutes` : '—') : data.hours ? `${data.hours} Hours` : '—'], ['No. of Channels', nCh]]]);
    fullRow('Cycle Type', cycleTypes || '—');
  }
  y += 10;
  heading('Details of Data Logger Used:');
  const inst = c0.instruments || [];
  const findInst = (l) => inst.find((i) => i.code === l.id || i.serial === l.id || i.serial === l.serial);
  const dlRows = (loggers.length ? loggers : inst.map((i) => ({ id: i.code }))).map((l) => { const i = findInst(l) || {}; return [`${i.name || 'Data Logger'}${i.make ? `, ${i.make}` : ''}`, l.pos || '', l.id || i.code || '', l.certNo || i.calCertNo || '', i.range || l.range || '', i.accuracy || l.accuracy || '', d8(i.calDate), d8(i.validTill)]; });
  grid([{ h: 'Name & Make', w: 150 }, { h: 'Position', w: 60 }, { h: 'ID. No.', w: 90 }, { h: 'Certificate No.', w: 120 }, { h: 'Range', w: 110 }, { h: 'Accuracy', w: 90 }, { h: 'Calibration Date', w: 77 }, { h: 'Next Due Date', w: VW - 697 }], dlRows.length ? dlRows : [['—']], { title: 'Details of Data Logger Used (contd.):' });
  if ((data.masters || []).length) {
    y += 10; ensure(60);
    heading(`Above Data Logger${isAC ? ' and Sensors' : ''} was calibrated by using:`);
    grid([{ h: 'Instrument', w: 200 }, { h: 'Make / Model', w: 150 }, { h: 'ID / Serial No.', w: 150 }, { h: 'Certificate No.', w: 150 }, { h: 'Validity / Next Due Date', w: VW - 650 }], data.masters.map((m) => [m.name, m.makeModel || '—', m.serial || m.id || '—', m.certNo || '—', m.due ? (/\d{4}-\d\d-\d\d/.test(m.due) ? d8(m.due) : m.due) : '—']));
  }
  // ---------- 4. sensor diagram ----------
  const tempCycles = cycles.filter((c) => (c.rows || []).length);
  if (!isAC) diagram(`Diagram Indicating ${isRoom ? 'Sensors Locations' : 'Data Logger Positions'}`, {}, data.layout);
  // ---------- 5. cycles ----------
  for (const cy of cycles) {
    const cr = cy.res || {};
    if (cr.event || (!(cy.rows || []).length && (cy.events || []).length)) {
      newPage(`${isRoom ? 'Room' : 'Equipment'} & Mapping Details – ${cy.type}`);
      cycleDetails(cy);
      heading('Recovery Test', { align: 'center' });
      grid([{ h: 'Description', w: 220 }, { h: 'Mapping Date', w: 200 }, { h: 'Time', w: 200 }], (cy.events || []).map((e) => [e.desc, e.date ? d8(e.date) : '', e.time || '']), { x0: VL + (VW - 620) / 2 });
      y += 10;
      const power = /power/i.test(cy.type || '');
      const txt = cy.conclusion || (power
        ? `Based on Power Failure Cycle When Conducted for ${cy.minutes ?? '—'} minutes it was observed that ${a.name} will maintain its acceptance Criteria for ${cy.recoverMin ?? '—'} minutes after power failure.`
        : `Based on Door opening Cycle When Conducted for ${cy.minutes ?? '—'} minutes it was observed that ${a.name} will regain its Acceptance criteria within ${cy.recoverMin ?? '—'} minutes after door close.`);
      doc.font('B').fontSize(8.5).text('Conclusion: ', VL, y, { continued: true }).font('R').text(txt, { width: VW }); y += 30;
      continue;
    }
    if (isAC) diagram(`Diagram Indicating Sensors Positions: ${cy.type}`, {}, cy.layout || data.layout);
    newPage(`${isRoom ? 'Room' : 'Equipment'} & Mapping Details – ${cy.type}`);
    cycleDetails(cy);
    doc.font('R').fontSize(7.5).text(`Note: - ${isAC ? 'All the calculations of F0 Value, Summary Report and graphs of Temperature v/s Time, F0 Value are based on attached raw data.' : `The graph of Temperature v/s Time & Summary Report are based on attached raw data.`}`, VL, y); y += 14;
    addSection('Graphical Representation of Temperature v/s Time');
    const chs = cy.channels || [];
    const times = (cy.rows || []).map((r) => r[0]);
    const band = [Number(rg.tMin), Number(rg.tMax)];
    lineChart('Temperature (°C) v/s Time', times, chs.map((ch, i) => ({ name: ch, vals: (cy.rows || []).map((r) => r[i + 1]) })), { h: VB - y - 16, band });
    if ((cy.rhRows || []).length) {
      newPage('Graphical Representation of Relative Humidity v/s Time');
      doc.font('R').fontSize(7.5).text('Note: - The graph of Relative Humidity v/s Time & Summary Report are based on attached raw data.', VL, y); y += 14;
      const rchs = cy.rhChannels || chs;
      lineChart('Relative Humidity v/s Time', cy.rhRows.map((r) => r[0]), rchs.map((ch, i) => ({ name: ch, vals: cy.rhRows.map((r) => r[i + 1]) })), { h: VB - y - 16, yLabel: 'Relative Humidity %RH', band: [Number(rg.rhMin), Number(rg.rhMax)] });
    }
    if (isAC) {
      const sec = (t) => { const m = String(t || '').match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/); return m ? +m[1] * 3600 + +m[2] * 60 + +(m[3] || 0) : NaN; };
      const hold = (cy.rows || []).filter((r) => !cy.sterStart || !cy.sterEnd || (sec(r[0]) >= sec(cy.sterStart) && sec(r[0]) <= sec(cy.sterEnd)));
      const mm = hold.map((r) => { const v = r.slice(1).map(Number).filter((x) => !isNaN(x)); const mn = Math.min(...v), mx = Math.max(...v); return [r[0], mn.toFixed(1), mx.toFixed(1), (mx - mn).toFixed(1)]; });
      // min / max table, two halves side by side
      newPage('Minimum & Maximum Temperatures of all Positions');
      const T1 = 'Minimum & Maximum Temperature of All Position During Sterilization Hold';
      heading(T1, { align: 'center' });
      const per = Math.floor((VB - y - 16) / 12);
      for (let off = 0; off < mm.length; off += per * 2) {
        if (off) { newPage(); heading(T1, { align: 'center' }); }
        const y0 = y; const cols = [{ h: 'Time', w: 90 }, { h: 'Min. Temp.', w: 90 }, { h: 'Max. Temp.', w: 90 }, { h: 'Max. - Min. Temp.', w: VW / 2 - 270 }];
        grid(cols, mm.slice(off, off + per)); const y1 = y; y = y0;
        if (mm.length > off + per) grid(cols, mm.slice(off + per, off + per * 2), { x0: VL + VW / 2 });
        y = Math.max(y, y1);
      }
      // F0 table
      newPage('F0 calculation of all Positions');
      const T2 = 'F0 Calculations of All Position During Sterilization Hold';
      heading(T2, { align: 'center' });
      const dt = Number(data.interval) || 1, zRef = Number(data.tRef || 121), z = Number(data.z || 10);
      const cw = (VW - 90) / Math.max(chs.length, 1);
      const f0rows = hold.map((r) => [r[0], ...chs.map((_, i) => { const t = Number(r[i + 1]); return isNaN(t) ? '' : (dt * 10 ** ((t - zRef) / z)).toFixed(2); })]);
      f0rows.push(['F0 Value', ...(cr.f0 || []).map((x) => x.f0.toFixed(2))]);
      const cols = [{ h: 'Time', w: 90, bold: true }, ...chs.map((ch) => ({ h: ch, w: cw }))];
      grid(cols, f0rows, { rowH: 11, size: 6.8, title: T2 });
      ensure(46);
      y += 4; doc.font('B').fontSize(8).fillColor('#1c7ed6').text(`F0 = Σ Δt × 10^[(T − ${zRef})/Z]`, VL, y); y += 11;
      doc.font('R').fontSize(7).text('Δt = The time interval between two successive temperature measurement.', VL, y); y += 9;
      doc.text('T = The observed temperature at that particular time', VL, y); y += 9;
      doc.text(`Z = ${z}°C.`, VL, y); doc.fillColor(DARK); y += 12;
      // F0 graph + summary
      newPage('Graphical representation of F0 calculation & Summary Report');
      barChart('F0 Value', (cr.f0 || []).map((x) => x.ch), (cr.f0 || []).map((x) => x.f0));
      y += 4;
      doc.rect(VL, y, VW, 14).fillAndStroke(GREY, DARK); doc.fillColor(DARK).font('B').fontSize(9).text(`SUMMARY REPORT: ${cy.type}`, VL, y + 3.5, { width: VW, align: 'center' }); y += 18;
      doc.font('B').fontSize(8).text('Average Hot and Cold Spot During The Sterilization Period:', VL, y, { width: VW, align: 'center' }); y += 12;
      doc.font('R').fontSize(8).text(`Maximum Temperature: ${cr.hot?.avg ?? '—'}°C at Positions ${cr.hot?.ch ?? '—'}`, VL, y); doc.text(`Minimum Temperature: ${cr.cold?.avg ?? '—'}°C at Positions ${cr.cold?.ch ?? '—'}`, VL + VW / 2, y); y += 13;
      doc.font('B').text('Average, Minimum, Maximum & Difference During Sterilization Period:', VL, y, { width: VW, align: 'center' }); y += 12;
      const st = cr.stats || [];
      const scw = (VW - 100) / Math.max(st.length, 1);
      grid([{ h: 'Positions', w: 100, bold: true }, ...st.map((s) => ({ h: s.ch, w: scw }))], [['Average', ...st.map((s) => s.avg)], ['Minimum', ...st.map((s) => s.min)], ['Maximum', ...st.map((s) => s.max)], ['Difference', ...st.map((s) => s.diff)]], { headH: 13, rowH: 12 });
      y += 4; doc.font('B').fontSize(8).text('F0 Values at all Positions During Sterilization Period:', VL, y, { width: VW, align: 'center' }); y += 12;
      grid([{ h: 'Positions', w: 100, bold: true }, ...(cr.f0 || []).map((s) => ({ h: s.ch, w: scw }))], [['F0 Value', ...(cr.f0 || []).map((s) => s.f0)], ...(cr.f0Min != null ? [[`Acceptance (NLT ${cr.f0Min})`, ...(cr.f0 || []).map((s) => (s.f0 >= cr.f0Min ? 'Complies' : 'Does not comply'))]] : [])], { headH: 13, rowH: 12 });
      if (cr.f0Min != null) { y += 4; doc.font('R').fontSize(7.5).text(`F0 acceptance: F0 value at every position shall be NLT the sterilization hold time (${cr.f0Min} minutes). Minimum F0 observed: ${cr.minF0} at ${(cr.f0 || []).find((x) => x.f0 === cr.minF0)?.ch || '—'}.`, VL, y, { width: VW, align: 'center' }); y += 12; }
    } else {
      newPage(isRoom ? 'Summary Report' : 'Summary Report & Conclusion');
      doc.font('B').fontSize(10).text('SUMMARY REPORT', VL, y, { width: VW, align: 'center' }); y += 14;
      doc.fontSize(8.5).text(isRoom ? 'MINIMUM, MAXIMUM & AVERAGE TEMPERATURE & RELATIVE HUMIDITY TABLE' : 'MINIMUM, MAXIMUM & AVERAGE TEMPERATURE TABLE', VL, y, { width: VW, align: 'center' }); y += 14;
      const st = cr.stats || [], rh = cr.rhStats || [];
      if (rh.length) {
        const w = (VW - 140) / 6;
        doc.rect(VL + 140, y, w * 3, 13).fillAndStroke(GREY, DARK); doc.rect(VL + 140 + w * 3, y, w * 3, 13).fillAndStroke(GREY, DARK);
        doc.fillColor(DARK).font('B').fontSize(7.5).text('Temperature (ºC)', VL + 140, y + 3, { width: w * 3, align: 'center' }).text('Relative Humidity (%RH)', VL + 140 + w * 3, y + 3, { width: w * 3, align: 'center' }); y += 13;
        grid([{ h: 'Data Logger Locations', w: 140, bold: true }, { h: 'Min. Temp (ºC)', w }, { h: 'Max. Temp (ºC)', w }, { h: 'Average (ºC)', w }, { h: 'Min. RH (%RH)', w }, { h: 'Max. RH (%RH)', w }, { h: 'Average (%RH)', w }],
          st.map((s, i) => [s.ch, s.min, s.max, s.avg, rh[i]?.min ?? '—', rh[i]?.max ?? '—', rh[i]?.avg ?? '—']), { rowH: 13 });
      } else {
        const w = (VW - 160) / 3;
        grid([{ h: 'Data Logger Positions', w: 160, bold: true }, { h: 'Min. Temp (ºC)', w }, { h: 'Max. Temp (ºC)', w }, { h: 'Average (ºC)', w }], st.map((s) => [s.ch, s.min, s.max, s.avg]), { rowH: 13 });
      }
      y += 8;
      if (isRoom) {
        doc.font('B').fontSize(8).text('Minimum & Maximum Temperature & Relative Humidity Locations', VL, y, { width: VW, align: 'center' }); y += 12;
        const w = (VW - 140) / 4;
        grid([{ h: 'Observation & Locations', w: 140, bold: true }, { h: 'Min. Temp (ºC)', w }, { h: 'Max. Temp (ºC)', w }, { h: 'Min. RH (%RH)', w }, { h: 'Max. RH (%RH)', w }],
          [['Value', cr.minAt?.min ?? '—', cr.maxAt?.max ?? '—', cr.rhMinAt?.min ?? '—', cr.rhMaxAt?.max ?? '—'], ['at Location', cr.minAt?.ch ?? '—', cr.maxAt?.ch ?? '—', cr.rhMinAt?.ch ?? '—', cr.rhMaxAt?.ch ?? '—']], { rowH: 13 });
        y += 10;
        const ok = cr.pass;
        const what = rh.length ? 'Temperature & Relative Humidity' : 'Temperature';
        doc.font('B').fontSize(8.5).text('OBSERVATION: ', VL, y, { continued: true }).font('R').text(`During the ${what} mapping exercise in above Room, ${what} distribution is found ${ok ? 'satisfactory' : `not satisfactory (excursion at ${(cr.excursionAt || []).join(', ')})`}.`, { width: VW }); y += 16;
        doc.font('B').text('FINAL CONCLUSION: ', VL, y, { continued: true }).font('R').text(ok ? `Based on the above study, ${what} distribution is within the acceptance criteria. So, it qualifies the ${what} Distribution test.` : `Based on the above study, ${what} distribution is not within the acceptance criteria.`, { width: VW }); y += 16;
        doc.text(`The Minimum Temperature Location is at ${cr.minAt?.ch ?? '—'} while Maximum Temperature Location is at ${cr.maxAt?.ch ?? '—'}.`, VL, y, { width: VW, align: 'center' }); y += 11;
        if (rh.length) { doc.text(`The Minimum Relative Humidity Location is at ${cr.rhMinAt?.ch ?? '—'} while Maximum Relative Humidity Location is at ${cr.rhMaxAt?.ch ?? '—'}.`, VL, y, { width: VW, align: 'center' }); y += 11; }
        doc.text(`So, it is recommended that the Thermometer shall be located on location ${data.monitorAt || cr.maxAt?.ch || '—'} for routine monitoring.`, VL, y, { width: VW, align: 'center' }); y += 14;
      } else {
        doc.font('B').fontSize(8).text('Average, Minimum & Maximum of Temperature Positions', VL, y, { width: VW, align: 'center' }); y += 12;
        const w = (VW - 160) / 2;
        grid([{ h: 'Observation & Positions', w: 160, bold: true }, { h: 'Average Min. Temp (ºC)', w }, { h: 'Average Max. Temp (ºC)', w }], [['Value', cr.avgMin ?? '—', cr.avgMax ?? '—'], ['at Positions', cr.minAt?.ch ?? '—', cr.maxAt?.ch ?? '—']], { rowH: 13 });
        y += 10;
        doc.rect(VL + 100, y, VW - 200, 14).fillAndStroke(GREY, DARK); doc.fillColor(DARK).font('B').fontSize(9).text('Conclusion', VL + 100, y + 3.5, { width: VW - 200, align: 'center' }); y += 18;
        doc.font('R').fontSize(8.5).text(cr.pass ? `Based on the Summary Report, it is Concluded the ${a.name} (Equipment ID : ${a.tag}), is operating within the acceptance Criteria.` : `Based on the Summary Report, the ${a.name} (Equipment ID : ${a.tag}) is NOT operating within the acceptance criteria — excursion at ${(cr.excursionAt || []).join(', ')}.`, VL + 100, y, { width: VW - 200, align: 'center' }); y += 24;
      }
    }
  }
  if (isRoom && tempCycles.length) { const cr = tempCycles[0].res || {}; const mark = {}; if (cr.minAt) mark[cr.minAt.ch] = 'min'; if (cr.maxAt) mark[cr.maxAt.ch] = 'max'; diagram('Diagram Indicating Minimum & Maximum Temperature Locations', mark, data.layoutMinMax || data.layout); }
  // ---------- conclusion & annexure ----------
  newPage(isAC ? 'Conclusion & Annexure' : 'Annexure');
  if (isAC) {
    heading('CONCLUSION', { align: 'center' });
    const ok = (res.cycles || []).every((c) => c.pass);
    doc.font('R').fontSize(8.5).text(ok ? `Based on the above observation and summary report for the above ${tempCycles.length === 3 ? 'three ' : ''}Cycles of the ${a.name} (Equipment ID: ${a.tag}), it is concluded that the above equipment is operating within the acceptance criteria.`
      : `Based on the above observation and summary report, the ${a.name} (Equipment ID: ${a.tag}) is NOT operating within the acceptance criteria — refer summary report.`, VL + 80, y, { width: VW - 160, align: 'center' });
    y += 34;
  }
  heading('ANNEXURE', { align: 'center' });
  grid([{ h: `SENSORS ${isRoom ? 'LOCATIONS' : 'POSITIONS'}`, w: 200 }, { h: isAC ? 'SENSORS SR. NO.' : 'CERTIFICATE NO.', w: 220 }, { h: 'CORRESPONDS IN RAW DATA TO', w: 220 }],
    loggers.map((l) => [l.pos || l.ch, isAC ? (l.serial || l.id || '') : (l.certNo || findInst(l)?.calCertNo || ''), l.ch || l.pos]), { x0: VL + (VW - 640) / 2, rowH: 13 });
  // signatures
  const sy = Math.max(y + 14, VB - 66);
  const sw = [110, (VW - 110) / 4];
  const sx = (i) => VL + sw[0] + sw[1] * i;
  [['', 'Done By', 'Checked By', 'Reviewed By', 'Approved By'], ['Signature', '', '', '', ''], ['Name', testedBy || '', '', approvedBy || '', ''], ['Organization', '', '', '', '']].forEach((row, ri) => {
    const ry = sy + [0, 14, 36, 50][ri], h = ri === 1 ? 22 : 14;
    row.forEach((t, ci) => { const x = ci ? sx(ci - 1) : VL, w = ci ? sw[1] : sw[0]; if (ri === 3 && ci > 0) return; doc.rect(x, ry, w, h).lineWidth(0.6).stroke(); doc.font(ri === 0 || ci === 0 ? 'B' : 'R').fontSize(7.5).text(t, x + 3, ry + 3.5, { width: w - 6, align: ci ? 'center' : 'left' }); });
    if (ri === 3) { doc.rect(sx(0), ry, sw[1] * 2, h).stroke(); doc.font('B').text(`For ${co}`, sx(0), ry + 3.5, { width: sw[1] * 2, align: 'center' }); doc.rect(sx(2), ry, sw[1] * 2, h).stroke(); doc.text(`For ${clientName}`, sx(2), ry + 3.5, { width: sw[1] * 2, align: 'center' }); }
  });

  // ---------- index + page numbers ----------
  const range = doc.bufferedPageRange();
  const total = range.count + (data.rawAttached === false ? 0 : 0);
  doc.switchToPage(indexPage);
  y = TOP - 14;
  heading('INDEX', { align: 'center', size: 11 });
  const seen = []; sections.forEach((s) => { if (!seen.some((x) => x.title === s.title)) seen.push(s); });
  seen.push({ title: 'Attachment – Raw data', page: '---' });
  grid([{ h: 'Sr. No.', w: 60 }, { h: 'Contents', w: VW - 150, align: 'left' }, { h: 'Page No.', w: 90 }], seen.map((s, i) => [`${i + 1}.`, s.title, s.page]), { rowH: 13 });
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(i);
    if (i === 0) doc.font('B').fontSize(9).fillColor(DARK).text(`Page No. 1 of ${total}`, 0, PH - 70, { width: PW, align: 'center' });
    else doc.font('B').fontSize(7.5).fillColor(DARK).text(`Page No.   :   ${i + 1} of ${total}`, VR - 150, 30, { width: 150, align: 'right' });
  }
  doc.end();
}

module.exports = { reportPdf };
