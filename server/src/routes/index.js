const express = require('express');
const bcrypt = require('bcryptjs');
const { PassThrough } = require('stream');
const { ZipArchive } = require('archiver');
const M = require('../models');
const { authenticate, can, roles, login, requestOtp, verifyOtp, MATRIX } = require('../auth');
const { getSetting, setSetting, nextNumber, log, notify, notifyRole, addMonths, daysBetween, gst } = require('../services/core');
const A = require('../services/automation');
const pdf = require('../services/pdf');
const { reportPdf } = require('../services/report');
const { crud, ah } = require('./crud');
const { dashboard, analytics } = require('./dashboards');

const api = express.Router();
const isClient = (req) => req.user?.role === 'client';
const own = (req, field = 'client', withSite = false) => (isClient(req) ? { [field]: req.user.client, ...(withSite && req.user.sites?.length ? { site: { $in: req.user.sites } } : {}) } : {});
const baseUrl = (req) => process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`;

// ======================= Public =======================
api.post('/auth/login', ah(login));
api.post('/auth/otp', ah(requestOtp));
api.post('/auth/otp/verify', ah(verifyOtp));
api.get('/health', (req, res) => res.json({ ok: true, time: new Date() }));

api.get('/public/verify/:code', ah(async (req, res) => {
  const c = await M.Certificate.findOne({ verifyCode: req.params.code }).populate('client', 'name').lean();
  if (!c) return res.status(404).json({ genuine: false });
  const company = await getSetting('company');
  res.json({ genuine: true, company: company.name, reportNo: c.reportNo, number: c.number, client: c.client?.name, asset: `${c.assetTag} ${c.assetName || ''}`, area: c.area, test: c.test, testDate: c.testDate, issueDate: c.issueDate, nextDue: c.nextDue, status: c.status, version: c.version, pass: c.pass, approvedBy: c.approvedBy });
}));

// Landing page / website enquiry form → lead (also usable by Meta lead-ads webhook relays)
api.post('/public/enquiry', ah(async (req, res) => {
  const { company, name, mobile, email, city, services, message, source } = req.body || {};
  if (!company && !name) return res.status(400).json({ error: 'Please enter your company or name' });
  if (!mobile && !email) return res.status(400).json({ error: 'Please enter mobile or email' });
  const m = String(mobile || '').replace(/\D/g, '').slice(-10);
  const dup = m ? await M.Lead.findOne({ mobile: m, stage: { $nin: ['Won', 'Lost'] } }) : null;
  if (dup) {
    dup.timeline.push({ type: 'system', text: `Repeat enquiry from website: ${message || ''}`, by: 'website' });
    await dup.save();
    return res.json({ ok: true });
  }
  const sales = await M.User.find({ role: 'sales', active: true }).lean();
  const assignee = sales.length ? sales[(await M.Lead.countDocuments()) % sales.length]._id : undefined;
  const lead = await M.Lead.create({
    code: await nextNumber('lead'), company: company || name, contact: name, mobile: m, email, city,
    services: Array.isArray(services) ? services : services ? [services] : [], source: source || 'Website', notes: message,
    assignedTo: assignee, nextFollowUp: new Date(), timeline: [{ type: 'system', text: 'Lead created from website form', by: 'website' }],
  });
  if (assignee) await notify({ forUser: assignee, subject: 'New website lead', body: `${lead.company} — ${lead.services.join(', ')}` });
  res.json({ ok: true });
}));

api.get('/public/company', ah(async (req, res) => res.json({ company: await getSetting('company'), services: await getSetting('services') })));

// ======================= Authenticated =======================
api.use(authenticate);

api.get('/auth/me', ah(async (req, res) => {
  const perms = Object.fromEntries(Object.entries(MATRIX).map(([k, v]) => [k, v[req.user.role] || null]));
  const client = req.user.client ? await M.Client.findById(req.user.client).select('name').lean() : null;
  res.json({ user: req.user, perms, client });
}));
api.post('/auth/logout-all', ah(async (req, res) => { await M.User.updateOne({ _id: req.user._id }, { $inc: { tokenVersion: 1 } }); res.json({ ok: true }); }));
api.post('/auth/password', ah(async (req, res) => {
  const u = await M.User.findById(req.user._id).select('+password');
  if (!(await bcrypt.compare(req.body.old || '', u.password || ''))) return res.status(400).json({ error: 'Current password is wrong' });
  if (String(req.body.new || '').length < 8) return res.status(400).json({ error: 'Use at least 8 characters' });
  u.password = await bcrypt.hash(req.body.new, 10); await u.save();
  await log(req, 'Changed password', 'User', u._id); res.json({ ok: true });
}));

// ---------- meta & settings ----------
api.get('/meta', ah(async (req, res) => {
  const [templates, rateCard, services, terms, reminders, company, numbering] = await Promise.all(['templates', 'rateCard', 'services', 'terms', 'reminders', 'company', 'numbering'].map(getSetting));
  const users = isClient(req) ? [] : await M.User.find({ active: true, role: { $ne: 'client' } }).select('name role skills mobile').lean();
  const kits = isClient(req) ? [] : await M.Kit.find().lean();
  res.json({ templates, rateCard, services, terms, reminders, company, numbering, users, kits });
}));
api.get('/settings', can('settings'), ah(async (req, res) => {
  const keys = ['company', 'services', 'templates', 'rateCard', 'terms', 'reminders', 'numbering'];
  const out = {}; for (const k of keys) out[k] = await getSetting(k);
  out.matrix = MATRIX;
  res.json(out);
}));
api.put('/settings/:key', ah(async (req, res) => {
  const allowed = req.user.role === 'admin' || (req.user.role === 'qa' && req.params.key === 'templates');
  if (!allowed) return res.status(403).json({ error: 'Only Super Admin can change settings' });
  const old = await getSetting(req.params.key);
  await setSetting(req.params.key, req.body.value);
  await log(req, `Settings changed: ${req.params.key}`, 'Setting', req.params.key, { old: JSON.stringify(old).slice(0, 380), new: JSON.stringify(req.body.value).slice(0, 380), reason: req.body.reason });
  res.json({ ok: true });
}));

// ---------- notifications ----------
api.get('/notifications/mine', ah(async (req, res) => res.json(await M.Notification.find({ forUser: req.user._id }).sort({ createdAt: -1 }).limit(50).lean())));
api.post('/notifications/read', ah(async (req, res) => { await M.Notification.updateMany({ forUser: req.user._id }, { read: true }); res.json({ ok: true }); }));
api.get('/notifications/outbox', roles('admin', 'sales', 'accounts', 'ops'), ah(async (req, res) => res.json(await M.Notification.find({ channel: { $in: ['whatsapp', 'email', 'sms'] } }).sort({ createdAt: -1 }).limit(200).lean())));

// ---------- dashboards & analytics ----------
api.get('/dashboard', ah(dashboard));
api.get('/analytics', can('analytics'), ah(analytics));
api.post('/admin/run-daily', roles('admin'), ah(async (req, res) => { const r = await A.dailyRun(); await log(req, 'Ran daily automations', 'System', null, { new: r }); res.json(r); }));

api.get('/counts', ah(async (req, res) => {
  const mine = req.user.role === 'sales' ? { assignedTo: req.user._id } : {};
  const t1 = new Date(); t1.setHours(23, 59, 59, 999);
  const refs = await M.RefInstrument.find().lean();
  const [leads, follow, quotes, wo, qa, due, bill, claims, reqs, unread] = await Promise.all([
    M.Lead.countDocuments({ ...mine, stage: 'New' }),
    M.Lead.countDocuments({ ...mine, stage: { $nin: ['Won', 'Lost'] }, nextFollowUp: { $lte: t1 } }),
    M.Quotation.countDocuments(req.user.role === 'admin' ? { status: 'Pending approval' } : { status: { $in: ['Sent', 'Revised'] } }),
    M.WorkOrder.countDocuments({ status: 'Open' }),
    M.Job.countDocuments({ status: 'Submitted' }),
    M.Asset.distinct('client', { nextDue: { $ne: null, $lte: new Date(Date.now() + 30 * 86400e3) } }).then((x) => x.length),
    M.Invoice.countDocuments({ status: 'Draft' }),
    M.Expense.countDocuments({ kind: 'Claim', status: req.user.role === 'accounts' ? { $in: ['Ops Approved', 'Approved'] } : 'Pending' }),
    M.Request.countDocuments({ status: 'Open' }),
    M.Notification.countDocuments({ forUser: req.user._id, read: false }),
  ]);
  res.json({ leads, follow, quotes, wo, qa, ref: refs.filter((r) => ['Expired', 'Due Soon'].includes(A.refStatus(r))).length, due, bill, claims, req: reqs, unread });
}));

// global search
api.get('/search', ah(async (req, res) => {
  const q = String(req.query.q || '').trim(); if (q.length < 2) return res.json([]);
  const rx = { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  const sc = own(req);
  const [clients, certs, assets, leads, wos, invs] = await Promise.all([
    isClient(req) ? [] : M.Client.find({ name: rx }).limit(5).select('name').lean(),
    M.Certificate.find({ ...sc, $or: [{ number: rx }, { assetTag: rx }] }).limit(5).select('number assetTag test').lean(),
    M.Asset.find({ ...sc, $or: [{ tag: rx }, { name: rx }] }).limit(5).select('tag name').lean(),
    isClient(req) ? [] : M.Lead.find({ $or: [{ company: rx }, { code: rx }, { mobile: rx }] }).limit(5).select('company code').lean(),
    M.WorkOrder.find({ ...sc, number: rx }).limit(5).select('number').lean(),
    M.Invoice.find({ ...sc, number: rx }).limit(5).select('number').lean(),
  ]);
  res.json([
    ...clients.map((c) => ({ type: 'Client', label: c.name, to: `/clients/${c._id}` })),
    ...certs.map((c) => ({ type: 'Certificate', label: `${c.number} · ${c.assetTag} · ${c.test}`, to: `/certificates?q=${encodeURIComponent(c.number)}` })),
    ...assets.map((a) => ({ type: 'Asset', label: `${a.tag} · ${a.name}`, to: `/assets?q=${encodeURIComponent(a.tag)}` })),
    ...leads.map((l) => ({ type: 'Lead', label: `${l.code} · ${l.company}`, to: `/leads?open=${l._id}` })),
    ...wos.map((w) => ({ type: 'Work order', label: w.number, to: `/workorders/${w._id}` })),
    ...invs.map((i) => ({ type: 'Invoice', label: i.number, to: `/invoices/${i._id}` })),
  ]);
}));

// ======================= Users =======================
const users = crud(M.User, 'users', {
  search: ['name', 'email', 'mobile'], sort: { role: 1, name: 1 }, populate: [{ path: 'client', select: 'name' }, { path: 'kit', select: 'code' }],
  noDiff: ['password'],
  readOnlyFields: ['failedLogins', 'tokenVersion', 'otp'],
  beforeCreate: async (b) => { if (b.password) b.password = await bcrypt.hash(String(b.password).trim(), 10); if (b.mobile) b.mobile = String(b.mobile).replace(/\D/g, '').slice(-10); return b; },
  beforeUpdate: async (d, b) => { if (b.password) b.password = await bcrypt.hash(String(b.password).trim(), 10); else delete b.password; if (b.mobile) b.mobile = String(b.mobile).replace(/\D/g, '').slice(-10); },
});
api.post('/users/:id/unlock', roles('admin'), ah(async (req, res) => { await M.User.updateOne({ _id: req.params.id }, { failedLogins: 0, $unset: { lockedUntil: 1 } }); await log(req, 'Unlocked user', 'User', req.params.id); res.json({ ok: true }); }));
api.post('/users/:id/force-logout', roles('admin'), ah(async (req, res) => { await M.User.updateOne({ _id: req.params.id }, { $inc: { tokenVersion: 1 } }); await log(req, 'Forced logout', 'User', req.params.id); res.json({ ok: true }); }));
api.use('/users', users);

// ======================= Leads =======================
api.post('/leads/import', can('leads', 'write'), ah(async (req, res) => {
  const rows = Array.isArray(req.body.rows) ? req.body.rows : [];
  let created = 0, skipped = 0;
  for (const r of rows) {
    const m = String(r.mobile || '').replace(/\D/g, '').slice(-10);
    if (!r.company || (m && await M.Lead.exists({ mobile: m }))) { skipped++; continue; }
    await M.Lead.create({ ...r, mobile: m, code: await nextNumber('lead'), services: String(r.services || '').split(/[,;]/).map((s) => s.trim()).filter(Boolean), assignedTo: r.assignedTo || req.user._id, timeline: [{ type: 'system', text: 'Imported from Excel', by: req.user.name }] });
    created++;
  }
  await log(req, `Imported ${created} leads`, 'Lead'); res.json({ created, skipped });
}));
api.post('/leads/:id/timeline', can('leads', 'write'), ah(async (req, res) => {
  const l = await M.Lead.findById(req.params.id);
  l.timeline.unshift({ type: req.body.type || 'note', text: req.body.text, by: req.user.name });
  if (req.body.nextFollowUp) l.nextFollowUp = req.body.nextFollowUp;
  if (l.stage === 'New' && ['call', 'whatsapp', 'email'].includes(req.body.type)) l.stage = 'Contacted';
  await l.save(); res.json(l);
}));
// Convert → client (+ optional draft quote)
api.post('/leads/:id/convert', can('leads', 'write'), ah(async (req, res) => {
  const l = await M.Lead.findById(req.params.id);
  let client = l.client ? await M.Client.findById(l.client) : null;
  if (!client) {
    client = await M.Client.create({ name: l.company, gstin: l.gstin, salesOwner: l.assignedTo || req.user._id, since: new Date(), sites: [{ name: l.city || 'Main', state: req.body.state || 'Maharashtra' }], contacts: [{ name: l.contact, mobile: l.mobile, email: l.email, gets: ['Quotes', 'Certs', 'Due alerts', 'Invoices'] }] });
    l.client = client._id;
    l.timeline.unshift({ type: 'system', text: `Converted to client`, by: req.user.name });
    await l.save();
    await log(req, 'Lead converted to client', 'Client', client._id);
  }
  res.json({ client, lead: l });
}));
api.use('/leads', crud(M.Lead, 'leads', {
  search: ['company', 'contact', 'mobile', 'code', 'city'], populate: [{ path: 'assignedTo', select: 'name' }],
  scope: (req) => (req.access === 'own' ? { assignedTo: req.user._id } : {}),
  beforeCreate: async (b, req) => {
    b.mobile = String(b.mobile || '').replace(/\D/g, '').slice(-10);
    if (b.mobile && await M.Lead.exists({ mobile: b.mobile, stage: { $nin: ['Won', 'Lost'] } })) throw Object.assign(new Error('Duplicate: an open lead with this mobile already exists'), { status: 409 });
    if (b.gstin && await M.Lead.exists({ gstin: b.gstin, stage: { $nin: ['Won', 'Lost'] } })) throw Object.assign(new Error('Duplicate: an open lead with this GSTIN already exists'), { status: 409 });
    b.code = await nextNumber('lead');
    if (!b.assignedTo) b.assignedTo = req.user._id;
    b.timeline = [{ type: 'system', text: `Lead created from ${b.source || 'Call'}`, by: req.user.name }];
    return b;
  },
  beforeUpdate: async (d, b) => { if (b.stage === 'Lost' && !b.lostReason && !d.lostReason) return 'Lost reason is mandatory (price, competitor, timing…)'; },
  beforeSave: async (d, req) => { if (d.isModified('stage')) d.timeline.unshift({ type: 'system', text: `Stage → ${d.stage}${d.lostReason && d.stage === 'Lost' ? ' (' + d.lostReason + ')' : ''}`, by: req.user.name }); },
}));

// ======================= Clients =======================
api.get('/clients/:id/summary', can('clients'), ah(async (req, res) => {
  if (isClient(req) && String(req.user.client) !== req.params.id) return res.status(403).json({ error: 'Not allowed' });
  const id = req.params.id;
  const [assets, certs, quotes, wos, invoices, docs] = await Promise.all([
    M.Asset.find({ client: id }).sort({ nextDue: 1 }).lean(),
    M.Certificate.find({ client: id }).sort({ issueDate: -1 }).limit(300).lean(),
    M.Quotation.find({ client: id }).sort({ createdAt: -1 }).lean(),
    M.WorkOrder.find({ client: id }).sort({ createdAt: -1 }).lean(),
    M.Invoice.find({ client: id }).sort({ createdAt: -1 }).lean(),
    M.Activity.find({ entityId: id }).sort({ at: -1 }).limit(50).lean(),
  ]);
  const business = invoices.filter((i) => i.status !== 'Draft' && i.status !== 'Cancelled').reduce((s, i) => s + (i.total || 0), 0);
  const outstanding = invoices.filter((i) => ['Issued', 'Part Paid', 'Overdue'].includes(i.status)).reduce((s, i) => s + (i.balance || 0), 0);
  const due90 = assets.filter((a) => a.nextDue && daysBetween(new Date(), a.nextDue) <= 90);
  res.json({ assets, certs, quotes, wos, invoices, activity: docs, stats: { assets: assets.length, certificates: certs.length, business, outstanding }, due90 });
}));
api.use('/clients', crud(M.Client, 'clients', {
  search: ['name', 'gstin', 'code'], sort: { name: 1 }, populate: [{ path: 'salesOwner', select: 'name' }],
  scope: (req) => (isClient(req) ? { _id: req.user.client } : {}),
}));

// ======================= Surveys =======================
api.post('/surveys/:id/quotation', can('quotations', 'write'), ah(async (req, res) => {
  const s = await M.Survey.findById(req.params.id);
  const rc = await getSetting('rateCard');
  const find = (re) => rc.find((r) => re.test(r.description)) || {};
  const items = [];
  const iso7 = s.rooms.filter((r) => /5|6|7/.test(r.isoClass || '')).length, iso8 = s.rooms.length - iso7;
  if (iso7) { const r = find(/OT/); items.push({ service: r.service, description: r.description, qty: iso7, unit: r.unit, rate: r.rate, templates: r.templates }); }
  if (iso8) { const r = find(/ISO 8/); items.push({ service: r.service, description: r.description, qty: iso8, unit: r.unit, rate: r.rate, templates: r.templates }); }
  for (const e of s.equipment) { const r = find(new RegExp(e.type.split(' ')[0], 'i')); items.push({ service: r.service || 'Equipment Validation', description: r.description || e.type, qty: e.qty, unit: r.unit || 'Nos', rate: r.rate || 0, templates: r.templates || [] }); }
  for (const i of s.instruments) { const r = /temp|rh|logger/i.test(i.type) ? find(/Temp\/RH/) : /balance/i.test(i.type) ? find(/balance/i) : find(/Pressure/); items.push({ service: r.service, description: `${i.type}`, qty: i.qty, unit: 'Nos', rate: r.rate, templates: r.templates }); }
  if (s.airPoints) { const r = find(/User point/); items.push({ service: r.service, description: r.description, qty: s.airPoints, unit: 'Point', rate: r.rate, templates: r.templates }); }
  const lead = s.lead ? await M.Lead.findById(s.lead) : null;
  let client = s.client;
  if (!client && lead) {
    if (!lead.client) {
      const c = await M.Client.create({ name: lead.company, salesOwner: lead.assignedTo, since: new Date(), sites: [{ name: s.siteName || lead.city || 'Main', state: 'Maharashtra', areas: s.rooms.map((r) => ({ name: r.name, isoClass: r.isoClass, area: r.area, height: r.height })) }], contacts: [{ name: lead.contact, mobile: lead.mobile, email: lead.email, gets: ['Quotes', 'Certs', 'Due alerts', 'Invoices'] }] });
      lead.client = c._id;
    }
    client = lead.client;
  }
  const q = new M.Quotation({ number: await nextNumber('quotation'), client, lead: s.lead, survey: s._id, site: s.siteName, items, terms: await getSetting('terms'), validTill: addMonths(new Date(), 1), createdBy: req.user._id, kindAttn: lead?.contact });
  await A.computeQuote(q); await q.save();
  s.status = 'Quoted'; s.client = client; await s.save();
  if (lead) { lead.stage = 'Quoted'; lead.timeline.unshift({ type: 'system', text: `Quotation ${q.number} drafted from survey`, by: req.user.name }); await lead.save(); }
  await log(req, 'Quotation created from survey', 'Quotation', q._id);
  res.json(q);
}));
api.use('/surveys', crud(M.Survey, 'surveys', { populate: [{ path: 'lead', select: 'company code' }, { path: 'client', select: 'name' }],
  beforeSave: async (d) => { d.rooms.forEach((r) => { r.volume = Math.round((r.area || 0) * (r.height || 0) * 10) / 10; }); } }));

// ======================= Quotations =======================
api.get('/quotations/:id/pdf', can('quotations'), ah(async (req, res) => {
  const q = await M.Quotation.findOne({ _id: req.params.id, ...own(req) }).populate('client').lean();
  if (!q) return res.status(404).end();
  await pdf.quotationPdf(res, q);
}));
api.post('/quotations/:id/send', can('quotations', 'write'), ah(async (req, res) => {
  const q = await M.Quotation.findById(req.params.id).populate('client');
  const rules = await getSetting('reminders');
  if (q.maxDisc > rules.discountApprovalAbove && !q.discountApproved && req.user.role !== 'admin') {
    q.status = 'Pending approval'; await q.save();
    await notifyRole('admin', 'Discount approval needed', `${q.number} (${q.client.name}) has ${q.maxDisc}% discount.`);
    return res.json({ q, message: `Discount above ${rules.discountApprovalAbove}% — sent to Admin for approval.` });
  }
  q.status = q.revision ? 'Revised' : 'Sent'; q.sentAt = new Date(); await q.save();
  const c = (q.client.contacts || []).find((x) => (x.gets || []).some((g) => /quote/i.test(g))) || q.client.contacts?.[0];
  const link = `${baseUrl(req)}/portal/quotations`;
  const body = `Dear ${q.kindAttn || c?.name || 'Sir/Madam'}, please find our quotation ${q.number} for ₹${q.total.toLocaleString('en-IN')}. View/approve: ${link} — Team Ennovius`;
  if (req.body.channel !== 'email') await notify({ channel: 'whatsapp', to: c?.mobile, body, meta: { quotation: q._id } });
  if (req.body.channel !== 'whatsapp' && c?.email) await notify({ channel: 'email', to: c.email, subject: `Quotation ${q.number}`, body });
  if (q.lead) await M.Lead.updateOne({ _id: q.lead }, { stage: 'Quoted', $push: { timeline: { $each: [{ type: 'system', text: `Quotation ${q.number} sent`, by: req.user.name }], $position: 0 } } });
  await log(req, 'Quotation sent', 'Quotation', q._id);
  res.json({ q, message: 'Quotation sent', whatsappLink: c?.mobile ? `https://wa.me/91${c.mobile}?text=${encodeURIComponent(body)}` : null });
}));
api.post('/quotations/:id/approve-discount', roles('admin'), ah(async (req, res) => {
  const q = await M.Quotation.findByIdAndUpdate(req.params.id, { discountApproved: true, status: 'Draft' }, { returnDocument: 'after' });
  await log(req, 'Approved discount', 'Quotation', q._id, { reason: req.body.reason });
  if (q.createdBy) await notify({ forUser: q.createdBy, subject: 'Discount approved', body: `${q.number} discount approved — you can send it now.` });
  res.json(q);
}));
api.post('/quotations/:id/revise', can('quotations', 'write'), ah(async (req, res) => {
  const q = await M.Quotation.findById(req.params.id);
  const snap = q.toObject(); delete snap.revisions;
  q.revisions.push(snap); q.revision += 1; q.status = 'Draft'; q.discountApproved = false;
  await q.save(); await log(req, `Revision R${q.revision}`, 'Quotation', q._id); res.json(q);
}));
async function approveQuote(req, res) {
  const q = await M.Quotation.findOne({ _id: req.params.id, ...own(req) });
  if (!q) return res.status(404).json({ error: 'Not found' });
  if (q.status === 'Converted') return res.status(400).json({ error: 'Already converted to a work order' });
  if (q.status === 'Pending approval') return res.status(400).json({ error: 'Discount approval pending with Admin' });
  if (req.body.poNumber) q.clientPO = { number: req.body.poNumber, date: req.body.poDate || new Date(), file: req.body.poFile };
  q.status = 'Approved';
  await q.save();
  if (Number(req.body.advance) > 0) {
    q.advance = Number(req.body.advance);
    await M.Payment.create({ client: q.client, amount: q.advance, mode: req.body.mode || 'NEFT', ref: req.body.ref, advance: true, date: new Date() });
  }
  const wo = await A.quotationToWorkOrder(q, req);
  res.json({ q, wo });
}
api.post('/quotations/:id/approve', can('quotations', 'write'), ah(approveQuote));
api.post('/portal/quotations/:id/approve', roles('client'), ah(approveQuote));
api.post('/quotations/renewal/:leadId', can('quotations', 'write'), ah(async (req, res) => {
  const l = await M.Lead.findById(req.params.leadId);
  const ro = l.renewalOf || {};
  const last = await M.Quotation.findOne({ client: ro.client || l.client, site: ro.site, 'items.service': ro.service }).sort({ createdAt: -1 }).lean();
  const assets = await M.Asset.find({ _id: { $in: ro.assets || [] } }).lean();
  let items;
  if (last) items = last.items.filter((i) => i.service === ro.service || !ro.service).map(({ _id, ...i }) => i);
  else {
    const rc = await getSetting('rateCard');
    const byTpl = {};
    assets.forEach((a) => { const r = rc.find((x) => (x.templates || []).some((t) => (a.templates || []).includes(t))) || {}; const k = r.description || a.service; (byTpl[k] ||= { service: r.service || a.service, description: k, qty: 0, unit: r.unit || 'Nos', rate: r.rate || 0, templates: r.templates || a.templates }).qty++; });
    items = Object.values(byTpl);
  }
  const q = new M.Quotation({ number: await nextNumber('quotation'), client: ro.client || l.client, lead: l._id, site: ro.site, items, terms: await getSetting('terms'), validTill: addMonths(new Date(), 1), createdBy: req.user._id, kindAttn: l.contact, createdFromRenewal: true });
  await A.computeQuote(q); await q.save();
  l.stage = 'Quoted'; l.timeline.unshift({ type: 'system', text: `Renewal quotation ${q.number} created${last ? ' from ' + last.number : ''}`, by: req.user.name }); await l.save();
  await log(req, 'Renewal quotation', 'Quotation', q._id); res.json(q);
}));
api.use('/quotations', crud(M.Quotation, 'quotations', {
  search: ['number', 'site', 'kindAttn'], populate: [{ path: 'client', select: 'name state sites contacts gstin' }, { path: 'createdBy', select: 'name' }],
  scope: (req) => (isClient(req) ? { client: req.user.client, status: { $nin: ['Draft', 'Pending approval'] } } : {}),
  noDiff: ['revisions'],
  beforeCreate: async (b, req) => { b.number = await nextNumber('quotation'); b.createdBy = req.user._id; b.terms = b.terms?.length ? b.terms : await getSetting('terms'); b.validTill = b.validTill || addMonths(new Date(), 1); await A.computeQuote(b); return b; },
  beforeUpdate: async (d) => { if (['Approved', 'Converted'].includes(d.status)) return 'Approved quotation cannot be edited — make a revision'; },
  beforeSave: async (d) => { await A.computeQuote(d); },
}));

