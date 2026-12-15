import React, { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { fileUrl, get, openFile, post, put } from '../api';
import { Badge, Btn, Card, Chips, F, Modal, Page, Table, dt, inr, isoDate, useApp, useFetch, useForm } from '../ui';

export function Invoices() {
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const { user } = useApp();
  const [st, setSt] = useState(sp.get('status') || 'All');
  const [creating, setCreating] = useState(false);
  const { data } = useFetch('/invoices');
  const rows = (data || []).filter((i) => st === 'All' || st.split(',').includes(i.status));
  return (
    <Page title="Invoices" crumb="Accounts › Invoices — bill only what QA has approved" actions={['admin', 'accounts'].includes(user.role) && <><Btn cls="pri" onClick={() => setCreating(true)}>+ Create invoice</Btn><a className="btn" href={fileUrl('/export/invoices')}>Export (Tally / Excel)</a><a className="btn" href={fileUrl('/export/payments')}>Export receipts</a></>}>
      <Chips options={['All', 'Draft', 'Issued', 'Part Paid', 'Overdue', 'Paid', 'Issued,Part Paid,Overdue']} value={st} onChange={setSt} />
      <div style={{ height: 10 }} />
      {creating && <NewInvoice onClose={() => setCreating(false)} onDone={(inv) => nav(`/invoices/${inv._id}`)} />}
      <Card flush><Table rows={data ? rows : null} onRow={(i) => nav(`/invoices/${i._id}`)} cols={[{ h: 'Invoice', r: (i) => <b>{i.number}</b> }, { h: 'Date', r: (i) => dt(i.date) }, { h: 'Client', r: (i) => i.client?.name }, { h: 'WO', r: (i) => i.workOrder?.number }, { h: 'Certs', r: (i) => i.certificates?.length, num: true }, { h: 'Taxable', r: (i) => inr(i.taxable), num: true }, { h: 'Total', r: (i) => inr(i.total), num: true }, { h: 'Balance', r: (i) => inr(i.balance), num: true }, { h: 'Due', r: (i) => dt(i.dueDate) }, { h: 'Status', r: (i) => <Badge s={i.status} /> }]} /></Card>
    </Page>
  );
}

export function InvoiceDetail() {
  const { id } = useParams();
  const { user, toast } = useApp();
  const { data: inv, reload, setData } = useFetch(`/invoices/${id}`);
  const { data: pays, reload: reloadPays } = useFetch(`/payments?invoice=${id}`);
  const [pay, setPay] = useState(false);
  const [cn, setCn] = useState(false);
  const [rev, setRev] = useState(false);
  const [revReason, setRevReason] = useState('');
  if (!inv) return <div className="empty">Loading…</div>;
  const acc = ['admin', 'accounts'].includes(user.role);
  const draft = inv.status === 'Draft';
  const setItem = (i, k, v) => { const it = [...inv.items]; it[i] = { ...it[i], [k]: v, amount: (k === 'qty' ? v : it[i].qty) * (k === 'rate' ? v : it[i].rate) }; setData({ ...inv, items: it }); };
  const same = (inv.placeOfSupply || '').toLowerCase() === 'maharashtra';
  return (
    <Page title="Tax Invoice" crumb={<>Accounts › Invoices › {inv.number} <Badge s={inv.status} /></>} actions={<>
      <button className="btn" onClick={() => openFile(`/invoices/${inv._id}/pdf`)}>Preview PDF</button>
      {acc && draft && <Btn onClick={async () => { await put(`/invoices/${inv._id}`, { items: inv.items, placeOfSupply: inv.placeOfSupply, poRef: inv.poRef }); toast('Saved'); reload(); }}>Save draft</Btn>}
      {acc && draft && <Btn cls="pri" onClick={async () => { await put(`/invoices/${inv._id}`, { items: inv.items, placeOfSupply: inv.placeOfSupply, poRef: inv.poRef }); const d = await post(`/invoices/${inv._id}/issue`); toast(`Issued ${d.number} — locked`); reload(); reloadPays(); }}>Issue invoice</Btn>}
      {acc && !draft && inv.status !== 'Cancelled' && <button className="btn" onClick={() => setRev(true)}>Revise invoice</button>}
      {acc && !draft && <Btn cls="teal" onClick={async () => { const r = await post(`/invoices/${inv._id}/remind`); if (r.whatsappLink) window.open(r.whatsappLink, '_blank'); }}>Send WhatsApp</Btn>}
      {acc && !draft && <Btn onClick={async () => { await post('/certificates/send', { ids: inv.certificates, channel: 'email' }); toast('Emailed with certificates'); }}>Email with certificates</Btn>}
      <button className="btn" onClick={() => toast('E-invoice (IRN) is optional for services — connect your GSP in Settings › Integrations when turnover requires it.')}>E-invoice (IRN)</button></>}>
      <div className="grid g21">
        <div className="grid">
          {inv.revision > 0 && <div className="alert info">Revised invoice — Rev. {inv.revision}: {inv.revisionReason}{draft ? ' · edit the lines below and click “Issue invoice” to re-issue with the same number.' : ''}</div>}
          <Card title="Bill to"><div className="bold" style={{ fontSize: 15 }}>{inv.client?.billingName || inv.client?.name}</div>
            <div className="small">{(inv.client?.billingAddress || inv.client?.sites?.find((x) => x.name === inv.site)?.address || inv.client?.sites?.[0]?.address || '') || <span className="muted">No billing address — add it in Clients › Edit › Billing address</span>}</div>
            <div className="small muted">{[inv.client?.state && `State: ${inv.client.state}`, inv.client?.gstin && `GSTIN: ${inv.client.gstin}`, inv.client?.pan && `PAN: ${inv.client.pan}`].filter(Boolean).join(' · ')}</div></Card>
          <Card><div className="form" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
            <F label="Invoice no."  v={inv.number} disabled /><F label="Date" v={dt(inv.date)} disabled /><F label="Client" v={inv.client?.name} disabled />
            <F label="Bill to GSTIN" v={inv.client?.gstin} disabled /><F label="Place of supply" v={inv.placeOfSupply} set={(v) => setData({ ...inv, placeOfSupply: v })} disabled={!draft} /><F label="Against" v={`${inv.workOrder?.number || ''} · PO ${inv.poRef || ''}`} disabled />
            <F label="Due date" v={dt(inv.dueDate)} disabled /><F label="SAC code" v={inv.sac} disabled /><F label="Certificates" v={`${inv.certificates?.length || 0} (auto attached)`} disabled />
          </div></Card>
          <Card title="Items (auto from WO + approved certificates)" flush actions={draft && acc && <button className="btn sm" onClick={() => setData({ ...inv, items: [...inv.items, { description: 'Travel & conveyance', qty: 1, rate: 0, amount: 0 }] })}>+ Line</button>}>
            <Table rows={inv.items} cols={[{ h: '#', r: (_, i) => i + 1 }, { h: 'Description', r: (it, i) => (draft && acc ? <input className="in sm" value={it.description} onChange={(e) => setItem(i, 'description', e.target.value)} /> : it.description) }, { h: 'SAC', r: (it) => it.sac || inv.sac }, { h: 'Qty', r: (it, i) => (draft && acc ? <input className="in sm" type="number" style={{ width: 60 }} value={it.qty} onChange={(e) => setItem(i, 'qty', Number(e.target.value))} /> : it.qty), num: true }, { h: 'Rate', r: (it, i) => (draft && acc ? <input className="in sm" type="number" style={{ width: 90 }} value={it.rate} onChange={(e) => setItem(i, 'rate', Number(e.target.value))} /> : inr(it.rate)), num: true }, { h: 'Amount', r: (it) => inr(it.amount), num: true }]} />
          </Card>
          <Card title="Payment received" flush actions={acc && !draft && inv.balance > 0 && <button className="btn sm pri" onClick={() => setPay(true)}>+ Record payment</button>}>
            <Table rows={pays} cols={[{ h: 'Date', r: (p) => dt(p.date) }, { h: 'Mode', r: (p) => `${p.mode}${p.advance ? ' (advance)' : ''}` }, { h: 'Ref.', k: 'ref' }, { h: 'Amount', r: (p) => inr(p.amount), num: true }, { h: 'TDS', r: (p) => inr(p.tds), num: true }]} empty="No payments yet" />
          </Card>
          {inv.creditNotes?.length > 0 && <Card title="Credit notes" flush><Table rows={inv.creditNotes} cols={[{ h: 'No.', k: 'number' }, { h: 'Date', r: (c) => dt(c.date) }, { h: 'Amount', r: (c) => inr(c.amount), num: true }, { h: 'Reason', k: 'reason' }]} /></Card>}
        </div>
        <Card title="Totals">
          {[['Taxable', inv.taxable], ...(inv.igst ? [['IGST 18%', inv.igst]] : [['CGST 9%', inv.cgst], ['SGST 9%', inv.sgst]]), ['Total', inv.total], ['Received', inv.received], ['TDS', inv.tds], ['Balance', inv.balance]].map(([k, v]) => <div key={k} className="row" style={{ justifyContent: 'space-between', margin: '7px 0' }}><span className={k === 'Total' || k === 'Balance' ? 'bold' : ''}>{k}</span><span className={k === 'Balance' ? 'bold' : ''}>{inr(v)}</span></div>)}
          <div className="small muted">{same ? 'Maharashtra → CGST + SGST' : 'Other state → IGST'} · Draft totals recalculate on save.</div>
          {inv.locked && <div className="alert info" style={{ marginTop: 10 }}>Invoice locked after issue — changes only by credit note.{acc && <div style={{ marginTop: 6 }}><button className="btn sm" onClick={() => setCn(true)}>+ Credit note</button></div>}</div>}
        </Card>
      </div>
      {pay && <PayModal inv={inv} onClose={() => setPay(false)} onDone={() => { setPay(false); reload(); reloadPays(); }} />}
      {rev && <Modal title={`Revise invoice ${inv.number}`} onClose={() => setRev(false)} footer={<><button className="btn" onClick={() => setRev(false)}>Cancel</button><Btn cls="pri" disabled={!revReason.trim()} onClick={async () => { await post(`/invoices/${inv._id}/revise`, { reason: revReason }); toast('Invoice opened for revision — edit and Issue again'); setRev(false); setRevReason(''); reload(); }}>Open for revision</Btn></>}>
        <p className="small">The invoice keeps the same number and is printed as <b>Rev. {(inv.revision || 0) + 1}</b> (“Tax invoice (revised)”). The current version is saved in history; payments already received stay linked.</p>
        <div className="form"><F full required label="Reason for revision" v={revReason} set={setRevReason} placeholder="e.g. Rate corrected as per client PO" /></div></Modal>}
      {cn && <CNModal inv={inv} onClose={() => setCn(false)} onDone={() => { setCn(false); reload(); }} />}
    </Page>
  );
}
function PayModal({ inv, onClose, onDone }) {
  const [f, s] = useForm({ date: isoDate(new Date()), mode: 'NEFT', amount: inv.balance, tds: 0 });
  return <Modal title={`Record payment — ${inv.number}`} onClose={onClose} footer={<Btn cls="pri" onClick={async () => { await post(`/invoices/${inv._id}/payment`, f); onDone(); }}>Save</Btn>}>
    <div className="form"><F label="Date" type="date" v={f.date} set={s('date')} /><F label="Mode" type="select" v={f.mode} set={s('mode')} options={['NEFT', 'Cheque', 'UPI', 'Cash']} /><F label="Amount received (₹)" type="number" v={f.amount} set={s('amount')} /><F label={`TDS deducted (₹) — client TDS ${inv.client?.tdsPercent ?? 2}%`} type="number" v={f.tds} set={s('tds')} /><F label="Reference / UTR / cheque no." full v={f.ref} set={s('ref')} /></div>
    <button className="btn sm" onClick={() => { const t = Math.round(inv.taxable * 0.02); s('tds')(t); s('amount')(inv.balance - t); }}>Auto-split 2% TDS on taxable</button>
  </Modal>;
}
function CNModal({ inv, onClose, onDone }) {
  const [f, s] = useForm({});
  return <Modal title="Credit note" onClose={onClose} footer={<Btn cls="pri" onClick={async () => { await post(`/invoices/${inv._id}/credit-note`, f); onDone(); }}>Create</Btn>}><div className="form"><F label="Amount (₹)" type="number" v={f.amount} set={s('amount')} /><F label="Reason" v={f.reason} set={s('reason')} /></div></Modal>;
}

export function Payments() {
  const { data } = useFetch('/payments');
  return (
    <Page title="Payments" crumb="Accounts › Payments — NEFT, cheque, UPI, cash with TDS">
      <Card flush><Table rows={data} cols={[{ h: 'Date', r: (p) => dt(p.date) }, { h: 'Client', r: (p) => p.client?.name }, { h: 'Invoice', r: (p) => p.invoice?.number || (p.advance ? 'Advance (unadjusted)' : '—') }, { h: 'Mode', k: 'mode' }, { h: 'Ref.', k: 'ref' }, { h: 'Amount', r: (p) => inr(p.amount), num: true }, { h: 'TDS', r: (p) => inr(p.tds), num: true }]} /></Card>
    </Page>
  );
}

// Manual invoice: any client, optional work order, free line items (or pick from the rate card). Saved as Draft → review → Issue.
function NewInvoice({ onClose, onDone }) {
  const { meta, toast } = useApp();
  const { data: clients } = useFetch('/clients');
  const [f, setF] = useState({ client: '', workOrder: '', poRef: '', placeOfSupply: '', items: [{ description: '', qty: 1, rate: 0 }] });
  const [wos, setWos] = useState([]);
  const [busy, setBusy] = useState(false);
  const client = (clients || []).find((c) => c._id === f.client);
  const pickClient = async (id) => {
    const c = (clients || []).find((x) => x._id === id);
    setF({ ...f, client: id, workOrder: '', placeOfSupply: c?.state || c?.sites?.[0]?.state || 'Maharashtra' });
    try { setWos(id ? await get(`/workorders?client=${id}`) : []); } catch { setWos([]); }
  };
  const setItem = (i, k, v) => { const it = f.items.map((x) => ({ ...x })); it[i][k] = v; setF({ ...f, items: it }); };
  const taxable = f.items.reduce((s, i) => s + Math.round((Number(i.qty) || 0) * (Number(i.rate) || 0)), 0);
  const same = (f.placeOfSupply || '').toLowerCase() === 'maharashtra';
  const tax = Math.round(taxable * 0.18);
  const ok = f.client && f.items.some((i) => i.description && Number(i.qty) > 0 && Number(i.rate) > 0);
  const save = async () => {
    setBusy(true);
    try {
      const items = f.items.filter((i) => i.description).map((i) => ({ description: i.description, qty: Number(i.qty) || 0, rate: Number(i.rate) || 0 }));
      const inv = await post('/invoices', { client: f.client, workOrder: f.workOrder || undefined, poRef: f.poRef, placeOfSupply: f.placeOfSupply, items });
      toast('Draft invoice created — check and click Issue invoice'); onDone(inv);
    } finally { setBusy(false); }
  };
  return <Modal title="Create invoice" wide onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><Btn cls="pri" disabled={!ok || busy} onClick={save}>Create draft</Btn></>}>
    <div className="form" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
      <F label="Client" type="select" required v={f.client} set={pickClient} options={(clients || []).map((c) => [c._id, c.name])} />
      <F label="Against work order (optional)" type="select" v={f.workOrder} set={(v) => setF({ ...f, workOrder: v, poRef: f.poRef || (wos.find((w) => w._id === v)?.poRef || '') })} options={(wos || []).map((w) => [w._id, `${w.number}${w.status ? ` · ${w.status}` : ''}`])} />
      <F label="Place of supply (state)" v={f.placeOfSupply} set={(v) => setF({ ...f, placeOfSupply: v })} placeholder="Maharashtra" />
      <F label="PO reference" v={f.poRef} set={(v) => setF({ ...f, poRef: v })} />
    </div>
    {client?.gstin && <div className="small muted" style={{ marginTop: 4 }}>Bill to GSTIN: {client.gstin}</div>}
    <div className="row" style={{ justifyContent: 'space-between', marginTop: 14 }}><b>Items</b>
      <select className="in sm" style={{ width: 320 }} value="" onChange={(e) => { const r = (meta?.rateCard || [])[e.target.value]; if (!r) return; const it = f.items.filter((x) => x.description || Number(x.rate)); setF({ ...f, items: [...it, { description: `${r.service} – ${r.description}`, qty: 1, rate: r.rate }] }); }}>
        <option value="">+ Add from rate card…</option>{(meta?.rateCard || []).map((r, i) => <option key={i} value={i}>{r.service} – {r.description} (₹{r.rate}/{r.unit})</option>)}
      </select></div>
    <table className="tbl" style={{ marginTop: 6 }}><thead><tr><th>#</th><th>Description</th><th className="num">Qty</th><th className="num">Rate (₹)</th><th className="num">Amount</th><th /></tr></thead><tbody>
      {f.items.map((it, i) => <tr key={i}><td>{i + 1}</td>
        <td><input className="in sm" style={{ width: '100%' }} placeholder="e.g. HVAC validation – OT 1 & 2" value={it.description} onChange={(e) => setItem(i, 'description', e.target.value)} /></td>
        <td className="num"><input className="in sm" type="number" style={{ width: 70 }} value={it.qty} onChange={(e) => setItem(i, 'qty', e.target.value)} /></td>
        <td className="num"><input className="in sm" type="number" style={{ width: 100 }} value={it.rate} onChange={(e) => setItem(i, 'rate', e.target.value)} /></td>
        <td className="num">{inr(Math.round((Number(it.qty) || 0) * (Number(it.rate) || 0)))}</td>
        <td>{f.items.length > 1 && <button className="btn sm ghost" onClick={() => setF({ ...f, items: f.items.filter((_, j) => j !== i) })}>✕</button>}</td></tr>)}
    </tbody></table>
    <button className="btn sm" style={{ marginTop: 6 }} onClick={() => setF({ ...f, items: [...f.items, { description: '', qty: 1, rate: 0 }] })}>+ Line</button>
    <div style={{ marginTop: 12, marginLeft: 'auto', maxWidth: 280 }}>
      {[['Taxable', taxable], ...(same ? [['CGST 9%', tax / 2], ['SGST 9%', tax / 2]] : [['IGST 18%', tax]]), ['Total', taxable + tax]].map(([k, v]) => <div key={k} className="row" style={{ justifyContent: 'space-between', margin: '4px 0' }}><span className={k === 'Total' ? 'bold' : ''}>{k}</span><span className={k === 'Total' ? 'bold' : ''}>{inr(v)}</span></div>)}
      <div className="small muted">Saved as Draft. Invoice number is given when you click “Issue invoice”.</div>
    </div>
  </Modal>;
}
