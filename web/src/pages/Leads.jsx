import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { get, post, put } from '../api';
import { Badge, Btn, Card, Chips, F, Modal, Page, Table, dt, dtt, inr, parseTable, useApp, useFetch, useForm, waLink, days } from '../ui';

const STAGES = ['New', 'Contacted', 'Survey', 'Quoted', 'Won', 'Lost'];
const SOURCES = ['Meta ads', 'IndiaMART', 'Website', 'Call', 'Referral', 'Due alert'];

export default function Leads() {
  const { meta, user, toast } = useApp();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const [stage, setStage] = useState('All');
  const [view, setView] = useState('list');
  const [flt, setFlt] = useState({ source: '', service: '', assignedTo: '', city: '' });
  const [q, setQ] = useState('');
  const { data: rows, reload } = useFetch(`/leads?q=${encodeURIComponent(q)}`, [q]);
  const [open, setOpen] = useState(null);
  const [adding, setAdding] = useState(sp.get('new') === '1');
  const [importing, setImporting] = useState(false);
  const follow = sp.get('follow') === '1';
  useEffect(() => { const id = sp.get('open'); if (id) get(`/leads/${id}`).then(setOpen).catch(() => {}); }, [sp]);

  const list = useMemo(() => (rows || []).filter((l) => (stage === 'All' || l.stage === stage) && (!flt.source || l.source === flt.source) && (!flt.service || l.services?.includes(flt.service)) && (!flt.assignedTo || l.assignedTo?._id === flt.assignedTo) && (!flt.city || (l.city || '').toLowerCase().includes(flt.city.toLowerCase())) && (!follow || (!['Won', 'Lost'].includes(l.stage) && l.nextFollowUp && days(l.nextFollowUp) <= 0))), [rows, stage, flt, follow]);
  const count = (s) => (rows || []).filter((l) => s === 'All' || l.stage === s).length;
  const sales = (meta?.users || []).filter((u) => ['sales', 'admin'].includes(u.role));

  return (
    <Page title={follow ? 'Follow-ups due' : 'Leads & Enquiries'} crumb="Sales › Leads" actions={<>
      <button className="btn" onClick={() => setView(view === 'list' ? 'kanban' : 'list')}>{view === 'list' ? 'Kanban view' : 'List view'}</button>
      <button className="btn" onClick={() => setImporting(true)}>Import Excel</button>
      <button className="btn pri" onClick={() => setAdding(true)}>+ New Lead</button></>}>
      <div className="row" style={{ marginBottom: 10 }}><Chips options={['All', ...STAGES].map((s) => [s, `${s} (${count(s)})`])} value={stage} onChange={setStage} />{follow && <button className="btn sm" onClick={() => setSp({})}>Show all leads</button>}</div>
      <div className="row" style={{ marginBottom: 12 }}>
        <input className="in" style={{ width: 220 }} placeholder="Search company, mobile, ID…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="in" style={{ width: 150 }} value={flt.source} onChange={(e) => setFlt({ ...flt, source: e.target.value })}><option value="">Source ▾</option>{SOURCES.map((s) => <option key={s}>{s}</option>)}</select>
        <select className="in" style={{ width: 190 }} value={flt.service} onChange={(e) => setFlt({ ...flt, service: e.target.value })}><option value="">Service ▾</option>{(meta?.services || []).map((s) => <option key={s}>{s}</option>)}</select>
        {user.role === 'admin' && <select className="in" style={{ width: 160 }} value={flt.assignedTo} onChange={(e) => setFlt({ ...flt, assignedTo: e.target.value })}><option value="">Assigned to ▾</option>{sales.map((u) => <option key={u._id} value={u._id}>{u.name}</option>)}</select>}
        <input className="in" style={{ width: 140 }} placeholder="City" value={flt.city} onChange={(e) => setFlt({ ...flt, city: e.target.value })} />
      </div>
      {view === 'list' ? (
        <Card flush>
          <Table rows={rows ? list : null} onRow={setOpen} cols={[
            { h: 'Lead ID', k: 'code' }, { h: 'Company', r: (l) => <b>{l.company}</b> }, { h: 'Contact', r: (l) => <>{l.contact}<div className="small muted">{l.mobile}</div></> }, { h: 'City', k: 'city' },
            { h: 'Service needed', r: (l) => l.services?.join(', ') }, { h: 'Source', r: (l) => <Badge tone={l.source === 'Due alert' ? 'teal' : ''}>{l.source}</Badge> }, { h: 'Assigned', r: (l) => l.assignedTo?.name },
            { h: 'Next follow-up', r: (l) => (l.nextFollowUp ? <span className={days(l.nextFollowUp) < 0 && !['Won', 'Lost'].includes(l.stage) ? 'bad-t' : ''}>{dtt(l.nextFollowUp)}</span> : '—') }, { h: 'Stage', r: (l) => <Badge s={l.stage} /> }]} />
        </Card>
      ) : (
        <div className="kanban">{STAGES.map((s) => <div className="col" key={s}><b>{s}</b> <span className="muted">({count(s)})</span>{list.filter((l) => l.stage === s).map((l) => <div className="it" key={l._id} onClick={() => setOpen(l)}><b>{l.company}</b><div className="muted">{l.services?.join(', ')}</div><div className="small">{l.assignedTo?.name} · {dt(l.nextFollowUp)}</div></div>)}</div>)}</div>
      )}
      {adding && <LeadForm onClose={() => { setAdding(false); setSp({}); }} onSaved={() => { setAdding(false); reload(); }} />}
      {importing && <ImportLeads onClose={() => setImporting(false)} onDone={() => { setImporting(false); reload(); }} />}
      {open && <LeadDetail id={open._id} onClose={() => { setOpen(null); if (sp.get('open')) setSp({}); }} onChanged={reload} nav={nav} toast={toast} />}
    </Page>
  );
}