// ======================= Assets =======================
api.post('/assets/import', can('assets', 'write'), ah(async (req, res) => {
  const rows = req.body.rows || []; let n = 0;
  for (const r of rows) {
    if (!r.tag || !req.body.client) continue;
    const nextDue = r.nextDue ? new Date(r.nextDue) : r.lastDone ? addMonths(r.lastDone, r.frequencyMonths || 12) : undefined;
    await M.Asset.updateOne({ client: req.body.client, tag: r.tag }, { $set: { ...r, client: req.body.client, site: r.site || req.body.site, nextDue } }, { upsert: true }); n++;
  }
  await log(req, `Imported ${n} assets`, 'Asset'); res.json({ imported: n });
}));
api.get('/assets/:id/history', can('assets'), ah(async (req, res) => res.json(await M.Certificate.find({ asset: req.params.id, ...own(req) }).sort({ testDate: -1 }).lean())));
api.use('/assets', crud(M.Asset, 'assets', {
  search: ['tag', 'name', 'area', 'make', 'serial'], sort: { nextDue: 1 }, populate: [{ path: 'client', select: 'name' }],
  scope: (req) => own(req, 'client', true),
  beforeSave: async (d) => { if (d.isModified('lastDone') || d.isModified('frequencyMonths')) if (d.lastDone) d.nextDue = addMonths(d.lastDone, d.frequencyMonths || 12); },
}));

