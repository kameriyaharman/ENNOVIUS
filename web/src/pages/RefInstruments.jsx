import React, { useState } from 'react';
import { post, put } from '../api';
import { Badge, Btn, Card, F, Kpis, Modal, Page, Table, Tabs, days, dt, inr, isoDate, useApp, useFetch } from '../ui';

export default function RefInstruments() {
  const { user, can, toast, meta } = useApp();
  const { data, reload } = useFetch('/refinstruments');
  const { data: kits, reload: reloadKits } = useFetch('/kits/status');
  const [tab, setTab] = useState('Instruments');
  const [edit, setEdit] = useState(null);
  const [act, setAct] = useState(null);
  const [detail, setDetail] = useState(null);
  const rows = data || [];
  const qaish = ['admin', 'qa'].includes(user.role);
  return (
    <Page title="Reference / Master Instruments" crumb="Quality › Reference Instruments — validity prints on every certificate" actions={qaish && <button className="btn pri" onClick={() => setEdit({ calRequired: true, calLab: 'NABL lab' })}>+ Add master</button>}>
      <Kpis items={[{ label: 'Total masters', value: rows.length, sub: `in ${(kits || []).length} kits` }, { label: 'Valid', value: rows.filter((r) => r.status === 'Valid' || r.status === 'No Cal Req').length }, { label: 'Due in 30 days', value: rows.filter((r) => r.status === 'Due Soon').length, sub: 'send for cal.' }, { label: 'Expired (locked)', value: rows.filter((r) => r.status === 'Expired').length, sub: rows.filter((r) => r.status === 'Expired').map((r) => r.code).join(', ') }, { label: 'Sent for calibration', value: rows.filter((r) => r.status === 'Sent for Cal').length }]} />
      <Tabs tabs={['Instruments', 'Kits']} value={tab} onChange={setTab} />
      {tab === 'Instruments' && <Card flush><Table rows={data} onRow={setDetail} cols={[
        { h: 'ID', r: (r) => <b>{r.code}</b> }, { h: 'Instrument', k: 'name' }, { h: 'Make / Sr. no.', r: (r) => `${r.make || ''}${r.serial ? ' / ' + r.serial : ''}` }, { h: 'Range', k: 'range' }, { h: 'Used for', k: 'usedFor' }, { h: 'Cal. lab', k: 'calLab' }, { h: 'Cert no.', k: 'calCertNo' }, { h: 'Cal. date', r: (r) => dt(r.calDate) }, { h: 'Due', r: (r) => dt(r.dueDate) }, { h: 'Kit', r: (r) => r.kit?.code },
        { h: 'Status', r: (r) => <Badge s={r.status}>{r.status === 'Due Soon' ? `Due ${days(r.dueDate)} d` : r.status === 'Expired' ? 'Expired · Locked' : r.status}</Badge> },
        { h: '', r: (r) => <span className="row" onClick={(e) => e.stopPropagation()}>{qaish && <button className="btn sm" onClick={() => setEdit({ ...r, kit: r.kit?._id })}>Edit</button>}{qaish && r.status !== 'Sent for Cal' && r.calRequired && <button className="btn sm" onClick={() => setAct({ type: 'send', r, f: { lab: r.calLab, sentOn: isoDate(new Date()), expectedBack: isoDate(new Date(Date.now() + 7 * 86400e3)) } })}>Send for cal</button>}{qaish && r.status === 'Sent for Cal' && <button className="btn sm teal" onClick={() => setAct({ type: 'recv', r, f: { calDate: isoDate(new Date()), dueDate: isoDate(new Date(Date.now() + 365 * 86400e3)), calLab: r.calLab } })}>Received</button>}{user.role === 'admin' && r.status === 'Expired' && <button className="btn sm danger" onClick={() => setAct({ type: 'unlock', r, f: { days: 1 } })}>Unlock</button>}</span> }]} /></Card>}
      {tab === 'Kits' && <div className="grid g3">{(kits || []).map((k) => <Card key={k._id} title={`${k.code} · ${k.name || ''}`} actions={qaish && <Btn cls="sm" onClick={async () => { const n = prompt('Kit name', k.name); if (n !== null) { await put(`/kits/${k._id}`, { name: n }); reloadKits(); } }}>Rename</Btn>}>
        {k.instruments.length === 0 && <div className="muted">No instruments</div>}
        {k.instruments.map((i) => <div key={i._id} className="row" style={{ justifyContent: 'space-between', padding: '4px 0' }}><span>{i.code} {i.name}</span><Badge s={i.status} /></div>)}
        {k.instruments.some((i) => i.status === 'Expired') && <div className="alert danger" style={{ marginTop: 6 }}>Kit contains expired master — cannot be issued</div>}
      </Card>)}{qaish && <Card><Btn onClick={async () => { await post('/kits', { code: `KIT-0${(kits || []).length + 1}`, name: 'New kit' }); reloadKits(); }}>+ New kit</Btn></Card>}</div>}

      {edit && <Modal wide title={edit._id ? `Edit ${edit.code}` : 'Add master instrument'} onClose={() => setEdit(null)} footer={<Btn cls="pri" onClick={async () => { edit._id ? await put(`/refinstruments/${edit._id}`, edit) : await post('/refinstruments', edit); toast('Saved'); setEdit(null); reload(); reloadKits(); }}>Save</Btn>}>
        <div className="form" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>{[['code', 'ID'], ['name', 'Instrument'], ['make', 'Make / model'], ['serial', 'Serial no.'], ['range', 'Range'], ['accuracy', 'Accuracy'], ['uncertainty', 'Uncertainty'], ['usedFor', 'Used for'], ['calLab', 'Calibrating lab'], ['calCertNo', 'Cal. cert no.']].map(([k, l]) => <F key={k} label={l} v={edit[k]} set={(v) => setEdit({ ...edit, [k]: v })} />)}
          <F label="Cal. date" type="date" v={edit.calDate} set={(v) => setEdit({ ...edit, calDate: v })} /><F label="Due date" type="date" v={edit.dueDate} set={(v) => setEdit({ ...edit, dueDate: v })} />
          <F label="Kit" type="select" v={edit.kit} set={(v) => setEdit({ ...edit, kit: v })} options={(meta?.kits || []).map((k) => [k._id, k.code])} />
          <F label="Calibration required" type="checkbox" v={edit.calRequired} set={(v) => setEdit({ ...edit, calRequired: v })} />
          <label className="f"><span>Cert PDF</span><input type="file" accept="application/pdf" onChange={(e) => { const fr = new FileReader(); fr.onload = () => setEdit({ ...edit, certFile: fr.result }); fr.readAsDataURL(e.target.files[0]); }} /></label>
        </div></Modal>}
      {act && <Modal title={{ send: `Send ${act.r.code} for calibration`, recv: `${act.r.code} received after calibration`, unlock: `Unlock ${act.r.code}` }[act.type]} onClose={() => setAct(null)} footer={<Btn cls="pri" onClick={async () => { await post(`/refinstruments/${act.r._id}/${{ send: 'send-for-cal', recv: 'received', unlock: 'unlock' }[act.type]}`, act.f); toast('Done'); setAct(null); reload(); reloadKits(); }}>Save</Btn>}>
        <div className="form">
          {act.type === 'send' && <><F label="Lab" v={act.f.lab} set={(v) => setAct({ ...act, f: { ...act.f, lab: v } })} /><F label="Sent on" type="date" v={act.f.sentOn} set={(v) => setAct({ ...act, f: { ...act.f, sentOn: v } })} /><F label="Expected back" type="date" v={act.f.expectedBack} set={(v) => setAct({ ...act, f: { ...act.f, expectedBack: v } })} /><F label="Backup instrument" v={act.f.backup} set={(v) => setAct({ ...act, f: { ...act.f, backup: v } })} /><F label="Cost (₹)" type="number" v={act.f.cost} set={(v) => setAct({ ...act, f: { ...act.f, cost: v } })} /></>}
          {act.type === 'recv' && <><F label="New cal. date" type="date" v={act.f.calDate} set={(v) => setAct({ ...act, f: { ...act.f, calDate: v } })} /><F label="New due date" type="date" v={act.f.dueDate} set={(v) => setAct({ ...act, f: { ...act.f, dueDate: v } })} /><F label="Cert no." v={act.f.calCertNo} set={(v) => setAct({ ...act, f: { ...act.f, calCertNo: v } })} /><F label="Lab" v={act.f.calLab} set={(v) => setAct({ ...act, f: { ...act.f, calLab: v } })} /></>}
          {act.type === 'unlock' && <><F label="Days" type="number" v={act.f.days} set={(v) => setAct({ ...act, f: { ...act.f, days: v } })} /><F label="Reason (mandatory, logged)" full v={act.f.reason} set={(v) => setAct({ ...act, f: { ...act.f, reason: v } })} /></>}
        </div></Modal>}
      {detail && <Impact r={detail} onClose={() => setDetail(null)} />}
    </Page>
  );
}

