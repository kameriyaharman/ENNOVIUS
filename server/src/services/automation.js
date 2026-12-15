// Business automations from the design doc, page 3 ("Key automations").
const crypto = require('crypto');
const M = require('../models');
const { getSetting, nextNumber, log, notify, notifyRole, gst, addMonths, daysBetween } = require('./core');
const { runCalc } = require('./calc');

// ---------- Quotation totals ----------
async function computeQuote(q) {
  const client = q.client?._id ? q.client : await M.Client.findById(q.client).lean();
  let sub = 0, maxDisc = 0;
  for (const it of q.items || []) {
    sub += Math.round((Number(it.qty) || 0) * (Number(it.rate) || 0) * (1 - (Number(it.disc) || 0) / 100));
    maxDisc = Math.max(maxDisc, Number(it.disc) || 0);
  }
  const site = client?.sites?.find((s) => s.name === q.site);
  const taxable = sub + (Number(q.travel) || 0);
  // foreign-currency / export quotes: no GST (export of services under LUT) unless the quote says otherwise
  const noGst = q.noGst ?? (q.currency && q.currency !== 'INR');
  const g = noGst ? { cgst: 0, sgst: 0, igst: 0, total: taxable } : await gst(taxable, site?.state || client?.state);
  Object.assign(q, { subTotal: sub, taxable, ...g, maxDisc });
  return q;
}

// ---------- Quote approved → Work Order (+ assets) ----------
async function quotationToWorkOrder(q, req) {
  const templates = await getSetting('templates');
  const tByCode = Object.fromEntries(templates.map((t) => [t.code, t]));
  const qClient = await M.Client.findById(q.client).lean();
  const scope = q.items.map((it) => {
    const tps = it.templates?.length ? it.templates : [];
    const ov = clientValidity(qClient, it.service);
    const v = ov || Math.min(...tps.map((c) => tByCode[c]?.validityMonths || 12), 12);
    return { service: it.service, test: it.description, qty: it.qty, unit: it.unit, rate: Math.round(it.rate * (1 - (it.disc || 0) / 100)), templates: tps, standard: tps.map((c) => tByCode[c]?.standard).filter(Boolean).join(', '), validityMonths: isFinite(v) ? v : 12 };
  });
  const wo = await M.WorkOrder.create({
    number: await nextNumber('workOrder'), client: q.client, site: q.site, quotation: q._id, amc: q.amc,
    clientPO: q.clientPO, value: q.taxable, scope, salesOwner: q.createdBy, paymentTerms: q.terms?.[0],
  });
  await createAssetsForWO(wo, req, { survey: q.survey });
  q.status = 'Converted'; await q.save();
  if (q.lead) await M.Lead.updateOne({ _id: q.lead }, { stage: 'Won', client: q.client, $push: { timeline: { type: 'system', text: `Quotation ${q.number} approved → ${wo.number}`, by: req?.user?.name } } });
  await log(req, 'Work order auto-created', 'WorkOrder', wo._id, { new: { number: wo.number, from: q.number } });
  await notifyRole('ops', 'New work order', `${wo.number} created from ${q.number}. Please schedule.`, { workOrder: wo._id });
  return wo;
}

