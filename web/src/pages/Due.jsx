import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { post } from '../api';
import { Badge, Btn, Card, Chips, Kpis, Page, Table, dt, inr, lakh, useApp, useFetch } from '../ui';

export default function Due() {
  const nav = useNavigate();
  const { toast, meta, can } = useApp();
  const [range, setRange] = useState(90);
  const [group, setGroup] = useState('client');
  const { data, reload } = useFetch(`/due?days=${range}`, [range]);
  const rows = data || [];
  const bucket = (lo, hi) => rows.filter((g) => g.days >= lo && g.days <= hi);
  const renewal = async (g) => {
    if (g.lead) { const q = await post(`/quotations/renewal/${g.lead._id}`); return nav(`/quotations/${q._id}`); }
    await post('/admin/run-daily').catch(() => {});
    toast('Renewal lead is created automatically 60 days before due — refreshing'); reload();
  };
  return (
    <Page title="Due Reminders / Renewals" crumb="Sales › Due Reminders — every certificate's due date becomes a reminder, a lead and a renewal quote" actions={<Chips options={[[30, '30 days'], [60, '60 days'], [90, '90 days'], [180, '6 months']]} value={range} onChange={setRange} />}>
      <Kpis items={[{ label: 'Overdue', value: bucket(-9999, -1).length, sub: 'client not renewed' }, { label: 'Due in 0–30 days', value: bucket(0, 30).length, sub: lakh(bucket(0, 30).reduce((s, g) => s + (g.lastValue || 0), 0)) }, { label: 'Due 31–60 days', value: bucket(31, 60).length, sub: lakh(bucket(31, 60).reduce((s, g) => s + (g.lastValue || 0), 0)) }, { label: 'Due 61+ days', value: bucket(61, 9999).length }]} />
      <div className="row" style={{ marginBottom: 10 }}><Chips options={[['client', 'Group by client'], ['asset', 'Group by asset']]} value={group} onChange={setGroup} /></div>
      {group === 'client' ? <Card flush><Table rows={data} cols={[
        { h: 'Client / Site', r: (g) => <><b>{g.client.name}</b><div className="small muted">{g.site}</div></> }, { h: 'Service', k: 'service' }, { h: 'Assets due', r: (g) => g.count, num: true }, { h: 'Earliest due', r: (g) => <span className={g.days < 0 ? 'bad-t bold' : ''}>{dt(g.earliest)}</span> },
        { h: 'Last value', r: (g) => inr(g.lastValue), num: true }, { h: 'Reminders sent', r: (g) => (g.reminders.length ? g.reminders.sort((a, b) => b - a).map((x) => `${x} d ✔`).join(' ') : '—') }, { h: 'Sales', k: 'sales' },
        { h: 'Action', r: (g) => <span className="row">{g.lead?.stage === 'Quoted' ? <Badge tone="ok">Quote sent</Badge> : g.days < 0 ? <Badge tone="bad">Overdue</Badge> : null}
          {can('quotations', true) && <Btn cls="sm pri" onClick={() => renewal(g)}>Renewal quote</Btn>}
          {can('leads', true) && <Btn cls="sm" onClick={async () => { const r = await post('/due/remind', { client: g.client._id, site: g.site, service: g.service }); toast('Reminder queued'); if (r.whatsappLink) window.open(r.whatsappLink, '_blank'); }}>Remind now</Btn>}</span> }]} empty="Nothing due in this range" /></Card>
        : <Card flush><Table rows={rows.flatMap((g) => g.assets.map((a) => ({ ...a, clientName: g.client.name })))} cols={[{ h: 'Client', k: 'clientName' }, { h: 'Tag', k: 'tag' }, { h: 'Asset', k: 'name' }, { h: 'Service', k: 'service' }, { h: 'Last cert', k: 'lastCertNo' }, { h: 'Next due', r: (a) => dt(a.nextDue) }]} /></Card>}
      <div className="grid g2" style={{ marginTop: 14 }}>
        <Card title="Auto reminder rules (Settings)"><Table dense rows={[{ w: '60 days before', c: 'Email + WhatsApp due list', e: 'Auto renewal lead + task to sales' }, { w: '30 days before', c: 'WhatsApp + renewal quote link', e: 'Sales follow-up' }, { w: '15 days before', c: 'WhatsApp + call task', e: 'Admin alert if no quote' }, { w: 'On due date / overdue', c: "'Certificate expired' notice", e: 'Weekly overdue report' }]} cols={[{ h: 'When', k: 'w' }, { h: 'To client', k: 'c' }, { h: 'To Ennovius', k: 'e' }]} /><div className="small muted" style={{ marginTop: 6 }}>Days: {(meta?.reminders?.dueDays || []).join(' / ')} — editable in Settings › Reminders.</div></Card>
        <Card title="WhatsApp preview"><div style={{ background: '#e7f8e9', borderRadius: 10, padding: 12, whiteSpace: 'pre-wrap' }}>{`Dear Mr. Shah,\nThe validation of 22 rooms + 6 equipment at Medisun Unit-1 Vapi is due on 05 Dec 2026.\nRenewal quote: ennovius.in/q/0214\nReply YES to schedule. — Team Ennovius`}</div></Card>
      </div>
    </Page>
  );
}
