// Sample data so every dashboard shows something on day one.
// All company/people names below are SAMPLE data from the design document — delete from Settings › Users / each module before go-live.
const bcrypt = require('bcryptjs');
const M = require('./models');
const A = require('./services/automation');
const { nextNumber, addMonths } = require('./services/core');

const day = (n) => new Date(Date.now() + n * 86400e3);

async function seed() {
  const pw = await bcrypt.hash(process.env.DEMO_PASSWORD || 'Ennovius@123', 10);
  const adminPw = await bcrypt.hash(process.env.ADMIN_PASSWORD || process.env.DEMO_PASSWORD || 'Ennovius@123', 10);

  // ---- kits & reference instruments ----
  const kits = {};
  for (const k of ['KIT-01', 'KIT-02', 'KIT-03', 'KIT-04', 'KIT-05']) kits[k] = await M.Kit.create({ code: k, name: { 'KIT-01': 'HVAC kit A', 'KIT-02': 'PAO kit', 'KIT-03': 'Calibration kit', 'KIT-04': 'Comp. air kit', 'KIT-05': 'Mapping loggers' }[k] });
  const ri = [
    ['PC-02', 'Particle counter', 'Lighthouse 3016', '1407', '0.3–10 µm', 'NVPC, recovery', 'CC-2345', day(-350), day(15), 'KIT-01'],
    ['AN-03', 'Thermo-anemometer', 'Testo 425', '8821', '0–20 m/s', 'Air velocity', 'CC-2212', day(-352), day(13), 'KIT-01'],
    ['PH-01', 'Aerosol photometer', 'ATI 2i', '1109', '0.0001–100%', 'PAO leak test', 'CC-1980', day(-385), day(-20), 'KIT-02'],
    ['PH-03', 'Aerosol photometer', 'ATI 2i', '2290', '0.0001–100%', 'PAO leak test', 'CC-3101', day(-110), day(255), 'KIT-01'],
    ['DW-01', 'Dead weight tester', 'Nagman', '556', '0–700 bar', 'Pressure gauge cal.', 'CC-3011', day(-250), day(115), 'KIT-03'],
    ['TB-01', 'Temp. calibrator (dry block)', 'Fluke 9142', '77', '-25–150 °C', 'Temp sensor cal.', 'CC-3044', day(-248), day(117), 'KIT-03'],
    ['DL-05', 'Data logger', 'Testo 174H', '5005', '-20–70 °C, RH', 'Temp & RH mapping', 'CC-2901', day(-170), day(195), 'KIT-05'],
    ['DL-06', 'Data logger', 'Testo 174H', '5006', '-20–70 °C, RH', 'Temp & RH mapping', 'CC-2902', day(-170), day(195), 'KIT-05'],
    ['DL-07', 'Data logger', 'Testo 174H', '5007', '-20–70 °C, RH', 'Temp & RH mapping', 'CC-2903', day(-170), day(195), 'KIT-05'],
    ['DP-04', 'Dew point meter', 'Vaisala DM70', '9040', '-60–60 °C td', 'Comp. air', 'CC-2770', day(-230), day(135), 'KIT-04'],
    ['MN-02', 'Digital manometer', 'Testo 510', '3312', '0–100 hPa', 'Differential pressure', 'CC-3120', day(-90), day(275), 'KIT-01'],
  ];
  for (const [code, name, make, serial, range, usedFor, cert, calDate, dueDate, kit] of ri) {
    const [mk1, ...mdl] = make.split(' '); const d = { code, name, make: mk1, model: mdl.join(' ') || undefined, serial, range, usedFor, calLab: 'NABL lab', calCertNo: cert, calDate, dueDate, kit: kits[kit]._id, calRequired: true };
    d.status = A.refStatus(d); await M.RefInstrument.create(d);
  }
  await M.RefInstrument.create({ code: 'AG-01', name: 'Aerosol generator', make: 'ATI TDA-4B', usedFor: 'PAO leak test', calRequired: false, status: 'No Cal Req', kit: kits['KIT-01']._id });

  // ---- users ----
  const U = {};
  const mk = async (key, d) => { U[key] = await M.User.create({ password: key === 'admin' ? adminPw : pw, ...d }); };
  await mk('admin', { name: 'Balesh Nidhankar', email: 'balesh.nkr@gmail.com', mobile: '9970406080', role: 'admin' });
  await mk('priya', { name: 'Priya Kulkarni', email: 'priya@ennovius.in', mobile: '9800000015', role: 'sales' });
  await mk('rohit', { name: 'Rohit M.', email: 'rohit@ennovius.in', mobile: '9800000016', role: 'sales' });
  await mk('mahesh', { name: 'Mahesh Patil', email: 'mahesh@ennovius.in', mobile: '9800000017', role: 'ops' });
  await mk('rakesh', { name: 'Rakesh S.', email: 'rakesh@ennovius.in', mobile: '9800000011', role: 'engineer', skills: ['HVAC', 'Compressed Air'], kit: kits['KIT-01']._id });
  await mk('amit', { name: 'Amit P.', email: 'amit@ennovius.in', mobile: '9800000012', role: 'engineer', skills: ['Calibration'], kit: kits['KIT-03']._id });
  await mk('sunil', { name: 'Sunil K.', email: 'sunil@ennovius.in', mobile: '9800000013', role: 'engineer', skills: ['HVAC', 'Equipment'], kit: kits['KIT-02']._id });
  await mk('vikas', { name: 'Vikas M.', email: 'vikas@ennovius.in', mobile: '9800000018', role: 'engineer', skills: ['Mapping'], kit: kits['KIT-05']._id });
  await mk('deepak', { name: 'Deepak J.', email: 'deepak@ennovius.in', mobile: '9800000019', role: 'engineer', skills: ['Calibration', 'CSV'], kit: kits['KIT-04']._id });
  await mk('neha', { name: 'Neha Joshi', email: 'neha@ennovius.in', mobile: '9800000014', role: 'qa', skills: ['All'] });
  await mk('sunita', { name: 'Sunita Rane', email: 'sunita@ennovius.in', mobile: '9800000020', role: 'accounts' });
  const req = { user: U.admin, ip: 'seed', headers: {} };

  // ---- clients ----
  const C = {};
  C.medisun = await M.Client.create({ name: 'Medisun Pharma Ltd', gstin: '24AAACM1234A1Z5', pan: 'AAACM1234A', category: 'Pharma – OSD', state: 'Gujarat', creditDays: 30, tdsPercent: 2, salesOwner: U.priya._id, since: new Date('2022-04-01'),
    sites: [{ name: 'Unit-1 Vapi', address: 'Plot 45, GIDC Vapi', state: 'Gujarat', areas: [{ name: 'Granulation', block: 'Block A', isoClass: 'ISO 8', area: 36, height: 3 }, { name: 'Compression-1', block: 'Block A', isoClass: 'ISO 8', area: 32, height: 3 }, { name: 'Dispensing', block: 'Block A', isoClass: 'ISO 7', area: 18, height: 3 }] },
      { name: 'Unit-2 Daman', address: 'Kachigam, Daman', state: 'Dadra and Nagar Haveli and Daman and Diu' }, { name: 'R&D Mumbai', address: 'Andheri (E)', state: 'Maharashtra' }],
    contacts: [{ name: 'Mr. R. Shah', role: 'QA Head', mobile: '9800001021', email: 'qa@medisun.example', gets: ['Certs', 'Due alerts'] }, { name: 'Mr. N. Desai', role: 'Engineering', mobile: '9700000108', gets: ['Schedule'] }, { name: 'Ms. K. Mehta', role: 'Purchase', mobile: '9900000040', gets: ['Quotes', 'Invoices'] }] });
  C.unicure = await M.Client.create({ name: 'Unicure Remedies', gstin: '27AAACU5678B1Z2', category: 'Pharma', state: 'Maharashtra', salesOwner: U.priya._id, since: new Date('2023-01-10'), sites: [{ name: 'Vasai', address: 'Vasai (E)', state: 'Maharashtra' }], contacts: [{ name: 'Mr. D. Mehta', role: 'QA', mobile: '9800002031', email: 'qa@unicure.example', gets: ['Certs', 'Due alerts', 'Quotes', 'Invoices'] }] });
  C.sai = await M.Client.create({ name: 'Sai Lifecare Hospital', gstin: '27AABCS9012C1Z9', category: 'Hospital', state: 'Maharashtra', salesOwner: U.rohit._id, since: new Date('2024-06-01'), sites: [{ name: 'Thane (W)', address: 'Thane (W)', state: 'Maharashtra' }], contacts: [{ name: 'Dr. A. Rao', role: 'Admin Head', mobile: '9800003041', email: 'admin@sailifecare.example', gets: ['Quotes', 'Certs', 'Due alerts', 'Invoices', 'Schedule'] }] });
  C.krishna = await M.Client.create({ name: 'Krishna Biotech', gstin: '27AACCK3456D1Z1', category: 'Biotech', state: 'Maharashtra', salesOwner: U.priya._id, since: new Date('2023-08-01'), sites: [{ name: 'Tarapur', address: 'MIDC Tarapur', state: 'Maharashtra' }], contacts: [{ name: 'Ms. S. Patil', role: 'QA', mobile: '9800004051', email: 'qa@krishnabio.example', gets: ['Certs', 'Due alerts', 'Quotes', 'Invoices'] }] });
  C.zenith = await M.Client.create({ name: 'Zenith Formulation', gstin: '25AADCZ7890E1Z4', category: 'Pharma', state: 'Dadra and Nagar Haveli and Daman and Diu', salesOwner: U.rohit._id, since: new Date('2024-01-15'), sites: [{ name: 'Daman', address: 'Daman', state: 'Dadra and Nagar Haveli and Daman and Diu' }], contacts: [{ name: 'Ms. R. Desai', role: 'QA', mobile: '9800005061', gets: ['Certs', 'Due alerts', 'Quotes', 'Invoices'] }] });
  C.aarav = await M.Client.create({ name: 'Aarav Labs', gstin: '27AAFCA2345F1Z7', category: 'Lab', state: 'Maharashtra', salesOwner: U.priya._id, since: new Date('2025-02-01'), sites: [{ name: 'Boisar', address: 'Boisar MIDC', state: 'Maharashtra' }], contacts: [{ name: 'Mr. P. Jain', role: 'QA', mobile: '9800006045', email: 'qa@aaravlabs.example', gets: ['Certs', 'Due alerts', 'Quotes', 'Invoices'] }] });

  await mk('client', { name: 'Mr. R. Shah', email: 'shah@medisun.example', mobile: '9800001021', role: 'client', client: C.medisun._id });

  // ---- historical: Medisun HVAC + Krishna calibration, done via the real flow ----
  const tpl = { hvac: ['HV-VEL', 'HV-PAO', 'HV-NVPC', 'HV-DP'] };
  async function flow({ client, site, items, eng, kit, daysAgo, readingsFor, approve = true, poNo, prepare }) {
    const q = new M.Quotation({ number: await nextNumber('quotation', { date: day(-daysAgo - 10) }), date: day(-daysAgo - 10), client: client._id, site, items, terms: [], createdBy: client.salesOwner, kindAttn: client.contacts[0].name, validTill: day(-daysAgo + 20), status: 'Sent', sentAt: day(-daysAgo - 9) });
    await A.computeQuote(q); await q.save();
    q.clientPO = { number: poNo || `PO/${Math.floor(Math.random() * 900 + 100)}`, date: day(-daysAgo - 5) };
    const wo = await A.quotationToWorkOrder(q, req);
    const lines = wo.assetLines;
    if (prepare) await prepare(lines.map((l) => l.asset));
    const job = await M.Job.create({ number: await nextNumber('job', { date: day(-daysAgo) }), workOrder: wo._id, client: client._id, site, service: [...new Set(items.map((i) => i.service))].join(', '), engineers: [eng._id], kit: kit._id, dateFrom: day(-daysAgo), dateTo: day(-daysAgo), assets: lines.map((l) => l.asset), status: 'Started', checkIn: { at: day(-daysAgo), lat: 20.37, lng: 72.9 } });
    for (const l of lines) {
      const asset = await M.Asset.findById(l.asset).lean();
      for (const rd of readingsFor(asset, wo.scope[l.line])) {
        const ev = await A.evaluateReading(rd, asset);
        job.readings.push({ asset: asset._id, template: rd.template, test: ev.test, instruments: rd.instruments, data: ev.data, result: ev.result, pass: ev.pass, remark: rd.remark, at: day(-daysAgo) });
      }
    }
    job.clientSign = { name: client.contacts[0].name, at: day(-daysAgo) }; job.engineerSign = { name: eng.name, at: day(-daysAgo) }; job.checkOut = { at: day(-daysAgo) };
    job.status = 'Submitted'; await job.save();
    if (approve) {
      const r = await A.approveJob(job, { user: U.neha, ip: 'seed', headers: {} }, { remark: 'OK' });
      // backdate QA approval / issue to the day after the visit (historical sample data)
      await M.Job.updateOne({ _id: job._id }, { 'qa.at': day(-daysAgo + 1) });
      await M.Certificate.updateMany({ job: job._id }, { issueDate: day(-daysAgo + 1) });
      return { q, wo, job, ...r };
    }
    return { q, wo, job };
  }
  const hvacReadings = (asset, line) => {
    const iso = asset.isoClass || 'ISO 8';
    return (line.templates || []).map((t) => ({
      'HV-VEL': { template: t, instruments: ['AN-03'], data: { isoClass: iso, roomVolume: (asset.roomArea || 30) * 3, filters: [{ id: 'A01/HF/01', areaFt2: 6, readings: [92, 95, 90, 94, 93] }, { id: 'A01/HF/02', areaFt2: 6, readings: [88, 90, 91, 89, 92] }, { id: 'A01/HF/03', areaFt2: 6, readings: [96, 94, 95, 97, 93] }] } },
      'HV-PAO': { template: t, instruments: ['PH-03', 'AG-01'], data: { upstream: 22.4, filters: [{ id: 'F1', leak: 0.002 }, { id: 'F2', leak: 0.004 }, { id: 'F3', leak: 0.003 }] } },
      'HV-NVPC': { template: t, instruments: ['PC-02'], data: { isoClass: iso, area: asset.roomArea || 30, locations: Array.from({ length: 9 }, (_, i) => ({ id: `L${i + 1}`, p05: 18000 + i * 900, p50: 150 + i * 12 })) } },
      'HV-DP': { template: t, instruments: ['MN-02'], data: { pairs: [{ from: asset.name, to: 'Corridor', pa: 15 }] } },
      'HV-REC': { template: t, instruments: ['PC-02'], data: { minutes: 9 } },
      'HV-LUX': { template: t, instruments: [], data: { lux: [420, 450, 400], sound: [62, 64] } },
    }[t])).filter(Boolean);
  };
  const calReadings = (asset, line) => (line.templates || []).map((t) => ({ template: t, instruments: t === 'CAL-TE-01' ? ['TB-01'] : ['DW-01'], data: t === 'CAL-TE-01' ? { fullScale: 100, toleranceAbs: 0.5, points: [{ std: 0, up: 0.1 }, { std: 50, up: 50.2 }, { std: 100, up: 100.3 }] } : { fullScale: 10, accuracyPct: 1.6, points: [{ std: 0, up: 0, down: 0 }, { std: 2.5, up: 2.6, down: 2.5 }, { std: 5, up: 5, down: 5.1 }, { std: 7.5, up: 7.6, down: 7.6 }, { std: 10, up: 10.1, down: 10.1 }] } }));

  // Medisun HVAC done ~178 days ago → due in ~2 days (6 M validity) → renewal engine fires
  const med = await flow({ client: C.medisun, site: 'Unit-1 Vapi', eng: U.rakesh, kit: kits['KIT-01'], daysAgo: 178, poNo: 'MP/PO/2605/112',
    items: [{ service: 'HVAC Validation', description: 'ISO 8 rooms – Velocity, ACPH, PAO, NVPC, DP', qty: 2, unit: 'Room', rate: 7500, templates: tpl.hvac }, { service: 'HVAC Validation', description: 'OT / clean room – Velocity, ACPH, PAO, NVPC, Recovery, DP, Lux, Sound', qty: 1, unit: 'Room', rate: 12000, templates: ['HV-VEL', 'HV-PAO', 'HV-NVPC', 'HV-DP'] }],
    readingsFor: hvacReadings, prepare: async (ids) => {
      const names = [['RM-A-01', 'Granulation', 'ISO 8', 36], ['RM-A-02', 'Compression-1', 'ISO 8', 32], ['RM-A-03', 'Dispensing', 'ISO 7', 18]];
      for (let i = 0; i < ids.length && i < names.length; i++) await M.Asset.updateOne({ _id: ids[i] }, { tag: names[i][0], name: `${names[i][1]} room`, area: `Block A · ${names[i][1]}`, ahu: i < 2 ? 'GF-AHU-01' : 'GF-AHU-02', department: 'OSD Manufacturing', occupancy: 'At Rest', isoClass: names[i][2], roomArea: names[i][3], roomHeight: 3 });
    } });
  const medAssets = await M.Asset.find({ workOrder: med.wo._id });
  await M.Certificate.updateMany({ workOrder: med.wo._id }, { site: 'Unit-1 Vapi' });
  for (const a of medAssets) await M.Certificate.updateMany({ asset: a._id }, { assetTag: a.tag, assetName: a.name, area: a.area, isoClass: a.isoClass });
  // invoice issued 170 days ago, partly unpaid → overdue
  const medInv = await M.Invoice.findOne({ workOrder: med.wo._id });
  Object.assign(medInv, { number: await nextNumber('invoice', { date: day(-170) }), date: day(-170), dueDate: day(-140), status: 'Issued', locked: true });
  await A.recalcInvoice(medInv); await medInv.save();
  await M.Payment.create({ invoice: medInv._id, client: C.medisun._id, date: day(-120), mode: 'NEFT', ref: 'UTR 3381', amount: Math.round(medInv.total * 0.4), tds: 0 });
  medInv.received = Math.round(medInv.total * 0.4); await A.recalcInvoice(medInv); await medInv.save();

  // Medisun instruments (12 M) for asset register
  for (const [tag, name, area, make, range, last] of [['PG-114', 'Pressure gauge', 'Granulation', 'Wika', '0–10 kg/cm²', -320], ['MG-022', 'Magnehelic gauge', 'Compression-1', 'Dwyer', '0–60 Pa', -320], ['TH-008', 'Temp/RH indicator', 'QC lab', 'Testo', '0–50 °C', -375], ['WB-003', 'Weighing balance', 'Dispensing', 'Mettler', '220 g', -260]])
    await M.Asset.create({ tag, name, type: 'Instrument', client: C.medisun._id, site: tag === 'TH-008' ? 'R&D Mumbai' : 'Unit-1 Vapi', area, make, range, service: 'Instrument Calibration', templates: [tag === 'TH-008' ? 'CAL-TE-01' : tag === 'WB-003' ? 'CAL-WB-01' : 'CAL-PG-01'], frequencyMonths: 12, lastDone: day(last), nextDue: addMonths(day(last), 12) });
  await M.Asset.create({ tag: 'CA-P04', name: 'Comp. air user point', type: 'Utility', client: C.medisun._id, site: 'Unit-1 Vapi', area: 'Granulation', service: 'Compressed Air / N₂', templates: ['CA-V-01'], frequencyMonths: 12, lastDone: day(-334), nextDue: day(31) });

  // Krishna calibration — done 12 days ago, invoice ready to bill (draft)
  await flow({ client: C.krishna, site: 'Tarapur', eng: U.amit, kit: kits['KIT-03'], daysAgo: 12, poNo: 'KB/2611/14',
    items: [{ service: 'Instrument Calibration', description: 'Pressure / Magnehelic gauges', qty: 4, unit: 'Nos', rate: 450, templates: ['CAL-PG-01'] }, { service: 'Instrument Calibration', description: 'Temp/RH indicator + data logger', qty: 2, unit: 'Nos', rate: 650, templates: ['CAL-TE-01'] }],
    readingsFor: calReadings });

  // Zenith — job submitted, waiting QA
  await flow({ client: C.zenith, site: 'Daman', eng: U.rakesh, kit: kits['KIT-01'], daysAgo: 2, approve: false,
    prepare: async (ids) => { for (let i = 0; i < ids.length; i++) await M.Asset.updateOne({ _id: ids[i] }, { tag: `ZF-R-0${i + 1}`, name: ['Granulation', 'Blending'][i] || `Room ${i + 1}`, ahu: 'AHU-03', department: 'Production', isoClass: 'ISO 8', roomArea: 30, roomHeight: 3 }); },
    items: [{ service: 'HVAC Validation', description: 'ISO 8 rooms – Velocity, ACPH, PAO, NVPC, DP', qty: 2, unit: 'Room', rate: 7500, templates: tpl.hvac }], readingsFor: hvacReadings });

  // Unicure — big calibration WO, open (unscheduled)
  const uq = new M.Quotation({ number: await nextNumber('quotation'), client: C.unicure._id, site: 'Vasai', createdBy: U.priya._id, kindAttn: 'Mr. D. Mehta', validTill: day(25), terms: [], status: 'Sent', sentAt: day(-6),
    items: [{ service: 'Instrument Calibration', description: 'Pressure / Magnehelic gauges', qty: 8, unit: 'Nos', rate: 450, templates: ['CAL-PG-01'] }, { service: 'Instrument Calibration', description: 'Temp/RH indicator + data logger', qty: 4, unit: 'Nos', rate: 650, templates: ['CAL-TE-01'] }] });
  await A.computeQuote(uq); await uq.save(); uq.clientPO = { number: 'UR/PO/2611/088', date: day(-5) };
  await A.quotationToWorkOrder(uq, req);

  // Sai Lifecare — quotation sent (awaiting reply) + one with discount awaiting admin approval
  const sq = new M.Quotation({ number: await nextNumber('quotation'), client: C.sai._id, site: 'Thane (W)', createdBy: U.rohit._id, kindAttn: 'Dr. A. Rao – Admin Head', validTill: day(30), travel: 2500, status: 'Sent', sentAt: day(-1),
    items: [{ service: 'HVAC Validation', description: 'OT / clean room – Velocity, ACPH, PAO, NVPC, Recovery, DP, Lux, Sound', qty: 2, unit: 'Room', rate: 12000, templates: ['HV-VEL', 'HV-PAO', 'HV-NVPC', 'HV-REC', 'HV-DP', 'HV-LUX'] }, { service: 'HVAC Validation', description: 'ISO 8 rooms – Velocity, ACPH, PAO, NVPC, DP', qty: 2, unit: 'Room', rate: 7500, templates: tpl.hvac }, { service: 'Equipment Validation', description: 'LAF – velocity, PAO, NVPC, lux, sound', qty: 2, unit: 'Nos', rate: 3500, templates: ['HV-VEL', 'HV-PAO', 'HV-NVPC', 'HV-LUX'] }, { service: 'Equipment Validation', description: 'Bio Safety Cabinet', qty: 1, unit: 'Nos', rate: 4500, templates: ['HV-VEL', 'HV-PAO', 'HV-NVPC'] }, { service: 'Instrument Calibration', description: 'Pressure / Magnehelic gauges', qty: 22, unit: 'Nos', rate: 450, disc: 10, templates: ['CAL-PG-01'] }, { service: 'Instrument Calibration', description: 'Temp/RH indicator + data logger', qty: 10, unit: 'Nos', rate: 650, disc: 10, templates: ['CAL-TE-01'] }, { service: 'Pure Steam Test', description: 'Dryness, NCG, Superheat (BS EN 285)', qty: 1, unit: 'Point', rate: 9000, templates: ['PS-01'] }], terms: (await require('./services/core').getSetting('terms')) });
  await A.computeQuote(sq); await sq.save();
  const aq = new M.Quotation({ number: await nextNumber('quotation'), client: C.aarav._id, site: 'Boisar', createdBy: U.priya._id, kindAttn: 'Mr. P. Jain', validTill: day(30), status: 'Pending approval', items: [{ service: 'Temp & RH Mapping', description: 'Cold room / warehouse mapping – 72 h', qty: 1, unit: 'Area', rate: 35000, disc: 15, templates: ['MP-01'] }] });
  await A.computeQuote(aq); await aq.save();

  // ---- leads ----
  const leads = [
    ['Medisun Pharma Ltd', 'Mr. R. Shah', '9800001021', 'Vapi', ['HVAC Validation'], 'Due alert', U.priya, 0, 'Quoted'],
    ['Krishna Biotech', 'Ms. S. Patil', '9800004052', 'Tarapur', ['Instrument Calibration'], 'Meta ads', U.priya, 0, 'Contacted'],
    ['Sai Lifecare Hospital', 'Dr. A. Rao', '9800003042', 'Thane', ['HVAC Validation'], 'Referral', U.rohit, 0, 'Survey'],
    ['Aarav Labs', 'Mr. P. Jain', '9800006046', 'Boisar', ['Temp & RH Mapping', 'Instrument Calibration'], 'IndiaMART', U.priya, 1, 'New'],
    ['Nova Healthcare', 'Mr. K. Iyer', '9800007071', 'Navi Mumbai', ['Equipment Validation'], 'Website', U.rohit, 1, 'New'],
    ['Pure Aqua Pharma', 'Mr. S. Khan', '9800008081', 'Silvassa', ['Pure Steam Test'], 'Meta ads', U.priya, 3, 'Contacted'],
    ['BioGenix Pvt Ltd', 'Mr. V. Rao', '9800009091', 'Ambernath', ['CSV / PLC Validation'], 'Referral', U.rohit, 5, 'Lost'],
    ['Glenmark Unit-3 (sample)', 'Mr. Kale', '9800009191', 'Aurangabad', ['HVAC Validation'], 'Call', U.rohit, 2, 'New'],
  ];
  for (const [company, contact, mobile, city, services, source, u, fu, stage] of leads)
    await M.Lead.create({ code: await nextNumber('lead'), company, contact, mobile, city, services, source, assignedTo: u._id, nextFollowUp: day(fu), stage, lostReason: stage === 'Lost' ? 'Price' : undefined, timeline: [{ type: 'system', text: `Lead created from ${source}`, by: u.name, at: day(-3) }] });

  // ---- survey ----
  const saiLead = await M.Lead.findOne({ company: 'Sai Lifecare Hospital' });
  await M.Survey.create({ lead: saiLead._id, client: C.sai._id, siteName: 'Thane (W)', date: day(-12), surveyedBy: ['Rohit M.', 'Sunil K.'], status: 'Draft',
    rooms: [{ name: 'OT-1 (Main)', isoClass: 'ISO 7', area: 36, height: 3, volume: 108, hepa: 4, tests: ['Velocity', 'ACPH', 'PAO', 'NVPC', 'Recovery', 'DP', 'Lux', 'Sound'] }, { name: 'OT-2', isoClass: 'ISO 7', area: 32, height: 3, volume: 96, hepa: 4, tests: ['Same as OT-1'] }, { name: 'Pre-op / Scrub', isoClass: 'ISO 8', area: 18, height: 3, volume: 54, hepa: 2, tests: ['Velocity', 'ACPH', 'PAO', 'NVPC', 'DP'] }, { name: 'CSSD clean area', isoClass: 'ISO 8', area: 24, height: 3, volume: 72, hepa: 2, tests: ['Velocity', 'ACPH', 'PAO', 'NVPC'] }],
    equipment: [{ type: 'Laminar Air Flow', qty: 2, tests: ['Velocity', 'PAO', 'NVPC', 'Lux', 'Sound'] }, { type: 'Bio Safety Cabinet', qty: 1, tests: ['Inflow/downflow', 'PAO', 'NVPC'] }, { type: 'Pass box (dynamic)', qty: 2, tests: ['Velocity', 'PAO', 'NVPC'] }],
    instruments: [{ type: 'Pressure gauge', qty: 14 }, { type: 'Magnehelic gauge', qty: 8 }, { type: 'Temp/RH indicator', qty: 6 }, { type: 'Data logger', qty: 4 }] });

  // ---- AMC ----
  await M.AMC.create({ number: 'AMC-026', client: C.medisun._id, services: 'HVAC (all rooms) + Calibration', from: day(-240), to: day(125), visitsPerYear: 3, value: 420000, billing: 'Quarterly', status: 'Active', visits: [{ planned: day(-178), scope: 'HVAC half-yearly', status: 'Done', workOrder: med.wo._id }, { planned: day(10), scope: 'HVAC + Calibration' }, { planned: day(190), scope: 'HVAC half-yearly' }] });
  await M.AMC.create({ number: 'RC-004', type: 'Rate Contract', client: C.zenith._id, services: 'Rate contract (all services)', from: day(-240), to: day(125), value: 0, billing: 'Per job', status: 'Active', visits: [] });

  // ---- expenses ----
  const rjob = await M.Job.findOne({ engineers: U.rakesh._id }).sort({ dateFrom: -1 });
  await M.Expense.create({ kind: 'Claim', engineer: U.rakesh._id, job: rjob._id, category: 'Travel', description: 'Bike 168 km', km: 168, amount: 1008, status: 'Ops Approved', date: day(-2) });
  await M.Expense.create({ kind: 'Claim', engineer: U.rakesh._id, job: rjob._id, category: 'Stay', amount: 2200, status: 'Pending', date: day(-2) });
  await M.Expense.create({ kind: 'Claim', engineer: U.amit._id, category: 'Food', amount: 300, status: 'Pending', date: day(-12) });
  await M.Expense.create({ kind: 'Office', category: 'Consumables', description: 'PAO oil', amount: 21000, status: 'Approved', date: day(-15) });

  // ---- documents ----
  for (const [docNo, title, version] of [['SOP-HV-01', 'Air velocity & ACPH measurement', '03'], ['SOP-HV-02', 'Installed filter leak test (PAO)', '02'], ['SOP-HV-03', 'Non-viable particle count', '03'], ['SOP-CA-01', 'Pressure gauge calibration', '04'], ['SOP-MP-01', 'Temperature & RH mapping', '01'], ['SOP-CSV-01', 'Computer system validation (GAMP 5)', '01']])
    await M.Document.create({ docNo, title, version, category: 'SOP', effective: day(-240), reviewDue: day(490), owner: 'QA' });

  console.log('Seed complete');
}

module.exports = { seed };
