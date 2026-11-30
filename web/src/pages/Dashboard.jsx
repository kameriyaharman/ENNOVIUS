import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Badge, Bars, Card, Kpis, Page, Table, dt, inr, lakh, useApp, useFetch, waLink, days, Btn } from '../ui';
import { post } from '../api';

const today = () => new Date().toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });

export default function Dashboard() {
  const { user } = useApp();
  const { data, reload } = useFetch('/dashboard');
  const title = { admin: 'Director Dashboard', sales: 'Sales Dashboard', ops: 'Operations / Planning Dashboard', qa: 'QA Dashboard', accounts: 'Finance Dashboard' }[user.role];
  return (
    <Page title={title} crumb={`Welcome, ${user.name} · ${today()}`} actions={user.role === 'admin' && <Btn onClick={async () => { await post('/admin/run-daily'); reload(); }} title="Runs reminders, renewals & expiry checks now (they also run daily at 7 AM)">Run automations now</Btn>}>
      {!data ? <div className="empty">Loading…</div> : <>
        <Kpis items={data.kpis} />
        {data.role === 'admin' && <Admin d={data} />}
        {data.role === 'sales' && <Sales d={data} />}
        {data.role === 'ops' && <Ops d={data} />}
        {data.role === 'qa' && <QA d={data} />}
        {data.role === 'accounts' && <Accounts d={data} />}
      </>}
    </Page>
  );
}

function Admin({ d }) {
  const nav = useNavigate();
  return (
    <div className="grid g2">
      <Card title="Revenue by service (FY)"><Bars rows={d.revenueByService} /></Card>
      <Card title="Monthly billed vs collected">
        <div style={{ height: 220 }}><ResponsiveContainer><BarChart data={d.trend}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="month" /><YAxis tickFormatter={(v) => (v >= 1e5 ? `${(v / 1e5).toFixed(0)}L` : v >= 1e3 ? `${Math.round(v / 1e3)}k` : v)} width={40} /><Tooltip formatter={(v) => inr(v)} /><Legend /><Bar dataKey="billed" name="Billed" fill="#0B3C6F" radius={[4, 4, 0, 0]} /><Bar dataKey="collected" name="Collected" fill="#0E9F8E" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div>
      </Card>
      <Card title="Pipeline & approvals" flush>
        <Table cols={[{ h: 'Item', k: 'item' }, { h: 'Count', k: 'count', num: true }, { h: 'Value', r: (r) => (r.value ? lakh(r.value) : '—'), num: true }]} rows={d.pipeline} onRow={(r) => nav(r.to)} />
      </Card>
      <div className="grid">
        <Card title="Engineer utilisation (this week)"><Bars rows={d.utilisation.map((u) => ({ name: u.name, value: u.pct, suffix: '%', color: u.pct > 85 ? '#0B3C6F' : u.pct < 50 ? '#b7791f' : undefined }))} money={false} max={100} /></Card>
        <Card title="Alerts">{d.alerts.length ? d.alerts.map((a, i) => <a key={i} className={`alert ${a.level}`} onClick={() => nav(a.to)}>{a.level === 'danger' ? '⛔ ' : '⚠ '}{a.text}</a>) : <div className="muted">No alerts 👍</div>}</Card>
      </div>
    </div>
  );
}

