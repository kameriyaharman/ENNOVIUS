import React, { useState } from 'react';
import { post, put } from '../api';
import { Badge, Btn, Card, F, Kpis, Modal, Page, Table, days, dt, inr, isoDate, lakh, useApp, useFetch } from '../ui';

export default function AMC() {
  const { can, toast } = useApp();
  const { data, reload } = useFetch('/amc');
  const { data: clients } = useFetch('/clients');
  const [edit, setEdit] = useState(null);
  const [sel, setSel] = useState(null);
  const rows = data || [];
  const active = rows.filter((a) => a.status === 'Active');
  const visitsThisMonth = active.flatMap((a) => a.visits).filter((v) => v.planned && new Date(v.planned).getMonth() === new Date().getMonth() && new Date(v.planned).getFullYear() === new Date().getFullYear()).length;
  const renew = active.filter((a) => a.to && days(a.to) <= 60);
  return (
    <Page title="AMC & Rate Contracts" crumb="Sales › AMC / Contracts — planned visits, billing schedule and renewal" actions={can('amc', true) && <button className="btn pri" onClick={() => setEdit({ type: 'AMC', billing: 'Quarterly', status: 'Active', from: isoDate(new Date()), to: isoDate(new Date(Date.now() + 364 * 86400e3)), visits: [] })}>+ New contract</button>}>
      <Kpis items={[{ label: 'Active AMCs', value: active.length, sub: `${lakh(active.reduce((s, a) => s + (a.value || 0), 0))} / year` }, { label: 'Visits due this month', value: visitsThisMonth }, { label: 'Renewals in 60 days', value: renew.length, sub: lakh(renew.reduce((s, a) => s + (a.value || 0), 0)) }]} />
      <Card flush><Table rows={data} onRow={setSel} cols={[{ h: 'Contract', r: (a) => <b>{a.number}</b> }, { h: 'Type', k: 'type' }, { h: 'Client', r: (a) => a.client?.name }, { h: 'Services', k: 'services' }, { h: 'Period', r: (a) => `${dt(a.from)} – ${dt(a.to)}` }, { h: 'Visits / yr', r: (a) => a.visitsPerYear || 'On call' }, { h: 'Done', r: (a) => `${a.visits.filter((v) => v.status === 'Done').length} / ${a.visits.length}` }, { h: 'Value', r: (a) => (a.value ? inr(a.value) : 'As per use'), num: true }, { h: 'Billing', k: 'billing' }, { h: 'Status', r: (a) => (a.to && days(a.to) <= 60 && a.status === 'Active' ? <Badge tone="warn">Renew {days(a.to)} d</Badge> : <Badge s={a.status} />) }]} /></Card>
      {sel && <Modal wide title={`${sel.number} — visit plan`} onClose={() => setSel(null)} footer={can('amc', true) && <button className="btn" onClick={() => { setEdit({ ...sel, client: sel.client?._id, visits: sel.visits.map((v) => ({ ...v, workOrder: v.workOrder?._id })) }); setSel(null); }}>Edit</button>}>
        <Table rows={sel.visits} cols={[{ h: 'Visit', r: (_, i) => i + 1 }, { h: 'Planned', r: (v) => dt(v.planned) }, { h: 'Scope', k: 'scope' }, { h: 'WO', r: (v) => v.workOrder?.number || (v.planned && days(v.planned) > 30 ? 'auto 30 d before' : '—') }, { h: 'Status', r: (v) => <Badge s={v.status} /> }]} />
        <div className="small muted" style={{ marginTop: 8 }}>Rules: WO auto-created 30 days before each visit · billing schedule creates invoice drafts · contract rates used in all quotes · renewal reminder 60 days before end.</div>
      </Modal>}
      {edit && <Modal wide title={edit._id ? `Edit ${edit.number}` : 'New contract'} onClose={() => setEdit(null)} footer={<Btn cls="pri" onClick={async () => { edit._id ? await put(`/amc/${edit._id}`, edit) : await post('/amc', edit); toast('Saved'); setEdit(null); reload(); }}>Save</Btn>}>
        <div className="form" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
          <F label="Type" type="select" v={edit.type} set={(v) => setEdit({ ...edit, type: v })} options={['AMC', 'Rate Contract']} />
          <F label="Client" type="select" v={edit.client} set={(v) => setEdit({ ...edit, client: v })} options={(clients || []).map((c) => [c._id, c.name])} />
          <F label="Services" v={edit.services} set={(v) => setEdit({ ...edit, services: v })} />
          <F label="From" type="date" v={edit.from} set={(v) => setEdit({ ...edit, from: v })} /><F label="To" type="date" v={edit.to} set={(v) => setEdit({ ...edit, to: v })} />
          <F label="Visits per year" type="number" v={edit.visitsPerYear} set={(v) => setEdit({ ...edit, visitsPerYear: v })} />
          <F label="Contract value (₹)" type="number" v={edit.value} set={(v) => setEdit({ ...edit, value: v })} />
          <F label="Billing" type="select" v={edit.billing} set={(v) => setEdit({ ...edit, billing: v })} options={['Monthly', 'Quarterly', 'Half-yearly', 'Per visit', 'Per job']} />
          <F label="Status" type="select" v={edit.status} set={(v) => setEdit({ ...edit, status: v })} options={['Active', 'Expired', 'Cancelled']} />
        </div>
        <h3 style={{ marginTop: 12 }}>Visit plan</h3>
        {edit.visits.map((v, i) => <div className="row" key={i} style={{ marginBottom: 5 }}><input className="in sm" type="date" style={{ width: 160 }} value={isoDate(v.planned)} onChange={(e) => { const a = [...edit.visits]; a[i] = { ...v, planned: e.target.value }; setEdit({ ...edit, visits: a }); }} /><input className="in sm" style={{ flex: 1 }} placeholder="Scope" value={v.scope || ''} onChange={(e) => { const a = [...edit.visits]; a[i] = { ...v, scope: e.target.value }; setEdit({ ...edit, visits: a }); }} /><button className="btn sm ghost" onClick={() => setEdit({ ...edit, visits: edit.visits.filter((_, j) => j !== i) })}>✕</button></div>)}
        <button className="btn sm" onClick={() => setEdit({ ...edit, visits: [...edit.visits, { scope: edit.services, status: 'Planned' }] })}>+ Visit</button>
        {!edit._id && edit.visitsPerYear > 0 && <button className="btn sm" style={{ marginLeft: 6 }} onClick={() => { const n = Number(edit.visitsPerYear); const f = new Date(edit.from); const step = 12 / n; setEdit({ ...edit, visits: Array.from({ length: n }, (_, i) => { const d = new Date(f); d.setMonth(d.getMonth() + Math.round(i * step)); return { planned: isoDate(d), scope: edit.services, status: 'Planned' }; }) }); }}>Auto-plan {edit.visitsPerYear} visits</button>}
      </Modal>}
    </Page>
  );
}
