import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { fileUrl, get, openFile, post, put } from '../api';
import { Badge, Btn, Card, Chips, F, Kpis, Modal, Page, Table, dt, inr, isoDate, useApp, useFetch } from '../ui';

// ---------- shared line-items editor (qty × rate) ----------
function Items({ items, setItems, locked, hsn }) {
  const set = (i, k, v) => { const a = items.map((x) => ({ ...x })); a[i][k] = v; setItems(a); };
  return <>
    <table className="tbl"><thead><tr><th>#</th><th>Description</th>{hsn && <th>HSN/SAC</th>}<th className="num">Qty</th>{hsn && <th>Unit</th>}<th className="num">Rate (₹)</th><th className="num">Amount</th><th /></tr></thead><tbody>
      {items.map((it, i) => <tr key={i}><td>{i + 1}</td>
        <td>{locked ? it.description : <input className="in sm" style={{ width: '100%', minWidth: 260 }} value={it.description || ''} onChange={(e) => set(i, 'description', e.target.value)} />}</td>
        {hsn && <td>{locked ? it.hsn : <input className="in sm" style={{ width: 80 }} value={it.hsn || ''} onChange={(e) => set(i, 'hsn', e.target.value)} />}</td>}
        <td className="num">{locked ? it.qty : <input className="in sm" type="number" style={{ width: 70 }} value={it.qty ?? ''} onChange={(e) => set(i, 'qty', e.target.value)} />}</td>
        {hsn && <td>{locked ? it.unit : <input className="in sm" style={{ width: 60 }} value={it.unit || ''} onChange={(e) => set(i, 'unit', e.target.value)} />}</td>}
        <td className="num">{locked ? inr(it.rate) : <input className="in sm" type="number" style={{ width: 100 }} value={it.rate ?? ''} onChange={(e) => set(i, 'rate', e.target.value)} />}</td>
        <td className="num">{inr(Math.round((Number(it.qty) || 0) * (Number(it.rate) || 0)))}</td>
        <td>{!locked && items.length > 1 && <button className="btn sm ghost" onClick={() => setItems(items.filter((_, j) => j !== i))}>✕</button>}</td></tr>)}
    </tbody></table>
    {!locked && <button className="btn sm" style={{ marginTop: 6 }} onClick={() => setItems([...items, { description: '', qty: 1, rate: 0, unit: 'Nos' }])}>+ Line</button>}
  </>;
}
const Totals = ({ d }) => <div style={{ marginLeft: 'auto', maxWidth: 300 }}>
  {[['Taxable', d.taxable], ...(d.igst ? [['IGST', d.igst]] : [['CGST', d.cgst], ['SGST', d.sgst]]), ['Total', d.total]].map(([k, v]) => <div key={k} className="row" style={{ justifyContent: 'space-between', margin: '5px 0' }}><span className={k === 'Total' ? 'bold' : ''}>{k}</span><span className={k === 'Total' ? 'bold' : ''}>{inr(v)}</span></div>)}
  <div className="small muted">Totals recalculate when you save.</div></div>;

// =================== Proforma invoices ===================
export function Proformas() {
  const nav = useNavigate();
  const { data, reload } = useFetch('/proformas');
  const [st, setSt] = useState('All');
  const [add, setAdd] = useState(false);
  const rows = (data || []).filter((p) => st === 'All' || p.status === st);
  return <Page title="Proforma Invoices" crumb="Accounts › Proforma — advance / PO requests; convert to tax invoice when billing" actions={<Btn cls="pri" onClick={() => setAdd(true)}>+ New proforma</Btn>}>
    <Chips options={['All', 'Issued', 'Converted', 'Cancelled']} value={st} onChange={setSt} /><div style={{ height: 10 }} />
    <Card flush><Table rows={data ? rows : null} empty="No proforma invoices yet. Create one here, or from a quotation (Quotation › Proforma invoice)." onRow={(p) => nav(`/proformas/${p._id}`)} cols={[{ h: 'Proforma no.', r: (p) => <b>{p.number}</b> }, { h: 'Date', r: (p) => dt(p.date) }, { h: 'Client', r: (p) => p.client?.name }, { h: 'Quotation', r: (p) => p.quotation?.number }, { h: 'Taxable', r: (p) => inr(p.taxable), num: true }, { h: 'Total', r: (p) => inr(p.total), num: true }, { h: 'Tax invoice', r: (p) => p.invoice?.number || '—' }, { h: 'Status', r: (p) => <Badge s={p.status} /> }]} /></Card>
    {add && <NewDoc kind="proforma" onClose={() => setAdd(false)} onDone={(p) => { reload(); nav(`/proformas/${p._id}`); }} />}
  </Page>;
}

