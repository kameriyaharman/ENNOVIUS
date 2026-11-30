const M = require('../models');
const A = require('../services/automation');
const { daysBetween, getSetting } = require('../services/core');

const startOfMonth = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), 1);
const monthsBack = (n) => { const d = startOfMonth(); d.setMonth(d.getMonth() - n); return d; };
const sum = (arr, k) => arr.reduce((s, x) => s + (Number(typeof k === 'function' ? k(x) : x[k]) || 0), 0);
const fyStart = () => { const d = new Date(); return new Date(d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1, 3, 1); };
const OPEN_INV = ['Issued', 'Part Paid', 'Overdue'];

async function common() {
  const now = new Date(), m0 = startOfMonth(), m1 = monthsBack(1);
  const [invoices, payments, jobs, certsMonth, certsPrev, assetsDue] = await Promise.all([
    M.Invoice.find({ status: { $ne: 'Cancelled' } }).populate('client', 'name').lean(),
    M.Payment.find({ date: { $gte: monthsBack(5) } }).lean(),
    M.Job.find({}).populate('client', 'name').populate('engineers', 'name').lean(),
    M.Certificate.countDocuments({ issueDate: { $gte: m0 } }),
    M.Certificate.countDocuments({ issueDate: { $gte: m1, $lt: m0 } }),
    M.Asset.find({ nextDue: { $ne: null, $lte: new Date(Date.now() + 30 * 86400e3) } }).lean(),
  ]);
  const issued = invoices.filter((i) => i.status !== 'Draft');
  const revenueM = sum(issued.filter((i) => i.date >= m0), 'taxable');
  const revenuePrev = sum(issued.filter((i) => i.date >= m1 && i.date < m0), 'taxable');
  const open = issued.filter((i) => OPEN_INV.includes(i.status));
  const outstanding = sum(open, 'balance');
  const out60 = sum(open.filter((i) => daysBetween(i.date, now) > 60), 'balance');
  return { now, m0, invoices, issued, payments, jobs, certsMonth, certsPrev, assetsDue, revenueM, revenuePrev, open, outstanding, out60 };
}

function trend(issued, payments) {
  const out = [];
  for (let k = 5; k >= 0; k--) {
    const a = monthsBack(k), b = monthsBack(k - 1);
    out.push({ month: a.toLocaleString('en-US', { month: 'short' }), billed: sum(issued.filter((i) => i.date >= a && i.date < b), 'taxable'), collected: sum(payments.filter((p) => p.date >= a && p.date < b), 'amount') });
  }
  return out;
}

function weekRange() { const d = new Date(); const day = (d.getDay() + 6) % 7; const s = new Date(d.getFullYear(), d.getMonth(), d.getDate() - day); return [s, new Date(s.getTime() + 7 * 86400e3)]; }

