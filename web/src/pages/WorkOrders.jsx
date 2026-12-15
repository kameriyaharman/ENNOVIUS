import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { post, put } from '../api';
import { Badge, Btn, Card, Chips, DueBadge, F, Page, Table, Tabs, dt, inr, useApp, useFetch } from '../ui';

export function WorkOrders() {
  const nav = useNavigate();
  const [st, setSt] = useState('All');
  const { data } = useFetch('/workorders');
  const rows = (data || []).filter((w) => st === 'All' || w.status === st);
  return (
    <Page title="Work Orders" crumb="Operations › Work Orders — auto-created when a quotation is approved">
      <Chips options={['All', 'Open', 'Scheduled', 'In Progress', 'Partially Done', 'Completed', 'Closed']} value={st} onChange={setSt} />
      <div style={{ height: 10 }} />
      <Card flush><Table rows={data ? rows : null} onRow={(w) => nav(`/workorders/${w._id}`)} cols={[{ h: 'WO', r: (w) => <b>{w.number}</b> }, { h: 'Client', r: (w) => w.client?.name }, { h: 'Site', k: 'site' }, { h: 'Client PO', r: (w) => w.clientPO?.number }, { h: 'Quote', r: (w) => w.quotation?.number }, { h: 'Scope', r: (w) => w.scope.map((s) => `${s.qty} × ${s.test?.split('–')[0]}`).join('; ') }, { h: 'Progress', r: (w) => `${w.assetLines.filter((l) => l.done).length} / ${w.assetLines.length}` }, { h: 'Value', r: (w) => inr(w.value), num: true }, { h: 'Status', r: (w) => <Badge s={w.status} /> }]} /></Card>
    </Page>
  );
}

