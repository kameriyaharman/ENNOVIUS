import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { openFile, post, put } from '../api';
import { Badge, Btn, Card, DueBadge, F, Modal, Page, Table, Tabs, dt, inr, initials, lakh, useApp, useFetch } from '../ui';

const STATES = ['Maharashtra', 'Gujarat', 'Dadra and Nagar Haveli and Daman and Diu', 'Goa', 'Karnataka', 'Madhya Pradesh', 'Telangana', 'Delhi', 'Uttar Pradesh', 'Tamil Nadu', 'Other'];

export function Clients() {
  const nav = useNavigate();
  const { can } = useApp();
  const [q, setQ] = useState('');
  const { data, reload } = useFetch(`/clients?q=${encodeURIComponent(q)}`, [q]);
  const [edit, setEdit] = useState(null);
  return (
    <Page title="Clients" crumb="Company → Plant/Site → Area/Room → Contacts" actions={can('clients', true) && <button className="btn pri" onClick={() => setEdit({ sites: [{ name: 'Main', state: 'Maharashtra' }], contacts: [{}], creditDays: 30, tdsPercent: 2, state: 'Maharashtra' })}>+ New client</button>}>
      <input className="in" style={{ width: 260, marginBottom: 10 }} placeholder="Search client or GSTIN" value={q} onChange={(e) => setQ(e.target.value)} />
      <Card flush><Table rows={data} onRow={(c) => nav(`/clients/${c._id}`)} cols={[{ h: 'Client', r: (c) => <b>{c.name}</b> }, { h: 'Category', k: 'category' }, { h: 'GSTIN', k: 'gstin' }, { h: 'State', k: 'state' }, { h: 'Sites', r: (c) => c.sites?.length, num: true }, { h: 'Contacts', r: (c) => c.contacts?.length, num: true }, { h: 'Sales', r: (c) => c.salesOwner?.name }, { h: 'Since', r: (c) => dt(c.since) }]} /></Card>
      {edit && <ClientForm c={edit} onClose={() => setEdit(null)} onSaved={(d) => { setEdit(null); reload(); nav(`/clients/${d._id}`); }} />}
    </Page>
  );
}