export function ProformaDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { toast } = useApp();
  const { data: p, setData, reload } = useFetch(`/proformas/${id}`);
  if (!p) return <div className="empty">Loading…</div>;
  const locked = p.status !== 'Issued';
  return <Page title={`Proforma ${p.number}`} crumb={<>Accounts › Proforma › {p.number} <Badge s={p.status} /></>} actions={<>
    <button className="btn" onClick={() => openFile(`/proformas/${p._id}/pdf`)}>⬇ PDF</button>
    {!locked && <Btn onClick={async () => { await put(`/proformas/${p._id}`, { items: p.items, placeOfSupply: p.placeOfSupply, poRef: p.poRef, validTill: p.validTill, notes: p.notes }); toast('Saved'); reload(); }}>Save</Btn>}
    {!locked && <Btn cls="pri" onClick={async () => { const inv = await post(`/proformas/${p._id}/convert`); toast('Tax invoice draft created'); nav(`/invoices/${inv._id}`); }}>Convert to tax invoice</Btn>}
    {!locked && <Btn cls="danger" onClick={async () => { if (!window.confirm('Cancel this proforma?')) return; await put(`/proformas/${p._id}`, { status: 'Cancelled' }); reload(); }}>Cancel</Btn>}
    {p.invoice && <button className="btn" onClick={() => nav(`/invoices/${p.invoice._id || p.invoice}`)}>Open tax invoice →</button>}</>}>
    <Card><div className="form" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
      <F label="Client" v={p.client?.name} disabled /><F label="Date" v={dt(p.date)} disabled /><F label="Valid till" type="date" v={isoDate(p.validTill)} set={(v) => setData({ ...p, validTill: v })} disabled={locked} />
      <F label="Place of supply" v={p.placeOfSupply} set={(v) => setData({ ...p, placeOfSupply: v })} disabled={locked} /><F label="PO reference" v={p.poRef} set={(v) => setData({ ...p, poRef: v })} disabled={locked} /><F label="Quotation" v={p.quotation?.number || '—'} disabled />
      <F label="Notes (printed)" full v={p.notes} set={(v) => setData({ ...p, notes: v })} disabled={locked} />
    </div></Card>
    <Card title="Items"><Items items={p.items || []} setItems={(items) => setData({ ...p, items })} locked={locked} /><Totals d={p} /></Card>
  </Page>;
}

