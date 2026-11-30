import React, { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { openFile, post, put } from '../api';
import TestForm from '../components/TestForm';
import { Badge, Btn, Card, Chips, F, Modal, PassBadge, Page, Table, dt, dtt, isoDate, useApp, useFetch } from '../ui';

export function Jobs() {
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [st, setSt] = useState(sp.get('status') || 'All');
  const { data } = useFetch('/jobs?limit=500');
  const rows = (data || []).filter((j) => st === 'All' || j.status === st);
  return (
    <Page title="Jobs (Field)" crumb="Operations › Jobs — one job per visit">
      <Chips options={['All', 'Assigned', 'Started', 'Data Entered', 'Submitted', 'Returned', 'QA Approved']} value={st} onChange={setSt} />
      <div style={{ height: 10 }} />
      <Card flush><Table rows={data ? rows : null} onRow={(j) => nav(`/jobs/${j._id}`)} cols={[{ h: 'Job', r: (j) => <b>{j.number}</b> }, { h: 'Date', r: (j) => dt(j.dateFrom) }, { h: 'Client / Site', r: (j) => `${j.client?.name || ''}, ${j.site || ''}` }, { h: 'WO', r: (j) => j.workOrder?.number }, { h: 'Service', k: 'service' }, { h: 'Engineer', r: (j) => j.engineers.map((e) => e.name).join(', ') }, { h: 'Kit', r: (j) => j.kit?.code }, { h: 'Progress', r: (j) => `${new Set(j.readings.map((r) => r.asset?._id)).size}/${j.assets.length}` }, { h: 'Tests', r: (j) => `${j.readings.filter((r) => r.pass).length}✔ ${j.readings.filter((r) => !r.pass).length ? j.readings.filter((r) => !r.pass).length + '✖' : ''}` }, { h: 'Status', r: (j) => <Badge s={j.status} /> }]} /></Card>
    </Page>
  );
}

export function JobDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { user, meta, toast } = useApp();
  const { data: j, reload } = useFetch(`/jobs/${id}`);
  const [entry, setEntry] = useState(null);
  const [edit, setEdit] = useState(false);
  if (!j) return <div className="empty">Loading…</div>;
  const canEnter = ['admin'].includes(user.role) && !['Submitted', 'QA Approved'].includes(j.status);
  return (
    <Page title={`Job ${j.number}`} crumb={<>Operations › Jobs › {j.number} <Badge s={j.status} /></>} actions={<>
      <button className="btn" onClick={() => openFile(`/jobs/${j._id}/service-report`)}>Service report PDF</button>
      {['ops', 'admin'].includes(user.role) && !['QA Approved'].includes(j.status) && <button className="btn" onClick={() => setEdit(true)}>Re-assign / reschedule</button>}
      {['qa', 'admin'].includes(user.role) && j.status === 'Submitted' && <button className="btn pri" onClick={() => nav(`/qa/${j._id}`)}>QA review →</button>}
      {canEnter && j.readings.length > 0 && <Btn cls="teal" onClick={async () => { await post(`/jobs/${j._id}/submit`, { clientSign: { name: j.client?.name + ' representative' } }); toast('Submitted to QA'); reload(); }}>Submit to QA</Btn>}</>}>
      {j.returnRemark && j.status === 'Returned' && <div className="alert warn">Returned by QA: {j.returnRemark}</div>}
      <div className="grid g4" style={{ marginBottom: 12 }}>
        <Card><div className="small muted">Client / Site</div><b>{j.client?.name}</b><div>{j.site}</div></Card>
        <Card><div className="small muted">Work order · Service</div><b>{j.workOrder?.number}</b><div className="small">{j.service}</div></Card>
        <Card><div className="small muted">Engineer(s) · Kit</div><b>{j.engineers.map((e) => e.name).join(', ')}</b><div>{[j.kit?.code, ...(j.kits || []).map((k) => k.code)].filter(Boolean).join(', ')}</div></Card>
        <Card><div className="small muted">Planned · Check-in / out</div><b>{dt(j.dateFrom)} – {dt(j.dateTo)}</b><div className="small">{j.checkIn?.at ? `In ${dtt(j.checkIn.at)} ${j.checkIn.lat ? '(GPS ✔)' : ''}` : 'Not checked in'}{j.checkOut?.at ? ` · Out ${dtt(j.checkOut.at)}` : ''}</div></Card>
      </div>
      <Card flush title={`Assets & tests (${new Set(j.readings.map((r) => r.asset?._id)).size} / ${j.assets.length} done)`}>
        <Table rows={j.assets} cols={[{ h: 'Tag', k: 'tag' }, { h: 'Asset', k: 'name' }, { h: 'Type', r: (a) => `${a.type}${a.isoClass ? ' · ' + a.isoClass : ''}` },
          { h: 'Tests', r: (a) => <div className="row">{(a.templates || []).map((t) => { const r = j.readings.find((x) => x.asset?._id === a._id && x.template === t); return <span key={t} className={`b ${r ? (r.pass ? 'ok' : 'bad') : ''}`} style={{ cursor: canEnter ? 'pointer' : 'default' }} onClick={() => canEnter && setEntry({ asset: a, template: t, data: r?.data || {}, instruments: r?.instruments || [], remark: r?.remark })}>{t}{r ? (r.pass ? ' ✔' : ' ✖') : ''}</span>; })}</div> }]} />
        {canEnter && <p className="small muted" style={{ padding: '0 14px' }}>Engineers enter readings in the Android app. Admin can also enter them here (click a test).</p>}
      </Card>
      {j.readings.length > 0 && <Card flush title="Readings" className="mt"><Table rows={j.readings} cols={[{ h: 'Asset', r: (r) => r.asset?.tag }, { h: 'Test', k: 'test' }, { h: 'Instruments', r: (r) => (r.instruments || []).join(', ') }, { h: 'Key result', r: (r) => summary(r) }, { h: 'Result', r: (r) => <PassBadge pass={r.pass} /> }, { h: 'Remark', k: 'remark' }, { h: 'Photos', r: (r) => (r.photos?.length ? r.photos.map((p, i) => <a key={i} href={p} target="_blank" rel="noreferrer">📷</a>) : '—') }]} /></Card>}
      {(j.clientSign?.name || j.engineerSign?.name) && <Card title="Sign-off"><div className="row" style={{ gap: 40 }}><div>{j.clientSign?.image && <img src={j.clientSign.image} alt="" style={{ height: 70 }} />}<div className="small">Client: {j.clientSign?.name}</div></div><div>{j.engineerSign?.image && <img src={j.engineerSign.image} alt="" style={{ height: 70 }} />}<div className="small">Engineer: {j.engineerSign?.name}</div></div></div></Card>}
      {entry && <ReadingModal job={j} entry={entry} meta={meta} onClose={() => setEntry(null)} onSaved={() => { setEntry(null); reload(); }} />}
      {edit && <Reassign j={j} meta={meta} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); reload(); }} />}
    </Page>
  );
}

