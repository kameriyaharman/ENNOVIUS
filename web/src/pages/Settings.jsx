import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { post, put } from '../api';
import { Btn, Card, F, Page, Table, Tabs, useApp, useFetch } from '../ui';

const ROLE_N = { admin: 'Super Admin', sales: 'Sales', ops: 'Operations', engineer: 'Engineer', qa: 'QA', accounts: 'Accounts', client: 'Client' };

export default function Settings() {
  const { user, toast, reload: reloadMeta } = useApp();
  const [sp] = useSearchParams();
  const { data: s, reload } = useFetch('/settings');
  const [tab, setTab] = useState(sp.get('tab') === 'password' ? 'Password' : user.role === 'qa' ? 'Test templates' : 'Company');
  const [v, setV] = useState(null);
  useEffect(() => { if (s) setV(JSON.parse(JSON.stringify(s))); }, [s]);
  const admin = user.role === 'admin';
  const save = async (key) => { await put(`/settings/${key}`, { value: v[key] }); toast('Saved'); reload(); reloadMeta(); };
  const tabs = admin ? ['Company', 'Rate card', 'Test templates', 'Validity & numbering', 'Reminders', 'Roles & permissions', 'WhatsApp / Email', 'Integrations', 'Password'] : user.role === 'qa' ? ['Test templates', 'Password'] : ['Password'];
  return (
    <Page title="Settings" crumb="Admin controls everything without developer help — new test, new rate, new format">
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      {tab === 'Password' && <Password />}
      {!v ? (tab !== 'Password' && <div className="empty">Loading…</div>) : <>
        {tab === 'Company' && <Card><div className="form">{Object.keys(v.company).map((k) => <F key={k} label={k} v={v.company[k]} set={(x) => setV({ ...v, company: { ...v.company, [k]: x } })} full={k === 'address' || k === 'bank'} />)}</div>
          <h3 style={{ marginTop: 12 }}>Service groups</h3><textarea className="in" rows={4} value={v.services.join('\n')} onChange={(e) => setV({ ...v, services: e.target.value.split('\n') })} />
          <h3 style={{ marginTop: 12 }}>Quotation terms (template)</h3><textarea className="in" rows={6} value={v.terms.join('\n')} onChange={(e) => setV({ ...v, terms: e.target.value.split('\n') })} />
          <div className="row" style={{ marginTop: 10 }}><Btn cls="pri" onClick={async () => { await save('company'); await put('/settings/services', { value: v.services.filter(Boolean) }); await put('/settings/terms', { value: v.terms.filter(Boolean) }); }}>Save</Btn></div></Card>}
        {tab === 'Rate card' && <Card flush title="Rate card per service / unit" actions={<><button className="btn sm" onClick={() => setV({ ...v, rateCard: [...v.rateCard, { service: '', description: '', unit: 'Nos', rate: 0, templates: [] }] })}>+ Rate</button><Btn cls="sm pri" onClick={() => save('rateCard')}>Save</Btn></>}>
          <Table dense rows={v.rateCard} cols={[{ h: 'Service', r: (r, i) => <input className="in sm" value={r.service} onChange={(e) => { const a = [...v.rateCard]; a[i] = { ...r, service: e.target.value }; setV({ ...v, rateCard: a }); }} /> }, { h: 'Description', r: (r, i) => <input className="in sm" style={{ minWidth: 320 }} value={r.description} onChange={(e) => { const a = [...v.rateCard]; a[i] = { ...r, description: e.target.value }; setV({ ...v, rateCard: a }); }} /> }, { h: 'Unit', r: (r, i) => <input className="in sm" style={{ width: 70 }} value={r.unit} onChange={(e) => { const a = [...v.rateCard]; a[i] = { ...r, unit: e.target.value }; setV({ ...v, rateCard: a }); }} /> }, { h: 'Rate ₹', r: (r, i) => <input className="in sm" type="number" style={{ width: 90 }} value={r.rate} onChange={(e) => { const a = [...v.rateCard]; a[i] = { ...r, rate: Number(e.target.value) }; setV({ ...v, rateCard: a }); }} /> }, { h: 'Templates', r: (r, i) => <input className="in sm" value={(r.templates || []).join(', ')} onChange={(e) => { const a = [...v.rateCard]; a[i] = { ...r, templates: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) }; setV({ ...v, rateCard: a }); }} /> }, { h: '', r: (_, i) => <button className="btn sm ghost" onClick={() => setV({ ...v, rateCard: v.rateCard.filter((__, j) => j !== i) })}>✕</button> }]} /></Card>}
        {tab === 'Test templates' && <Templates v={v} setV={setV} save={() => save('templates')} />}
        {tab === 'Validity & numbering' && <Card title="Numbering series (by FY)" actions={<Btn cls="sm pri" onClick={() => save('numbering')}>Save</Btn>}>
          <div className="form">{Object.keys(v.numbering).map((k) => <F key={k} label={k} v={v.numbering[k]} set={(x) => setV({ ...v, numbering: { ...v.numbering, [k]: x } })} />)}</div>
          <p className="small muted">Tokens: {'{FY}'} → 26-27, {'{####}'} → running no., {'{YYMM}'} → 2611, {'{PREFIX}'} → HV / CA / MP / CA-V / PS / CSV (from the test template). Validity per test is set in Test templates; next due = test date + validity.</p></Card>}
        {tab === 'Reminders' && <Card title="Reminder rules" actions={<Btn cls="sm pri" onClick={() => save('reminders')}>Save</Btn>}><div className="form">
          <F label="Due reminders — days before (comma)" v={v.reminders.dueDays.join(', ')} set={(x) => setV({ ...v, reminders: { ...v.reminders, dueDays: x.split(',').map(Number).filter((n) => !isNaN(n)) } })} />
          <F label="Master instrument alerts — days before" v={v.reminders.refDays.join(', ')} set={(x) => setV({ ...v, reminders: { ...v.reminders, refDays: x.split(',').map(Number).filter((n) => !isNaN(n)) } })} />
          <F label="Invoice overdue reminders — days after due" v={v.reminders.invoiceOverdueDays.join(', ')} set={(x) => setV({ ...v, reminders: { ...v.reminders, invoiceOverdueDays: x.split(',').map(Number).filter((n) => !isNaN(n)) } })} />
          <F label="Quote discount needing Admin approval above (%)" type="number" v={v.reminders.discountApprovalAbove} set={(x) => setV({ ...v, reminders: { ...v.reminders, discountApprovalAbove: x } })} />
        </div><p className="small muted">Automations run every day at 7:00 AM IST (and on demand from the Director dashboard).</p></Card>}
        {tab === 'Roles & permissions' && <Card flush title="Access matrix (full = add/edit · view = read only · own = own records)"><Table dense rows={Object.entries(v.matrix).map(([m, r]) => ({ m, ...r }))} cols={[{ h: 'Module', k: 'm' }, ...Object.keys(ROLE_N).map((r) => ({ h: ROLE_N[r], r: (row) => (row[r] === 'full' ? '✔' : row[r] || '—') }))]} /><p className="small muted" style={{ padding: '0 14px' }}>Every add/edit/delete/approve/login is written to the Activity Log (cannot be edited or deleted). Custom roles can be added by extending this matrix in the server.</p></Card>}
        {tab === 'WhatsApp / Email' && <Card><p>All WhatsApp, email and SMS messages go to an outbox first (see below). To send them for real, add these variables on the server (Railway → Variables):</p><Table dense rows={[{ k: 'WHATSAPP_TOKEN', d: 'WhatsApp Business Cloud API permanent token' }, { k: 'WHATSAPP_PHONE_ID', d: 'Phone number ID from Meta Business' }, { k: 'SMTP_URL', d: 'smtp://user:pass@host:587 for email' }, { k: 'SMS_API_KEY', d: 'SMS gateway (for OTP login)' }]} cols={[{ h: 'Variable', k: 'k' }, { h: 'What', k: 'd' }]} /><Outbox /></Card>}
        {tab === 'Integrations' && <Card>
          <h3>Website form → Lead</h3><p className="small">POST JSON to <code>{location.origin}/api/public/enquiry</code> with company, name, mobile, email, city, services, message, source. The Ennovius landing page already uses this.</p>
          <h3>Meta lead ads / IndiaMART</h3><p className="small">Point a Zapier/Make webhook or IndiaMART Push API to the same endpoint with <code>source: "Meta ads"</code> or <code>"IndiaMART"</code>. Duplicates are merged by mobile.</p>
          <h3>Tally / Excel export</h3><p className="small">Accounts › Invoices › Export gives CSV for sales & receipts (opens in Excel; import via Tally's Excel utility).</p>
        </Card>}
      </>}
    </Page>
  );
}

