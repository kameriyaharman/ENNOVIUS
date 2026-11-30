import React, { useState } from 'react';
import { NavLink, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { fileUrl, openFile, post } from '../api';
import Login from './Login';
import { Badge, Btn, Card, DueBadge, F, Kpis, Modal, Page, Table, dt, initials, inr, useApp, useFetch, useForm } from '../ui';

export default function Portal({ onLogin }) {
  const { user, logout } = useApp();
  if (!user) return <Login portal onLogin={onLogin} />;
  if (user.role !== 'client') return <div className="page"><h1>Client Portal</h1><p>You are logged in as staff. <a href="/">Open CRM →</a> or <a onClick={logout}>logout</a> to use a client login.</p></div>;
  return (
    <div className="app">
      <aside className="side">
        <div className="brand"><div className="logo">E</div><div><b>ENNOVIUS</b><small>Client Portal</small></div></div>
        <div className="grp">MY PORTAL</div>
        {[['/portal', 'Dashboard'], ['/portal/equipment', 'My Equipment'], ['/portal/certificates', 'Certificates'], ['/portal/due', 'Upcoming Due'], ['/portal/request', 'Raise Request'], ['/portal/quotations', 'Quotations'], ['/portal/invoices', 'Invoices'], ['/portal/support', 'Support']].map(([to, l]) => <NavLink key={to} to={to} end={to === '/portal'} className={({ isActive }) => (isActive ? 'active' : '')}>{l}</NavLink>)}
      </aside>
      <div className="main">
        <div className="top"><div style={{ flex: 1 }} /><div style={{ textAlign: 'right', lineHeight: 1.2 }}><div className="bold">{user.name}</div><div className="small muted">Client Portal</div></div><div className="avatar" onClick={logout} title="Logout">{initials(user.name)}</div></div>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/equipment" element={<Equipment />} />
          <Route path="/certificates" element={<Certs />} />
          <Route path="/due" element={<DueP />} />
          <Route path="/request" element={<RequestP />} />
          <Route path="/quotations" element={<Quotes />} />
          <Route path="/invoices" element={<Invs />} />
          <Route path="/support" element={<Support />} />
          <Route path="*" element={<Navigate to="/portal" />} />
        </Routes>
      </div>
    </div>
  );
}

function Home() {
  const { data: d } = useFetch('/dashboard');
  const { data: due } = useFetch('/due?days=90');
  const { data: certs } = useFetch('/certificates?limit=6');
  const nav = useNavigate();
  if (!d) return <div className="empty">Loading…</div>;
  return (
    <Page title={`Welcome, ${d.client}`} crumb="Audit-ready records 24×7">
      <Kpis items={d.kpis.map((k) => ({ ...k, to: k.to }))} />
      <div className="grid g2">
        <Card title="Upcoming due" flush actions={<button className="btn sm" onClick={() => nav('/portal/due')}>All →</button>}><DueTable rows={(due || []).slice(0, 5)} /></Card>
        <Card title="Quotations awaiting you" flush><Table rows={d.quotes} onRow={() => nav('/portal/quotations')} cols={[{ h: 'Quote', k: 'number' }, { h: 'Value', r: (q) => inr(q.total), num: true }, { h: '', r: () => <span className="btn sm pri">Approve</span> }]} empty="Nothing pending" /></Card>
        <Card title="Latest certificates" flush><Table rows={certs} cols={[{ h: 'Cert no.', k: 'number' }, { h: 'Asset', k: 'assetTag' }, { h: 'Test', k: 'test' }, { h: 'Valid till', r: (c) => dt(c.nextDue) }, { h: '', r: (c) => <button className="btn sm" onClick={() => openFile(`/certificates/${c._id}/pdf`)}>⬇ PDF</button> }]} /></Card>
        <Card title="Invoices outstanding" flush><Table rows={d.invoices} cols={[{ h: 'Invoice', k: 'number' }, { h: 'Amount', r: (i) => inr(i.balance), num: true }, { h: 'Due', r: (i) => dt(i.dueDate) }, { h: 'Status', r: (i) => <Badge s={i.status} /> }]} empty="All paid 👍" /></Card>
      </div>
    </Page>
  );
}

function DueTable({ rows }) {
  const { toast } = useApp();
  return <Table rows={rows} cols={[{ h: 'Assets', r: (g) => `${g.count} item(s)` }, { h: 'Site', k: 'site' }, { h: 'Service', k: 'service' }, { h: 'Due', r: (g) => <span className={g.days < 0 ? 'bad-t bold' : ''}>{g.days < 0 ? 'Overdue' : dt(g.earliest)}</span> }, { h: '', r: (g) => <Btn cls="sm pri" onClick={async () => { await post('/portal/due/confirm', { site: g.site, service: g.service }); toast('Request sent to Ennovius — they will confirm the visit date'); }}>{g.days < 0 ? 'Request visit' : 'Confirm date'}</Btn> }]} empty="Nothing due" />;
}

function Equipment() {
  const [q, setQ] = useState('');
  const { data } = useFetch(`/assets?q=${encodeURIComponent(q)}`, [q]);
  return <Page title="My Equipment / Rooms" actions={<a className="btn" href={fileUrl('/assets?limit=2000')} onClick={(e) => { e.preventDefault(); exportCsv(data); }}>Export asset list (Excel)</a>}>
    <input className="in" style={{ width: 260, marginBottom: 10 }} placeholder="Search tag, room…" value={q} onChange={(e) => setQ(e.target.value)} />
    <Card flush><Table rows={data} cols={[{ h: 'Tag', k: 'tag' }, { h: 'Asset', k: 'name' }, { h: 'Type', k: 'type' }, { h: 'Site', k: 'site' }, { h: 'Area', k: 'area' }, { h: 'Last done', r: (a) => dt(a.lastDone) }, { h: 'Next due', r: (a) => dt(a.nextDue) }, { h: 'Cert', k: 'lastCertNo' }, { h: '', r: (a) => <DueBadge date={a.nextDue} /> }]} /></Card>
  </Page>;
}
function exportCsv(rows = []) {
  const cols = ['tag', 'name', 'type', 'site', 'area', 'make', 'serial', 'range', 'frequencyMonths', 'lastDone', 'nextDue', 'lastCertNo'];
  const csv = '﻿' + [cols.join(','), ...rows.map((r) => cols.map((c) => `"${String(r[c] ?? '').replace(/"/g, '""')}"`).join(','))].join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'my-assets.csv'; a.click();
}
function Certs() {
  const [q, setQ] = useState('');
  const { data: reports } = useFetch(`/reports?q=${encodeURIComponent(q)}`, [q]);
  const { data } = useFetch(`/certificates?q=${encodeURIComponent(q)}`, [q]);
  return <Page title="Certificates" crumb="Search by tag no., room or cert no." actions={<button className="btn pri" onClick={() => openFile('/certificates-zip')}>⬇ Download all (ZIP) for audit</button>}>
    <input className="in" style={{ width: 280, marginBottom: 10 }} placeholder="Search tag no., room, report / cert no." value={q} onChange={(e) => setQ(e.target.value)} />
    <Card flush title="Reports" className="mb"><Table rows={reports} cols={[{ h: 'Report No.', r: (r) => <b>{r.reportNo}</b> }, { h: 'Site', k: 'site' }, { h: 'AHU / Equipment', k: 'group' }, { h: 'Service', k: 'service' }, { h: 'Tests', k: 'tests', num: true }, { h: 'Test date', r: (r) => dt(r.testDate) }, { h: 'Valid till', r: (r) => dt(r.nextDue) }, { h: '', r: (r) => <span className="row"><button className="btn sm pri" onClick={() => openFile(`/certificates/${r.certId}/pdf`)}>⬇ Report</button><button className="btn sm" onClick={() => openFile(`/certificates/${r.certId}/pdf?graphs=1`)}>With graphs</button></span> }]} /></Card>
    <div style={{ height: 12 }} />
    <Card flush title="Individual tests"><Table rows={data} cols={[{ h: 'Cert no.', k: 'number' }, { h: 'Asset', r: (c) => `${c.assetTag} ${c.assetName || ''}` }, { h: 'Area', k: 'area' }, { h: 'Test', k: 'test' }, { h: 'Date', r: (c) => dt(c.testDate) }, { h: 'Valid till', r: (c) => dt(c.nextDue) }, { h: '', r: (c) => <button className="btn sm" onClick={() => openFile(`/certificates/${c._id}/pdf`)}>⬇ PDF</button> }]} /></Card>
  </Page>;
}
function DueP() { const { data } = useFetch('/due?days=120'); return <Page title="Upcoming Due" crumb="Confirm a visit date or request a visit for overdue items"><Card flush><DueTable rows={data} /></Card></Page>; }
function RequestP() {
  const { client, toast } = useApp();
  const { data: c } = useFetch(client?._id ? `/clients/${client._id}` : null);
  const [f, s, setF] = useForm({ type: 'New service / Extra instrument' });
  const { data: mine, reload } = useFetch('/requests');
  return <Page title="Raise a request"><div className="grid g2"><Card><div className="grid" style={{ gap: 10 }}>
    <F label="Request type" type="select" v={f.type} set={s('type')} options={['New service / Extra instrument', 'Confirm visit date', 'Re-issue certificate', 'Quotation needed', 'Other']} />
    <F label="Site" type="select" v={f.site} set={s('site')} options={(c?.sites || []).map((x) => x.name)} />
    <F label="Details" type="textarea" v={f.details} set={s('details')} placeholder="e.g. Need calibration of 4 new gauges in Block B" />
    <Btn cls="pri" onClick={async () => { await post('/requests', f); toast('Request submitted'); setF({ type: f.type }); reload(); }}>Submit request</Btn></div></Card>
    <Card title="My requests" flush><Table rows={mine} cols={[{ h: 'Date', r: (r) => dt(r.createdAt) }, { h: 'Type', k: 'type' }, { h: 'Details', k: 'details' }, { h: 'Status', r: (r) => <Badge s={r.status} /> }]} /></Card></div></Page>;
}
function Quotes() {
  const { toast } = useApp();
  const { data, reload } = useFetch('/quotations');
  const [ap, setAp] = useState(null);
  return <Page title="Quotations"><Card flush><Table rows={data} cols={[{ h: 'Quote', k: 'number' }, { h: 'Date', r: (q) => dt(q.date) }, { h: 'Site', k: 'site' }, { h: 'Value', r: (q) => inr(q.total), num: true }, { h: 'Status', r: (q) => (['Sent', 'Revised'].includes(q.status) ? <Badge tone="warn">Awaiting you</Badge> : <Badge s={q.status} />) }, { h: '', r: (q) => <span className="row"><button className="btn sm" onClick={() => openFile(`/quotations/${q._id}/pdf`)}>PDF</button>{['Sent', 'Revised'].includes(q.status) && <button className="btn sm pri" onClick={() => setAp(q)}>Approve</button>}</span> }]} /></Card>
    {ap && <ApproveQ q={ap} onClose={() => setAp(null)} onDone={() => { setAp(null); toast('Thank you — quotation approved. Ennovius will schedule the visit.'); reload(); }} />}</Page>;
}
function ApproveQ({ q, onClose, onDone }) {
  const [f, s] = useForm({});
  return <Modal title={`Approve ${q.number} — ${inr(q.total)}`} onClose={onClose} footer={<Btn cls="pri" onClick={async () => { await post(`/portal/quotations/${q._id}/approve`, f); onDone(); }}>Approve quotation</Btn>}><div className="form"><F label="Your PO number (optional)" v={f.poNumber} set={s('poNumber')} /><F label="PO date" type="date" v={f.poDate} set={s('poDate')} /><label className="f full"><span>Upload PO (optional)</span><input type="file" onChange={(e) => { const fr = new FileReader(); fr.onload = () => s('poFile')(fr.result); fr.readAsDataURL(e.target.files[0]); }} /></label></div></Modal>;
}
function Invs() { const { data } = useFetch('/invoices'); return <Page title="Invoices"><Card flush><Table rows={data} cols={[{ h: 'Invoice', k: 'number' }, { h: 'Date', r: (i) => dt(i.date) }, { h: 'Amount', r: (i) => inr(i.total), num: true }, { h: 'Balance', r: (i) => inr(i.balance), num: true }, { h: 'Due', r: (i) => dt(i.dueDate) }, { h: 'Status', r: (i) => <Badge s={i.status} /> }, { h: '', r: (i) => <button className="btn sm" onClick={() => openFile(`/invoices/${i._id}/pdf`)}>PDF</button> }]} /></Card></Page>; }
function Support() { const { meta } = useApp(); const c = meta?.company || {}; return <Page title="Support"><Card><h2>{c.name}</h2><p>{c.address}</p><p>📞 <a href={`tel:${c.phone}`}>{c.phone}</a> · ✉ <a href={`mailto:${c.email}`}>{c.email}</a></p><p className="muted small">The portal is read-only. To change anything, raise a request — our team will respond.</p></Card></Page>; }