// Link assets to WO scope lines: reuse client's existing assets of the same service/template first,
// then use survey rows, and finally create numbered placeholders the engineer renames at site.
async function createAssetsForWO(wo, req, { survey } = {}) {
  const sv = survey ? await M.Survey.findById(survey).lean() : null;
  const usedSurveyRooms = new Set();
  const lines = [];
  for (let i = 0; i < wo.scope.length; i++) {
    const s = wo.scope[i];
    const already = wo.assetLines.filter((l) => l.line === i).length;
    let need = Math.max(0, (Number(s.qty) || 0) - already);
    if (!need) continue;
    const existing = await M.Asset.find({ client: wo.client, site: wo.site, templates: { $in: s.templates }, _id: { $nin: wo.assetLines.map((l) => l.asset) } }).limit(need).lean();
    existing.forEach((a) => lines.push({ asset: a._id, line: i }));
    need -= existing.length;
    const isRoom = /room|area/i.test(`${s.unit} ${s.test}`) || /\bOT\b/.test(s.test || '');
    for (let k = 0; k < need; k++) {
      let base = { name: `${s.test.split('–')[0].trim()} #${k + 1}`, type: isRoom ? 'Room' : /point/i.test(s.unit) ? 'Utility' : /Equipment/.test(s.service) ? 'Equipment' : 'Instrument' };
      if (isRoom && sv) {
        const room = sv.rooms.find((r) => !usedSurveyRooms.has(r.name));
        if (room) { usedSurveyRooms.add(room.name); base = { name: room.name, type: 'Room', isoClass: room.isoClass, roomArea: room.area, roomHeight: room.height, hepaCount: room.hepa, area: room.name }; }
      }
      const a = await M.Asset.create({
        ...base, tag: `${wo.number}-${i + 1}.${k + 1}`, client: wo.client, site: wo.site, service: s.service,
        templates: s.templates, frequencyMonths: s.validityMonths, workOrder: wo._id,
      });
      lines.push({ asset: a._id, line: i });
    }
  }
  if (lines.length) { wo.assetLines.push(...lines); await wo.save(); }
  return wo;
}

// ---------- Reference instrument validity ----------
function refStatus(ri, at = new Date()) {
  if (!ri.calRequired) return 'No Cal Req';
  if (ri.status === 'Sent for Cal') return 'Sent for Cal';
  if (!ri.dueDate) return 'Valid';
  const d = daysBetween(at, ri.dueDate);
  if (d < 0) return ri.unlockedUntil && new Date(ri.unlockedUntil) > at ? 'Valid' : 'Expired';
  if (d <= 30) return 'Due Soon';
  return 'Valid';
}
function usable(ri, at = new Date()) {
  const s = refStatus(ri, at);
  return s !== 'Expired' && s !== 'Sent for Cal';
}

async function kitProblems(kitId, until) {
  const items = await M.RefInstrument.find({ kit: kitId }).lean();
  const blocked = items.filter((i) => !usable(i)).map((i) => `${i.code} ${i.name} is ${refStatus(i)}`);
  const warn = until ? items.filter((i) => i.calRequired && i.dueDate && new Date(i.dueDate) < new Date(until) && usable(i)).map((i) => `${i.code} due ${new Date(i.dueDate).toLocaleDateString('en-GB')} (before visit ends)`) : [];
  return { blocked, warn };
}

// ---------- Readings ----------
async function evaluateReading(reading, asset) {
  const templates = await getSetting('templates');
  const t = templates.find((x) => x.code === reading.template);
  const data = { ...(reading.data || {}) };
  if (asset) {
    if (data.isoClass == null) data.isoClass = asset.isoClass;
    if (data.area == null && asset.roomArea) data.area = asset.roomArea;
    if (data.roomVolume == null && asset.roomArea && asset.roomHeight) data.roomVolume = asset.roomArea * asset.roomHeight;
    if (data.equipment == null) data.equipment = asset.type === 'Equipment';
  }
  const result = runCalc(t?.calc, data, t?.limits);
  return { result: { ...result, calc: t?.calc }, pass: !!result.pass, test: reading.test || t?.name, data };
}

// ---------- QA approve → certificates → invoice draft ----------
// client-specific validity (e.g. HVAC 6 months for one client, 12 for another)
function clientValidity(client, service) {
  const v = (client?.validity || []).find((x) => x.service === service && Number(x.months) > 0);
  return v ? Number(v.months) : null;
}