async function dashboard(req, res) {
  const role = req.query.role && req.user.role === 'admin' ? req.query.role : req.user.role;
  if (role === 'client') return res.json(await clientDash(req));
  const c = await common();
  const [ws, we] = weekRange();
  const weekJobs = c.jobs.filter((j) => j.dateFrom < we && (j.dateTo || j.dateFrom) >= ws);
  const refs = (await M.RefInstrument.find().populate('kit', 'code').lean()).map((r) => ({ ...r, status: A.refStatus(r), days: r.dueDate ? daysBetween(c.now, r.dueDate) : null }));
  const dueClients = new Set(c.assetsDue.map((a) => String(a.client))).size;
  const today0 = new Date(); today0.setHours(0, 0, 0, 0); const today1 = new Date(today0.getTime() + 86400e3);

  if (role === 'admin') {
    const templates = await getSetting('templates');
    const svcOf = (inv) => inv.items?.[0]?.description?.split('–')[0]?.trim();
    const fy = fyStart();
    const bySvc = {};
    const wos = await M.WorkOrder.find({}).lean();
    for (const i of c.issued.filter((x) => x.date >= fy)) { const wo = wos.find((w) => String(w._id) === String(i.workOrder)); const s = wo?.scope?.[0]?.service || svcOf(i) || 'Other'; bySvc[s] = (bySvc[s] || 0) + (i.taxable || 0); }
    const [leadsOpen, quotesPending, discQuotes, qaWaiting, claims, engineers] = await Promise.all([
      M.Lead.countDocuments({ stage: { $nin: ['Won', 'Lost'] } }),
      M.Quotation.find({ status: { $in: ['Sent', 'Revised'] } }).lean(),
      M.Quotation.find({ status: 'Pending approval' }).populate('client', 'name').lean(),
      M.Job.countDocuments({ status: 'Submitted' }),
      M.Expense.find({ kind: 'Claim', status: { $in: ['Pending', 'Ops Approved'] } }).lean(),
      M.User.find({ role: 'engineer', active: true }).lean(),
    ]);
    const util = engineers.map((e) => { const d = weekJobs.filter((j) => j.engineers.some((x) => String(x._id) === String(e._id))).reduce((s, j) => s + Math.max(1, Math.min(6, daysBetween(j.dateFrom, j.dateTo || j.dateFrom) + 1)), 0); return { name: e.name, pct: Math.min(100, Math.round((d / 6) * 100)) }; }).sort((a, b) => b.pct - a.pct);
    const qaOld = c.jobs.filter((j) => j.status === 'Submitted' && daysBetween(j.updatedAt, c.now) >= 3);
    const overdue60 = c.open.filter((i) => daysBetween(i.date, c.now) > 60);
    const renewalValue = sum(await Promise.all([...new Set(c.assetsDue.map((a) => `${a.client}|${a.site}|${a.service}`))].map((k) => { const [cl, s, sv] = k.split('|'); return A.lastValueFor(cl, s === 'undefined' ? undefined : s, sv); })), (x) => x || 0);
    return res.json({
      role,
      kpis: [
        { label: `Revenue (${c.now.toLocaleString('en-US', { month: 'short' })})`, value: c.revenueM, money: true, sub: c.revenuePrev ? `${c.revenueM >= c.revenuePrev ? '▲' : '▼'} ${Math.abs(Math.round(((c.revenueM - c.revenuePrev) / c.revenuePrev) * 100))}% vs last month` : '', to: '/invoices' },
        { label: 'Outstanding', value: c.outstanding, money: true, sub: `₹${Math.round(c.out60).toLocaleString('en-IN')} > 60 days`, to: '/invoices?status=Issued,Part Paid,Overdue' },
        { label: 'Jobs this week', value: weekJobs.length, sub: `${weekJobs.filter((j) => ['Submitted', 'QA Approved'].includes(j.status)).length} done · ${weekJobs.filter((j) => !['Submitted', 'QA Approved'].includes(j.status)).length} pending`, to: '/jobs' },
        { label: 'Certificates issued (month)', value: c.certsMonth, sub: c.certsPrev ? `${c.certsMonth >= c.certsPrev ? '▲' : '▼'} vs ${c.certsPrev} last month` : '', to: '/certificates' },
        { label: 'Due in 30 days', value: `${dueClients} clients`, sub: `₹${Math.round(renewalValue).toLocaleString('en-IN')} renewal value`, to: '/due' },
      ],
      revenueByService: Object.entries(bySvc).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value),
      trend: trend(c.issued, c.payments),
      pipeline: [
        { item: 'Open leads', count: leadsOpen, to: '/leads' },
        { item: 'Quotations sent (pending)', count: quotesPending.length, value: sum(quotesPending, 'total'), to: '/quotations?status=Sent,Revised' },
        { item: `Quotes need my approval (disc > ${(await getSetting('reminders')).discountApprovalAbove}%)`, count: discQuotes.length, value: sum(discQuotes, 'total'), to: '/quotations?status=Pending approval' },
        { item: 'Jobs waiting QA', count: qaWaiting, to: '/qa' },
        { item: 'Expense claims to approve', count: claims.length, value: sum(claims, 'amount'), to: '/expenses' },
      ],
      utilisation: util,
      alerts: [
        ...refs.filter((r) => r.status === 'Due Soon' && r.days <= 15).map((r) => ({ level: 'warn', text: `${r.name} ${r.code} expires in ${r.days} days`, to: '/refinstruments' })),
        ...refs.filter((r) => r.status === 'Expired').map((r) => ({ level: 'danger', text: `${r.name} ${r.code} expired & locked`, to: '/refinstruments' })),
        ...(qaOld.length ? [{ level: 'warn', text: `${qaOld.length} job(s) pending > 3 days in QA`, to: '/qa' }] : []),
        ...(overdue60.length ? [{ level: 'danger', text: `${overdue60.length} invoices overdue > 60 days — ${[...new Set(overdue60.map((i) => i.client?.name))].slice(0, 3).join(', ')}`, to: '/invoices' }] : []),
      ],
    });
  }

  if (role === 'sales') {
    const mine = { assignedTo: req.user._id };
    const [leads, quotes, wonM] = await Promise.all([
      M.Lead.find(mine).lean(),
      M.Quotation.find({ createdBy: req.user._id }).populate('client', 'name').sort({ createdAt: -1 }).lean(),
      M.Lead.find({ ...mine, stage: 'Won', updatedAt: { $gte: c.m0 } }).lean(),
    ]);
    const open = leads.filter((l) => !['Won', 'Lost'].includes(l.stage));
    const follow = open.filter((l) => l.nextFollowUp && new Date(l.nextFollowUp) < today1).sort((a, b) => new Date(a.nextFollowUp) - new Date(b.nextFollowUp));
    const sentM = quotes.filter((q) => q.sentAt && q.sentAt >= c.m0);
    const wonQuotes = quotes.filter((q) => ['Converted', 'Approved'].includes(q.status) && q.updatedAt >= c.m0);
    const wonValue = sum(wonQuotes, 'taxable');
    const target = Number(process.env.SALES_TARGET || 800000);
    const src = {}; leads.filter((l) => l.createdAt >= c.m0).forEach((l) => { src[l.source] = (src[l.source] || 0) + 1; });
    const stages = ['New', 'Contacted', 'Survey', 'Quoted', 'Won', 'Lost'].map((s) => ({ stage: s, count: leads.filter((l) => l.stage === s).length }));
    return res.json({
      role,
      kpis: [
        { label: 'My leads (open)', value: open.length, sub: `${open.filter((l) => l.createdAt >= today0).length} new today`, to: '/leads' },
        { label: 'Follow-ups today', value: follow.length, sub: `${follow.filter((l) => new Date(l.nextFollowUp) < today0).length} overdue`, to: '/leads?follow=1' },
        { label: 'Quotes sent (month)', value: sentM.length, sub: `₹${Math.round(sum(sentM, 'total')).toLocaleString('en-IN')}`, to: '/quotations' },
        { label: 'Won (month)', value: wonM.length, sub: `₹${Math.round(wonValue).toLocaleString('en-IN')}${sentM.length ? ' · ' + Math.round((wonQuotes.length / sentM.length) * 100) + '% conv.' : ''}` },
        { label: 'Target (month)', value: target, money: true, sub: `${Math.round((wonValue / target) * 100)}% achieved` },
      ],
      followUps: follow.slice(0, 10),
      pipeline: stages,
      awaiting: quotes.filter((q) => ['Sent', 'Revised'].includes(q.status)).slice(0, 8).map((q) => ({ ...q, age: daysBetween(q.sentAt || q.createdAt, c.now) })),
      wins: wonQuotes.slice(0, 5),
      sources: Object.entries(src).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value),
    });
  }

  if (role === 'ops') {
    const wos = await M.WorkOrder.find({ status: { $nin: ['Closed'] } }).populate('client', 'name').lean();
    const kits = await M.Kit.find().lean();
    const engineers = await M.User.find({ role: 'engineer', active: true }).lean();
    const todayJobs = c.jobs.filter((j) => j.dateFrom < today1 && (j.dateTo || j.dateFrom) >= today0);
    const unscheduled = wos.filter((w) => w.status === 'Open');
    const returned = c.jobs.filter((j) => j.status === 'Returned');
    const issued = kits.filter((k) => c.jobs.some((j) => (String(j.kit) === String(k._id) || (j.kits || []).some((x) => String(x) === String(k._id))) && ['Assigned', 'Started', 'Data Entered'].includes(j.status) && j.dateFrom < today1 && (j.dateTo || j.dateFrom) >= today0));
    return res.json({
      role,
      kpis: [
        { label: 'Open work orders', value: wos.filter((w) => !['Completed', 'Closed'].includes(w.status)).length, sub: `₹${Math.round(sum(wos.filter((w) => !['Completed', 'Closed'].includes(w.status)), 'value') / 1e5 * 10) / 10} L value`, to: '/workorders' },
        { label: 'Jobs today', value: todayJobs.length, sub: `${todayJobs.filter((j) => j.checkIn?.at).length} engineers on site`, to: '/jobs' },
        { label: 'Unscheduled WOs', value: unscheduled.length, sub: 'plan this week', to: '/schedule' },
        { label: 'Returned by QA', value: returned.length, sub: 'need correction', to: '/jobs?status=Returned' },
        { label: 'Kits available', value: `${kits.length - issued.length} / ${kits.length}`, sub: `${issued.length} issued`, to: '/refinstruments' },
      ],
      todayJobs: todayJobs.map((j) => ({ ...j, progress: `${new Set(j.readings.map((r) => String(r.asset))).size}/${j.assets.length}` })),
      engineers: engineers.map((e) => { const j = todayJobs.find((x) => x.engineers.some((y) => String(y._id) === String(e._id))); return { name: e.name, where: j ? `${j.client?.name}, ${j.site || ''}` : 'Office', status: j ? (j.checkIn?.at ? 'On site' : 'Travel') : 'Free' }; }),
      unscheduled: unscheduled.slice(0, 10),
      returned,
      kits: refs.filter((r) => r.kit).sort((a, b) => (a.days ?? 9999) - (b.days ?? 9999)).slice(0, 10),
    });
  }

  if (role === 'qa') {
    const queue = c.jobs.filter((j) => j.status === 'Submitted').sort((a, b) => new Date(a.updatedAt) - new Date(b.updatedAt));
    const approvedToday = await M.Certificate.countDocuments({ issueDate: { $gte: today0 } });
    const monthJobs = c.jobs.filter((j) => j.updatedAt >= c.m0);
    const returnedM = await M.Activity.countDocuments({ action: /^Returned/, at: { $gte: c.m0 } });
    const approvedJobs = c.jobs.filter((j) => j.qa?.at && j.qa.at >= c.m0 && j.checkOut?.at);
    const avgH = approvedJobs.length ? Math.round((sum(approvedJobs, (j) => (new Date(j.qa.at) - new Date(j.checkOut.at)) / 3600e3) / approvedJobs.length) * 10) / 10 : 0;
    const certs = await M.Certificate.find({ issueDate: { $gte: c.m0 } }).select('test pass').lean();
    const byTest = {}; certs.forEach((x) => { const t = (byTest[x.test] ||= { test: x.test, pass: 0, fail: 0 }); x.pass ? t.pass++ : t.fail++; });
    return res.json({
      role,
      kpis: [
        { label: 'Waiting for review', value: queue.length, sub: queue.length ? `oldest ${daysBetween(queue[0].updatedAt, c.now)} days` : '', to: '/qa' },
        { label: 'Approved today', value: approvedToday, sub: 'certificates', to: '/certificates' },
        { label: 'Returned (month)', value: returnedM, sub: monthJobs.length ? `${Math.round((returnedM / monthJobs.length) * 1000) / 10}% of jobs` : '' },
        { label: 'Avg. review time', value: `${avgH} h`, sub: 'target < 24 h' },
        { label: 'Failed results (month)', value: certs.filter((x) => !x.pass).length, sub: 'client informed' },
      ],
      queue: queue.map((j) => ({ ...j, fails: j.readings.filter((r) => !r.pass).length, items: new Set(j.readings.map((r) => String(r.asset))).size })),
      byTest: Object.values(byTest),
      refs: refs.sort((a, b) => (a.days ?? 9999) - (b.days ?? 9999)).slice(0, 8),
    });
  }

  if (role === 'accounts') {
    const bucket = (lo, hi) => sum(c.open.filter((i) => { const d = daysBetween(i.date, c.now); return d >= lo && d <= hi; }), 'balance');
    const byClient = {}; c.open.forEach((i) => { const k = i.client?.name || '—'; const b = (byClient[k] ||= { client: k, amount: 0, oldest: 0, invoice: i._id }); b.amount += i.balance; b.oldest = Math.max(b.oldest, daysBetween(i.date, c.now)); });
    const drafts = c.invoices.filter((i) => i.status === 'Draft');
    const pays = await M.Payment.find({}).populate('client', 'name').sort({ date: -1 }).limit(8).lean();
    const claims = await M.Expense.find({ kind: 'Claim', status: { $in: ['Pending', 'Ops Approved', 'Approved'] } }).populate('engineer', 'name').populate('job', 'number').lean();
    const issuedM = c.issued.filter((i) => i.date >= c.m0);
    const collM = sum(c.payments.filter((p) => p.date >= c.m0), 'amount');
    return res.json({
      role,
      kpis: [
        { label: 'Billed (month)', value: sum(issuedM, 'total'), money: true, sub: `${issuedM.length} invoices`, to: '/invoices' },
        { label: 'Collected (month)', value: collM, money: true, sub: '', to: '/payments' },
        { label: 'Outstanding', value: c.outstanding, money: true, sub: `₹${Math.round(c.out60).toLocaleString('en-IN')} > 60 d`, to: '/invoices?status=Issued,Part Paid,Overdue' },
        { label: 'Cert. issued, not billed', value: sum(drafts, (d) => d.certificates?.length || 0), sub: `₹${Math.round(sum(drafts, 'taxable')).toLocaleString('en-IN')}`, to: '/invoices?status=Draft' },
        { label: 'GST payable (month)', value: sum(issuedM, (i) => (i.cgst || 0) + (i.sgst || 0) + (i.igst || 0)), money: true, sub: 'due 20th next month' },
      ],
      ageing: [{ name: '0–30 days', value: bucket(0, 30) }, { name: '31–60 days', value: bucket(31, 60) }, { name: '61–90 days', value: bucket(61, 90) }, { name: '> 90 days', value: bucket(91, 1e6) }],
      topOutstanding: Object.values(byClient).sort((a, b) => b.amount - a.amount).slice(0, 6),
      readyToBill: drafts,
      payments: pays,
      claims,
    });
  }

  // engineer (web) – minimal
  res.json({ role, kpis: [] });
}