export const summary = (r) => {
  const x = r.result || {};
  switch (x.calc) {
    case 'velocity': return x.acph != null ? `ACPH ${x.acph} (${x.limit})` : `CFM ${x.totalCfm}`;
    case 'pao': return `Max leak ${Math.max(...(x.filters || []).map((f) => f.final || 0))}% ${x.repaired ? `· ${x.repaired} repaired` : ''}`;
    case 'nvpc': return `0.5µm max ${x.max05?.toLocaleString?.('en-IN')} / ${x.limit05?.toLocaleString?.('en-IN')}`;
    case 'calibration': return `Max err ${x.maxError} (±${x.tolerance}) ${x.outcome || ''}`;
    case 'mapping': return `${x.excursions} excursion(s)`;
    case 'dp': return (x.pairs || []).map((p) => `${p.pa} Pa`).join(', ');
    default: return x.pass ? 'OK' : '—';
  }
};

export function ReadingModal({ job, entry, meta, onClose, onSaved, reasonRequired }) {
  const { toast } = useApp();
  const tpl = meta?.templates?.find((t) => t.code === entry.template);
  const [data, setData] = useState(entry.data || {});
  const [instr, setInstr] = useState((entry.instruments || []).join(', '));
  const [remark, setRemark] = useState(entry.remark || '');
  const [reason, setReason] = useState('');
  return (
    <Modal wide title={`${tpl?.name || entry.template} — ${entry.asset?.tag} ${entry.asset?.name || ''}`} onClose={onClose} footer={<>
      {reasonRequired && <input className="in" style={{ flex: 1 }} placeholder="Reason for correction (mandatory, logged)" value={reason} onChange={(e) => setReason(e.target.value)} />}
      <Btn cls="pri" onClick={async () => { await post(`/jobs/${job._id}/readings`, { asset: entry.asset._id, template: entry.template, data, instruments: instr.split(',').map((x) => x.trim()).filter(Boolean), remark, reason: reason || undefined }); toast('Saved'); onSaved(); }}>Save</Btn></>}>
      <div className="row" style={{ marginBottom: 10 }}><span className="small muted">Master instruments used (IDs)</span><input className="in sm" style={{ width: 240 }} value={instr} onChange={(e) => setInstr(e.target.value)} placeholder="AN-03, PH-03" /><span className="small muted">Only valid masters are accepted</span></div>
      <TestForm template={tpl} asset={entry.asset} value={data} onChange={setData} />
      <F label="Remark / observation" full v={remark} set={setRemark} />
    </Modal>
  );
}

function Reassign({ j, meta, onClose, onSaved }) {
  const { toast } = useApp();
  const [f, setF] = useState({ engineers: j.engineers.map((e) => e._id), kit: j.kit?._id || '', dateFrom: isoDate(j.dateFrom), dateTo: isoDate(j.dateTo) });
  return (
    <Modal title="Re-assign / reschedule" onClose={onClose} footer={<Btn cls="pri" onClick={async () => { await put(`/jobs/${j._id}`, { ...f, dateFrom: new Date(f.dateFrom + 'T09:30:00'), dateTo: new Date(f.dateTo + 'T18:00:00'), kit: f.kit || undefined }); toast('Updated'); onSaved(); }}>Save</Btn>}>
      <div className="grid" style={{ gap: 10 }}>
        <div className="form"><F label="From" type="date" v={f.dateFrom} set={(v) => setF({ ...f, dateFrom: v })} /><F label="To" type="date" v={f.dateTo} set={(v) => setF({ ...f, dateTo: v })} /></div>
        <label className="f"><span>Engineer(s)</span><Chips multi options={(meta?.users || []).filter((u) => u.role === 'engineer').map((e) => [e._id, e.name])} value={f.engineers} onChange={(v) => setF({ ...f, engineers: v })} /></label>
        <F label="Kit" type="select" v={f.kit} set={(v) => setF({ ...f, kit: v })} options={(meta?.kits || []).map((k) => [k._id, k.code])} />
      </div>
    </Modal>
  );
}
