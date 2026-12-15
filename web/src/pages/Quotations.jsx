import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { get, openFile, post, put } from '../api';
import { Badge, Btn, Card, Chips, F, Modal, Page, Table, dt, inr, isoDate, useApp, useFetch, useForm } from '../ui';

export function Quotations() {
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [st, setSt] = useState(sp.get('status') || 'All');
  const [q, setQ] = useState('');
  const { data } = useFetch(`/quotations?q=${encodeURIComponent(q)}`, [q]);
  const statuses = ['All', 'Draft', 'Pending approval', 'Sent', 'Revised', 'Approved', 'Converted', 'Rejected'];
  const rows = (data || []).filter((x) => st === 'All' || st.split(',').includes(x.status));
  return (
    <Page title="Quotations" crumb="Sales › Quotations" actions={<button className="btn pri" onClick={() => nav('/quotations/new')}>+ New quotation</button>}>
      <div className="row" style={{ marginBottom: 10 }}><input className="in" style={{ width: 220 }} placeholder="Search quote no, site…" value={q} onChange={(e) => setQ(e.target.value)} /><Chips options={statuses} value={st} onChange={setSt} /></div>
      <Card flush><Table rows={data ? rows : null} onRow={(r) => nav(`/quotations/${r._id}`)} cols={[{ h: 'Quote', r: (r) => <b>{r.number}{r.revision ? ` R${r.revision}` : ''}</b> }, { h: 'Date', r: (r) => dt(r.date) }, { h: 'Client', r: (r) => r.client?.name }, { h: 'Site', k: 'site' }, { h: 'Items', r: (r) => r.items.length, num: true }, { h: 'Max disc', r: (r) => (r.maxDisc ? `${r.maxDisc}%` : '—'), num: true }, { h: 'Total', r: (r) => inr(r.total), num: true }, { h: 'By', r: (r) => r.createdBy?.name }, { h: 'Status', r: (r) => <Badge s={r.status} /> }]} /></Card>
    </Page>
  );
}

const blank = { items: [], travel: 0, terms: [] };