export function LeadForm({ lead, onClose, onSaved }) {
  const { meta, toast } = useApp();
  const [f, s] = useForm(lead || { source: 'Call', services: [], nextFollowUp: new Date(Date.now() + 86400e3).toISOString() });
  const save = async () => {
    if (!f.company) return toast('Company name is required', true);
    if ((f.services || []).includes('Other') && !f.otherService) return toast('Please write the other service', true);
    if (lead) await put(`/leads/${lead._id}`, f); else await post('/leads', f);
    toast('Lead saved'); onSaved();
  };
  return (
    <Modal title={lead ? 'Edit lead' : 'Add lead'} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><Btn cls="pri" onClick={save}>Save lead</Btn></>}>
      <div className="form">
        <F label="Company name" v={f.company} set={s('company')} required />
        <F label="Contact person" v={f.contact} set={s('contact')} />
        <F label="Mobile / WhatsApp" v={f.mobile} set={s('mobile')} />
        <F label="Email" v={f.email} set={s('email')} />
        <F label="City / Area" v={f.city} set={s('city')} />
        <F label="GSTIN (for duplicate check)" v={f.gstin} set={s('gstin')} />
        <F label="Source" type="select" v={f.source} set={s('source')} options={SOURCES} />
        <F label="Assign to" type="select" v={f.assignedTo?._id || f.assignedTo} set={s('assignedTo')} options={(meta?.users || []).filter((u) => ['sales', 'admin'].includes(u.role)).map((u) => [u._id, u.name])} />
        <label className="f full"><span>Service(s) needed</span><Chips multi options={[...(meta?.services || []), 'Other']} value={f.services} onChange={s('services')} /></label>
        {(f.services || []).includes('Other') && <F label="Other service (please specify) *" full v={f.otherService} set={s('otherService')} placeholder="e.g. Cleanroom fogging study, water system validation" />}
        <label className="f"><span>Material supply required?</span><select className="in" value={f.materialSupply?.required ? 'yes' : 'no'} onChange={(e) => s('materialSupply')({ ...(f.materialSupply || {}), required: e.target.value === 'yes' })}><option value="no">No</option><option value="yes">Yes</option></select></label>
        {f.materialSupply?.required ? <F label="Material details (item, size, qty)" v={f.materialSupply?.details} set={(v) => s('materialSupply')({ ...(f.materialSupply || {}), details: v })} placeholder="e.g. HEPA filter 610×610×150 – 4 nos" /> : <span />}
        <F label="Other services / requirements" full v={f.otherServices} set={s('otherServices')} placeholder="Any other service, AMC, training, documents…" />
        <F label="Next follow-up" type="datetime-local" v={f.nextFollowUp ? new Date(new Date(f.nextFollowUp).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ''} set={(v) => s('nextFollowUp')(new Date(v).toISOString())} />
        <F label="Expected value" type="number" v={f.expectedValue} set={s('expectedValue')} />
        <F label="Currency" type="select" v={f.currency || 'INR'} set={s('currency')} options={['INR', 'USD', 'EUR', 'GBP', 'AED']} />
        <F label="Notes (URS, layout, special needs)" type="textarea" full v={f.notes} set={s('notes')} />
      </div>
    </Modal>
  );
}