export function ClientForm({ c, onClose, onSaved }) {
  const { meta, toast } = useApp();
  const [f, setF] = useState(c);
  const s = (k) => (v) => setF({ ...f, [k]: v });
  const arr = (k, i, field, v) => { const a = [...(f[k] || [])]; a[i] = { ...a[i], [field]: v }; setF({ ...f, [k]: a }); };
  const save = async () => { const d = f._id ? await put(`/clients/${f._id}`, { ...f, salesOwner: f.salesOwner?._id || f.salesOwner }) : await post('/clients', f); toast('Client saved'); onSaved(d); };
  return (
    <Modal wide title={f._id ? `Edit ${f.name}` : 'New client'} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><Btn cls="pri" onClick={save}>Save</Btn></>}>
      <div className="form" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
        <F label="Company name" v={f.name} set={s('name')} required />
        <F label="Billing name" v={f.billingName} set={s('billingName')} />
        <F label="GSTIN" v={f.gstin} set={s('gstin')} />
        <F label="PAN" v={f.pan} set={s('pan')} />
        <F label="Category" v={f.category} set={s('category')} placeholder="Pharma – OSD / Hospital / Lab" />
        <F label="Billing state (GST)" type="select" v={f.state} set={s('state')} options={STATES} />
        <F label="Credit days" type="number" v={f.creditDays} set={s('creditDays')} />
        <F label="TDS %" type="number" v={f.tdsPercent} set={s('tdsPercent')} />
        <F label="Sales owner" type="select" v={f.salesOwner?._id || f.salesOwner} set={s('salesOwner')} options={(meta?.users || []).filter((u) => ['sales', 'admin'].includes(u.role)).map((u) => [u._id, u.name])} />
        <F label="Client since" type="date" v={f.since} set={s('since')} />
        <F label="Billing address" full v={f.billingAddress} set={s('billingAddress')} />
        <label className="f"><span>Hold cert. download until paid</span><input type="checkbox" checked={!!f.holdCertsUntilPaid} onChange={(e) => s('holdCertsUntilPaid')(e.target.checked)} /></label>
      </div>
      <h3 style={{ marginTop: 16 }}>Report validity for this client</h3>
      <div className="small muted" style={{ marginBottom: 6 }}>Leave empty to use the default validity of each test (e.g. HVAC 12 months). Add a line when this client wants a different period, e.g. HVAC Validation → 6 months. Next due date on certificates and due reminders follow it.</div>
      {(f.validity || []).map((v, i) => <div key={i} className="row" style={{ marginBottom: 4 }}>
        <select className="in sm" style={{ width: 260 }} value={v.service || ''} onChange={(e) => arr('validity', i, 'service', e.target.value)}><option value="">— service —</option>{(meta?.services || []).map((x) => { const n = typeof x === 'string' ? x : x.name; return <option key={n}>{n}</option>; })}</select>
        <select className="in sm" style={{ width: 120 }} value={v.months || ''} onChange={(e) => arr('validity', i, 'months', Number(e.target.value))}><option value="">months</option>{[3, 6, 12, 24, 36].map((m) => <option key={m} value={m}>{m} months</option>)}</select>
        <button className="btn sm ghost" onClick={() => setF({ ...f, validity: f.validity.filter((_, j) => j !== i) })}>✕</button></div>)}
      <button className="btn sm" onClick={() => setF({ ...f, validity: [...(f.validity || []), {}] })}>+ Validity rule</button>
      <h3 style={{ marginTop: 16 }}>Sites / Plants</h3>
      {(f.sites || []).map((st, i) => <div key={i} className="card" style={{ marginBottom: 8, padding: 10 }}>
        <div className="row"><input className="in sm" style={{ width: 160 }} placeholder="Site name" value={st.name || ''} onChange={(e) => arr('sites', i, 'name', e.target.value)} /><input className="in sm" style={{ flex: 1 }} placeholder="Address" value={st.address || ''} onChange={(e) => arr('sites', i, 'address', e.target.value)} /><select className="in sm" style={{ width: 200 }} value={st.state || ''} onChange={(e) => arr('sites', i, 'state', e.target.value)}>{STATES.map((x) => <option key={x}>{x}</option>)}</select><button className="btn sm ghost" onClick={() => setF({ ...f, sites: f.sites.filter((_, j) => j !== i) })}>✕</button></div>
        <div className="small muted" style={{ margin: '6px 0 4px' }}>Areas / rooms</div>
        {(st.areas || []).map((a, k) => <div key={k} className="row" style={{ marginBottom: 4 }}>{['block', 'name', 'isoClass', 'area', 'height'].map((fl) => <input key={fl} className="in sm" style={{ width: fl === 'name' ? 180 : 100 }} placeholder={{ block: 'Block', name: 'Room', isoClass: 'ISO class', area: 'Area m²', height: 'Height m' }[fl]} value={a[fl] ?? ''} onChange={(e) => { const areas = [...st.areas]; areas[k] = { ...a, [fl]: ['area', 'height'].includes(fl) ? Number(e.target.value) : e.target.value }; arr('sites', i, 'areas', areas); }} />)}<button className="btn sm ghost" onClick={() => arr('sites', i, 'areas', st.areas.filter((_, j) => j !== k))}>✕</button></div>)}
        <button className="btn sm" onClick={() => arr('sites', i, 'areas', [...(st.areas || []), {}])}>+ Area</button>
      </div>)}
      <button className="btn sm" onClick={() => setF({ ...f, sites: [...(f.sites || []), { state: f.state }] })}>+ Site</button>
      <h3 style={{ marginTop: 16 }}>Contacts — who gets what</h3>
      {(f.contacts || []).map((ct, i) => <div key={i} className="row" style={{ marginBottom: 5 }}>{['name', 'role', 'mobile', 'email'].map((fl) => <input key={fl} className="in sm" style={{ width: fl === 'email' ? 200 : 140 }} placeholder={fl} value={ct[fl] || ''} onChange={(e) => arr('contacts', i, fl, e.target.value)} />)}
        {['Quotes', 'Certs', 'Due alerts', 'Invoices', 'Schedule'].map((g) => <label key={g} className="small"><input type="checkbox" checked={(ct.gets || []).includes(g)} onChange={(e) => arr('contacts', i, 'gets', e.target.checked ? [...(ct.gets || []), g] : (ct.gets || []).filter((x) => x !== g))} />{g}</label>)}
        <button className="btn sm ghost" onClick={() => setF({ ...f, contacts: f.contacts.filter((_, j) => j !== i) })}>✕</button></div>)}
      <button className="btn sm" onClick={() => setF({ ...f, contacts: [...(f.contacts || []), { gets: [] }] })}>+ Contact</button>
      <h3 style={{ marginTop: 16 }}>Client-specific rate list (contract rates)</h3>
      {(f.rateCard || []).map((r, i) => <div key={i} className="row" style={{ marginBottom: 5 }}>{['service', 'description', 'unit', 'rate'].map((fl) => <input key={fl} className="in sm" style={{ width: fl === 'description' ? 300 : 120 }} placeholder={fl} value={r[fl] ?? ''} onChange={(e) => arr('rateCard', i, fl, fl === 'rate' ? Number(e.target.value) : e.target.value)} />)}<button className="btn sm ghost" onClick={() => setF({ ...f, rateCard: f.rateCard.filter((_, j) => j !== i) })}>✕</button></div>)}
      <button className="btn sm" onClick={() => setF({ ...f, rateCard: [...(f.rateCard || []), {}] })}>+ Contract rate</button>
    </Modal>
  );
}