// ======================= Work orders =======================
api.post('/workorders/:id/generate-assets', can('workorders', 'write'), ah(async (req, res) => {
  const wo = await M.WorkOrder.findById(req.params.id); await A.createAssetsForWO(wo, req); res.json(wo);
}));
api.post('/workorders/:id/link-asset', can('workorders', 'write'), ah(async (req, res) => {
  const wo = await M.WorkOrder.findById(req.params.id);
  if (!wo.assetLines.some((l) => String(l.asset) === req.body.asset)) wo.assetLines.push({ asset: req.body.asset, line: Number(req.body.line) || 0 });
  await wo.save(); res.json(wo);
}));
api.post('/workorders/:id/extra-scope', ah(async (req, res) => {
  const wo = await M.WorkOrder.findById(req.params.id);
  wo.extraScope.push({ text: req.body.text, by: req.user.name, at: new Date() }); await wo.save();
  await notifyRole('sales', 'Extra scope at site', `${wo.number}: ${req.body.text}`); res.json(wo);
}));
api.post('/workorders/:id/close', can('workorders', 'write'), ah(async (req, res) => {
  const wo = await M.WorkOrder.findById(req.params.id);
  const total = wo.assetLines.length, done = wo.assetLines.filter((l) => l.done).length, billed = wo.assetLines.filter((l) => l.billed).length;
  const openInv = await M.Invoice.exists({ workOrder: wo._id, status: 'Draft' });
  if (done < total || billed < total || openInv) return res.status(400).json({ error: `WO can't close until all certificates are issued & invoiced (${done}/${total} done, ${billed}/${total} billed${openInv ? ', draft invoice pending' : ''}).` });
  wo.status = 'Closed'; await wo.save(); await log(req, 'Closed WO', 'WorkOrder', wo._id); res.json(wo);
}));
api.use('/workorders', crud(M.WorkOrder, 'workorders', {
  search: ['number', 'site', 'clientPO.number'], populate: [{ path: 'client', select: 'name contacts sites' }, { path: 'quotation', select: 'number' }, { path: 'salesOwner', select: 'name' }, { path: 'assetLines.asset' }],
  scope: (req) => own(req),
  beforeCreate: async (b) => { b.number = await nextNumber('workOrder'); return b; },
}));