async function clientDash(req) {
  const cl = req.user.client;
  const [assets, certs, invoices, quotes, client] = await Promise.all([
    M.Asset.find({ client: cl }).lean(), M.Certificate.find({ client: cl, status: { $ne: 'Superseded' } }).lean(),
    M.Invoice.find({ client: cl, status: { $ne: 'Draft' } }).lean(), M.Quotation.find({ client: cl, status: { $in: ['Sent', 'Revised'] } }).lean(), M.Client.findById(cl).lean(),
  ]);
  const now = new Date();
  return {
    role: 'client', client: client?.name,
    kpis: [
      { label: 'My equipment / rooms', value: assets.length, sub: `${client?.sites?.length || 0} sites`, to: '/portal/equipment' },
      { label: 'Valid certificates', value: certs.filter((c) => c.nextDue && new Date(c.nextDue) >= now).length, to: '/portal/certificates' },
      { label: 'Due in 60 days', value: assets.filter((a) => a.nextDue && daysBetween(now, a.nextDue) >= 0 && daysBetween(now, a.nextDue) <= 60).length, to: '/portal/due' },
      { label: 'Overdue', value: assets.filter((a) => a.nextDue && new Date(a.nextDue) < now).length, sub: 'action needed', to: '/portal/due' },
    ],
    quotes, invoices: invoices.filter((i) => i.balance > 0),
  };
}