export function ClientProfile() {
  const { id } = useParams();
  const nav = useNavigate();
  const { can, user, toast } = useApp();
  const { data: c, reload } = useFetch(`/clients/${id}`);
  const { data: s } = useFetch(`/clients/${id}/summary`);
  const [tab, setTab] = useState('Overview');
  const [edit, setEdit] = useState(false);
  const [portal, setPortal] = useState(null);
  if (!c || !s) return <div className="empty">Loading…</div>;
  return (
    <Page title="Client Profile" crumb={`Sales › Clients › ${c.name}`} actions={<>{can('clients', true) && <button className="btn" onClick={() => setEdit(true)}>Edit</button>}{user.role === 'admin' && <button className="btn" onClick={() => setPortal({ role: 'client', client: c._id, name: c.contacts?.[0]?.name, mobile: c.contacts?.[0]?.mobile, email: c.contacts?.[0]?.email })}>Give portal login</button>}{can('quotations', true) && <button className="btn pri" onClick={() => nav(`/quotations/new?client=${c._id}`)}>+ Quotation</button>}</>}>
      <Card>
        <div className="row" style={{ gap: 14 }}>
          <div className="avatar" style={{ width: 52, height: 52, fontSize: 18 }}>{initials(c.name)}</div>
          <div style={{ flex: 1 }}><h1>{c.name}</h1><div className="muted small">GSTIN {c.gstin || '—'} · Client since {c.since ? new Date(c.since).getFullYear() : '—'} · Category: {c.category || '—'} · Sales: {c.salesOwner?.name || '—'}</div></div>
          {[['Sites', c.sites?.length], ['Assets', s.stats.assets], ['Certificates', s.stats.certificates], ['Business (lifetime)', lakh(s.stats.business)], ['Outstanding', lakh(s.stats.outstanding)]].map(([k, v]) => <div key={k} style={{ textAlign: 'center', minWidth: 90 }}><div style={{ fontSize: 20, fontWeight: 700, color: 'var(--navy)' }}>{v}</div><div className="small muted">{k}</div></div>)}
        </div>
      </Card>
      <div style={{ marginTop: 12 }}><Tabs tabs={['Overview', 'Sites & Areas', 'Contacts', 'Assets', 'Quotations', 'Work Orders', 'Certificates', 'Invoices', 'Due list', 'Activity']} value={tab} onChange={setTab} /></div>
      {tab === 'Overview' && <div className="grid g2">
        <Card title="Sites / Plants" flush><Table rows={c.sites} cols={[{ h: 'Site', k: 'name' }, { h: 'Address', k: 'address' }, { h: 'State', k: 'state' }, { h: 'Areas', r: (x) => x.areas?.length || 0, num: true }, { h: 'Assets', r: (x) => s.assets.filter((a) => a.site === x.name).length, num: true }]} /></Card>
        <Card title="Billing details"><div className="form">{[['Billing name', c.billingName || c.name], ['Billing address', c.billingAddress], ['GSTIN', c.gstin], ['State', `${c.state} ${c.state === 'Maharashtra' ? '(CGST+SGST)' : '(IGST)'}`], ['Credit days', c.creditDays], ['Report validity', (c.validity || []).length ? c.validity.map((v) => `${v.service}: ${v.months} m`).join(', ') : 'Default per test'], ['TDS %', `${c.tdsPercent}%`], ['PAN', c.pan]].map(([k, v]) => <div key={k}><div className="small muted">{k}</div><b>{v || '—'}</b></div>)}</div></Card>
        <Card title="Site tree"><div className="tree"><ul>{c.sites.map((st) => <li key={st._id}>▾ <b>{st.name}</b><ul>{Object.entries((st.areas || []).reduce((g, a) => { (g[a.block || 'General'] ||= []).push(a); return g; }, {})).map(([b, as]) => <li key={b}>▾ {b}<ul>{as.map((a) => <li key={a._id}>• {a.name} {a.isoClass ? `(${a.isoClass})` : ''}</li>)}</ul></li>)}{s.assets.filter((a) => a.site === st.name && a.type === 'Utility').length > 0 && <li>▸ Utility ({s.assets.filter((a) => a.site === st.name && a.type === 'Utility').length} points)</li>}</ul></li>)}</ul></div></Card>
        <Card title="Due in next 90 days" flush><Table rows={s.due90} cols={[{ h: 'Tag', k: 'tag' }, { h: 'Asset', k: 'name' }, { h: 'Next due', r: (a) => dt(a.nextDue) }, { h: '', r: (a) => <DueBadge date={a.nextDue} /> }]} /></Card>
      </div>}
      {tab === 'Sites & Areas' && <Card flush><Table rows={c.sites.flatMap((st) => (st.areas?.length ? st.areas : [{}]).map((a) => ({ ...a, site: st.name, state: st.state })))} cols={[{ h: 'Site', k: 'site' }, { h: 'Block', k: 'block' }, { h: 'Area / Room', k: 'name' }, { h: 'Class', k: 'isoClass' }, { h: 'Area m²', k: 'area', num: true }, { h: 'Height m', k: 'height', num: true }]} /></Card>}
      {tab === 'Contacts' && <Card flush><Table rows={c.contacts} cols={[{ h: 'Name', k: 'name' }, { h: 'Role', k: 'role' }, { h: 'Mobile', k: 'mobile' }, { h: 'Email', k: 'email' }, { h: 'Gets', r: (x) => (x.gets || []).join(', ') }]} /></Card>}
      {tab === 'Assets' && <Card flush><Table rows={s.assets} cols={[{ h: 'Tag', k: 'tag' }, { h: 'Asset', k: 'name' }, { h: 'Type', k: 'type' }, { h: 'Site', k: 'site' }, { h: 'Area', k: 'area' }, { h: 'Freq.', r: (a) => `${a.frequencyMonths} M` }, { h: 'Last done', r: (a) => dt(a.lastDone) }, { h: 'Next due', r: (a) => dt(a.nextDue) }, { h: 'Cert', k: 'lastCertNo' }, { h: 'Status', r: (a) => <DueBadge date={a.nextDue} /> }]} /></Card>}
      {tab === 'Quotations' && <Card flush><Table rows={s.quotes} onRow={(q) => nav(`/quotations/${q._id}`)} cols={[{ h: 'Quote', k: 'number' }, { h: 'Date', r: (q) => dt(q.date) }, { h: 'Total', r: (q) => inr(q.total), num: true }, { h: 'Status', r: (q) => <Badge s={q.status} /> }]} /></Card>}
      {tab === 'Work Orders' && <Card flush><Table rows={s.wos} onRow={(w) => nav(`/workorders/${w._id}`)} cols={[{ h: 'WO', k: 'number' }, { h: 'Site', k: 'site' }, { h: 'PO', r: (w) => w.clientPO?.number }, { h: 'Value', r: (w) => inr(w.value), num: true }, { h: 'Status', r: (w) => <Badge s={w.status} /> }]} /></Card>}
      {tab === 'Certificates' && <Card flush actions={<button className="btn sm" onClick={() => openFile(`/certificates-zip?client=${c._id}`)}>⬇ Download all (ZIP)</button>} title="Certificates"><Table rows={s.certs} cols={[{ h: 'Cert no.', k: 'number' }, { h: 'Asset', r: (x) => `${x.assetTag} ${x.assetName || ''}` }, { h: 'Test', k: 'test' }, { h: 'Issued', r: (x) => dt(x.issueDate) }, { h: 'Due', r: (x) => dt(x.nextDue) }, { h: 'Status', r: (x) => <Badge s={x.status} /> }, { h: '', r: (x) => <button className="btn sm" onClick={() => openFile(`/certificates/${x._id}/pdf`)}>PDF</button> }]} /></Card>}
      {tab === 'Invoices' && <Card flush><Table rows={s.invoices} onRow={(i) => nav(`/invoices/${i._id}`)} cols={[{ h: 'Invoice', k: 'number' }, { h: 'Date', r: (i) => dt(i.date) }, { h: 'Total', r: (i) => inr(i.total), num: true }, { h: 'Balance', r: (i) => inr(i.balance), num: true }, { h: 'Status', r: (i) => <Badge s={i.status} /> }]} /></Card>}
      {tab === 'Due list' && <Card flush><Table rows={s.due90} cols={[{ h: 'Tag', k: 'tag' }, { h: 'Asset', k: 'name' }, { h: 'Service', k: 'service' }, { h: 'Site', k: 'site' }, { h: 'Next due', r: (a) => dt(a.nextDue) }, { h: '', r: (a) => <DueBadge date={a.nextDue} /> }]} /></Card>}
      {tab === 'Activity' && <Card flush><Table rows={s.activity} cols={[{ h: 'Time', r: (a) => new Date(a.at).toLocaleString('en-GB') }, { h: 'User', k: 'user' }, { h: 'Action', k: 'action' }]} /></Card>}
      {edit && <ClientForm c={c} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); reload(); }} />}
      {portal && <Modal title="Client portal login" onClose={() => setPortal(null)} footer={<Btn cls="pri" onClick={async () => { await post('/users', portal); toast('Portal login created'); setPortal(null); }}>Create login</Btn>}>
        <div className="form"><F label="Name" v={portal.name} set={(v) => setPortal({ ...portal, name: v })} /><F label="Email" v={portal.email} set={(v) => setPortal({ ...portal, email: v })} /><F label="Mobile" v={portal.mobile} set={(v) => setPortal({ ...portal, mobile: v })} /><F label="Password (min 8)" v={portal.password} set={(v) => setPortal({ ...portal, password: v })} />
          <label className="f full"><span>Site access (none ticked = all sites)</span>{c.sites.map((st) => <label key={st._id} className="small" style={{ marginRight: 10 }}><input type="checkbox" checked={(portal.sites || []).includes(st.name)} onChange={(e) => setPortal({ ...portal, sites: e.target.checked ? [...(portal.sites || []), st.name] : (portal.sites || []).filter((x) => x !== st.name) })} />{st.name}</label>)}</label></div>
        <p className="small muted">Portal is read-only: client can download certificates, see due list, approve quotations and raise requests.</p>
      </Modal>}
    </Page>
  );
}