export function QuotationEdit() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const { meta, user, toast, reload: reloadMeta } = useApp();
  const [newRc, setNewRc] = useState(false);
  const isNew = id === 'new';
  const [q, setQ] = useState(null);
  const { data: clients } = useFetch('/clients');
  const [approve, setApprove] = useState(false);
  const [showRev, setShowRev] = useState(false);
  useEffect(() => {
    if (isNew) setQ({ ...blank, client: sp.get('client') || '', lead: sp.get('lead') || undefined, date: new Date().toISOString(), validTill: new Date(Date.now() + 30 * 86400e3).toISOString(), terms: meta?.terms || [] });
    else get(`/quotations/${id}`).then(setQ).catch((e) => toast(e.message, true));
  }, [id, meta]); // eslint-disable-line
  const client = useMemo(() => (clients || []).find((c) => c._id === (q?.client?._id || q?.client)), [clients, q]);
  if (!q) return <div className="empty">Loading…</div>;
  const locked = ['Approved', 'Converted'].includes(q.status);
  const set = (k) => (v) => setQ({ ...q, [k]: v });
  const setItem = (i, k, v) => { const it = [...q.items]; it[i] = { ...it[i], [k]: v }; setQ({ ...q, items: it }); };
  const rc = [...(client?.rateCard || []).map((r) => ({ ...r, contract: true })), ...(meta?.rateCard || [])];
  const addRc = (idx) => { if (idx === -1) return setNewRc(true); const r = rc[idx]; if (!r) return; setQ({ ...q, items: [...q.items, { service: r.service, description: r.description, qty: 1, unit: r.unit, rate: r.rate, disc: 0, templates: r.templates || [] }] }); };
  // preview totals (server recalculates)
  const sub = q.items.reduce((s, it) => s + Math.round((it.qty || 0) * (it.rate || 0) * (1 - (it.disc || 0) / 100)), 0);
  const taxable = sub + (Number(q.travel) || 0);
  const site = client?.sites?.find((s) => s.name === q.site);
  const same = ((site?.state || client?.state || 'Maharashtra').toLowerCase() === (meta?.company?.state || 'Maharashtra').toLowerCase());
  const noGst = q.noGst ?? ((q.currency || 'INR') !== 'INR');
  const gst = noGst ? 0 : Math.round(taxable * 0.18);
  const cur = { INR: '₹', USD: '$', EUR: '€', GBP: '£', AED: 'AED ' }[q.currency || 'INR'];
  const maxDisc = Math.max(0, ...q.items.map((i) => i.disc || 0));
  const limit = meta?.reminders?.discountApprovalAbove ?? 10;

  const save = async () => {
    if (!q.client) throw new Error('Select a client');
    const body = { ...q, client: q.client?._id || q.client };
    const d = isNew ? await post('/quotations', body) : await put(`/quotations/${q._id}`, body);
    setQ(d); toast('Saved'); if (isNew) nav(`/quotations/${d._id}`, { replace: true }); return d;
  };
  const send = async (channel) => { const d = locked ? q : await save(); const r = await post(`/quotations/${d._id}/send`, { channel }); setQ({ ...r.q, client: d.client }); toast(r.message); if (r.whatsappLink && channel === 'whatsapp') window.open(r.whatsappLink, '_blank'); };
  const revise = async () => { const d = await post(`/quotations/${q._id}/revise`); setQ({ ...d, client: q.client }); toast(`Revision R${d.revision} — edit and send again`); };

  return (
    <Page title={isNew ? 'New Quotation' : `Quotation ${q.number}${q.revision ? ' R' + q.revision : ''}`} crumb={<>Sales › Quotations › {isNew ? 'New' : q.number} {!isNew && <Badge s={q.status} />}</>} actions={<>
      {!isNew && <button className="btn" onClick={() => openFile(`/quotations/${q._id}/pdf`)}>Preview PDF</button>}
      {!isNew && q.revisions?.length > 0 && <button className="btn" onClick={() => setShowRev(true)}>Revisions ({q.revisions.length})</button>}
    </>}>
      {q.status === 'Pending approval' && <div className="alert warn">Discount above {limit}% — waiting for Admin approval. {user.role === 'admin' && <Btn cls="sm pri" onClick={async () => { const d = await post(`/quotations/${q._id}/approve-discount`); setQ({ ...d, client: q.client }); toast('Discount approved'); }}>Approve discount</Btn>}</div>}
      {q.createdFromRenewal && <div className="alert info">Renewal quote — items copied from last year. Update rates if needed.</div>}
      <div className="grid g21">
        <div className="grid">
          <Card>
            <div className="form" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
              <F label="Quotation no." v={q.number || '(auto)'} disabled />
              <F label="Date" type="date" v={q.date} set={set('date')} disabled={locked} />
              <F label="Valid till" type="date" v={q.validTill} set={set('validTill')} disabled={locked} />
              <F label="Client" type="select" v={q.client?._id || q.client} set={(v) => setQ({ ...q, client: v, site: '' })} options={(clients || []).map((c) => [c._id, c.name])} disabled={locked} />
              <F label="Site" type="select" v={q.site} set={set('site')} options={(client?.sites || []).map((s) => s.name)} disabled={locked} />
              <F label="Kind attn." v={q.kindAttn} set={set('kindAttn')} disabled={locked} />
              <F label="Currency" type="select" v={q.currency || 'INR'} set={(v) => setQ({ ...q, currency: v, noGst: v !== 'INR' })} options={['INR', 'USD', 'EUR', 'GBP', 'AED']} disabled={locked} />
              <label className="f"><span>GST</span><select className="in" disabled={locked} value={q.noGst ?? ((q.currency || 'INR') !== 'INR') ? 'no' : 'yes'} onChange={(e) => setQ({ ...q, noGst: e.target.value === 'no' })}><option value="yes">GST 18% applicable</option><option value="no">No GST (export / SEZ / LUT)</option></select></label>
            </div>
            <datalist id="units">{['Room', 'Nos', 'Point', 'Location', 'Area', 'Lot', 'Visit', 'Set', 'Job', 'Sq.ft'].map((u) => <option key={u} value={u} />)}</datalist>
            {client && <div className="alert info" style={{ marginTop: 10 }}>
              <b>{client.billingName || client.name}</b><br />
              <span className="small">{client.billingAddress || site?.address || client.sites?.[0]?.address || 'No address saved — add Billing address in Clients › Edit.'}</span><br />
              <span className="small muted">{[site ? `Site: ${site.name}${site.address ? ' – ' + site.address : ''}` : '', `State: ${site?.state || client.state || '—'}`, client.gstin ? `GSTIN: ${client.gstin}` : ''].filter(Boolean).join(' · ')}</span>
            </div>}
          </Card>
          <Card title="Line items (from rate card)" flush actions={!locked && <select className="in sm" style={{ width: 320 }} value="" onChange={(e) => addRc(Number(e.target.value))}><option value="">+ Add from rate card…</option><option value="-1">＋ Create new rate card item…</option>{rc.map((r, i) => <option key={i} value={i}>{r.contract ? '★ ' : ''}{r.service} — {r.description} (₹{r.rate}/{r.unit})</option>)}</select>}>
            <Table dense rows={q.items} empty="Add items from the rate card" cols={[
              { h: '#', r: (_, i) => i + 1 }, { h: 'Service', r: (it, i) => <input className="in sm" disabled={locked} value={it.service || ''} onChange={(e) => setItem(i, 'service', e.target.value)} /> },
              { h: 'Description / scope', r: (it, i) => <input className="in sm" disabled={locked} value={it.description || ''} onChange={(e) => setItem(i, 'description', e.target.value)} /> },
              { h: 'Qty', r: (it, i) => <input className="in sm" disabled={locked} type="number" style={{ width: 60 }} value={it.qty ?? ''} onChange={(e) => setItem(i, 'qty', Number(e.target.value))} /> },
              { h: 'Unit', r: (it, i) => <input className="in sm" disabled={locked} style={{ width: 70 }} list="units" value={it.unit || ''} onChange={(e) => setItem(i, 'unit', e.target.value)} /> }, { h: 'Rate (₹)', r: (it, i) => <input className="in sm" disabled={locked} type="number" style={{ width: 80 }} value={it.rate ?? ''} onChange={(e) => setItem(i, 'rate', Number(e.target.value))} /> },
              { h: 'Disc %', r: (it, i) => <input className={`in sm ${it.disc > limit ? 'bad-t' : ''}`} disabled={locked} type="number" style={{ width: 55 }} value={it.disc ?? 0} onChange={(e) => setItem(i, 'disc', Number(e.target.value))} /> },
              { h: 'Amount (₹)', r: (it) => Math.round((it.qty || 0) * (it.rate || 0) * (1 - (it.disc || 0) / 100)).toLocaleString('en-IN'), num: true },
              { h: '', r: (_, i) => !locked && <button className="btn sm ghost" onClick={() => setQ({ ...q, items: q.items.filter((__, j) => j !== i) })}>✕</button> }]} />
          </Card>
          <Card title="Terms (template)">
            {(q.terms || []).map((t, i) => <div key={i} className="row" style={{ marginBottom: 5 }}><span className="muted">{i + 1}.</span><input className="in sm" style={{ flex: 1 }} disabled={locked} value={t} onChange={(e) => { const n = [...q.terms]; n[i] = e.target.value; set('terms')(n); }} />{!locked && <button className="btn sm ghost" onClick={() => set('terms')(q.terms.filter((_, j) => j !== i))}>✕</button>}</div>)}
            {!locked && <button className="btn sm" onClick={() => set('terms')([...(q.terms || []), ''])}>+ Term</button>}
          </Card>
        </div>
        <div className="grid" style={{ alignContent: 'start' }}>
          <Card title="Summary">
            <Row k="Sub-total" v={inr(sub)} />
            <div className="row" style={{ justifyContent: 'space-between', margin: '6px 0' }}><span>Travel / conveyance</span><input className="in sm" type="number" style={{ width: 100, textAlign: 'right' }} disabled={locked} value={q.travel ?? 0} onChange={(e) => set('travel')(Number(e.target.value))} /></div>
            <Row k="Taxable" v={inr(taxable)} />
            {noGst ? <Row k="GST" v="Nil (export / LUT)" /> : same ? <><Row k="CGST 9%" v={inr(Math.round(gst / 2))} /><Row k="SGST 9%" v={inr(gst - Math.round(gst / 2))} /></> : <Row k="IGST 18%" v={inr(gst)} />}
            <div className="small muted">{noGst ? `Amounts in ${q.currency || 'INR'}` : same ? 'Same state → CGST + SGST' : `Other state (${site?.state || client?.state}) → IGST`}</div>
            <hr className="sep" />
            <Row k={<b>Grand total</b>} v={<b style={{ fontSize: 17, color: 'var(--navy)' }}>{(q.currency || 'INR') === 'INR' ? inr(taxable + gst) : `${cur}${(taxable + gst).toLocaleString('en-US')}`}</b>} />
            {maxDisc > limit && <div className="alert warn" style={{ marginTop: 8 }}>Discount {maxDisc}% &gt; {limit}% → goes to Admin for approval</div>}
          </Card>
          <Card>
            <div className="grid" style={{ gap: 8 }}>
              {!locked && <Btn onClick={save}>Save draft</Btn>}
              {!isNew && !locked && <Btn cls="teal" onClick={() => send('whatsapp')}>Send on WhatsApp</Btn>}
              {!isNew && !locked && <Btn onClick={() => send('email')}>Email</Btn>}
              {!isNew && ['Sent', 'Revised', 'Draft'].includes(q.status) && <button className="btn pri" onClick={() => setApprove(true)}>Mark approved → Work Order</button>}
              {!isNew && ['Sent', 'Revised', 'Pending approval'].includes(q.status) && <Btn onClick={revise}>Revise (R{(q.revision || 0) + 1})</Btn>}
              {!isNew && ['Sent', 'Revised', 'Approved', 'Converted', 'Draft'].includes(q.status) && <Btn onClick={async () => { const p = await post(`/proformas/from-quotation/${q._id}`); toast(`Proforma ${p.number} created`); nav(`/proformas/${p._id}`); }}>Proforma invoice</Btn>}
              {q.status === 'Converted' && <Btn cls="pri" onClick={async () => { const w = await get(`/workorders?quotation=${q._id}`); if (w[0]) nav(`/workorders/${w[0]._id}`); }}>Open work order →</Btn>}
            </div>
          </Card>
        </div>
      </div>
      {newRc && <NewRateCard admin={user.role === 'admin'} meta={meta} onClose={() => setNewRc(false)} onDone={async (r, saved) => { setNewRc(false); setQ({ ...q, items: [...q.items, { service: r.service, description: r.description, qty: 1, unit: r.unit, rate: r.rate, disc: 0, templates: r.templates || [] }] }); if (saved) { await reloadMeta(); toast('Saved in rate card & added to quotation'); } else toast('Added to this quotation'); }} />}
      {approve && <ApproveModal q={q} onClose={() => setApprove(false)} onDone={(r) => { setApprove(false); toast(`Approved — ${r.wo.number} created`); nav(`/workorders/${r.wo._id}`); }} />}
      {showRev && <Modal title="Revision history" onClose={() => setShowRev(false)}><Table rows={[...q.revisions.map((r) => ({ ...r, cur: false })), { ...q, cur: true }]} cols={[{ h: 'Rev', r: (r) => (r.revision ? `R${r.revision}` : 'Original') + (r.cur ? ' (current)' : '') }, { h: 'Date', r: (r) => dt(r.updatedAt || r.date) }, { h: 'Items', r: (r) => r.items.length }, { h: 'Taxable', r: (r) => inr(r.taxable), num: true }, { h: 'Total', r: (r) => inr(r.total), num: true }, { h: 'Status', k: 'status' }]} /></Modal>}
    </Page>
  );
}
const Row = ({ k, v }) => <div className="row" style={{ justifyContent: 'space-between', margin: '6px 0' }}><span>{k}</span><span>{v}</span></div>;