// manual proforma / PO creation
function NewDoc({ kind, onClose, onDone }) {
  const { meta, toast } = useApp();
  const { data: clients } = useFetch(kind === 'proforma' ? '/clients' : null);
  const { data: vendors } = useFetch(kind === 'po' ? '/vendors' : null);
  const [f, setF] = useState(kind === 'po' ? { vendor: {}, gstRate: 18, date: isoDate(new Date()), items: [{ description: '', qty: 1, unit: 'Nos', rate: 0 }], terms: ['Delivery within 7 days of PO.', 'Payment 30 days from receipt of material & invoice.', 'Please mention our PO number on invoice and delivery challan.'] } : { client: '', items: [{ description: '', qty: 1, rate: 0 }], validTill: isoDate(new Date(Date.now() + 15 * 864e5)) });
  const v = f.vendor || {};
  const setV = (k, x) => setF({ ...f, vendor: { ...v, [k]: x } });
  const ok = kind === 'po' ? v.name && f.items.some((i) => i.description) : f.client && f.items.some((i) => i.description);
  return <Modal wide title={kind === 'po' ? 'New purchase order' : 'New proforma invoice'} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><Btn cls="pri" disabled={!ok} onClick={async () => {
    const body = { ...f, items: f.items.filter((i) => i.description).map((i) => ({ ...i, qty: Number(i.qty) || 0, rate: Number(i.rate) || 0 })) };
    const d = await post(kind === 'po' ? '/purchaseorders' : '/proformas', body); toast(`${d.number} created`); onDone(d);
  }}>Create</Btn></>}>
    {kind === 'po' ? <>
      <div className="form" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
        <label className="f"><span>Vendor name *</span><input className="in" list="vendors" value={v.name || ''} onChange={(e) => { const m = (vendors || []).find((x) => x.name === e.target.value); setF({ ...f, vendor: m ? { ...m } : { ...v, name: e.target.value } }); }} /><datalist id="vendors">{(vendors || []).map((x) => <option key={x.name} value={x.name} />)}</datalist></label>
        <F label="Vendor GSTIN" v={v.gstin} set={(x) => setV('gstin', x)} /><F label="Vendor state" v={v.state} set={(x) => setV('state', x)} placeholder="Maharashtra" />
        <F label="Vendor address" full v={v.address} set={(x) => setV('address', x)} />
        <F label="Contact person" v={v.contact} set={(x) => setV('contact', x)} /><F label="Mobile" v={v.mobile} set={(x) => setV('mobile', x)} /><F label="Email" v={v.email} set={(x) => setV('email', x)} />
        <F label="PO date" type="date" v={f.date} set={(x) => setF({ ...f, date: x })} /><F label="Delivery by" type="date" v={f.deliveryDate} set={(x) => setF({ ...f, deliveryDate: x })} />
        <F label="GST rate %" type="select" v={f.gstRate} set={(x) => setF({ ...f, gstRate: Number(x) })} options={[0, 5, 12, 18, 28].map((n) => [n, `${n}%`])} />
        <F label="Deliver to" full v={f.deliverTo} set={(x) => setF({ ...f, deliverTo: x })} placeholder={meta?.company?.address} />
        <F label="Reference / quotation of vendor" v={f.reference} set={(x) => setF({ ...f, reference: x })} />
      </div>
      <h3 style={{ margin: '12px 0 6px' }}>Items</h3><Items hsn items={f.items} setItems={(items) => setF({ ...f, items })} />
      <h3 style={{ margin: '12px 0 6px' }}>Terms</h3>
      {(f.terms || []).map((t, i) => <div key={i} className="row" style={{ marginBottom: 4 }}><input className="in sm" style={{ flex: 1 }} value={t} onChange={(e) => { const a = [...f.terms]; a[i] = e.target.value; setF({ ...f, terms: a }); }} /><button className="btn sm ghost" onClick={() => setF({ ...f, terms: f.terms.filter((_, j) => j !== i) })}>✕</button></div>)}
      <button className="btn sm" onClick={() => setF({ ...f, terms: [...(f.terms || []), ''] })}>+ Term</button>
    </> : <>
      <div className="form" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
        <F label="Client *" type="select" v={f.client} set={(x) => { const c = (clients || []).find((y) => y._id === x); setF({ ...f, client: x, placeOfSupply: c?.state || c?.sites?.[0]?.state || 'Maharashtra' }); }} options={(clients || []).map((c) => [c._id, c.name])} />
        <F label="Place of supply" v={f.placeOfSupply} set={(x) => setF({ ...f, placeOfSupply: x })} /><F label="Valid till" type="date" v={f.validTill} set={(x) => setF({ ...f, validTill: x })} />
        <F label="PO reference" v={f.poRef} set={(x) => setF({ ...f, poRef: x })} /><F label="Notes (printed)" v={f.notes} set={(x) => setF({ ...f, notes: x })} />
      </div>
      <div className="row" style={{ justifyContent: 'space-between', margin: '12px 0 6px' }}><b>Items</b>
        <select className="in sm" style={{ width: 320 }} value="" onChange={(e) => { const r = (meta?.rateCard || [])[e.target.value]; if (r) setF({ ...f, items: [...f.items.filter((x) => x.description), { description: `${r.service} – ${r.description}`, qty: 1, rate: r.rate }] }); }}><option value="">+ Add from rate card…</option>{(meta?.rateCard || []).map((r, i) => <option key={i} value={i}>{r.service} – {r.description} (₹{r.rate}/{r.unit})</option>)}</select></div>
      <Items items={f.items} setItems={(items) => setF({ ...f, items })} />
    </>}
  </Modal>;
}

// =================== Purchase orders ===================
export function PurchaseOrders() {
  const nav = useNavigate();
  const { data, reload } = useFetch('/purchaseorders');
  const [st, setSt] = useState('All');
  const [add, setAdd] = useState(false);
  const rows = (data || []).filter((p) => st === 'All' || p.status === st);
  return <Page title="Purchase Orders" crumb="Accounts › Purchase orders to vendors (filters, gauges, master calibration, services…)" actions={<Btn cls="pri" onClick={() => setAdd(true)}>+ New PO</Btn>}>
    <Chips options={['All', 'Draft', 'Issued', 'Received', 'Closed', 'Cancelled']} value={st} onChange={setSt} /><div style={{ height: 10 }} />
    <Card flush><Table rows={data ? rows : null} empty="No purchase orders yet" onRow={(p) => nav(`/purchaseorders/${p._id}`)} cols={[{ h: 'PO no.', r: (p) => <b>{p.number}</b> }, { h: 'Date', r: (p) => dt(p.date) }, { h: 'Vendor', r: (p) => p.vendor?.name }, { h: 'Items', r: (p) => p.items?.length, num: true }, { h: 'Taxable', r: (p) => inr(p.taxable), num: true }, { h: 'Total', r: (p) => inr(p.total), num: true }, { h: 'Delivery', r: (p) => dt(p.deliveryDate) }, { h: 'Status', r: (p) => <Badge s={p.status} /> }]} /></Card>
    {add && <NewDoc kind="po" onClose={() => setAdd(false)} onDone={(p) => { reload(); nav(`/purchaseorders/${p._id}`); }} />}
  </Page>;
}