function LeadDetail({ id, onClose, onChanged, nav, toast }) {
  const { data: l, reload, setData } = useFetch(`/leads/${id}`);
  const [note, setNote] = useState('');
  const [type, setType] = useState('call');
  const [next, setNext] = useState('');
  const [edit, setEdit] = useState(false);
  const [lost, setLost] = useState(null);
  if (!l) return null;
  const setStage = async (stage, extra = {}) => { const d = await put(`/leads/${l._id}`, { stage, ...extra }); setData(d); onChanged(); };
  const log = async () => { if (!note) return; const d = await post(`/leads/${l._id}/timeline`, { type, text: note, nextFollowUp: next || undefined }); setData(d); setNote(''); setNext(''); onChanged(); };
  const makeQuote = async () => {
    if (l.source === 'Due alert' && l.renewalOf) { const q = await post(`/quotations/renewal/${l._id}`); return nav(`/quotations/${q._id}`); }
    const { client } = await post(`/leads/${l._id}/convert`); nav(`/quotations/new?client=${client._id}&lead=${l._id}`);
  };
  const survey = async () => { const { client } = await post(`/leads/${l._id}/convert`); nav(`/surveys?new=1&lead=${l._id}&client=${client._id}`); };
  return (
    <Modal wide title={`${l.code} · ${l.company}`} onClose={onClose} footer={<>
      <button className="btn" onClick={() => setEdit(true)}>Edit</button>
      <a className="btn" href={`tel:${l.mobile}`}>📞 Call</a>
      <a className="btn" target="_blank" rel="noreferrer" href={waLink(l.mobile, `Dear ${l.contact || 'Sir/Madam'}, greetings from Ennovius Solutions. `)}>WhatsApp</a>
      <Btn onClick={survey}>Site survey</Btn>
      <Btn cls="pri" onClick={makeQuote}>{l.source === 'Due alert' ? 'Renewal quote' : 'Make quote'}</Btn></>}>
      <div className="grid g2">
        <div>
          <div className="form" style={{ marginBottom: 12 }}>
            <div><div className="small muted">Contact</div><b>{l.contact}</b> · {l.mobile}<div>{l.email}</div></div>
            <div><div className="small muted">City</div>{l.city || '—'}</div>
            <div><div className="small muted">Services</div>{(l.services || []).map((x) => (x === 'Other' && l.otherService ? `Other: ${l.otherService}` : x)).join(', ') || '—'}</div>
            {l.materialSupply?.required && <div><div className="small muted">Material supply</div>{l.materialSupply.details || 'Yes'}</div>}
            {l.otherServices && <div><div className="small muted">Other services</div>{l.otherServices}</div>}
            <div><div className="small muted">Source · Assigned</div>{l.source} · {l.assignedTo?.name || '—'}</div>
            <div><div className="small muted">Expected value</div>{(l.currency || 'INR') === 'INR' ? inr(l.expectedValue) : `${l.currency} ${Number(l.expectedValue || 0).toLocaleString('en-US')}`}</div>
            <div><div className="small muted">Next follow-up</div>{dtt(l.nextFollowUp)}</div>
            {l.renewalOf && <div className="full alert info">Renewal: {l.renewalOf.service} at {l.renewalOf.site} · {l.renewalOf.assets?.length} items · earliest due {dt(l.renewalOf.earliestDue)} · last value {inr(l.renewalOf.lastValue)}</div>}
            {l.notes && <div className="full"><div className="small muted">Notes</div>{l.notes}</div>}
          </div>
          <div className="small muted" style={{ marginBottom: 4 }}>Stage</div>
          <Chips options={STAGES} value={l.stage} onChange={(s) => (s === 'Lost' ? setLost('') : setStage(s))} />
          {lost !== null && <div className="row" style={{ marginTop: 8 }}><select className="in" style={{ width: 200 }} value={lost} onChange={(e) => setLost(e.target.value)}><option value="">Lost reason (mandatory)</option>{['Price', 'Competitor', 'Timing', 'No response', 'Scope not ours', 'Other'].map((r) => <option key={r}>{r}</option>)}</select><Btn cls="danger" disabled={!lost} onClick={async () => { await setStage('Lost', { lostReason: lost }); setLost(null); }}>Mark lost</Btn></div>}
          {l.client && <div style={{ marginTop: 12 }}><a onClick={() => nav(`/clients/${l.client}`)}>Open client profile →</a></div>}
        </div>
        <div>
          <h3>Log activity</h3>
          <div className="row"><select className="in" style={{ width: 120 }} value={type} onChange={(e) => setType(e.target.value)}>{['call', 'whatsapp', 'email', 'visit', 'note'].map((t) => <option key={t}>{t}</option>)}</select><input className="in" style={{ flex: 1 }} placeholder="What happened?" value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <div className="row" style={{ marginTop: 6 }}><span className="small muted">Next follow-up</span><input className="in" style={{ width: 210 }} type="datetime-local" value={next} onChange={(e) => setNext(e.target.value)} /><Btn cls="teal" onClick={log}>Save</Btn></div>
          <hr className="sep" />
          <h3>Timeline</h3>
          <div className="timeline">{(l.timeline || []).map((t) => <div key={t._id}><div className="small muted">{dtt(t.at)} · {t.by}</div><div>{{ call: '📞', whatsapp: '📱', email: '✉', visit: '🚗', note: '📝', system: '🟢' }[t.type]} {t.text}</div></div>)}</div>
        </div>
      </div>
      {edit && <LeadForm lead={l} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); reload(); onChanged(); }} />}
    </Modal>
  );
}

