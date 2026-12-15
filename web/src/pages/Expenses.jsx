import React, { useState } from 'react';
import { post } from '../api';
import { Badge, Bars, Btn, Card, Chips, F, Modal, Page, Table, dt, inr, isoDate, useApp, useFetch, useForm } from '../ui';

export default function Expenses() {
  const { user, toast } = useApp();
  const { data, reload } = useFetch('/expenses');
  const [st, setSt] = useState('All');
  const [kind, setKind] = useState('Person');
  const [add, setAdd] = useState(false);
  const rows = (data || []).filter((e) => e.kind === kind && (st === 'All' || e.status === st));
  const { data: people, reload: reloadPeople } = useFetch(kind === 'Person' ? '/expenses-by-person' : null, [kind]);
  const [openP, setOpenP] = useState(null);
  const [selX, setSelX] = useState([]);
  const bulk = async (action) => { const r = await post('/expenses/bulk', { ids: selX, action }); toast(`${r.done} claim(s) updated`); setSelX([]); reloadPeople(); reload(); };
  const byCat = Object.entries((data || []).filter((e) => e.status !== 'Rejected').reduce((a, e) => { a[e.category || 'Other'] = (a[e.category || 'Other'] || 0) + (e.amount || 0); return a; }, {})).map(([name, value]) => ({ name, value }));
  return (
    <Page title="Expenses & Engineer Claims" crumb="Engineer submits (app) → Ops approves → Accounts pays" actions={['admin', 'accounts'].includes(user.role) && <button className="btn pri" onClick={() => setAdd(true)}>+ Office expense</button>}>
      <div className="grid g21">
        <div>
          <div className="row" style={{ marginBottom: 10 }}><Chips options={[['Person', 'Individual-wise (for approval)'], ['Claim', 'All engineer claims'], ['Office', 'Office expenses']]} value={kind} onChange={setKind} />{kind !== 'Person' && <Chips options={['All', 'Pending', 'Ops Approved', 'Approved', 'Paid', 'Rejected']} value={st} onChange={setSt} />}</div>
          {kind === 'Person' && <>
            <Card flush><Table rows={people} empty="No claims yet" onRow={(p) => { setOpenP(openP === p.engineer?._id ? null : p.engineer?._id); setSelX([]); }} cols={[{ h: 'Engineer / staff', r: (p) => <b>{p.engineer?.name}</b> }, { h: 'Claims', k: 'count', num: true }, { h: 'Pending approval', r: (p) => inr(p.pending), num: true }, { h: 'Approved – to pay', r: (p) => <b>{inr(p.approved)}</b>, num: true }, { h: 'Paid', r: (p) => inr(p.paid), num: true }, { h: 'Rejected', r: (p) => inr(p.rejected), num: true }, { h: '', r: (p) => <span className="muted">{openP === p.engineer?._id ? '▲' : '▼ list'}</span> }]} /></Card>
            {(people || []).filter((p) => p.engineer?._id === openP).map((p) => <Card key={openP} title={`${p.engineer?.name} — expense list`} flush actions={<span className="row">{['ops', 'admin'].includes(user.role) && <><Btn cls="sm teal" disabled={!selX.length} onClick={() => bulk('approve')}>Approve selected</Btn><Btn cls="sm danger" disabled={!selX.length} onClick={() => bulk('reject')}>Reject</Btn></>}{['accounts', 'admin'].includes(user.role) && <Btn cls="sm pri" disabled={!selX.length} onClick={() => bulk('pay')}>Mark selected paid</Btn>}</span>}>
              <Table rows={p.items} cols={[{ h: <input type="checkbox" onChange={(e) => setSelX(e.target.checked ? p.items.filter((x) => !['Paid', 'Rejected'].includes(x.status)).map((x) => x._id) : [])} />, r: (e) => !['Paid', 'Rejected'].includes(e.status) && <input type="checkbox" checked={selX.includes(e._id)} onChange={(ev) => setSelX(ev.target.checked ? [...selX, e._id] : selX.filter((x) => x !== e._id))} /> }, { h: 'Date', r: (e) => dt(e.date) }, { h: 'Job', r: (e) => e.job?.number }, { h: 'Type', k: 'category' }, { h: 'Details', r: (e) => [e.description, e.km ? `${e.km} km` : ''].filter(Boolean).join(' · ') }, { h: 'Bill', r: (e) => (e.bill ? <a href={e.bill} target="_blank" rel="noreferrer">📷</a> : '—') }, { h: 'Amount', r: (e) => inr(e.amount), num: true }, { h: 'Status', r: (e) => <Badge s={e.status} /> }]} />
              <div className="small muted" style={{ padding: 10 }}>Total selected: {inr(p.items.filter((x) => selX.includes(x._id)).reduce((t, x) => t + (x.amount || 0), 0))} · Flow: engineer submits → Ops approves → Accounts pays.</div>
            </Card>)}
          </>}
          {kind !== 'Person' && <Card flush><Table rows={data ? rows : null} cols={[{ h: 'Date', r: (e) => dt(e.date) }, { h: kind === 'Claim' ? 'Engineer' : 'Description', r: (e) => (kind === 'Claim' ? e.engineer?.name : e.description) }, { h: 'Job', r: (e) => e.job?.number }, { h: 'Type', k: 'category' }, { h: 'Details', r: (e) => [e.description, e.km ? `${e.km} km` : ''].filter(Boolean).join(' · ') }, { h: 'Bill', r: (e) => (e.bill ? <a href={e.bill} target="_blank" rel="noreferrer">📷</a> : '—') }, { h: 'Amount', r: (e) => inr(e.amount), num: true }, { h: 'Status', r: (e) => <Badge s={e.status} /> },
            { h: '', r: (e) => <span className="row">{['ops', 'admin'].includes(user.role) && e.status === 'Pending' && <><Btn cls="sm teal" onClick={async () => { await post(`/expenses/${e._id}/approve`); reload(); }}>Approve</Btn><Btn cls="sm danger" onClick={async () => { await post(`/expenses/${e._id}/approve`, { reject: true }); reload(); }}>Reject</Btn></>}{['accounts', 'admin'].includes(user.role) && ['Ops Approved', 'Approved'].includes(e.status) && e.kind === 'Claim' && <Btn cls="sm pri" onClick={async () => { await post(`/expenses/${e._id}/pay`); toast('Marked paid'); reload(); }}>Pay</Btn>}</span> }]} /></Card>}
        </div>
        <Card title="Expenses by type"><Bars rows={byCat} /><div className="small muted" style={{ marginTop: 8 }}>Job-wise profit = invoice – (engineer cost + travel + stay + consumables). See Analytics.</div></Card>
      </div>
      {add && <AddExp onClose={() => setAdd(false)} onDone={() => { setAdd(false); reload(); }} />}
    </Page>
  );
}
function AddExp({ onClose, onDone }) {
  const [f, s] = useForm({ kind: 'Office', date: isoDate(new Date()), category: 'Consumables', status: 'Approved' });
  return <Modal title="Office expense" onClose={onClose} footer={<Btn cls="pri" onClick={async () => { await post('/expenses', f); onDone(); }}>Save</Btn>}><div className="form"><F label="Date" type="date" v={f.date} set={s('date')} /><F label="Category" type="select" v={f.category} set={s('category')} options={['Travel', 'Stay', 'Food', 'Consumables', 'Master cal', 'Office', 'Other']} /><F label="Description" v={f.description} set={s('description')} /><F label="Amount (₹)" type="number" v={f.amount} set={s('amount')} /></div></Modal>;
}