function ApproveModal({ q, onClose, onDone }) {
  const [f, s] = useForm({ poDate: isoDate(new Date()), mode: 'NEFT' });
  return (
    <Modal title={`Approve ${q.number}`} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><Btn cls="pri" onClick={async () => onDone(await post(`/quotations/${q._id}/approve`, f))}>Approve & create work order</Btn></>}>
      <div className="form">
        <F label="Client PO number" v={f.poNumber} set={s('poNumber')} />
        <F label="PO date" type="date" v={f.poDate} set={s('poDate')} />
        <label className="f full"><span>Upload client PO (PDF)</span><input type="file" accept="application/pdf,image/*" onChange={(e) => { const fr = new FileReader(); fr.onload = () => s('poFile')(fr.result); fr.readAsDataURL(e.target.files[0]); }} /></label>
        <F label="Advance received (₹)" type="number" v={f.advance} set={s('advance')} />
        <F label="Mode" type="select" v={f.mode} set={s('mode')} options={['NEFT', 'Cheque', 'UPI', 'Cash']} />
        <F label="Reference / UTR" v={f.ref} set={s('ref')} full />
      </div>
      <p className="small muted">A work order with all tests is created automatically and Operations is notified to schedule it.</p>
    </Modal>
  );
}

// Create a new rate-card line from inside the quotation (Admin saves it to Settings › Rate card for future quotes)
function NewRateCard({ admin, meta, onClose, onDone }) {
  const [f, setF] = useState({ service: meta?.services?.[0] || '', description: '', unit: 'Nos', rate: 0, templates: [] });
  const tps = (meta?.templates || []).filter((t) => !f.service || t.service === f.service);
  return <Modal title="New rate card item" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button>
    <Btn disabled={!f.description || !f.rate} onClick={() => onDone({ ...f, rate: Number(f.rate) }, false)}>Add to this quote only</Btn>
    {admin && <Btn cls="pri" disabled={!f.description || !f.rate} onClick={async () => { const r = { ...f, rate: Number(f.rate) }; await put('/settings/rateCard', { value: [...(meta?.rateCard || []), r] }); await onDone(r, true); }}>Save to rate card & add</Btn>}</>}>
    <div className="form">
      <F label="Service" type="select" v={f.service} set={(v) => setF({ ...f, service: v, templates: [] })} options={meta?.services || []} />
      <F label="Unit" v={f.unit} set={(v) => setF({ ...f, unit: v })} placeholder="Room / Nos / Point" />
      <F label="Description / scope" full v={f.description} set={(v) => setF({ ...f, description: v })} placeholder="e.g. Autoclave validation – HD + HP, 3 cycles" />
      <F label="Rate (₹)" type="number" v={f.rate} set={(v) => setF({ ...f, rate: v })} />
      <label className="f full"><span>Tests done for this item (creates the right test forms in the work order)</span>
        <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>{tps.map((t) => <label key={t.code} className="small" style={{ display: 'flex', gap: 4, alignItems: 'center' }}><input type="checkbox" checked={f.templates.includes(t.code)} onChange={(e) => setF({ ...f, templates: e.target.checked ? [...f.templates, t.code] : f.templates.filter((x) => x !== t.code) })} />{t.code} – {t.name}</label>)}</div></label>
    </div>
    <p className="small muted">{admin ? 'Saved items appear in every quotation. All items can also be managed in Settings › Rate card.' : 'Only Super Admin can save to the common rate card (Settings › Rate card). You can still add this line to the current quotation.'}</p>
  </Modal>;
}