async function analytics(req, res) {
  const fy = fyStart();
  const [invoices, certs, jobs, assets, leads, quotes, expenses, engineers] = await Promise.all([
    M.Invoice.find({ status: { $nin: ['Draft', 'Cancelled'] }, date: { $gte: fy } }).populate('client', 'name').lean(),
    M.Certificate.find({ issueDate: { $gte: fy } }).select('test pass job').lean(),
    M.Job.find({ updatedAt: { $gte: monthsBack(1) } }).populate('engineers', 'name').lean(),
    M.Asset.find({ nextDue: { $ne: null, $gte: new Date(), $lte: new Date(Date.now() + 183 * 86400e3) } }).lean(),
    M.Lead.find({ createdAt: { $gte: fy } }).lean(),
    M.Quotation.find({ createdAt: { $gte: fy } }).lean(),
    M.Expense.find({ status: { $ne: 'Rejected' }, date: { $gte: fy } }).lean(),
    M.User.find({ role: 'engineer' }).lean(),
  ]);
  const revenue = sum(invoices, 'taxable');
  const byClient = {}; invoices.forEach((i) => { const k = i.client?.name || '—'; byClient[k] = (byClient[k] || 0) + (i.taxable || 0); });
  const wos = await M.WorkOrder.find({}).lean();
  const forecast = [];
  for (let k = 0; k < 6; k++) {
    const a = new Date(); a.setDate(1); a.setMonth(a.getMonth() + k); const b = new Date(a); b.setMonth(b.getMonth() + 1);
    const due = assets.filter((x) => new Date(x.nextDue) >= a && new Date(x.nextDue) < b);
    const val = sum(due, (x) => { const wo = wos.find((w) => w.assetLines?.some((l) => String(l.asset) === String(x._id))); const line = wo?.assetLines.find((l) => String(l.asset) === String(x._id)); return line ? wo.scope[line.line]?.rate || 0 : 0; });
    forecast.push({ month: a.toLocaleString('en-US', { month: 'short' }), value: val, count: due.length });
  }
  const m0 = startOfMonth();
  const perf = engineers.map((e) => {
    const js = jobs.filter((j) => j.engineers.some((x) => String(x._id) === String(e._id)) && j.updatedAt >= m0);
    const appr = js.filter((j) => j.qa?.at && j.checkOut?.at);
    return { name: e.name, jobs: js.length, tests: sum(js, (j) => j.readings.length), returned: js.filter((j) => j.status === 'Returned' || j.returnRemark).length, tat: appr.length ? Math.round((sum(appr, (j) => (new Date(j.qa.at) - new Date(j.checkOut.at)) / 86400e3) / appr.length) * 10) / 10 : null, claims: sum(expenses.filter((x) => String(x.engineer) === String(e._id) && x.date >= m0), 'amount') };
  });
  const dueLeads = leads.filter((l) => l.source === 'Due alert');
  const renewalRate = dueLeads.length ? Math.round((dueLeads.filter((l) => l.stage === 'Won').length / dueLeads.length) * 100) : null;
  const tatJobs = await M.Job.find({ 'qa.at': { $gte: fy } }).select('qa checkOut').lean();
  const tat = tatJobs.length ? Math.round((sum(tatJobs.filter((j) => j.checkOut?.at), (j) => (new Date(j.qa.at) - new Date(j.checkOut.at)) / 86400e3) / tatJobs.length) * 10) / 10 : null;
  const cost = sum(expenses, 'amount');
  const src = {}; leads.forEach((l) => { const s = (src[l.source] ||= { source: l.source, leads: 0, won: 0 }); s.leads++; if (l.stage === 'Won') s.won++; });
  const won = quotes.filter((q) => ['Approved', 'Converted'].includes(q.status)).length;
  res.json({
    kpis: [
      { label: 'FY revenue', value: revenue, money: true },
      { label: 'Avg. job value', value: invoices.length ? Math.round(revenue / invoices.length) : 0, money: true },
      { label: 'Renewal rate', value: renewalRate === null ? '—' : `${renewalRate}%`, sub: 'target 90%' },
      { label: 'Report TAT', value: tat === null ? '—' : `${tat} days`, sub: 'target < 7' },
      { label: 'Job margin', value: revenue ? `${Math.round(((revenue - cost) / revenue) * 100)}%` : '—', sub: 'invoice – expenses' },
    ],
    topClients: Object.entries(byClient).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 8),
    forecast, perf, leadSources: Object.values(src),
    quoteWinLoss: { total: quotes.length, won, lost: leads.filter((l) => l.stage === 'Lost').length },
    lostReasons: Object.entries(leads.filter((l) => l.stage === 'Lost').reduce((a, l) => { a[l.lostReason || 'Not given'] = (a[l.lostReason || 'Not given'] || 0) + 1; return a; }, {})).map(([name, value]) => ({ name, value })),
    failed: certs.filter((c) => !c.pass).length,
    expensesByCat: Object.entries(expenses.reduce((a, e) => { a[e.category || 'Other'] = (a[e.category || 'Other'] || 0) + (e.amount || 0); return a; }, {})).map(([name, value]) => ({ name, value })),
  });
}

module.exports = { dashboard, analytics };
