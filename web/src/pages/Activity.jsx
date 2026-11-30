import React, { useState } from 'react';
import { Card, Page, Table, useFetch } from '../ui';

export default function Activity() {
  const [entity, setEntity] = useState('');
  const [user, setUser] = useState('');
  const { data } = useFetch(`/activity?entity=${entity}&user=${encodeURIComponent(user)}`, [entity, user]);
  return (
    <Page title="Activity log (audit trail)" crumb="Every create / edit / delete / approve / login — old value → new value + reason. Cannot be edited or deleted.">
      <div className="row" style={{ marginBottom: 10 }}>
        <select className="in" style={{ width: 180 }} value={entity} onChange={(e) => setEntity(e.target.value)}><option value="">All records</option>{['User', 'Lead', 'Client', 'Quotation', 'WorkOrder', 'Job', 'Certificate', 'Invoice', 'RefInstrument', 'Asset', 'Expense', 'Setting'].map((x) => <option key={x}>{x}</option>)}</select>
        <input className="in" style={{ width: 200 }} placeholder="User name" value={user} onChange={(e) => setUser(e.target.value)} />
      </div>
      <Card flush><Table dense rows={data} cols={[{ h: 'Time', r: (a) => new Date(a.at).toLocaleString('en-GB') }, { h: 'User', r: (a) => `${a.user}${a.role ? ' (' + a.role + ')' : ''}` }, { h: 'Action', r: (a) => <b>{a.action}</b> }, { h: 'Record', r: (a) => a.entity }, { h: 'Change', r: (a) => (a.old || a.new ? <code className="small">{a.old ? JSON.stringify(a.old).slice(0, 120) : ''}{a.new ? ' → ' + JSON.stringify(a.new).slice(0, 120) : ''}</code> : '') }, { h: 'Reason', k: 'reason' }, { h: 'IP', k: 'ip' }]} /></Card>
    </Page>
  );
}