function ImportLeads({ onClose, onDone }) {
  const { toast } = useApp();
  const [text, setText] = useState('');
  const rows = parseTable(text);
  return (
    <Modal title="Import leads from Excel" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><Btn cls="pri" disabled={!rows.length} onClick={async () => { const r = await post('/leads/import', { rows }); toast(`${r.created} imported, ${r.skipped} skipped (duplicates / no company)`); onDone(); }}>Import {rows.length} rows</Btn></>}>
      <p className="small muted">In Excel, select your rows including the header row and paste below (or upload a .csv). Columns: <b>Company, Contact, Mobile, Email, City, Services, Source, Notes</b>.</p>
      <input type="file" accept=".csv,.txt" onChange={async (e) => setText(await e.target.files[0].text())} />
      <textarea className="in" rows={10} style={{ marginTop: 8 }} value={text} onChange={(e) => setText(e.target.value)} placeholder={'Company\tContact\tMobile\tCity\tServices\tSource\nAarav Labs\tMr. P. Jain\t98xxxxxx45\tBoisar\tTemp & RH Mapping\tIndiaMART'} />
      {rows.length > 0 && <div className="small" style={{ marginTop: 6 }}>Preview: {rows.slice(0, 3).map((r) => r.company).join(', ')}{rows.length > 3 ? '…' : ''}</div>}
    </Modal>
  );
}