export function PurchaseOrderDetail() {
  const { id } = useParams();
  const { toast } = useApp();
  const { data: p, setData, reload } = useFetch(`/purchaseorders/${id}`);
  if (!p) return <div className="empty">Loading…</div>;
  const locked = !['Draft', 'Issued'].includes(p.status);
  const v = p.vendor || {};
  const setV = (k, x) => setData({ ...p, vendor: { ...v, [k]: x } });
  const save = async (extra = {}) => { await put(`/purchaseorders/${p._id}`, { vendor: p.vendor, items: p.items, terms: p.terms, gstRate: p.gstRate, deliveryDate: p.deliveryDate, deliverTo: p.deliverTo, reference: p.reference, notes: p.notes, ...extra }); toast('Saved'); reload(); };
  return <Page title={`Purchase order ${p.number}`} crumb={<>Accounts › Purchase orders › {p.number} <Badge s={p.status} /></>} actions={<>
    <button className="btn" onClick={() => openFile(`/purchaseorders/${p._id}/pdf`)}>⬇ PDF</button>
    {!locked && <Btn onClick={() => save()}>Save</Btn>}
    {p.status === 'Draft' && <Btn cls="pri" onClick={() => save({ status: 'Issued' })}>Mark issued</Btn>}
    {p.status === 'Issued' && <Btn cls="teal" onClick={() => save({ status: 'Received' })}>Material received</Btn>}
    {p.status === 'Received' && <Btn onClick={() => save({ status: 'Closed' })}>Close PO</Btn>}
    {['Draft', 'Issued'].includes(p.status) && <Btn cls="danger" onClick={async () => { if (window.confirm('Cancel this PO?')) await save({ status: 'Cancelled' }); }}>Cancel</Btn>}</>}>
    <Card title="Vendor"><div className="form" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
      <F label="Vendor name" v={v.name} set={(x) => setV('name', x)} disabled={locked} /><F label="GSTIN" v={v.gstin} set={(x) => setV('gstin', x)} disabled={locked} /><F label="State" v={v.state} set={(x) => setV('state', x)} disabled={locked} />
      <F label="Address" full v={v.address} set={(x) => setV('address', x)} disabled={locked} />
      <F label="Contact" v={v.contact} set={(x) => setV('contact', x)} disabled={locked} /><F label="Mobile" v={v.mobile} set={(x) => setV('mobile', x)} disabled={locked} /><F label="Email" v={v.email} set={(x) => setV('email', x)} disabled={locked} />
      <F label="Delivery by" type="date" v={isoDate(p.deliveryDate)} set={(x) => setData({ ...p, deliveryDate: x })} disabled={locked} /><F label="GST rate %" type="select" v={p.gstRate} set={(x) => setData({ ...p, gstRate: Number(x) })} options={[0, 5, 12, 18, 28].map((n) => [n, `${n}%`])} disabled={locked} /><F label="Reference" v={p.reference} set={(x) => setData({ ...p, reference: x })} disabled={locked} />
      <F label="Deliver to" full v={p.deliverTo} set={(x) => setData({ ...p, deliverTo: x })} disabled={locked} />
    </div></Card>
    <Card title="Items"><Items hsn items={p.items || []} setItems={(items) => setData({ ...p, items })} locked={locked} /><Totals d={p} /></Card>
    <Card title="Terms">{(p.terms || []).map((t, i) => <div key={i} className="row" style={{ marginBottom: 4 }}><span className="muted">{i + 1}.</span>{locked ? <span>{t}</span> : <input className="in sm" style={{ flex: 1 }} value={t} onChange={(e) => { const a = [...p.terms]; a[i] = e.target.value; setData({ ...p, terms: a }); }} />}</div>)}{!locked && <button className="btn sm" onClick={() => setData({ ...p, terms: [...(p.terms || []), ''] })}>+ Term</button>}</Card>
  </Page>;
}