function Impact({ r, onClose }) {
  const { data } = useFetch(`/refinstruments/${r._id}/impact`);
  return (
    <Modal wide title={`${r.code} ${r.name} — usage & impact`} onClose={onClose}>
      {r.sentForCal?.lab && r.status === 'Sent for Cal' && <div className="alert info">Sent to {r.sentForCal.lab} on {dt(r.sentForCal.sentOn)}, expected back {dt(r.sentForCal.expectedBack)} · backup {r.sentForCal.backup || '—'} · cost {inr(r.sentForCal.cost)}</div>}
      {r.unlockReason && <div className="alert warn">Last unlock: {r.unlockReason} (till {dt(r.unlockedUntil)})</div>}
      <h3>Instrument usage log</h3>
      <Table dense rows={data?.usage} cols={[{ h: 'Date', r: (u) => dt(u.date) }, { h: 'Job', k: 'job' }, { h: 'Client', k: 'client' }, { h: 'Engineer', k: 'engineer' }]} />
      <h3 style={{ marginTop: 14 }}>Impact analysis — certificates issued with this master ({data?.certs?.length ?? '…'})</h3>
      <p className="small muted">If this master is found faulty, these are the certificates to review / re-issue.</p>
      <Table dense rows={data?.certs} cols={[{ h: 'Cert no.', k: 'number' }, { h: 'Client', r: (c) => c.client?.name }, { h: 'Asset', k: 'assetTag' }, { h: 'Test', k: 'test' }, { h: 'Issued', r: (c) => dt(c.issueDate) }]} />
    </Modal>
  );
}
