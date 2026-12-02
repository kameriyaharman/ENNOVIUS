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

module.exports = { reportPdf };