async function approveJob(job, req, { remark, checklist } = {}) {
  if (job.engineers.some((e) => String(e) === String(req.user._id))) throw new Error('Maker–checker: the engineer who did this job cannot approve it.');
  const templates = await getSetting('templates');
  const wo = await M.WorkOrder.findById(job.workOrder);
  const jobClient = await M.Client.findById(wo?.client || job.client).lean();
  const engineers = await M.User.find({ _id: { $in: job.engineers } }).lean();
  const testedBy = engineers.map((e) => e.name).join(', ');
  const certs = [];
  const issueDate = new Date();
  // instruments used, snapshot for the certificate
  const allCodes = [...new Set(job.readings.flatMap((r) => r.instruments || []))];
  const instr = await M.RefInstrument.find({ code: { $in: allCodes } }).lean();
  const iByCode = Object.fromEntries(instr.map((i) => [i.code, i]));

  // one Ennovius report per AHU / equipment / utility point in this visit (e.g. ESPL0022627/GF-AHU-01)
  const reportNos = {};
  for (const r of job.readings) {
    const t = templates.find((x) => x.code === r.template) || {};
    const asset = await M.Asset.findById(r.asset);
    if (!asset) continue;
    const testDate = r.at || job.checkIn?.at || issueDate;
    const validity = clientValidity(jobClient, t.service || asset.service) || t.validityMonths || asset.frequencyMonths || 12;
    const nextDue = new Date(addMonths(testDate, validity).getTime() - 86400e3);
    const isCal = t.calc === 'calibration' || t.calc === 'mapping'; // IS####FY/ID — calibration & thermal validation formats
    const group = (asset.type === 'Room' && asset.ahu) ? asset.ahu : asset.tag;
    const gk = `${isCal ? 'cal' : 'rep'}|${group}`; // calibration → one CALIBRATION REPORT per instrument (IS####FY/ID)
    if (!reportNos[gk]) reportNos[gk] = await nextNumber(isCal ? 'calReport' : 'report', { date: issueDate, tag: String(group).replace(/\s+/g, '-') });
    const repaired = r.result?.repaired;
    const cert = await M.Certificate.create({
      number: await nextNumber('certificate', { prefix: t.prefix || 'GEN', date: issueDate }),
      reportNo: reportNos[gk], reportGroup: group,
      verifyCode: crypto.randomBytes(8).toString('hex'),
      job: job._id, workOrder: job.workOrder, client: job.client, asset: asset._id,
      assetTag: asset.tag, assetName: asset.name, area: asset.area, site: job.site, isoClass: asset.isoClass,
      test: r.test || t.name, template: r.template, service: t.service || job.service,
      testDate, issueDate, nextDue,
      instruments: (r.instruments || []).map((c) => iByCode[c]).filter(Boolean).map((i) => ({ code: i.code, name: i.name, serial: i.serial, calCertNo: i.calCertNo, validTill: i.dueDate })),
      reading: { calc: r.result?.calc, data: r.data, result: r.result, standard: t.standard },
      pass: r.pass, observation: [r.remark, repaired ? `${repaired} filter(s) failed at first test, repaired and re-tested.` : ''].filter(Boolean).join(' '),
      testedBy, approvedBy: req.user.name, status: 'Issued',
    });
    certs.push(cert);
    // supersede old cert for this asset+template
    await M.Certificate.updateMany({ asset: asset._id, template: r.template, _id: { $ne: cert._id }, status: { $nin: ['Superseded'] } }, { status: 'Superseded' });
    if (!asset.nextDue || nextDue < asset.nextDue || asset.lastDone < testDate || !asset.lastDone) {
      asset.lastDone = testDate; asset.nextDue = nextDue; asset.lastCertificate = cert._id; asset.lastCertNo = cert.number; asset.remindersSent = [];
      await asset.save();
    }
  }
  job.status = 'QA Approved';
  job.qa = { by: req.user._id, at: new Date(), remark, checklist };
  await job.save();

  // update WO progress
  let invoice = null;
  if (wo) {
    const doneAssets = new Set(job.readings.map((r) => String(r.asset)));
    wo.assetLines.forEach((l) => { if (doneAssets.has(String(l.asset))) l.done = true; });
    wo.scope.forEach((s, i) => { s.done = wo.assetLines.filter((l) => l.line === i && l.done).length; });
    const total = wo.scope.reduce((a, s) => a + (s.qty || 0), 0);
    const done = wo.scope.reduce((a, s) => a + (s.done || 0), 0);
    wo.status = done >= total ? 'Completed' : 'Partially Done';
    await wo.save();
    invoice = await draftInvoiceFromWO(wo, certs, req);
  }
  await log(req, `QA approved ${job.number} (${certs.length} certs)`, 'Job', job._id, { reason: remark });
  for (const e of job.engineers) await notify({ forUser: e, subject: 'Job approved', body: `${job.number} approved by QA — ${certs.length} certificates issued.` });
  await notifyRole('accounts', 'Ready to bill', `${certs.length} certificates approved for ${wo?.number || job.number}. Invoice draft ${invoice?.number || ''} updated.`);
  return { certs, invoice };
}

