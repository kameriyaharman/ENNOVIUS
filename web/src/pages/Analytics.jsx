import React from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fileUrl } from '../api';
import { Bars, Card, Kpis, Page, Table, inr, useApp, useFetch } from '../ui';

export default function Analytics() {
  const { user } = useApp();
  const { data: d } = useFetch('/analytics');
  const exp = ['leads', 'clients', 'quotations', 'workorders', 'jobs', 'certificates', 'assets', 'invoices', 'payments', 'expenses', 'refinstruments', 'amc'].filter((x) => user.role === 'admin' || ['invoices', 'payments', 'expenses'].includes(x));
  return (
    <Page title="Analytics & Reports" crumb="Numbers for decisions — export any report to Excel" actions={['admin', 'accounts'].includes(user.role) && <select className="in" style={{ width: 220 }} value="" onChange={(e) => e.target.value && (location.href = fileUrl(`/export/${e.target.value}`))}><option value="">Export to Excel (CSV)…</option>{exp.map((x) => <option key={x} value={x}>{x}</option>)}</select>}>
      {!d ? <div className="empty">Loading…</div> : <>
        <Kpis items={d.kpis} />
        <div className="grid g2">
          <Card title="Top clients (FY)"><Bars rows={d.topClients} /></Card>
          <Card title="Revenue forecast from due list (next 6 months)"><div style={{ height: 220 }}><ResponsiveContainer><BarChart data={d.forecast}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="month" /><YAxis width={50} tickFormatter={(v) => (v >= 1e5 ? `${(v / 1e5).toFixed(1)}L` : v >= 1e3 ? `${Math.round(v / 1e3)}k` : v)} /><Tooltip formatter={(v, n, p) => [`${inr(v)} · ${p.payload.count} items`, 'Due value']} /><Bar dataKey="value" fill="#0E9F8E" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div><div className="small muted">₹ value of certificates expiring each month (at last billed rates).</div></Card>
          <Card title="Engineer performance (this month)" flush><Table rows={d.perf} cols={[{ h: 'Engineer', k: 'name' }, { h: 'Jobs', k: 'jobs', num: true }, { h: 'Tests', k: 'tests', num: true }, { h: 'Returned by QA', k: 'returned', num: true }, { h: 'Avg. TAT', r: (p) => (p.tat == null ? '—' : `${p.tat} d`), num: true }, { h: 'Claims', r: (p) => inr(p.claims), num: true }]} /></Card>
          <Card title="Lead source & conversion" flush><Table rows={d.leadSources} cols={[{ h: 'Source', k: 'source' }, { h: 'Leads', k: 'leads', num: true }, { h: 'Won', k: 'won', num: true }, { h: 'Conv.', r: (s) => `${s.leads ? Math.round((s.won / s.leads) * 100) : 0}%`, num: true }]} /></Card>
          <Card title="Lost reasons"><Bars rows={d.lostReasons} money={false} /></Card>
          <Card title="Expenses by type (FY)"><Bars rows={d.expensesByCat} /></Card>
        </div>
        <Card title="Available reports" className="mt"><div className="small">Sales register · Lead source & conversion · Quotation win/loss ({d.quoteWinLoss.won} won of {d.quoteWinLoss.total}) · Renewal & lost renewal · WO status · Jobs by engineer · QA return analysis · Failed results ({d.failed} this FY) · Certificate register · Due list (90 d) · Master instrument usage · Outstanding ageing · GST (GSTR-1 data via invoice export) · TDS · Expense & job profitability</div></Card>
      </>}
    </Page>
  );
}