// ======================= Reference instruments & kits =======================
api.get('/refinstruments/:id/impact', can('refinstruments'), ah(async (req, res) => {
  const ri = await M.RefInstrument.findById(req.params.id).lean();
  const certs = await M.Certificate.find({ 'instruments.code': ri.code }).populate('client', 'name').sort({ issueDate: -1 }).lean();
  const jobs = await M.Job.find({ 'readings.instruments': ri.code }).populate('client', 'name').populate('engineers', 'name').sort({ dateFrom: -1 }).limit(50).lean();
  res.json({ certs, usage: jobs.map((j) => ({ date: j.checkIn?.at || j.dateFrom, job: j.number, client: j.client?.name, engineer: j.engineers.map((e) => e.name).join(', ') })) });
}));
api.post('/refinstruments/:id/unlock', roles('admin'), ah(async (req, res) => {
  if (!req.body.reason) return res.status(400).json({ error: 'Reason is mandatory' });
  const ri = await M.RefInstrument.findById(req.params.id);
  ri.unlockedUntil = new Date(Date.now() + (Number(req.body.days) || 1) * 86400e3); ri.unlockReason = req.body.reason; ri.status = A.refStatus(ri); await ri.save();
  await log(req, `Unlocked ${ri.code} for ${req.body.days || 1} day(s)`, 'RefInstrument', ri._id, { reason: req.body.reason }); res.json(ri);
}));
api.post('/refinstruments/:id/send-for-cal', roles('admin', 'qa'), ah(async (req, res) => {
  const ri = await M.RefInstrument.findById(req.params.id);
  ri.sentForCal = req.body; ri.status = 'Sent for Cal'; await ri.save();
  await M.Expense.create({ kind: 'Office', category: 'Master cal', description: `${ri.code} sent to ${req.body.lab}`, amount: Number(req.body.cost) || 0, status: 'Approved' });
  await log(req, `Sent ${ri.code} for calibration`, 'RefInstrument', ri._id); res.json(ri);
}));
api.post('/refinstruments/:id/received', roles('admin', 'qa'), ah(async (req, res) => {
  const ri = await M.RefInstrument.findById(req.params.id);
  Object.assign(ri, { calDate: req.body.calDate, dueDate: req.body.dueDate, calCertNo: req.body.calCertNo, calLab: req.body.calLab || ri.calLab, status: 'Valid', unlockedUntil: undefined });
  ri.status = A.refStatus(ri); await ri.save();
  await log(req, `Received ${ri.code} after calibration`, 'RefInstrument', ri._id); res.json(ri);
}));
api.use('/refinstruments', crud(M.RefInstrument, 'refinstruments', {
  search: ['code', 'name', 'serial', 'make'], sort: { dueDate: 1 }, populate: [{ path: 'kit', select: 'code name' }],
  beforeCreate: async (b) => { b.status = A.refStatus(b); return b; },
  beforeSave: async (d) => { if (d.status !== 'Sent for Cal') d.status = A.refStatus(d); },
}));
api.get('/kits/status', can('kits'), ah(async (req, res) => {
  const kits = await M.Kit.find().populate('issuedTo', 'name').lean();
  const ris = await M.RefInstrument.find().lean();
  res.json(kits.map((k) => ({ ...k, instruments: ris.filter((r) => String(r.kit) === String(k._id)).map((r) => ({ ...r, status: A.refStatus(r) })) })));
}));
api.use('/kits', crud(M.Kit, 'kits', { sort: { code: 1 }, populate: [{ path: 'issuedTo', select: 'name' }] }));

// ======================= Schedule / Jobs =======================
async function scheduleChecks(b, excludeId) {
  const errors = [], warnings = [];
  const from = new Date(b.dateFrom), to = new Date(b.dateTo || b.dateFrom);
  if (to < from) errors.push('End date is before start date');
  const kits = [...new Set([b.kit, ...(b.kits || [])].filter(Boolean).map(String))];
  for (const k of kits) {
    const p = await A.kitProblems(k, to);
    const kit = await M.Kit.findById(k).lean();
    p.blocked.forEach((x) => errors.push(`${kit?.code}: ${x} — expired master can't be issued`));
    p.warn.forEach((x) => warnings.push(`${kit?.code}: ${x}`));
    const clash = await M.Job.findOne({ _id: { $ne: excludeId }, $or: [{ kit: k }, { kits: k }], status: { $in: ['Assigned', 'Started', 'Data Entered'] }, dateFrom: { $lte: to }, dateTo: { $gte: from } }).lean();
    if (clash) errors.push(`${kit?.code} already issued to ${clash.number} on these dates`);
  }
  for (const e of b.engineers || []) {
    const clash = await M.Job.findOne({ _id: { $ne: excludeId }, engineers: e, status: { $in: ['Assigned', 'Started', 'Data Entered'] }, dateFrom: { $lte: to }, dateTo: { $gte: from } }).populate('engineers', 'name').lean();
    if (clash) errors.push(`${clash.engineers.find((x) => String(x._id) === String(e))?.name || 'Engineer'} already has ${clash.number} on these dates`);
  }
  // engineer qualification
  const wo = b.workOrder ? await M.WorkOrder.findById(b.workOrder).lean() : null;
  if (wo) {
    const svcs = [...new Set(wo.scope.map((s) => s.service))];
    const engs = await M.User.find({ _id: { $in: b.engineers || [] } }).lean();
    engs.forEach((e) => { if (e.skills?.length && !svcs.some((s) => e.skills.some((k) => s.toLowerCase().includes(k.toLowerCase()) || k.toLowerCase().includes(s.split(' ')[0].toLowerCase())))) warnings.push(`${e.name} is not marked qualified for ${svcs.join(', ')}`); });
  }
  return { errors, warnings };
}
api.post('/schedule/check', can('jobs', 'write'), ah(async (req, res) => res.json(await scheduleChecks(req.body, req.body._id))));

api.get('/jobs/mine', roles('engineer', 'admin'), ah(async (req, res) => {
  const jobs = await M.Job.find({ engineers: req.user._id, status: { $ne: 'QA Approved' } }).sort({ dateFrom: 1 }).populate('client', 'name contacts sites').populate('assets').populate('kit').populate('kits').lean();
  const kitIds = jobs.flatMap((j) => [j.kit?._id, ...(j.kits || []).map((k) => k._id)]).filter(Boolean);
  const ris = await M.RefInstrument.find({ kit: { $in: kitIds } }).lean();
  const templates = await getSetting('templates');
  const recent = await M.Job.find({ engineers: req.user._id, status: 'QA Approved' }).sort({ updatedAt: -1 }).limit(10).populate('client', 'name').lean();
  res.json({ jobs, recent, instruments: ris.map((r) => ({ ...r, status: A.refStatus(r), usable: A.usable(r) })), templates });
}));

api.post('/jobs/:id/checkin', roles('engineer', 'admin'), ah(async (req, res) => {
  const j = await M.Job.findOne({ _id: req.params.id, engineers: req.user._id });
  if (!j) return res.status(404).json({ error: 'Job not found' });
  j.checkIn = { at: req.body.at || new Date(), lat: req.body.lat, lng: req.body.lng }; j.status = 'Started'; await j.save();
  await M.WorkOrder.updateOne({ _id: j.workOrder, status: { $in: ['Open', 'Scheduled'] } }, { status: 'In Progress' });
  await log(req, `Check-in ${j.number}${req.body.lat ? ' (GPS ✔)' : ''}`, 'Job', j._id);
  res.json(j);
}));

// add/replace one reading (asset + template); engineer before submit, QA can correct with reason
api.post('/jobs/:id/readings', roles('engineer', 'admin', 'qa'), ah(async (req, res) => {
  const j = await M.Job.findById(req.params.id);
  if (!j) return res.status(404).json({ error: 'Job not found' });
  const mine = j.engineers.some((e) => String(e) === String(req.user._id));
  if (req.user.role === 'engineer' && (!mine || !['Assigned', 'Started', 'Data Entered', 'Returned'].includes(j.status))) return res.status(403).json({ error: 'Job is locked (already submitted to QA)' });
  if (req.user.role === 'qa' && !req.body.reason) return res.status(400).json({ error: 'Reason is required for QA correction' });
  const list = Array.isArray(req.body.readings) ? req.body.readings : [req.body];
  const out = [];
  for (const rd of list) {
    // only valid master instruments allowed
    if (rd.instruments?.length) {
      const ris = await M.RefInstrument.find({ code: { $in: rd.instruments } }).lean();
      const bad = ris.filter((r) => !A.usable(r, new Date(rd.at || Date.now())));
      if (bad.length) return res.status(400).json({ error: `Instrument ${bad.map((b) => b.code).join(', ')} is expired/locked and cannot be used` });
    }
    const asset = await M.Asset.findById(rd.asset).lean();
    const ev = await A.evaluateReading(rd, asset);
    const idx = j.readings.findIndex((x) => String(x.asset) === String(rd.asset) && x.template === rd.template);
    const row = { asset: rd.asset, template: rd.template, test: ev.test, instruments: rd.instruments, data: ev.data, result: ev.result, pass: ev.pass, remark: rd.remark, photos: rd.photos || [], at: rd.at || new Date() };
    if (idx >= 0) {
      if (req.user.role === 'qa') j.corrections.push({ by: req.user.name, at: new Date(), field: `${asset?.tag} ${rd.template}`, old: j.readings[idx].data, new: ev.data, reason: req.body.reason });
      j.readings[idx] = row;
    } else j.readings.push(row);
    if (!j.assets.some((a) => String(a) === String(rd.asset))) j.assets.push(rd.asset);
    out.push(row);
  }
  if (req.user.role !== 'qa' && j.status === 'Started') j.status = 'Data Entered';
  await j.save();
  if (req.user.role === 'qa') await log(req, `QA corrected reading in ${j.number}`, 'Job', j._id, { reason: req.body.reason });
  res.json({ job: j, readings: out });
}));

api.post('/jobs/:id/assets', roles('engineer', 'admin', 'ops'), ah(async (req, res) => {
  const j = await M.Job.findById(req.params.id);
  const a = await M.Asset.create({ ...req.body, client: j.client, site: j.site, workOrder: j.workOrder });
  j.assets.push(a._id); await j.save();
  if (j.workOrder) await M.WorkOrder.updateOne({ _id: j.workOrder }, { $push: { assetLines: { asset: a._id, line: Number(req.body.line) || 0 }, extraScope: { text: `New asset found at site: ${a.tag} ${a.name}`, by: req.user.name, at: new Date() } } });
  await notifyRole('sales', 'Extra scope at site', `${j.number}: engineer added ${a.tag} ${a.name}`);
  await log(req, 'Asset added at site', 'Asset', a._id); res.json(a);
}));

api.post('/jobs/:id/submit', roles('engineer', 'admin'), ah(async (req, res) => {
  const j = await M.Job.findById(req.params.id).populate('client', 'name contacts');
  if (!j.readings.length) return res.status(400).json({ error: 'Enter at least one test before submitting' });
  if (!req.body.clientSign?.name) return res.status(400).json({ error: 'Client representative name & signature required' });
  j.clientSign = { ...req.body.clientSign, at: new Date() };
  j.engineerSign = { name: req.user.name, ...(req.body.engineerSign || {}), at: new Date() };
  j.checkOut = { at: new Date(), lat: req.body.lat, lng: req.body.lng };
  j.status = 'Submitted'; j.returnRemark = undefined;
  await j.save();
  const passed = j.readings.filter((r) => r.pass).length;
  await notifyRole('qa', 'Job submitted for review', `${j.number} · ${j.client?.name} · ${j.readings.length} tests (${j.readings.length - passed} need attention)`, { job: j._id });
  const c = j.client?.contacts?.find((x) => (x.gets || []).some((g) => /cert|schedule/i.test(g))) || j.client?.contacts?.[0];
  await notify({ channel: 'whatsapp', to: c?.mobile, body: `Service report for ${j.number}: ${j.readings.length} tests done, ${passed} passed. Download: ${baseUrl(req)}/api/jobs/${j._id}/service-report?token=… Final certificates after QA review. — Ennovius` });
  await log(req, `Submitted ${j.number} to QA`, 'Job', j._id);
  res.json(j);
}));
api.get('/jobs/:id/service-report', can('jobs'), ah(async (req, res) => {
  const j = await M.Job.findById(req.params.id).populate('client', 'name').populate('readings.asset', 'tag name').lean();
  await pdf.serviceReportPdf(res, j);
}));