async function draftInvoiceFromWO(wo, certs, req) {
  const client = await M.Client.findById(wo.client).lean();
  let inv = await M.Invoice.findOne({ workOrder: wo._id, status: 'Draft' });
  const lines = new Map();
  wo.assetLines.forEach((l) => {
    if (l.done && !l.billed) {
      const s = wo.scope[l.line];
      const k = l.line;
      const cur = lines.get(k) || { description: `${s.service} – ${s.test}`, qty: 0, rate: s.rate };
      cur.qty += 1; lines.set(k, cur); l.billed = true;
    }
  });
  if (!lines.size && !certs.length) return inv;
  if (!inv) {
    const site = client?.sites?.find((s) => s.name === wo.site);
    inv = new M.Invoice({ number: 'DRAFT', client: wo.client, workOrder: wo._id, poRef: wo.clientPO?.number, placeOfSupply: site?.state || client?.state, items: [], certificates: [] });
  }
  for (const [, l] of lines) {
    const ex = inv.items.find((i) => i.description === l.description && i.rate === l.rate);
    if (ex) { ex.qty += l.qty; ex.amount = ex.qty * ex.rate; } else inv.items.push({ ...l, sac: '998346', amount: l.qty * l.rate });
  }
  inv.certificates.push(...certs.map((c) => c._id));
  await recalcInvoice(inv, client);
  await inv.save();
  await wo.save();
  await M.Certificate.updateMany({ _id: { $in: certs.map((c) => c._id) } }, { invoice: inv._id });
  await log(req, 'Invoice draft auto-updated', 'Invoice', inv._id);
  return inv;
}

async function recalcInvoice(inv, client) {
  client = client || await M.Client.findById(inv.client).lean();
  inv.items.forEach((i) => { i.amount = Math.round((i.qty || 0) * (i.rate || 0)); });
  inv.taxable = inv.items.reduce((s, i) => s + i.amount, 0);
  const g = await gst(inv.taxable, inv.placeOfSupply || client?.state);
  Object.assign(inv, g);
  const credit = (inv.creditNotes || []).reduce((s, c) => s + (c.amount || 0), 0);
  inv.balance = Math.max(0, inv.total - credit - (inv.received || 0) - (inv.tds || 0));
  if (inv.status !== 'Draft' && inv.status !== 'Cancelled') inv.status = inv.balance <= 0 ? 'Paid' : (inv.received || inv.tds) ? 'Part Paid' : inv.dueDate && new Date(inv.dueDate) < new Date() ? 'Overdue' : 'Issued';
  return inv;
}

