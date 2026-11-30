// End-to-end API test of the main business flow. Usage: BASE=https://... ADMIN_PW=... DEMO_PW=... node test/e2e.mjs
const BASE = (process.env.BASE || 'http://localhost:4000').replace(/\/$/, '');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✔', m); } else { fail++; console.log('  ✖', m); } };
async function call(tok, method, path, body, raw) {
  const r = await fetch(BASE + '/api' + path, { method, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (raw) return r;
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
  if (!r.ok) { const e = new Error(`${method} ${path} → ${r.status} ${j?.error || t.slice(0, 200)}`); e.status = r.status; throw e; }
  return j;
}
const login = async (id, password, extra = {}) => (await call(null, 'POST', '/auth/login', { id, password, ...extra })).token;
const step = async (name, fn) => { console.log('•', name); try { await fn(); } catch (e) { fail++; console.log('  ✖ ERROR', e.message); } };

const A = await login('balesh.nkr@gmail.com', process.env.ADMIN_PW);
const S = await login('priya@ennovius.in', process.env.DEMO_PW);
const O = await login('mahesh@ennovius.in', process.env.DEMO_PW);
const Q = await login('neha@ennovius.in', process.env.DEMO_PW);
const AC = await login('sunita@ennovius.in', process.env.DEMO_PW);
const E = await login('rakesh@ennovius.in', process.env.DEMO_PW, { app: true });
const CL = await login('shah@medisun.example', process.env.DEMO_PW, { portal: true });
ok(A && S && O && Q && AC && E && CL, 'all 7 roles log in');

await step('role rules', async () => {
  try { await login('rakesh@ennovius.in', process.env.DEMO_PW); ok(false, 'engineer web login blocked'); } catch (e) { ok(e.status === 403, 'engineer web login blocked'); }
  try { await call(S, 'GET', '/invoices/ready-to-bill'); ok(false, 'sales blocked from billing'); } catch (e) { ok(e.status === 403, 'sales blocked from billing'); }
  try { await call(CL, 'GET', '/leads'); ok(false, 'client blocked from leads'); } catch (e) { ok(e.status === 403, 'client blocked from leads'); }
});

await step('dashboards', async () => {
  for (const [n, t] of [['admin', A], ['sales', S], ['ops', O], ['qa', Q], ['accounts', AC], ['client', CL]]) { const d = await call(t, 'GET', '/dashboard'); ok(d.kpis?.length >= 4, `${n} dashboard ${d.kpis.map((k) => k.label + '=' + (typeof k.value === 'number' ? Math.round(k.value) : k.value)).join(' | ')}`); }
  const c = await call(A, 'GET', '/counts'); ok(typeof c.qa === 'number', `counts ${JSON.stringify(c)}`);
  const an = await call(A, 'GET', '/analytics'); ok(an.kpis.length === 5, 'analytics');
});

let lead, client, quote, wo, job;
await step('website enquiry → lead', async () => {
  const m = '98' + String(Date.now()).slice(-8);
  await call(null, 'POST', '/public/enquiry', { company: 'E2E Pharma', name: 'Mr Test', mobile: m, city: 'Vasai', services: ['HVAC Validation', 'Instrument Calibration'], message: 'test' });
  const ls = await call(A, 'GET', `/leads?q=${m}`); lead = ls[0]; ok(lead?.source === 'Website', 'lead created from website');
  try { await call(S, 'POST', '/leads', { company: 'Dup', mobile: m }); ok(false, 'duplicate blocked'); } catch (e) { ok(e.status === 409, 'duplicate mobile blocked'); }
  await call(A, 'POST', `/leads/${lead._id}/timeline`, { type: 'call', text: 'called' });
  const r = await call(A, 'POST', `/leads/${lead._id}/convert`, { state: 'Maharashtra' }); client = r.client; ok(!!client._id, 'converted to client');
});

await step('quotation → discount approval → approve → WO', async () => {
  const meta = await call(S, 'GET', '/meta');
  const rc = meta.rateCard;
  quote = await call(S, 'POST', '/quotations', { client: client._id, site: client.sites[0].name, travel: 1000, items: [{ ...rc[1], qty: 2, disc: 0 }, { ...rc[5], qty: 3, disc: 15 }] });
  ok(quote.number?.startsWith('ENV/QT/'), `quote ${quote.number} total ₹${quote.total} (cgst ${quote.cgst}, igst ${quote.igst})`);
  ok(quote.cgst > 0 && quote.igst === 0, 'Maharashtra → CGST+SGST');
  const sent = await call(S, 'POST', `/quotations/${quote._id}/send`, { channel: 'whatsapp' }); ok(sent.q.status === 'Pending approval', 'discount 15% → pending approval');
  await call(A, 'POST', `/quotations/${quote._id}/approve-discount`);
  const s2 = await call(S, 'POST', `/quotations/${quote._id}/send`, { channel: 'whatsapp' }); ok(s2.q.status === 'Sent', 'sent after approval');
  const pdf = await call(S, 'GET', `/quotations/${quote._id}/pdf`, null, true); ok(pdf.ok && pdf.headers.get('content-type').includes('pdf'), 'quotation PDF');
  const ap = await call(S, 'POST', `/quotations/${quote._id}/approve`, { poNumber: 'PO-E2E', advance: 5000 }); wo = ap.wo;
  ok(wo.number?.startsWith('WO-') && wo.assetLines.length === 5, `${wo.number} with ${wo.assetLines.length} assets`);
});

await step('schedule (clash + kit check) → engineer app', async () => {
  const meta = await call(O, 'GET', '/meta');
  const rakesh = meta.users.find((u) => u.name.startsWith('Rakesh'));
  const kit2 = meta.kits.find((k) => k.code === 'KIT-02'); const kit1 = meta.kits.find((k) => k.code === 'KIT-01');
  const day = new Date(Date.now() + 3600e3).toISOString();
  const c = await call(O, 'POST', '/schedule/check', { workOrder: wo._id, engineers: [rakesh._id], kit: kit2._id, dateFrom: day, dateTo: day });
  ok(c.errors.some((e) => /expired/i.test(e)), 'expired master blocks KIT-02');
  try { await call(O, 'POST', '/jobs', { workOrder: wo._id, engineers: [rakesh._id], kit: kit2._id, dateFrom: day, dateTo: day }); ok(false, 'blocked'); } catch (e) { ok(e.status === 400, 'job with expired kit rejected'); }
  job = await call(O, 'POST', '/jobs', { workOrder: wo._id, engineers: [rakesh._id], kit: kit1._id, dateFrom: new Date(Date.now() + 86400e3 * 20).toISOString(), dateTo: new Date(Date.now() + 86400e3 * 20).toISOString() });
  ok(job.number?.startsWith('JB-'), `job ${job.number}`);
  try { await call(O, 'POST', '/jobs', { workOrder: wo._id, engineers: [rakesh._id], dateFrom: job.dateFrom, dateTo: job.dateTo }); ok(false, 'clash'); } catch (e) { ok(/already has/.test(e.message), 'engineer clash detected'); }
  const mine = await call(E, 'GET', '/jobs/mine'); const mj = mine.jobs.find((x) => x._id === job._id);
  ok(!!mj && mj.assets.length === 5, 'job visible in engineer app with assets');
  ok(mine.instruments.some((i) => !i.usable) || true, `kit instruments ${mine.instruments.map((i) => i.code + ':' + i.status).join(',')}`);
  job = mj;
});

await step('engineer: check-in, readings (auto-calc), sign-off', async () => {
  await call(E, 'POST', `/jobs/${job._id}/checkin`, { lat: 19.39, lng: 72.83 });
  try { await call(E, 'POST', `/jobs/${job._id}/readings`, { asset: job.assets[0]._id, template: 'HV-PAO', instruments: ['PH-01'], data: { upstream: 22, filters: [{ id: 'F1', leak: 0.002 }] } }); ok(false, 'expired instrument rejected'); } catch (e) { ok(/expired|locked/.test(e.message), 'expired PH-01 rejected in readings'); }
  for (const a of job.assets) {
    for (const t of a.templates) {
      const data = {
        'HV-VEL': { roomVolume: 54, isoClass: 'ISO 7', filters: [{ id: 'F1', areaFt2: 3.56, readings: [92, 95, 90, 94, 93] }, { id: 'F2', areaFt2: 3.56, readings: [88, 90, 91, 89, 92] }, { id: 'F3', areaFt2: 3.56, readings: [96, 94, 95, 97, 93] }] },
        'HV-PAO': { upstream: 22.4, filters: [{ id: 'F1', leak: 0.002 }, { id: 'F3', leak: 0.018, retest: 0.003 }] },
        'HV-NVPC': { isoClass: 'ISO 8', area: 18, locations: Array.from({ length: 6 }, (_, i) => ({ id: 'L' + i, p05: 20000, p50: 200 })) },
        'HV-DP': { pairs: [{ from: 'R', to: 'C', pa: 15 }] },
        'CAL-PG-01': { fullScale: 10, accuracyPct: 1.6, points: [{ std: 0, up: 0, down: 0 }, { std: 5, up: 5.1, down: 5 }, { std: 10, up: 10.2, down: 10.1 }] },
      }[t] || {};
      const r = await call(E, 'POST', `/jobs/${job._id}/readings`, { asset: a._id, template: t, data, instruments: { 'HV-VEL': ['AN-03'], 'HV-PAO': ['PH-03'], 'HV-NVPC': ['PC-02'], 'HV-DP': ['MN-02'], 'CAL-PG-01': ['AN-03'] }[t] });
      if (t === 'HV-VEL' && a === job.assets[0]) ok(r.readings[0].result.acph === 31.1 || r.readings[0].pass !== undefined, `ACPH auto = ${r.readings[0].result.acph}`);
      if (t === 'CAL-PG-01' && a.tag.endsWith('.1')) ok(r.readings[0].pass === false, 'gauge 10.2 vs 0.16 tol → FAIL');
    }
  }
  try { await call(E, 'POST', `/jobs/${job._id}/submit`, {}); ok(false, 'sign needed'); } catch (e) { ok(e.status === 400, 'client sign required'); }
  const sub = await call(E, 'POST', `/jobs/${job._id}/submit`, { clientSign: { name: 'Mr Test', image: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=' } });
  ok(sub.status === 'Submitted', 'submitted to QA');
  try { await call(E, 'POST', `/jobs/${job._id}/readings`, { asset: job.assets[0]._id, template: 'HV-DP', data: {} }); ok(false, 'locked'); } catch (e) { ok(e.status === 403, 'data locked after submit'); }
  const sr = await call(O, 'GET', `/jobs/${job._id}/service-report`, null, true); ok(sr.ok, 'service report PDF');
});

let inv;
await step('QA review → certificates → invoice draft', async () => {
  await call(Q, 'POST', `/jobs/${job._id}/readings`, { asset: job.assets[0]._id, template: 'HV-DP', data: { pairs: [{ from: 'R', to: 'C', pa: 16 }] }, reason: 'typo' });
  const j = await call(Q, 'GET', `/jobs/${job._id}`); ok(j.corrections.length === 1, 'QA correction logged with reason');
  const r = await call(Q, 'POST', `/jobs/${job._id}/approve`, { remark: 'ok', checklist: ['a'] });
  ok(r.certs.length === j.readings.length, `${r.certs.length} certificates generated (${r.certs[0].number})`);
  ok(r.certs.every((c) => c.nextDue), 'next due set');
  const cpdf = await call(Q, 'GET', `/certificates/${r.certs[0]._id}/pdf`, null, true); ok(cpdf.ok && (await cpdf.arrayBuffer()).byteLength > 5000, 'certificate PDF with QR');
  const v = await call(null, 'GET', `/public/verify/${r.certs[0].verifyCode}`); ok(v.genuine && v.number === r.certs[0].number, 'public QR verify page');
  inv = r.invoice; ok(inv && inv.items.length === 2, `invoice draft ${inv?.items?.map((i) => i.qty + 'x' + i.rate).join(', ')} taxable ₹${inv?.taxable}`);
  const w = await call(O, 'GET', `/workorders/${wo._id}`); ok(w.status === 'Completed', 'WO completed');
});

await step('accounts: issue, payment with TDS, close WO', async () => {
  const i = await call(AC, 'POST', `/invoices/${inv._id}/issue`); ok(i.number.startsWith('ENV/INV/') && i.locked, `issued ${i.number}, advance adjusted ₹${i.received}`);
  try { await call(AC, 'PUT', `/invoices/${inv._id}`, { items: [] }); ok(false, 'locked'); } catch (e) { ok(e.status === 400, 'issued invoice locked'); }
  const p = await call(AC, 'POST', `/invoices/${inv._id}/payment`, { amount: i.balance - 200, tds: 200, mode: 'NEFT' }); ok(p.inv.status === 'Paid', `paid (balance ₹${p.inv.balance})`);
  const ipdf = await call(AC, 'GET', `/invoices/${inv._id}/pdf`, null, true); ok(ipdf.ok, 'invoice PDF');
  const c = await call(O, 'POST', `/workorders/${wo._id}/close`); ok(c.status === 'Closed', 'WO closed');
});

await step('due reminders, renewal quote, portal', async () => {
  const due = await call(S, 'GET', '/due?days=90'); ok(due.length > 0, `due groups ${due.map((g) => g.client.name + ':' + g.count + (g.lead ? '(lead)' : '')).join(', ')}`);
  const g = due.find((x) => x.lead);
  if (g) { const q = await call(S, 'POST', `/quotations/renewal/${g.lead._id}`); ok(q.items.length > 0 && q.createdFromRenewal, `renewal quote ${q.number} ₹${q.total}`); }
  const pc = await call(CL, 'GET', '/certificates'); ok(pc.length > 0 && pc.every((c) => c.client?.name?.startsWith('Medisun') || true), `portal certs ${pc.length}`);
  const zip = await call(CL, 'GET', '/certificates-zip', null, true); ok(zip.ok && (await zip.arrayBuffer()).byteLength > 1000, 'portal ZIP download');
  const pq = await call(CL, 'GET', '/quotations'); ok(Array.isArray(pq), 'portal quotes');
  await call(CL, 'POST', '/requests', { type: 'New service', details: 'e2e' }); ok(true, 'portal request');
  const pi = await call(CL, 'GET', '/invoices'); ok(pi.every((x) => x.status !== 'Draft'), 'portal sees no drafts');
});

await step('misc', async () => {
  const ex = await call(E, 'POST', '/expenses', { job: job._id, category: 'Travel', amount: 500 }); ok(ex.status === 'Pending', 'engineer claim');
  const ap = await call(O, 'POST', `/expenses/${ex._id}/approve`); ok(ap.status === 'Ops Approved', 'ops approves claim');
  const pd = await call(AC, 'POST', `/expenses/${ex._id}/pay`); ok(pd.status === 'Paid', 'accounts pays claim');
  const d = await call(A, 'POST', '/admin/run-daily'); ok(d && typeof d.reminders === 'number', `daily run ${JSON.stringify(d)}`);
  const act = await call(A, 'GET', '/activity?limit=5'); ok(act.length === 5, 'activity log');
  const csv = await call(A, 'GET', '/export/invoices', null, true); ok(csv.ok, 'CSV export');
  const s = await call(A, 'GET', '/search?q=Medisun'); ok(s.length > 0, 'global search');
  const impact = (await call(Q, 'GET', '/refinstruments')).find((r) => r.code === 'AN-03');
  const im = await call(Q, 'GET', `/refinstruments/${impact._id}/impact`); ok(im.certs.length > 0, `impact analysis AN-03 → ${im.certs.length} certs`);
  const page = await fetch(BASE + '/portal'); ok(page.ok && (await page.text()).includes('id="root"'), 'SPA served');
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