api.post('/jobs/:id/return', roles('qa', 'admin', 'ops'), ah(async (req, res) => {
  if (!req.body.remark) return res.status(400).json({ error: 'Remark is mandatory for return' });
  const j = await M.Job.findById(req.params.id);
  j.status = 'Returned'; j.returnRemark = req.body.remark; await j.save();
  for (const e of j.engineers) await notify({ forUser: e, subject: 'Job returned by QA', body: `${j.number}: ${req.body.remark}` });
  await log(req, `Returned ${j.number} to engineer`, 'Job', j._id, { reason: req.body.remark }); res.json(j);
}));
api.post('/jobs/:id/deviation', roles('qa', 'admin'), ah(async (req, res) => {
  const j = await M.Job.findById(req.params.id).populate('client', 'name contacts');
  j.deviation = { raised: true, text: req.body.text }; await j.save();
  const c = j.client?.contacts?.[0];
  await notify({ channel: 'email', to: c?.email, subject: `Deviation — ${j.number}`, body: req.body.text });
  await log(req, `Deviation raised on ${j.number}`, 'Job', j._id, { reason: req.body.text }); res.json(j);
}));
api.post('/jobs/:id/approve', roles('qa', 'admin'), ah(async (req, res) => {
  const j = await M.Job.findById(req.params.id);
  if (j.status !== 'Submitted') return res.status(400).json({ error: `Job is ${j.status}, only Submitted jobs can be approved` });
  try { res.json(await A.approveJob(j, req, req.body)); } catch (e) { res.status(400).json({ error: e.message }); }
}));
api.post('/jobs/bulk-approve', roles('qa', 'admin'), ah(async (req, res) => {
  const jobs = await M.Job.find({ _id: { $in: req.body.ids || [] }, status: 'Submitted' });
  const out = [];
  for (const j of jobs) {
    if (j.readings.some((r) => !r.pass)) { out.push({ job: j.number, skipped: 'has failed results' }); continue; }
    try { const r = await A.approveJob(j, req, { remark: 'Bulk approved — all pass' }); out.push({ job: j.number, certs: r.certs.length }); } catch (e) { out.push({ job: j.number, skipped: e.message }); }
  }
  res.json(out);
}));
api.use('/jobs', crud(M.Job, 'jobs', {
  search: ['number', 'site', 'service'], sort: { dateFrom: -1 },
  populate: [{ path: 'client', select: 'name' }, { path: 'engineers', select: 'name' }, { path: 'kit', select: 'code name' }, { path: 'kits', select: 'code' }, { path: 'instruments', select: 'code name status dueDate' }, { path: 'workOrder', select: 'number scope' }, { path: 'readings.asset', select: 'tag name type isoClass area roomArea roomHeight' }, { path: 'assets', select: 'tag name type isoClass templates area' }],
  scope: (req) => (req.user.role === 'engineer' ? { engineers: req.user._id } : {}),
  noDiff: ['readings'],
  beforeCreate: async (b, req) => {
    const chk = await scheduleChecks(b);
    if (chk.errors.length) throw Object.assign(new Error(chk.errors.join(' · ')), { status: 400 });
    const wo = await M.WorkOrder.findById(b.workOrder).populate('client', 'contacts name');
    b.number = await nextNumber('job', { date: b.dateFrom });
    b.client = wo.client._id; b.site = b.site || wo.site; b.service = b.service || [...new Set(wo.scope.map((s) => s.service))].join(', ');
    if (!b.assets?.length) b.assets = wo.assetLines.filter((l) => !l.done).map((l) => l.asset);
    if (wo.status === 'Open') { wo.status = 'Scheduled'; await wo.save(); }
    b._notify = { wo, warnings: chk.warnings };
    return b;
  },
  afterCreate: async (j, req) => {
    const wo = await M.WorkOrder.findById(j.workOrder).populate('client', 'contacts name').lean();
    for (const e of j.engineers) await notify({ forUser: e, channel: 'inapp', subject: 'New job assigned', body: `${j.number} · ${wo.client.name} · ${new Date(j.dateFrom).toLocaleDateString('en-GB')}` });
    const engs = await M.User.find({ _id: { $in: j.engineers } }).lean();
    for (const e of engs) await notify({ channel: 'whatsapp', to: e.mobile, body: `New job ${j.number}: ${wo.client.name}, ${j.site || ''} on ${new Date(j.dateFrom).toLocaleDateString('en-GB')}. Open the Ennovius app.` });
    const c = wo.client.contacts?.find((x) => (x.gets || []).some((g) => /schedule/i.test(g))) || wo.client.contacts?.[0];
    await notify({ channel: 'whatsapp', to: c?.mobile, body: `Dear ${c?.name || 'Sir/Madam'}, our engineer(s) ${engs.map((e) => e.name).join(', ')} will visit ${wo.client.name} ${j.site || ''} on ${new Date(j.dateFrom).toLocaleDateString('en-GB')} for ${j.service}. — Team Ennovius` });
    if (j.kit) await M.Kit.updateOne({ _id: j.kit }, { issuedTo: j.engineers[0], issuedFrom: j.dateFrom, issuedTill: j.dateTo });
  },
  beforeUpdate: async (d, b) => {
    if (b.dateFrom || b.engineers || b.kit) { const chk = await scheduleChecks({ ...d.toObject(), ...b }, d._id); if (chk.errors.length) return chk.errors.join(' · '); }
  },
}));