// ---------- Daily jobs: statuses, due reminders, renewals, overdue invoices, AMC ----------
async function dailyRun() {
  const now = new Date();
  const rules = await getSetting('reminders');
  const out = { refs: 0, reminders: 0, leads: 0, invoices: 0, amc: 0 };

  // reference instruments
  const refs = await M.RefInstrument.find({});
  for (const ri of refs) {
    const s = refStatus(ri, now);
    if (s !== ri.status) { ri.status = s; await ri.save(); out.refs++; if (s === 'Expired') await notifyRole('qa', 'Master instrument expired & locked', `${ri.code} ${ri.name} expired. It is blocked in kits and in the field app.`); }
    const d = ri.dueDate ? daysBetween(now, ri.dueDate) : null;
    if (d !== null && rules.refDays.includes(d)) { await notifyRole('qa', 'Master instrument due', `${ri.code} ${ri.name} calibration due in ${d} days.`); await notifyRole('ops', 'Master instrument due', `${ri.code} due in ${d} days.`); }
  }

  // certificate validity
  await M.Certificate.updateMany({ status: { $in: ['Issued', 'Valid', 'Due Soon'] }, nextDue: { $lt: now } }, { status: 'Expired' });
  await M.Certificate.updateMany({ status: { $in: ['Issued', 'Valid'] }, nextDue: { $gte: now, $lte: addMonths(now, 1) } }, { status: 'Due Soon' });
  await M.Certificate.updateMany({ status: 'Issued', nextDue: { $gt: addMonths(now, 1) } }, { status: 'Valid' });

  // due reminders — grouped by client + site + service
  const horizon = new Date(now.getTime() + (Math.max(...rules.dueDays) + 1) * 86400e3);
  const assets = await M.Asset.find({ nextDue: { $ne: null, $lte: horizon } }).lean();
  const groups = {};
  for (const a of assets) {
    const d = daysBetween(now, a.nextDue);
    const step = [...rules.dueDays].sort((x, y) => x - y).find((x) => d <= x);
    if (step === undefined || (a.remindersSent || []).includes(step)) continue;
    const k = `${a.client}|${a.site}|${a.service}`;
    (groups[k] ||= { client: a.client, site: a.site, service: a.service, step, assets: [] }).assets.push(a);
    groups[k].step = Math.min(groups[k].step, step);
  }
  for (const g of Object.values(groups)) {
    const client = await M.Client.findById(g.client).lean();
    if (!client) continue;
    const earliest = g.assets.reduce((m, a) => (new Date(a.nextDue) < m ? new Date(a.nextDue) : m), new Date(8.64e15));
    const contact = (client.contacts || []).find((c) => (c.gets || []).some((x) => /due|cert/i.test(x))) || client.contacts?.[0];
    const msg = `Dear ${contact?.name || 'Sir/Madam'},\nThe ${g.service} of ${g.assets.length} item(s) at ${client.name} ${g.site || ''} is ${g.step === 0 ? 'now due/overdue' : 'due on ' + earliest.toLocaleDateString('en-GB')}.\nReply YES to schedule. — Team Ennovius`;
    await notify({ channel: 'whatsapp', to: contact?.mobile, body: msg, meta: { client: g.client, step: g.step } });
    if (contact?.email) await notify({ channel: 'email', to: contact.email, subject: `Re-validation / calibration due — ${client.name}`, body: msg });
    if (g.step === Math.max(...rules.dueDays) || g.step >= 30) {
      const exists = await M.Lead.findOne({ 'renewalOf.client': g.client, 'renewalOf.site': g.site, 'renewalOf.service': g.service, stage: { $nin: ['Won', 'Lost'] } });
      if (!exists) {
        const lastValue = await lastValueFor(g.client, g.site, g.service);
        await M.Lead.create({
          code: await nextNumber('lead'), company: client.name, contact: contact?.name, mobile: contact?.mobile, email: contact?.email,
          city: g.site, services: [g.service], source: 'Due alert', assignedTo: client.salesOwner, client: client._id,
          nextFollowUp: now, expectedValue: lastValue, stage: 'New',
          renewalOf: { client: g.client, site: g.site, service: g.service, assets: g.assets.map((a) => a._id), earliestDue: earliest, lastValue },
          timeline: [{ type: 'system', text: `Auto renewal lead — ${g.assets.length} item(s) due ${earliest.toLocaleDateString('en-GB')}`, by: 'system' }],
        });
        out.leads++;
        if (client.salesOwner) await notify({ forUser: client.salesOwner, subject: 'Renewal due', body: `${client.name} · ${g.service}: ${g.assets.length} items due. Make renewal quote.` });
      }
    }
    if (g.step === 15) await notifyRole('admin', 'Renewal 15 days', `${client.name} ${g.service} due in 15 days — check quote is sent.`);
    await M.Asset.updateMany({ _id: { $in: g.assets.map((a) => a._id) } }, { $addToSet: { remindersSent: g.step } });
    out.reminders++;
  }

  // invoice overdue
  const invs = await M.Invoice.find({ status: { $in: ['Issued', 'Part Paid', 'Overdue'] }, dueDate: { $lt: now } });
  for (const inv of invs) {
    const d = daysBetween(inv.dueDate, now);
    if (inv.status === 'Issued') { inv.status = 'Overdue'; }
    const step = [...rules.invoiceOverdueDays].reverse().find((x) => d >= x);
    if (step && !(inv.remindersSent || []).includes(step)) {
      const client = await M.Client.findById(inv.client).lean();
      const c = (client?.contacts || []).find((x) => (x.gets || []).some((g) => /invoice/i.test(g))) || client?.contacts?.[0];
      await notify({ channel: 'whatsapp', to: c?.mobile, body: `Dear ${c?.name || 'Sir/Madam'}, invoice ${inv.number} of ₹${inv.balance.toLocaleString('en-IN')} is overdue by ${d} days. Kindly arrange payment. — Ennovius Accounts` });
      await notifyRole('accounts', 'Invoice overdue', `${inv.number} (${client?.name}) overdue ${d} days.`);
      inv.remindersSent = [...(inv.remindersSent || []), step]; out.invoices++;
    }
    await inv.save();
  }

  // AMC: WO auto-created 30 days before each planned visit
  const amcs = await M.AMC.find({ status: 'Active' });
  for (const amc of amcs) {
    let changed = false;
    for (const v of amc.visits) {
      if (!v.workOrder && v.planned && daysBetween(now, v.planned) <= 30) {
        const wo = await M.WorkOrder.create({ number: await nextNumber('workOrder'), client: amc.client, amc: amc._id, value: Math.round((amc.value || 0) / Math.max(1, amc.visits.length)), scope: [{ service: amc.services, test: v.scope || amc.services, qty: 1, unit: 'Visit', rate: Math.round((amc.value || 0) / Math.max(1, amc.visits.length)), templates: [] }], status: 'Open' });
        v.workOrder = wo._id; v.status = 'Upcoming'; changed = true; out.amc++;
        await notifyRole('ops', 'AMC visit work order', `${wo.number} auto-created for ${amc.number} visit on ${new Date(v.planned).toLocaleDateString('en-GB')}.`);
      }
    }
    if (amc.to && daysBetween(now, amc.to) === 60) await notifyRole('sales', 'AMC renewal', `${amc.number} ends in 60 days.`);
    if (changed) await amc.save();
  }

  // jobs not started 1 hour after planned
  const late = await M.Job.find({ status: 'Assigned', dateFrom: { $lt: new Date(now - 3600e3) }, 'checkIn.at': null }).lean();
  for (const j of late) await notifyRole('ops', 'Job not started', `${j.number} has not checked in yet.`, { job: j._id });

  return out;
}

async function lastValueFor(client, site, service) {
  const wo = await M.WorkOrder.findOne({ client, site, 'scope.service': service }).sort({ createdAt: -1 }).lean();
  if (!wo) return undefined;
  return wo.scope.filter((s) => s.service === service).reduce((a, s) => a + (s.qty || 0) * (s.rate || 0), 0);
}

module.exports = { computeQuote, quotationToWorkOrder, createAssetsForWO, refStatus, usable, kitProblems, evaluateReading, approveJob, draftInvoiceFromWO, recalcInvoice, dailyRun, lastValueFor };