function Templates({ v, setV, save }) {
  const [i, setI] = useState(0);
  const t = v.templates[i];
  const up = (k, x) => { const a = [...v.templates]; a[i] = { ...t, [k]: x }; setV({ ...v, templates: a }); };
  return (
    <div className="grid g12">
      <Card flush title="Test templates" actions={<span className="row"><button className="btn sm" onClick={() => { if (!t) return; const code = window.prompt('New template code (e.g. HV-VEL-2)', `${t.code}-2`); if (!code) return; if (v.templates.some((x) => x.code === code)) return alert('Code already exists'); setV({ ...v, templates: [...v.templates, { ...JSON.parse(JSON.stringify(t)), code, name: `${t.name} (copy)` }] }); setI(v.templates.length); }}>Duplicate selected</button>
        <button className="btn sm pri" onClick={() => { const code = window.prompt('New template code (short, unique — e.g. CAL-FL-01)'); if (!code) return; if (v.templates.some((x) => x.code === code)) return alert('Code already exists'); setV({ ...v, templates: [...v.templates, { code, name: 'New test', service: '', calc: 'checks', standard: '', validityMonths: 12, prefix: code.split('-')[0], limits: {} }] }); setI(v.templates.length); }}>+ New template</button></span>}><Table dense rows={v.templates} onRow={(r) => setI(v.templates.indexOf(r))} cols={[{ h: 'Template', r: (r) => <b>{r.code}</b> }, { h: 'Name', k: 'name' }, { h: 'Validity', r: (r) => `${r.validityMonths} M` }]} /></Card>
      {t && <Card title={`Edit template — ${t.code}`} actions={<Btn cls="sm pri" onClick={save}>Save templates</Btn>}>
        <div className="form">
          <F label="Template name" v={t.name} set={(x) => up('name', x)} /><F label="Service" v={t.service} set={(x) => up('service', x)} />
          <F label="Standard" v={t.standard} set={(x) => up('standard', x)} /><F label="Validity (months)" type="number" v={t.validityMonths} set={(x) => up('validityMonths', x)} />
          <F label="Certificate prefix" v={t.prefix} set={(x) => up('prefix', x)} />
          <F label="Calculation engine / report layout" type="select" v={t.calc} set={(x) => up('calc', x)} options={[['velocity', 'Air velocity & ACPH'], ['pao', 'Filter leak (PAO)'], ['nvpc', 'Particle count (ISO 14644)'], ['recovery', 'Recovery'], ['dp', 'Differential pressure'], ['luxsound', 'Lux / sound'], ['calibration', 'Instrument calibration (UUC / Asc-Desc / Set-Reset)'], ['mapping', 'Temp & RH mapping / equipment / autoclave (F0)'], ['checks', 'Parameter checks (limits per parameter)'], ['checklist', 'Checklist (CSV / PLC, yes / no)']]} />
          <label className="f full"><span>Acceptance limits (JSON — e.g. maxLeak, acphMin, checks)</span><textarea className="in" rows={8} style={{ fontFamily: 'monospace', fontSize: 12 }} defaultValue={JSON.stringify(t.limits || {}, null, 2)} key={t.code} onBlur={(e) => { try { up('limits', JSON.parse(e.target.value)); } catch { alert('Invalid JSON'); } }} /></label>
        </div>
        <p className="small muted">New format = new template: pick the calculation engine that matches the test, set validity, prefix and limits, Save, then add it to a rate-card line (Settings › Rate card › Templates) so quotations / work orders create this test. The report is printed in the Ennovius layout of that engine. Limits shown are typical values; QA must confirm per SOP.</p>
      </Card>}
    </div>
  );
}

function Outbox() {
  const { data } = useFetch('/notifications/outbox');
  return <><h3 style={{ marginTop: 14 }}>Outbox (last 200)</h3><Table dense rows={data} cols={[{ h: 'When', r: (n) => new Date(n.createdAt).toLocaleString('en-GB') }, { h: 'Channel', k: 'channel' }, { h: 'To', k: 'to' }, { h: 'Message', r: (n) => <span className="small">{n.body?.slice(0, 140)}</span> }, { h: 'Status', k: 'status' }]} /></>;
}

function Password() {
  const { toast } = useApp();
  const [o, setO] = useState(''); const [n, setN] = useState('');
  return <Card title="Change password" className="" ><div className="form" style={{ maxWidth: 520 }}><F label="Current password" type="password" v={o} set={setO} /><F label="New password (min 8)" type="password" v={n} set={setN} /></div><div style={{ marginTop: 10 }}><Btn cls="pri" onClick={async () => { await post('/auth/password', { old: o, new: n }); toast('Password changed'); setO(''); setN(''); }}>Change password</Btn></div></Card>;
}