// ======================= Certificates =======================
// Build the Ennovius-format report that a certificate belongs to (all tests of that AHU / equipment in that visit)
async function renderReport(out, cert, req, graphs) {
  const certs = cert.reportNo
    ? await M.Certificate.find({ reportNo: cert.reportNo }).lean()
    : [cert];
  const client = cert.client?._id ? cert.client : await M.Client.findById(cert.client).lean();
  const assets = await M.Asset.find({ _id: { $in: [...new Set(certs.map((c) => String(c.asset)))] } }).lean();
  assets.sort((a, b) => certs.findIndex((c) => String(c.asset) === String(a._id)) - certs.findIndex((c) => String(c.asset) === String(b._id)));
  // add make / model / cal date of master instruments (snapshot keeps code, cert no., validity)
  const codes = [...new Set(certs.flatMap((c) => (c.instruments || []).map((i) => i.code)))];
  const ris = await M.RefInstrument.find({ code: { $in: codes } }).lean();
  certs.forEach((c) => (c.instruments || []).forEach((i) => { const r = ris.find((x) => x.code === i.code); if (r) Object.assign(i, { make: i.make || r.make, model: i.model || r.model, serial: i.serial || r.serial, calDate: i.calDate || r.calDate, range: i.range || r.range, calCertNo: i.calCertNo || r.calCertNo, validTill: i.validTill || r.dueDate }); }));
  const job = cert.job ? await M.Job.findById(cert.job).lean() : null;
  const rev = Math.max(0, ...certs.map((c) => c.version || 0));
  const label = `${cert.reportNo || cert.number}${rev ? ` (Rev. ${String(rev).padStart(2, '0')})` : ''}`;
  if (rev) certs.forEach((c) => { c.reportNo = label; });
  const head = certs[0] || cert;
  cert = { ...cert, site: head.site, testedBy: head.testedBy, approvedBy: head.approvedBy };
  await reportPdf(out, { reportNo: label, certs, assets, client, site: cert.site, job, testedBy: cert.testedBy, approvedBy: cert.approvedBy, graphs, baseUrl: baseUrl(req) });
}
api.get('/certificates/:id/pdf', can('certificates'), ah(async (req, res) => {
  const c = await M.Certificate.findOne({ _id: req.params.id, ...own(req) }).populate('client').lean();
  if (!c) return res.status(404).end();
  if (isClient(req) && c.client.holdCertsUntilPaid && c.invoice) {
    const inv = await M.Invoice.findById(c.invoice).lean();
    if (inv && inv.status !== 'Paid') return res.status(402).send('Certificate will be available after payment of invoice ' + inv.number);
  }
  if (req.query.format === 'single') return pdf.certificatePdf(res, c, baseUrl(req));
  await renderReport(res, c, req, req.query.graphs === '1');
}));
// list of reports (one row per report no.)
api.get('/reports', can('certificates'), ah(async (req, res) => {
  const f = { ...own(req, 'client', true), status: { $ne: 'Superseded' } };
  if (req.query.client && !isClient(req)) f.client = req.query.client;
  const certs = await M.Certificate.find(f).populate('client', 'name').sort({ issueDate: -1 }).limit(3000).lean();
  const map = new Map();
  for (const c of certs) {
    const k = c.reportNo || c.number;
    const r = map.get(k) || { reportNo: k, certId: c._id, client: c.client, site: c.site, group: c.reportGroup || c.assetTag, service: c.service, testDate: c.testDate, issueDate: c.issueDate, nextDue: c.nextDue, tests: 0, assets: new Set(), pass: true, status: c.status };
    r.tests++; r.assets.add(String(c.asset)); r.pass = r.pass && c.pass;
    if (new Date(c.nextDue) < new Date(r.nextDue)) r.nextDue = c.nextDue;
    map.set(k, r);
  }
  const q = String(req.query.q || '').toLowerCase();
  res.json([...map.values()].map((r) => ({ ...r, assets: r.assets.size })).filter((r) => !q || `${r.reportNo} ${r.client?.name} ${r.group} ${r.service}`.toLowerCase().includes(q)));
}));
api.get('/certificates-zip', can('certificates'), ah(async (req, res) => {
  const f = { ...own(req), status: { $ne: 'Superseded' } };
  if (req.query.client && !isClient(req)) f.client = req.query.client;
  if (req.query.ids) f._id = { $in: String(req.query.ids).split(',') };
  const certs = await M.Certificate.find(f).populate('client').limit(500).lean();
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="certificates.zip"');
  const zip = new ZipArchive({ zlib: { level: 6 } }); zip.pipe(res);
  const done = new Set();
  for (const c of certs) {
    const k = c.reportNo || c.number;
    if (done.has(k)) continue; done.add(k);
    const s = new PassThrough();
    zip.append(s, { name: `${k.replace(/\//g, '-')}.pdf` });
    await renderReport(s, c, req, req.query.graphs === '1');
  }
  zip.finalize();
}));
// ---- Edit a report (all tests under one report no.): readings, header details; reason mandatory, version +1, full audit trail
api.get('/reports/:id/edit', roles('qa', 'admin'), ah(async (req, res) => {
  const c = await M.Certificate.findById(req.params.id).lean();
  if (!c) return res.status(404).json({ error: 'Report not found' });
  const certs = c.reportNo ? await M.Certificate.find({ reportNo: c.reportNo, status: { $ne: 'Superseded' } }).lean() : [c];
  const assets = await M.Asset.find({ _id: { $in: certs.map((x) => x.asset) } }).lean();
  const client = await M.Client.findById(c.client).select('name').lean();
  res.json({ reportNo: c.reportNo || c.number, client, certs: certs.map((x) => ({ ...x, assetDoc: assets.find((a) => String(a._id) === String(x.asset)) })) });
}));
api.post('/reports/:id/edit', roles('qa', 'admin'), ah(async (req, res) => {
  const { reason, header = {}, items = [] } = req.body || {};
  if (!String(reason || '').trim()) return res.status(400).json({ error: 'Reason for change is mandatory' });
  const c0 = await M.Certificate.findById(req.params.id);
  if (!c0) return res.status(404).json({ error: 'Report not found' });
  const certs = c0.reportNo ? await M.Certificate.find({ reportNo: c0.reportNo, status: { $ne: 'Superseded' } }) : [c0];
  const version = Math.max(0, ...certs.map((x) => x.version || 0)) + 1;
  const changes = [];
  for (const c of certs) {
    const old = { site: c.site, reportGroup: c.reportGroup, testDate: c.testDate, nextDue: c.nextDue, testedBy: c.testedBy, approvedBy: c.approvedBy, observation: c.observation, pass: c.pass, data: c.reading?.data };
    for (const k of ['site', 'reportGroup', 'testedBy', 'approvedBy']) if (header[k] !== undefined) c[k] = header[k];
    for (const k of ['testDate', 'nextDue']) if (header[k]) c[k] = new Date(header[k]);
    const it = items.find((x) => String(x.id) === String(c._id));
    if (it) {
      if (it.observation !== undefined) c.observation = it.observation;
      if (it.data) {
        const asset = await M.Asset.findById(c.asset).lean();
        const ev = await A.evaluateReading({ template: c.template, data: it.data, test: c.test }, asset);
        c.reading = { ...(c.reading || {}), data: ev.data, result: ev.result, calc: ev.result.calc };
        c.pass = ev.pass; c.markModified('reading');
      }
      if (it.nextDue) c.nextDue = new Date(it.nextDue);
    }
    c.version = version; c.amendReason = reason; c.issueDate = new Date();
    await c.save();
    changes.push({ cert: c.number, old, new: { site: c.site, reportGroup: c.reportGroup, testDate: c.testDate, nextDue: c.nextDue, testedBy: c.testedBy, approvedBy: c.approvedBy, observation: c.observation, pass: c.pass } });
    if (c.asset && c.nextDue) { // keep the asset's due date in step when this is its latest certificate for the test
      const newer = await M.Certificate.exists({ asset: c.asset, template: c.template, _id: { $ne: c._id }, testDate: { $gt: c.testDate }, status: { $ne: 'Superseded' } });
      if (!newer) await M.Asset.updateOne({ _id: c.asset }, { nextDue: c.nextDue });
    }
  }
  await log(req, `Edited report ${c0.reportNo || c0.number} → Rev. ${String(version).padStart(2, '0')}`, 'Certificate', c0._id, { reason, changes });
  res.json({ ok: true, version, certs: certs.length });
}));
api.post('/certificates/:id/amend', roles('qa', 'admin'), ah(async (req, res) => {
  if (!req.body.reason) return res.status(400).json({ error: 'Reason is mandatory' });
  const c = await M.Certificate.findById(req.params.id);
  const old = { observation: c.observation, nextDue: c.nextDue };
  if (req.body.observation !== undefined) c.observation = req.body.observation;
  if (req.body.nextDue) c.nextDue = req.body.nextDue;
  c.version += 1; c.amendReason = req.body.reason; c.issueDate = new Date(); await c.save();
  await log(req, `Re-issued ${c.number} R${c.version}`, 'Certificate', c._id, { old, new: { observation: c.observation, nextDue: c.nextDue }, reason: req.body.reason });
  res.json(c);
}));
api.post('/certificates/send', roles('admin', 'qa', 'sales', 'ops', 'accounts'), ah(async (req, res) => {
  const certs = await M.Certificate.find({ _id: { $in: req.body.ids || [] } }).populate('client').lean();
  for (const c of certs) {
    const ct = c.client.contacts?.find((x) => (x.gets || []).some((g) => /cert/i.test(g))) || c.client.contacts?.[0];
    await notify({ channel: req.body.channel || 'email', to: req.body.channel === 'whatsapp' ? ct?.mobile : ct?.email, subject: `Certificate ${c.number}`, body: `Certificate ${c.number} (${c.assetTag} · ${c.test}) is ready. Verify: ${baseUrl(req)}/verify/${c.verifyCode} — also in your Client Portal.` });
  }
  await log(req, `Dispatched ${certs.length} certificate(s)`, 'Certificate'); res.json({ sent: certs.length });
}));
api.use('/certificates', crud(M.Certificate, 'certificates', {
  search: ['number', 'assetTag', 'assetName', 'test', 'area'], sort: { issueDate: -1 }, populate: [{ path: 'client', select: 'name' }],
  scope: (req) => (isClient(req) ? { ...own(req, 'client', true), status: { $ne: 'Superseded' } } : {}),
}));

// ======================= Due reminders =======================
api.get('/due', can('due'), ah(async (req, res) => {
  const days = Number(req.query.days || 90);
  const f = { nextDue: { $ne: null, $lte: new Date(Date.now() + days * 86400e3) }, ...own(req, 'client', true) };
  const assets = await M.Asset.find(f).populate('client', 'name salesOwner contacts').sort({ nextDue: 1 }).lean();
  const leads = await M.Lead.find({ source: 'Due alert', stage: { $nin: ['Lost'] } }).select('renewalOf stage code').lean();
  const groups = {};
  for (const a of assets) {
    if (!a.client) continue;
    const k = `${a.client._id}|${a.site}|${a.service}`;
    const g = (groups[k] ||= { key: k, client: a.client, site: a.site, service: a.service, assets: [], earliest: a.nextDue, reminders: [] });
    g.assets.push(a);
    if (new Date(a.nextDue) < new Date(g.earliest)) g.earliest = a.nextDue;
    g.reminders = [...new Set([...g.reminders, ...(a.remindersSent || [])])];
  }
  const owners = await M.User.find({ role: 'sales' }).select('name').lean();
  const out = await Promise.all(Object.values(groups).map(async (g) => {
    const lead = leads.find((l) => String(l.renewalOf?.client) === String(g.client._id) && l.renewalOf?.site === g.site && l.renewalOf?.service === g.service);
    return { ...g, days: daysBetween(new Date(), g.earliest), count: g.assets.length, lastValue: isClient(req) ? undefined : await A.lastValueFor(g.client._id, g.site, g.service), sales: owners.find((o) => String(o._id) === String(g.client.salesOwner))?.name, lead: lead ? { _id: lead._id, code: lead.code, stage: lead.stage } : null };
  }));
  res.json(out.sort((a, b) => new Date(a.earliest) - new Date(b.earliest)));
}));
api.post('/due/remind', roles('admin', 'sales'), ah(async (req, res) => {
  const { client, site, service } = req.body;
  const c = await M.Client.findById(client).lean();
  const assets = await M.Asset.find({ client, site, service }).lean();
  const ct = c.contacts?.find((x) => (x.gets || []).some((g) => /due|cert/i.test(g))) || c.contacts?.[0];
  const body = `Dear ${ct?.name || 'Sir/Madam'},\nThe ${service} of ${assets.length} item(s) at ${c.name} ${site || ''} is due soon. Reply YES to schedule. — Team Ennovius`;
  await notify({ channel: 'whatsapp', to: ct?.mobile, body });
  await log(req, 'Manual due reminder', 'Client', client);
  res.json({ ok: true, whatsappLink: ct?.mobile ? `https://wa.me/91${ct.mobile}?text=${encodeURIComponent(body)}` : null });
}));
api.post('/portal/due/confirm', roles('client'), ah(async (req, res) => {
  const r = await M.Request.create({ client: req.user.client, by: req.user._id, type: 'Confirm visit date', site: req.body.site, details: `${req.body.service || ''}: ${req.body.details || 'Please schedule'} ${req.body.date ? '· preferred ' + req.body.date : ''}` });
  await notifyRole('sales', 'Client confirmed due visit', r.details); await notifyRole('ops', 'Client confirmed due visit', r.details);
  res.json(r);
}));

// ======================= Invoices & payments =======================
api.get('/invoices/:id/pdf', can('invoices'), ah(async (req, res) => {
  const i = await M.Invoice.findOne({ _id: req.params.id, ...own(req) }).populate('client').populate('workOrder', 'number').populate('quotation', 'number').lean();
  if (!i) return res.status(404).end();
  await pdf.invoicePdf(res, i);
}));
api.get('/invoices/ready-to-bill', roles('admin', 'accounts'), ah(async (req, res) => {
  const drafts = await M.Invoice.find({ status: 'Draft' }).populate('client', 'name').populate('workOrder', 'number').lean();
  res.json(drafts);
}));
api.post('/invoices/:id/issue', roles('admin', 'accounts'), ah(async (req, res) => {
  const inv = await M.Invoice.findById(req.params.id);
  if (inv.status !== 'Draft') return res.status(400).json({ error: 'Already issued' });
  const client = await M.Client.findById(inv.client).lean();
  if (!inv.number || inv.number === 'DRAFT') inv.number = await nextNumber('invoice'); // revised invoice keeps its number
  inv.date = new Date(); inv.dueDate = new Date(Date.now() + (client.creditDays || 30) * 86400e3);
  inv.status = 'Issued'; inv.locked = true;
  // adjust advances recorded on the quotation
  const wo = await M.WorkOrder.findById(inv.workOrder).lean();
  const advances = await M.Payment.find({ client: inv.client, advance: true, invoice: null });
  for (const p of advances) { p.invoice = inv._id; await p.save(); inv.received += p.amount; inv.tds += p.tds || 0; }
  await A.recalcInvoice(inv, client); await inv.save();
  await log(req, `Issued invoice ${inv.number}`, 'Invoice', inv._id);
  res.json(inv);
}));
// Revised invoice: unlock an issued invoice for correction. Same number, Rev. 1, 2…; old version kept; reason mandatory.
api.post('/invoices/:id/revise', roles('admin', 'accounts'), ah(async (req, res) => {
  const reason = String(req.body?.reason || '').trim();
  if (!reason) return res.status(400).json({ error: 'Reason for revision is mandatory' });
  const inv = await M.Invoice.findById(req.params.id);
  if (!inv || inv.status === 'Draft' || inv.status === 'Cancelled') return res.status(400).json({ error: 'Only an issued invoice can be revised' });
  const snap = inv.toObject(); delete snap.revisions;
  inv.revisions.push({ ...snap, revisedAt: new Date(), revisedBy: req.user.name, reason });
  inv.revision = (inv.revision || 0) + 1; inv.revisionReason = reason; inv.locked = false; inv.status = 'Draft';
  await inv.save();
  await log(req, `Revised invoice ${inv.number} → Rev. ${inv.revision}`, 'Invoice', inv._id, { reason });
  res.json(inv);
}));