export function WorkOrderDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { can, toast } = useApp();
  const { data: w, reload, setData } = useFetch(`/workorders/${id}`);
  const { data: jobs } = useFetch(`/jobs?workOrder=${id}`);
  const { data: invoices } = useFetch(`/invoices?workOrder=${id}`);
  const { data: activity } = useFetch(can('activity') ? `/activity?entity=WorkOrder` : null);
  const [tab, setTab] = useState('Scope & tests');
  const [extra, setExtra] = useState('');
  if (!w) return <div className="empty">Loading…</div>;
  const total = w.assetLines.length, done = w.assetLines.filter((l) => l.done).length;
  const printSheet = () => {
    const win = window.open('', '_blank');
    win.document.write(`<html><head><title>${w.number} job sheet</title><style>body{font-family:sans-serif;font-size:12px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:5px;text-align:left}</style></head><body><div style="display:flex;align-items:center;gap:14px;border-bottom:2px dashed #333;padding-bottom:6px"><img src="/ennovius-logo.jpg" style="height:52px"/><div style="flex:1;text-align:center"><b style="font-size:15px">ENNOVIUS SOLUTIONS PRIVATE LIMITED</b><br/><span style="font-size:10px">GALA NO.28, PILOT INDUSTRIAL ESTATE, NAVGHAR, VASAI(E) – 401208, MAHARASHTRA (INDIA), GSTIN: 27AAJCE4896N1ZQ · Mob. +91-7499202971</span></div></div><h2 style="text-align:center">JOB SHEET — ${w.number}</h2><p><b>Client:</b> ${w.client?.name} · <b>Site:</b> ${w.site || ''} · <b>PO:</b> ${w.clientPO?.number || ''} · <b>Contact:</b> ${w.siteContact || ''}</p><h3>Scope</h3><table><tr><th>#</th><th>Service</th><th>Test</th><th>Qty</th><th>Templates</th></tr>${w.scope.map((s, i) => `<tr><td>${i + 1}</td><td>${s.service}</td><td>${s.test}</td><td>${s.qty}</td><td>${(s.templates || []).join(', ')}</td></tr>`).join('')}</table><h3>Assets</h3><table><tr><th>Tag</th><th>Asset</th><th>Area</th><th>Done</th></tr>${w.assetLines.map((l) => `<tr><td>${l.asset?.tag}</td><td>${l.asset?.name}</td><td>${l.asset?.area || ''}</td><td>${l.done ? '✔' : ''}</td></tr>`).join('')}</table><script>print()</script></body></html>`);
  };
  return (
    <Page title="Work Order" crumb={`Operations › Work Orders › ${w.number}`} actions={<>
      <button className="btn" onClick={printSheet}>Print job sheet</button>
      {can('workorders', true) && <Btn onClick={async () => { const d = await post(`/workorders/${w._id}/close`); setData({ ...w, status: d.status }); toast('Work order closed'); }}>Close WO</Btn>}
      {can('jobs', true) && <button className="btn pri" onClick={() => nav(`/schedule?wo=${w._id}`)}>Schedule</button>}</>}>
      <Card>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div><h2 style={{ fontSize: 17 }}>{w.number}{can('workorders', true) && <button className="btn sm ghost" title="Change WO number" onClick={async () => { const n = window.prompt('Work order number', w.number); if (!n || n === w.number) return; await put(`/workorders/${w._id}`, { number: n.trim() }); toast('WO number changed'); reload(); }}>✎</button>} · {w.client?.name} · {w.site}</h2><div className="small muted">Client PO: {w.clientPO?.number || '—'} {w.clientPO?.date ? `dt ${dt(w.clientPO.date)}` : ''} · Quote {w.quotation?.number || '—'} · Value {inr(w.value)} + GST</div></div>
          <div className="row"><Badge s={w.status} /><div style={{ width: 200 }}><div className="small muted">Progress {done} / {total}</div><div className="bar" style={{ gridTemplateColumns: '1fr', margin: 0 }}><span className="t"><i style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></span></div></div></div>
        </div>
      </Card>
      <div style={{ marginTop: 12 }}><Tabs tabs={['Scope & tests', 'Schedule / visits', `Assets (${total})`, 'Details', 'Invoices', 'Extra scope']} value={tab} onChange={setTab} /></div>
      {tab === 'Scope & tests' && <Card flush><Table rows={w.scope} cols={[{ h: '#', r: (_, i) => i + 1 }, { h: 'Service', k: 'service' }, { h: 'Test / parameter', k: 'test' }, { h: 'Qty', k: 'qty', num: true }, { h: 'Done', k: 'done', num: true }, { h: 'Std. / method', k: 'standard' }, { h: 'Templates', r: (s) => (s.templates || []).join(', ') }, { h: 'Validity', r: (s) => `${s.validityMonths} M` }, { h: 'Rate', r: (s) => inr(s.rate), num: true }]} /></Card>}
      {tab === 'Schedule / visits' && <Card flush actions={can('jobs', true) && <button className="btn sm pri" onClick={() => nav(`/schedule?wo=${w._id}`)}>+ Plan next visit</button>} title="Visits"><Table rows={jobs} onRow={(j) => nav(`/jobs/${j._id}`)} cols={[{ h: 'Visit', r: (_, i) => `V${(jobs?.length || 0) - i}` }, { h: 'Job', k: 'number' }, { h: 'Date', r: (j) => `${dt(j.dateFrom)}${j.dateTo && dt(j.dateTo) !== dt(j.dateFrom) ? ' – ' + dt(j.dateTo) : ''}` }, { h: 'Engineer', r: (j) => j.engineers.map((e) => e.name).join(', ') }, { h: 'Kit', r: (j) => [j.kit?.code, ...(j.kits || []).map((k) => k.code)].filter(Boolean).join(', ') }, { h: 'Items', r: (j) => j.assets.length, num: true }, { h: 'Status', r: (j) => <Badge s={j.status} /> }]} empty="Not scheduled yet" /></Card>}
      {tab.startsWith('Assets') && <Card flush title="Linked assets" actions={can('workorders', true) && <Btn cls="sm" onClick={async () => { await post(`/workorders/${w._id}/generate-assets`); reload(); toast('Assets created for remaining scope'); }}>Create assets for remaining scope</Btn>}>
        <Table rows={w.assetLines} cols={[{ h: 'Tag', r: (l) => l.asset?.tag }, { h: 'Asset', r: (l) => l.asset?.name }, { h: 'Type', r: (l) => l.asset?.type }, { h: 'Area', r: (l) => l.asset?.area }, { h: 'Scope line', r: (l) => `${l.line + 1}. ${w.scope[l.line]?.test?.split('–')[0] || ''}` }, { h: 'Done', r: (l) => (l.done ? '✔' : '') }, { h: 'Billed', r: (l) => (l.billed ? '✔' : '') }, { h: 'Next due', r: (l) => <DueBadge date={l.asset?.nextDue} /> }]} />
        <p className="small muted" style={{ padding: '0 14px' }}>Placeholder assets (e.g. “Pressure gauge #3”) can be renamed with the client's tag no. by the engineer at site or in Client Assets.</p>
      </Card>}
      {tab === 'Details' && <Card><div className="form" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
        <F label="Client contact at site" type="select" v={w.siteContact} set={(v) => setData({ ...w, siteContact: v })} options={(w.client?.contacts || []).map((c) => c.name)} />
        <F label="Priority" type="select" v={w.priority} set={(v) => setData({ ...w, priority: v })} options={['Low', 'Normal', 'High', 'Urgent']} />
        <F label="Report format" v={w.reportFormat} set={(v) => setData({ ...w, reportFormat: v })} placeholder="Ennovius standard / Client format" />
        <F label="Payment terms" v={w.paymentTerms} set={(v) => setData({ ...w, paymentTerms: v })} />
        <F label="Client PO no." v={w.clientPO?.number} set={(v) => setData({ ...w, clientPO: { ...w.clientPO, number: v } })} />
        <F label="Sales owner" v={w.salesOwner?.name} disabled />
      </div><div style={{ marginTop: 10 }}>{can('workorders', true) && <Btn cls="pri" onClick={async () => { await put(`/workorders/${w._id}`, { siteContact: w.siteContact, priority: w.priority, reportFormat: w.reportFormat, paymentTerms: w.paymentTerms, clientPO: w.clientPO }); toast('Saved'); }}>Save details</Btn>}</div></Card>}
      {tab === 'Invoices' && <Card flush><Table rows={invoices} onRow={(i) => nav(`/invoices/${i._id}`)} cols={[{ h: 'Invoice', k: 'number' }, { h: 'Date', r: (i) => dt(i.date) }, { h: 'Total', r: (i) => inr(i.total), num: true }, { h: 'Status', r: (i) => <Badge s={i.status} /> }]} empty="No invoice yet — drafted automatically when QA approves certificates" /></Card>}
      {tab === 'Extra scope' && <Card title="Additional items found at site → Sales approves & prices">
        <Table rows={w.extraScope} cols={[{ h: 'When', r: (x) => dt(x.at) }, { h: 'By', k: 'by' }, { h: 'Item', k: 'text' }, { h: 'Status', r: (x) => <Badge s={x.status} /> }]} empty="None" />
        <div className="row" style={{ marginTop: 8 }}><input className="in" style={{ flex: 1 }} value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="e.g. 4 extra gauges found in Block B" /><Btn onClick={async () => { const d = await post(`/workorders/${w._id}/extra-scope`, { text: extra }); setData({ ...w, extraScope: d.extraScope }); setExtra(''); }}>Request extra scope</Btn></div>
      </Card>}
      {activity && null}
    </Page>
  );
}