// =================== Party ledger & statements ===================
export function Ledger() {
  const nav = useNavigate();
  const { data } = useFetch('/ledger');
  const t = (k) => (data || []).reduce((s, r) => s + (r[k] || 0), 0);
  return <Page title="Party Ledger & Statements" crumb="Accounts › client-wise billed, received, outstanding & ageing — open a party for its ledger / statement">
    <Kpis items={[{ label: 'Billed', value: inr(t('billed')) }, { label: 'Received (incl. TDS)', value: inr(t('received')) }, { label: 'Outstanding', value: inr(t('outstanding')) }, { label: 'Over 60 days', value: inr(t('d60') + t('d90')) }]} />
    <Card flush><Table rows={data} empty="No issued invoices yet" onRow={(r) => nav(`/ledger/${r._id}`)} cols={[{ h: 'Party', r: (r) => <b>{r.name}</b> }, { h: 'Invoices', k: 'invoices', num: true }, { h: 'Billed', r: (r) => inr(r.billed), num: true }, { h: 'Received', r: (r) => inr(r.received), num: true }, { h: 'Advance', r: (r) => inr(r.advance), num: true }, { h: 'Outstanding', r: (r) => <b>{inr(r.outstanding)}</b>, num: true }, { h: 'Not due', r: (r) => inr(r.d0), num: true }, { h: '1–30 d', r: (r) => inr(r.d30), num: true }, { h: '31–60 d', r: (r) => inr(r.d60), num: true }, { h: '60+ d', r: (r) => inr(r.d90), num: true }]} /></Card>
  </Page>;
}

export function PartyLedger() {
  const { id } = useParams();
  const fy = new Date().getMonth() >= 3 ? new Date().getFullYear() : new Date().getFullYear() - 1;
  const [from, setFrom] = useState(`${fy}-04-01`);
  const [to, setTo] = useState(isoDate(new Date()));
  const { data: L } = useFetch(`/ledger/${id}?from=${from}&to=${to}`, [from, to]);
  const q = `from=${from}&to=${to}`;
  return <Page title={`Ledger — ${L?.client?.name || ''}`} crumb="Accounts › Party ledger › statement of account" actions={<>
    <button className="btn pri" onClick={() => openFile(`/ledger/${id}?${q}&format=pdf`)}>⬇ Statement PDF</button>
    <button className="btn" onClick={() => openFile(`/ledger/${id}?${q}&format=pdf&title=ledger`)}>⬇ Ledger PDF</button>
    <a className="btn" href={fileUrl(`/ledger/${id}?${q}&format=csv`)}>Excel (CSV)</a></>}>
    <div className="row" style={{ marginBottom: 10, gap: 8 }}>From <input className="in" type="date" style={{ width: 160 }} value={from} onChange={(e) => setFrom(e.target.value)} /> To <input className="in" type="date" style={{ width: 160 }} value={to} onChange={(e) => setTo(e.target.value)} />
      <Chips options={[['fy', 'This FY'], ['all', 'All time']]} value="" onChange={(x) => { if (x === 'fy') { setFrom(`${fy}-04-01`); setTo(isoDate(new Date())); } else { setFrom('2000-01-01'); setTo(isoDate(new Date())); } }} /></div>
    {!L ? <div className="empty">Loading…</div> : <>
      <Kpis items={[{ label: 'Opening', value: `${inr(Math.abs(L.opening))} ${L.opening >= 0 ? 'Dr' : 'Cr'}` }, { label: 'Debit (billed)', value: inr(L.totalDr) }, { label: 'Credit (received / TDS / CN)', value: inr(L.totalCr) }, { label: 'Closing', value: `${inr(Math.abs(L.closing))} ${L.closing >= 0 ? 'Dr' : 'Cr'}` }]} />
      <Card flush><Table rows={[{ date: L.from, particulars: 'Opening balance', ref: '', bal: L.opening }, ...L.rows]} cols={[{ h: 'Date', r: (r) => dt(r.date) }, { h: 'Particulars', k: 'particulars' }, { h: 'Voucher no.', k: 'ref' }, { h: 'Debit', r: (r) => (r.dr ? inr(r.dr) : ''), num: true }, { h: 'Credit', r: (r) => (r.cr ? inr(r.cr) : ''), num: true }, { h: 'Balance', r: (r) => `${inr(Math.abs(r.bal))} ${r.bal >= 0 ? 'Dr' : 'Cr'}`, num: true }]} /></Card>
    </>}
  </Page>;
}