// ======================= Proforma invoices =======================
async function recalcDoc(d, client, rate = 18) {
  client = client || (d.client ? await M.Client.findById(d.client).lean() : null);
  (d.items || []).forEach((i) => { i.amount = Math.round((Number(i.qty) || 0) * (Number(i.rate) || 0)); });
  d.taxable = (d.items || []).reduce((t, i) => t + (i.amount || 0), 0);
  if (rate === 18) Object.assign(d, await gst(d.taxable, d.placeOfSupply || client?.state));
  return d;
}
api.get('/proformas/:id/pdf', can('proformas'), ah(async (req, res) => {
  const p = await M.Proforma.findById(req.params.id).populate('client').populate('workOrder', 'number').populate('quotation', 'number').lean();
  if (!p) return res.status(404).end();
  await pdf.invoicePdf(res, p, { proforma: true });
}));
api.post('/proformas/from-quotation/:qid', can('proformas', 'write'), ah(async (req, res) => {
  const q = await M.Quotation.findById(req.params.qid).populate('client').lean();
  if (!q) return res.status(404).json({ error: 'Quotation not found' });
  const site = (q.client?.sites || []).find((x) => x.name === q.site);
  const items = q.items.map((it) => ({ description: `${it.service ? it.service + ' – ' : ''}${it.description || ''}`, qty: it.qty, rate: Math.round((it.rate || 0) * (1 - (it.disc || 0) / 100)) }));
  if (q.travel) items.push({ description: 'Travel & conveyance', qty: 1, rate: q.travel });
  const p = new M.Proforma({ number: await nextNumber('proforma'), client: q.client._id, quotation: q._id, site: q.site, placeOfSupply: site?.state || q.client.state, poRef: q.clientPO?.number, items, validTill: q.validTill, status: 'Issued' });
  await recalcDoc(p, q.client); await p.save();
  await log(req, `Proforma ${p.number} from ${q.number}`, 'Proforma', p._id);
  res.json(p);
}));
api.post('/proformas/:id/convert', roles('admin', 'accounts'), ah(async (req, res) => {
  const p = await M.Proforma.findById(req.params.id);
  if (!p || p.status === 'Converted') return res.status(400).json({ error: 'Already converted' });
  const inv = new M.Invoice({ number: 'DRAFT', status: 'Draft', client: p.client, workOrder: p.workOrder, quotation: p.quotation, proforma: p._id, poRef: p.poRef, placeOfSupply: p.placeOfSupply, site: p.site, items: p.items.map((i) => ({ description: i.description, sac: i.sac, qty: i.qty, rate: i.rate })) });
  await A.recalcInvoice(inv); await inv.save();
  p.status = 'Converted'; p.invoice = inv._id; await p.save();
  await log(req, `Proforma ${p.number} → tax invoice draft`, 'Proforma', p._id);
  res.json(inv);
}));
api.use('/proformas', crud(M.Proforma, 'proformas', {
  search: ['number', 'poRef'], sort: { date: -1 }, populate: [{ path: 'client', select: 'name gstin state' }, { path: 'quotation', select: 'number' }, { path: 'invoice', select: 'number' }],
  beforeCreate: async (b) => { b.number = await nextNumber('proforma'); b.status = b.status || 'Issued'; const d = new M.Proforma(b); await recalcDoc(d); return d.toObject(); },
  beforeUpdate: async (d) => { if (d.status === 'Converted') return 'Converted proforma cannot be changed'; },
  beforeSave: async (d) => { await recalcDoc(d); },
}));

// ======================= Purchase orders (to vendors) =======================
async function recalcPO(po) {
  const c = await getSetting('company');
  (po.items || []).forEach((i) => { i.amount = Math.round((Number(i.qty) || 0) * (Number(i.rate) || 0)); });
  po.taxable = (po.items || []).reduce((t, i) => t + (i.amount || 0), 0);
  const tax = Math.round(po.taxable * (Number(po.gstRate ?? 18) / 100));
  const same = !po.vendor?.state || String(po.vendor.state).toLowerCase() === String(c.state).toLowerCase();
  Object.assign(po, same ? { cgst: Math.round(tax / 2), sgst: tax - Math.round(tax / 2), igst: 0 } : { cgst: 0, sgst: 0, igst: tax });
  po.total = po.taxable + tax;
  return po;
}
api.get('/purchaseorders/:id/pdf', can('purchaseorders'), ah(async (req, res) => {
  const po = await M.PurchaseOrder.findById(req.params.id).populate('workOrder', 'number').lean();
  if (!po) return res.status(404).end();
  await pdf.purchaseOrderPdf(res, po);
}));
api.get('/vendors', can('purchaseorders'), ah(async (req, res) => {
  const pos = await M.PurchaseOrder.find({ 'vendor.name': { $ne: null } }).sort({ date: -1 }).select('vendor').lean();
  const m = new Map(); pos.forEach((p) => { const k = String(p.vendor.name).trim().toLowerCase(); if (!m.has(k)) m.set(k, p.vendor); });
  res.json([...m.values()]);
}));
api.use('/purchaseorders', crud(M.PurchaseOrder, 'purchaseorders', {
  search: ['number', 'vendor.name', 'reference'], sort: { date: -1 }, populate: [{ path: 'workOrder', select: 'number' }],
  beforeCreate: async (b, req) => { b.number = await nextNumber('purchaseOrder', { date: b.date }); b.createdBy = req.user._id; const d = new M.PurchaseOrder(b); await recalcPO(d); return d.toObject(); },
  beforeSave: async (d) => { await recalcPO(d); },
}));

// ======================= Party ledger & statements =======================
async function ledgerFor(clientId, from, to) {
  const client = await M.Client.findById(clientId).lean();
  const invs = await M.Invoice.find({ client: clientId, status: { $nin: ['Draft', 'Cancelled'] } }).lean();
  const pays = await M.Payment.find({ client: clientId }).populate('invoice', 'number').lean();
  const ev = [];
  for (const i of invs) {
    ev.push({ date: i.date, particulars: `Tax invoice${i.revision ? ` (Rev. ${i.revision})` : ''}${i.workOrder ? '' : ''}`, ref: i.number, dr: i.total || 0, cr: 0, kind: 'Invoice', id: i._id });
    for (const cn of i.creditNotes || []) ev.push({ date: cn.date, particulars: `Credit note – ${cn.reason || ''}`, ref: cn.number, dr: 0, cr: cn.amount || 0, kind: 'Credit note', id: i._id });
  }
  for (const p of pays) {
    ev.push({ date: p.date, particulars: `Receipt – ${p.mode || ''}${p.advance && !p.invoice ? ' (advance)' : ''}${p.invoice?.number ? ` against ${p.invoice.number}` : ''}`, ref: p.ref || '', dr: 0, cr: p.amount || 0, kind: 'Receipt', id: p._id });
    if (p.tds) ev.push({ date: p.date, particulars: `TDS deducted${p.invoice?.number ? ` – ${p.invoice.number}` : ''}`, ref: p.ref || '', dr: 0, cr: p.tds, kind: 'TDS', id: p._id });
  }
  ev.sort((a, b) => new Date(a.date) - new Date(b.date) || (b.dr - a.dr));
  const f = from ? new Date(from) : new Date('2000-01-01'), t = to ? new Date(new Date(to).getTime() + 86399e3) : new Date();
  let opening = 0;
  ev.filter((e) => new Date(e.date) < f).forEach((e) => { opening += e.dr - e.cr; });
  let bal = opening;
  const rows = ev.filter((e) => new Date(e.date) >= f && new Date(e.date) <= t).map((e) => { bal += e.dr - e.cr; return { ...e, bal }; });
  return { client, from: f, to: t, opening, rows, closing: bal, totalDr: rows.reduce((s, r) => s + r.dr, 0), totalCr: rows.reduce((s, r) => s + r.cr, 0) };
}
api.get('/ledger', can('ledger'), ah(async (req, res) => { // party-wise summary (outstanding statement)
  const clients = await M.Client.find({}).select('name state creditDays').lean();
  const invs = await M.Invoice.find({ status: { $nin: ['Draft', 'Cancelled'] } }).select('client total balance dueDate status').lean();
  const pays = await M.Payment.find({}).select('client amount tds advance invoice').lean();
  const now = Date.now();
  res.json(clients.map((c) => {
    const mine = invs.filter((i) => String(i.client) === String(c._id));
    const pm = pays.filter((p) => String(p.client) === String(c._id));
    const ageing = { d0: 0, d30: 0, d60: 0, d90: 0 };
    mine.filter((i) => i.balance > 0).forEach((i) => { const d = (now - new Date(i.dueDate || now)) / 864e5; if (d <= 0) ageing.d0 += i.balance; else if (d <= 30) ageing.d30 += i.balance; else if (d <= 60) ageing.d60 += i.balance; else ageing.d90 += i.balance; });
    const advance = pm.filter((p) => !p.invoice).reduce((t, p) => t + (p.amount || 0), 0);
    return { _id: c._id, name: c.name, invoices: mine.length, billed: mine.reduce((t, i) => t + (i.total || 0), 0), received: pm.reduce((t, p) => t + (p.amount || 0) + (p.tds || 0), 0), outstanding: mine.reduce((t, i) => t + (i.balance || 0), 0) - advance, advance, ...ageing };
  }).filter((r) => r.invoices || r.advance).sort((a, b) => b.outstanding - a.outstanding));
}));
api.get('/ledger/:clientId', can('ledger'), ah(async (req, res) => {
  const L = await ledgerFor(req.params.clientId, req.query.from, req.query.to);
  if (req.query.format === 'pdf') return pdf.ledgerPdf(res, { ...L, title: req.query.title === 'ledger' ? 'PARTY LEDGER' : 'STATEMENT OF ACCOUNT' });
  if (req.query.format === 'csv') {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [['Date', 'Particulars', 'Voucher', 'Debit', 'Credit', 'Balance'].join(','), [new Date(L.from).toLocaleDateString('en-GB'), 'Opening balance', '', '', '', L.opening].map(esc).join(','),
      ...L.rows.map((r) => [new Date(r.date).toLocaleDateString('en-GB'), r.particulars, r.ref, r.dr || '', r.cr || '', r.bal].map(esc).join(',')), ['', 'Closing balance', '', L.totalDr, L.totalCr, L.closing].map(esc).join(',')];
    res.setHeader('Content-Type', 'text/csv'); res.setHeader('Content-Disposition', `attachment; filename="ledger-${(L.client?.name || '').replace(/\W+/g, '_')}.csv"`);
    return res.send(lines.join('\n'));
  }
  res.json(L);
}));

