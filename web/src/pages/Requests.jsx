import React from 'react';
import { put } from '../api';
import { Badge, Btn, Card, Page, Table, dt, useFetch } from '../ui';

export default function Requests() {
  const { data, reload } = useFetch('/requests');
  return (
    <Page title="Client Requests" crumb="Raised from the Client Portal — new service, visit confirmation, extra instruments">
      <Card flush><Table rows={data} cols={[{ h: 'Date', r: (r) => dt(r.createdAt) }, { h: 'Client', r: (r) => r.client?.name }, { h: 'By', r: (r) => r.by?.name }, { h: 'Type', k: 'type' }, { h: 'Site', k: 'site' }, { h: 'Details', k: 'details' }, { h: 'Status', r: (r) => <Badge s={r.status} /> },
        { h: '', r: (r) => r.status === 'Open' && <Btn cls="sm" onClick={async () => { await put(`/requests/${r._id}`, { status: 'Done' }); reload(); }}>Mark done</Btn> }]} empty="No requests" /></Card>
    </Page>
  );
}