function Sales({ d }) {
  const nav = useNavigate();
  return (
    <div className="grid g21">
      <div className="grid">
        <Card title="Today's follow-ups" flush actions={<button className="btn sm" onClick={() => nav('/leads?new=1')}>+ Add</button>}>
          <Table rows={d.followUps} onRow={(l) => nav(`/leads?open=${l._id}`)} cols={[{ h: 'Client', k: 'company' }, { h: 'Contact', k: 'contact' }, { h: 'For', r: (l) => l.services?.join(', ') }, { h: 'Time', r: (l) => <span className={days(l.nextFollowUp) < 0 ? 'bad-t' : ''}>{new Date(l.nextFollowUp).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</span> },
            { h: 'Action', r: (l) => <span className="row" onClick={(e) => e.stopPropagation()}><a className="btn sm" href={`tel:${l.mobile}`}>📞</a><a className="btn sm" target="_blank" rel="noreferrer" href={waLink(l.mobile, `Dear ${l.contact || ''}, `)}>WhatsApp</a></span> }]} empty="No follow-ups due today 🎉" />
        </Card>
        <Card title="Quotations awaiting client reply" flush actions={<button className="btn sm" onClick={() => nav('/quotations')}>All →</button>}>
          <Table rows={d.awaiting} onRow={(q) => nav(`/quotations/${q._id}`)} cols={[{ h: 'Quote', k: 'number' }, { h: 'Client', r: (q) => q.client?.name }, { h: 'Value', r: (q) => inr(q.total), num: true }, { h: 'Sent', r: (q) => dt(q.sentAt) }, { h: 'Age', r: (q) => <Badge tone={q.age > 10 ? 'bad' : q.age > 4 ? 'warn' : 'ok'}>{q.age} d {q.age > 10 ? '· Revise?' : q.age > 4 ? '· Follow up' : ''}</Badge> }]} />
        </Card>
      </div>
      <div className="grid">
        <Card title="Lead pipeline"><Bars rows={d.pipeline.map((p) => ({ name: p.stage, value: p.count, color: p.stage === 'Won' ? '#12925f' : p.stage === 'Lost' ? '#c0392b' : undefined }))} money={false} /></Card>
        <Card title="Renewals due — call these first" actions={<button className="btn sm" onClick={() => nav('/due')}>Due list →</button>}><div className="small muted">Every certificate has a validity. Renewal leads are created automatically 60 days before due with last year's value.</div></Card>
        <Card title="Lead source (this month)"><Bars rows={d.sources} money={false} /></Card>
        <Card title="Recent wins" flush><Table rows={d.wins} cols={[{ h: 'Client', r: (q) => q.client?.name }, { h: 'Value', r: (q) => inr(q.taxable), num: true }]} /></Card>
      </div>
    </div>
  );
}

function Ops({ d }) {
  const nav = useNavigate();
  return (
    <div className="grid g21">
      <div className="grid">
        <Card title="Today's field jobs (live)" flush actions={<button className="btn sm" onClick={() => nav('/schedule')}>+ Schedule job</button>}>
          <Table rows={d.todayJobs} onRow={(j) => nav(`/jobs/${j._id}`)} cols={[{ h: 'Job', k: 'number' }, { h: 'Client / Site', r: (j) => `${j.client?.name}, ${j.site || ''}` }, { h: 'Engineer', r: (j) => j.engineers.map((e) => e.name).join(', ') }, { h: 'Service', k: 'service' }, { h: 'Status', r: (j) => <Badge s={j.checkIn?.at && j.status === 'Started' ? 'On site' : j.status}>{j.status === 'Started' ? `On site ${new Date(j.checkIn.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : j.status === 'Data Entered' ? `In progress ${j.progress}` : j.status}</Badge> }]} empty="No jobs today" />
        </Card>
        <Card title="Unscheduled work orders" flush>
          <Table rows={d.unscheduled} onRow={(w) => nav(`/schedule?wo=${w._id}`)} cols={[{ h: 'WO', k: 'number' }, { h: 'Client', r: (w) => w.client?.name }, { h: 'Scope', r: (w) => w.scope.map((s) => `${s.qty} ${s.unit || ''}`).join(' + ') }, { h: 'PO date', r: (w) => dt(w.clientPO?.date || w.createdAt) }, { h: '', r: () => <span className="btn sm pri">Schedule</span> }]} />
        </Card>
        {d.returned.length > 0 && <Card title="Jobs returned by QA" flush><Table rows={d.returned} onRow={(j) => nav(`/jobs/${j._id}`)} cols={[{ h: 'Job', k: 'number' }, { h: 'Client', r: (j) => j.client?.name }, { h: 'Remark', k: 'returnRemark' }]} /></Card>}
      </div>
      <div className="grid">
        <Card title="Engineer status">{d.engineers.map((e) => <div key={e.name} className="row" style={{ justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--line)' }}><div><div className="bold">{e.name}</div><div className="small muted">{e.where}</div></div><Badge s={e.status} /></div>)}</Card>
        <Card title="Reference instrument (kit) status" flush><Table dense rows={d.kits} onRow={() => nav('/refinstruments')} cols={[{ h: 'Kit', r: (r) => r.kit?.code }, { h: 'Instrument', r: (r) => `${r.name} ${r.code}` }, { h: 'Cal. due', r: (r) => dt(r.dueDate) }, { h: 'Status', r: (r) => <Badge s={r.status}>{r.status === 'Expired' ? 'Expired – locked' : r.status === 'Due Soon' ? `${r.days} days` : r.status}</Badge> }]} /></Card>
      </div>
    </div>
  );
}

function QA({ d }) {
  const nav = useNavigate();
  return (
    <div className="grid g21">
      <Card title="Review queue — oldest first" flush>
        <Table rows={d.queue} onRow={(j) => nav(`/qa/${j._id}`)} cols={[{ h: 'Job', k: 'number' }, { h: 'Client', r: (j) => j.client?.name }, { h: 'Service', k: 'service' }, { h: 'Items', k: 'items', num: true }, { h: 'Engineer', r: (j) => j.engineers.map((e) => e.name).join(', ') }, { h: 'Submitted', r: (j) => dt(j.updatedAt) }, { h: 'Auto-check', r: (j) => (j.fails ? <Badge tone="bad">{j.fails} out of limit</Badge> : <Badge tone="ok">All pass</Badge>) }, { h: '', r: () => <span className="btn sm pri">Review</span> }]} empty="Queue is empty 🎉" />
      </Card>
      <div className="grid">
        <Card title="Results by test (this month)">{d.byTest.length ? d.byTest.map((t) => <div key={t.test} className="row" style={{ justifyContent: 'space-between', padding: '4px 0' }}><span>{t.test}</span><span><span className="ok-t bold">{t.pass} ✔</span> {t.fail ? <span className="bad-t bold">{t.fail} ✖</span> : null}</span></div>) : <div className="muted">No certificates this month yet</div>}</Card>
        <Card title="Reference instruments" flush actions={<button className="btn sm" onClick={() => nav('/refinstruments')}>All →</button>}><Table dense rows={d.refs} cols={[{ h: 'ID', k: 'code' }, { h: 'Instrument', k: 'name' }, { h: 'Cal. due', r: (r) => dt(r.dueDate) }, { h: 'Status', r: (r) => <Badge s={r.status} /> }]} /></Card>
      </div>
    </div>
  );
}

function Accounts({ d }) {
  const nav = useNavigate();
  return (
    <div className="grid g2">
      <Card title="Ageing — outstanding"><Bars rows={d.ageing} /></Card>
      <Card title="Top outstanding clients" flush><Table rows={d.topOutstanding} cols={[{ h: 'Client', k: 'client' }, { h: 'Amount', r: (r) => lakh(r.amount), num: true }, { h: 'Oldest', r: (r) => `${r.oldest} d` }, { h: '', r: (r) => <Btn cls="sm" onClick={async () => { const x = await post(`/invoices/${r.invoice}/remind`); if (x.whatsappLink) window.open(x.whatsappLink, '_blank'); }}>Remind</Btn> }]} /></Card>
      <Card title="Ready to bill (QA approved certificates)" flush><Table rows={d.readyToBill} onRow={(i) => nav(`/invoices/${i._id}`)} cols={[{ h: 'WO', r: (i) => i.workOrder?.number }, { h: 'Client', r: (i) => i.client?.name }, { h: 'Certs', r: (i) => i.certificates?.length, num: true }, { h: 'Amount', r: (i) => inr(i.taxable), num: true }, { h: '', r: () => <span className="btn sm pri">Make invoice</span> }]} empty="Nothing waiting — no leakage 👍" /></Card>
      <Card title="Recent payments" flush><Table rows={d.payments} cols={[{ h: 'Date', r: (p) => dt(p.date) }, { h: 'Client', r: (p) => p.client?.name }, { h: 'Mode', k: 'mode' }, { h: 'Amount', r: (p) => inr(p.amount), num: true }, { h: 'TDS', r: (p) => inr(p.tds), num: true }]} /></Card>
      <Card title="Expense claims to pay" flush className="full" ><Table rows={d.claims} onRow={() => nav('/expenses')} cols={[{ h: 'Engineer', r: (e) => e.engineer?.name }, { h: 'Job', r: (e) => e.job?.number }, { h: 'Type', k: 'category' }, { h: 'Amount', r: (e) => inr(e.amount), num: true }, { h: 'Status', r: (e) => <Badge s={e.status} /> }]} /></Card>
    </div>
  );
}