// ======================= Expenses: individual-wise list for payment approval =======================
api.get('/expenses-by-person', can('expenses'), ah(async (req, res) => {
  const f = { kind: 'Claim' }; if (req.user.role === 'engineer') f.engineer = req.user._id;
  const ex = await M.Expense.find(f).populate('engineer', 'name').populate('job', 'number').sort({ date: -1 }).lean();
  const m = new Map();
  for (const e of ex) {
    const k = String(e.engineer?._id || 'none');
    const r = m.get(k) || { engineer: e.engineer || { name: '—' }, pending: 0, approved: 0, paid: 0, rejected: 0, count: 0, items: [] };
    r.count++; r.items.push(e);
    if (e.status === 'Pending') r.pending += e.amount || 0; else if (['Ops Approved', 'Approved'].includes(e.status)) r.approved += e.amount || 0; else if (e.status === 'Paid') r.paid += e.amount || 0; else r.rejected += e.amount || 0;
    m.set(k, r);
  }
  res.json([...m.values()].sort((a, b) => (b.pending + b.approved) - (a.pending + a.approved)));
}));
api.post('/expenses/bulk', can('expenses', 'write'), ah(async (req, res) => {
  const { ids = [], action } = req.body || {};
  const ex = await M.Expense.find({ _id: { $in: ids } });
  let n = 0;
  for (const e of ex) {
    if (action === 'approve' && ['ops', 'admin'].includes(req.user.role) && e.status === 'Pending') { e.status = req.user.role === 'ops' ? 'Ops Approved' : 'Approved'; n++; }
    else if (action === 'reject' && ['ops', 'admin'].includes(req.user.role) && e.status === 'Pending') { e.status = 'Rejected'; n++; }
    else if (action === 'pay' && ['accounts', 'admin'].includes(req.user.role) && ['Ops Approved', 'Approved'].includes(e.status)) { e.status = 'Paid'; n++; }
    else continue;
    await e.save();
  }
  await log(req, `Claims ${action}: ${n}`, 'Expense');
  res.json({ done: n });
}));

api.post('/invoices/:id/payment', roles('admin', 'accounts'), ah(async (req, res) => {
  const inv = await M.Invoice.findById(req.params.id);
  if (inv.status === 'Draft') return res.status(400).json({ error: 'Issue the invoice first' });
  const p = await M.Payment.create({ invoice: inv._id, client: inv.client, date: req.body.date || new Date(), mode: req.body.mode, ref: req.body.ref, amount: Number(req.body.amount) || 0, tds: Number(req.body.tds) || 0 });
  inv.received += p.amount; inv.tds += p.tds; await A.recalcInvoice(inv); await inv.save();
  await log(req, `Payment ₹${p.amount} on ${inv.number}`, 'Invoice', inv._id); res.json({ inv, payment: p });
}));
api.post('/invoices/:id/credit-note', roles('admin', 'accounts'), ah(async (req, res) => {
  if (!req.body.reason) return res.status(400).json({ error: 'Reason is mandatory' });
  const inv = await M.Invoice.findById(req.params.id);
  inv.creditNotes.push({ number: `CN-${inv.number}-${inv.creditNotes.length + 1}`, date: new Date(), amount: Number(req.body.amount), reason: req.body.reason });
  await A.recalcInvoice(inv); await inv.save();
  await log(req, `Credit note on ${inv.number}`, 'Invoice', inv._id, { reason: req.body.reason }); res.json(inv);
}));
api.post('/invoices/:id/remind', roles('admin', 'accounts'), ah(async (req, res) => {
  const inv = await M.Invoice.findById(req.params.id).populate('client').lean();
  const c = inv.client.contacts?.find((x) => (x.gets || []).some((g) => /invoice/i.test(g))) || inv.client.contacts?.[0];
  const body = `Dear ${c?.name || 'Sir/Madam'}, gentle reminder: invoice ${inv.number} balance ₹${(inv.balance || 0).toLocaleString('en-IN')} is pending. — Ennovius Accounts`;
  await notify({ channel: 'whatsapp', to: c?.mobile, body });
  res.json({ ok: true, whatsappLink: c?.mobile ? `https://wa.me/91${c.mobile}?text=${encodeURIComponent(body)}` : null });
}));
api.use('/invoices', crud(M.Invoice, 'invoices', {
  search: ['number', 'poRef'], populate: [{ path: 'client', select: 'name gstin state billingName billingAddress pan sites.name sites.address sites.state' }, { path: 'workOrder', select: 'number' }, { path: 'quotation', select: 'number' }, { path: 'proforma', select: 'number' }],
  scope: (req) => (isClient(req) ? { client: req.user.client, status: { $ne: 'Draft' } } : {}),
  beforeCreate: async (b) => { b.number = 'DRAFT'; b.status = 'Draft'; const inv = new M.Invoice(b); await A.recalcInvoice(inv); return inv.toObject(); },
  beforeUpdate: async (d) => { if (d.locked) return 'Invoice is locked after issue — use a credit note'; },
  beforeSave: async (d) => { await A.recalcInvoice(d); },
}));
api.use('/payments', crud(M.Payment, 'payments', { populate: [{ path: 'client', select: 'name' }, { path: 'invoice', select: 'number' }], scope: (req) => own(req), sort: { date: -1 } }));

// ======================= AMC, expenses, documents, requests, activity =======================
api.use('/amc', crud(M.AMC, 'amc', {
  populate: [{ path: 'client', select: 'name' }, { path: 'visits.workOrder', select: 'number status' }],
  beforeCreate: async (b) => { b.number = b.number || await nextNumber('amc'); return b; },
}));
api.post('/expenses/:id/approve', roles('ops', 'admin'), ah(async (req, res) => {
  const e = await M.Expense.findById(req.params.id);
  e.status = req.body.reject ? 'Rejected' : req.user.role === 'ops' ? 'Ops Approved' : 'Approved'; await e.save();
  if (e.engineer) await notify({ forUser: e.engineer, subject: `Claim ${e.status}`, body: `₹${e.amount} ${e.category}` });
  await log(req, `Claim ${e.status}`, 'Expense', e._id); res.json(e);
}));
api.post('/expenses/:id/pay', roles('accounts', 'admin'), ah(async (req, res) => {
  const e = await M.Expense.findById(req.params.id);
  if (!['Ops Approved', 'Approved'].includes(e.status)) return res.status(400).json({ error: 'Claim must be approved by Ops first' });
  e.status = 'Paid'; await e.save(); await log(req, 'Claim paid', 'Expense', e._id); res.json(e);
}));
api.use('/expenses', crud(M.Expense, 'expenses', {
  sort: { date: -1 }, populate: [{ path: 'engineer', select: 'name' }, { path: 'job', select: 'number' }],
  scope: (req) => (req.user.role === 'engineer' ? { engineer: req.user._id } : {}),
  beforeCreate: async (b, req) => { if (req.user.role === 'engineer') { b.engineer = req.user._id; b.kind = 'Claim'; b.status = 'Pending'; } return b; },
  beforeUpdate: async (d, b, req) => { if (req.user.role === 'engineer' && d.status !== 'Pending') return 'Claim already processed'; },
}));
api.use('/documents', crud(M.Document, 'documents', { search: ['docNo', 'title'], sort: { docNo: 1 } }));
api.use('/requests', crud(M.Request, 'requests', {
  populate: [{ path: 'client', select: 'name' }, { path: 'by', select: 'name' }], clientCanCreate: true, scope: (req) => (req.user.role === 'engineer' ? { by: req.user._id } : own(req)),
  forceOnCreate: (req) => (isClient(req) ? { client: req.user.client, by: req.user._id, status: 'Open' } : { by: req.user._id }),
  afterCreate: async (r, req) => { if (isClient(req)) await notifyRole('sales', 'Client portal request', `${r.type}: ${r.details}`); else if (req.user.role === 'engineer') await notifyRole('ops', r.type, r.details); },
}));
api.get('/activity', can('activity'), ah(async (req, res) => {
  const f = {};
  if (req.query.entity) f.entity = req.query.entity;
  if (req.query.user) f.user = { $regex: req.query.user, $options: 'i' };
  res.json(await M.Activity.find(f).sort({ at: -1 }).limit(Number(req.query.limit) || 300).lean());
}));

// ======================= Export =======================
const EXPORTS = { leads: M.Lead, clients: M.Client, assets: M.Asset, quotations: M.Quotation, workorders: M.WorkOrder, jobs: M.Job, certificates: M.Certificate, invoices: M.Invoice, payments: M.Payment, expenses: M.Expense, refinstruments: M.RefInstrument, amc: M.AMC };
api.get('/export/:what', roles('admin', 'accounts'), ah(async (req, res) => {
  const Model = EXPORTS[req.params.what];
  if (!Model) return res.status(404).end();
  if (req.user.role === 'accounts' && !['invoices', 'payments', 'expenses'].includes(req.params.what)) return res.status(403).json({ error: 'Accounts can export invoices, payments & expenses' });
  let qy = Model.find(); if (Model.schema.path('client')) qy = qy.populate({ path: 'client', select: 'name' });
  const rows = await qy.lean();
  const flat = rows.map((r) => {
    const o = {};
    for (const [k, v] of Object.entries(r)) {
      if (['__v', 'timeline', 'readings', 'revisions', 'password', 'otp', 'reading', 'items', 'scope', 'assetLines', 'sites', 'contacts', 'rateCard', 'visits', 'corrections'].includes(k)) continue;
      o[k] = v && typeof v === 'object' && !(v instanceof Date) ? (v.name || v.number || v.code || (Array.isArray(v) ? v.length : JSON.stringify(v))) : v instanceof Date ? v.toISOString().slice(0, 10) : v;
    }
    if (r.items) o.items = r.items.map((i) => `${i.description} x${i.qty}`).join('; ');
    return o;
  });
  const cols = [...new Set(flat.flatMap((r) => Object.keys(r)))];
  const esc = (v) => (v === undefined || v === null ? '' : `"${String(v).replace(/"/g, '""')}"`);
  const csv = '﻿' + [cols.join(','), ...flat.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
  await log(req, `Exported ${req.params.what}`, 'Export');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${req.params.what}-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send(csv);
}));

module.exports = api;
