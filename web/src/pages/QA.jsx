import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { post } from '../api';
import TestForm from '../components/TestForm';
import { ReadingModal, summary } from './Jobs';
import { Badge, Btn, Card, F, Modal, PassBadge, Page, Table, dt, useApp, useFetch } from '../ui';

export function QAQueue() {
  const nav = useNavigate();
  const { toast } = useApp();
  const { data, reload } = useFetch('/jobs?status=Submitted&sort=updatedAt');
  const [sel, setSel] = useState([]);
  const rows = (data || []).sort((a, b) => new Date(a.updatedAt) - new Date(b.updatedAt));
  return (
    <Page title="QA Review" crumb="Quality › QA Review — maker–checker before any certificate is issued" actions={<Btn cls="pri" disabled={!sel.length} onClick={async () => { const r = await post('/jobs/bulk-approve', { ids: sel }); toast(r.map((x) => `${x.job}: ${x.certs ? x.certs + ' certs' : x.skipped}`).join(' · ')); setSel([]); reload(); }}>Bulk approve all-pass ({sel.length})</Btn>}>
      <Card flush><Table rows={data ? rows : null} onRow={(j) => nav(`/qa/${j._id}`)} empty="Queue is empty 🎉" cols={[
        { h: '', r: (j) => <input type="checkbox" disabled={j.readings.some((r) => !r.pass)} checked={sel.includes(j._id)} onClick={(e) => e.stopPropagation()} onChange={(e) => setSel(e.target.checked ? [...sel, j._id] : sel.filter((x) => x !== j._id))} /> },
        { h: 'Job', r: (j) => <b>{j.number}</b> }, { h: 'Client', r: (j) => j.client?.name }, { h: 'Service', k: 'service' }, { h: 'Items', r: (j) => new Set(j.readings.map((r) => r.asset?._id)).size, num: true }, { h: 'Engineer', r: (j) => j.engineers.map((e) => e.name).join(', ') }, { h: 'Submitted', r: (j) => dt(j.updatedAt) },
        { h: 'Auto-check', r: (j) => { const f = j.readings.filter((r) => !r.pass).length; const rep = j.readings.filter((r) => r.result?.repaired).length; return f ? <Badge tone="bad">{f} out of limit</Badge> : rep ? <Badge tone="warn">{rep} repaired</Badge> : <Badge tone="ok">All pass</Badge>; } }, { h: '', r: () => <span className="btn sm pri">Review</span> }]} /></Card>
    </Page>
  );
}

const CHECKS = ['Master instruments valid on test date', 'No. of locations as per ISO 14644-1', 'Readings within range of instrument', 'Photos / printouts attached', 'Client sign-off present'];

export function QAReview() {
  const { id } = useParams();
  const nav = useNavigate();
  const { user, meta, toast } = useApp();
  const { data: j, reload } = useFetch(`/jobs/${id}`);
  const [asset, setAsset] = useState(null);
  const [checks, setChecks] = useState([]);
  const [remark, setRemark] = useState('');
  const [correct, setCorrect] = useState(null);
  const [dev, setDev] = useState(false);
  if (!j) return <div className="empty">Loading…</div>;
  const assets = [...new Map(j.readings.map((r) => [r.asset?._id, r.asset])).values()].filter(Boolean);
  const cur = asset || assets[0];
  const rds = j.readings.filter((r) => r.asset?._id === cur?._id);
  const mine = j.engineers.some((e) => e._id === user._id);
  const pass = j.readings.filter((r) => r.pass).length;
  const repaired = j.readings.filter((r) => r.result?.repaired).length;
  return (
    <Page title={`QA Review — ${j.number}`} crumb="Quality › QA Review">
      <Card>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div><h2 style={{ fontSize: 16 }}>{j.number} · {j.client?.name} · {j.site}</h2><div className="small muted">{j.service} · {assets.length} items · Engineer {j.engineers.map((e) => e.name).join(', ')} · {dt(j.checkIn?.at || j.dateFrom)} · Client sign {j.clientSign?.name ? '✔' : '✖'} · GPS {j.checkIn?.lat ? '✔' : '✖'}</div></div>
          <Badge tone={pass === j.readings.length ? 'ok' : 'bad'}>Auto-check: {pass} pass{repaired ? ` · ${repaired} repaired` : ''}{j.readings.length - pass ? ` · ${j.readings.length - pass} fail` : ''}</Badge>
        </div>
      </Card>
      {j.status !== 'Submitted' && <div className="alert info" style={{ marginTop: 10 }}>This job is <b>{j.status}</b>.</div>}
      {mine && <div className="alert danger" style={{ marginTop: 10 }}>Maker–checker: you did this job, so you cannot approve it.</div>}
      <div className="grid" style={{ gridTemplateColumns: '260px minmax(0,1fr) 300px', marginTop: 12 }}>
        <Card title="Assets in job" flush>{assets.map((a) => { const r = j.readings.filter((x) => x.asset?._id === a._id); const f = r.filter((x) => !x.pass).length; const rp = r.filter((x) => x.result?.repaired).length; return <div key={a._id} onClick={() => setAsset(a)} style={{ padding: '9px 14px', borderBottom: '1px solid var(--line)', cursor: 'pointer', background: cur?._id === a._id ? 'var(--teal-l)' : '' }}><b>{a.tag}</b> {a.name} <span style={{ float: 'right' }}>{f ? <span className="bad-t">✖ {f}</span> : rp ? <span className="warn-t">{rp} repaired</span> : <span className="ok-t">✔</span>}</span></div>; })}</Card>
        <div className="grid" style={{ alignContent: 'start' }}>
          {rds.map((r) => { const tpl = meta?.templates?.find((t) => t.code === r.template); return (
            <Card key={r._id} title={<>{r.test} <PassBadge pass={r.pass} /></>} actions={j.status === 'Submitted' && <button className="btn sm" onClick={() => setCorrect({ asset: r.asset, template: r.template, data: r.data, instruments: r.instruments, remark: r.remark })}>Correct with reason</button>}>
              <div className="small muted" style={{ marginBottom: 6 }}>{cur?.tag} {cur?.name} · {cur?.isoClass || ''} · Instruments: {(r.instruments || []).join(', ') || '—'} · {summary(r)}</div>
              <TestForm template={tpl} asset={r.asset} value={r.data} onChange={() => {}} readOnly />
              {r.remark && <div className="small">Remark: {r.remark}</div>}
              {r.photos?.length > 0 && <div className="row" style={{ marginTop: 6 }}>{r.photos.map((p, i) => <a key={i} href={p} target="_blank" rel="noreferrer"><img src={p} alt="" style={{ height: 70, borderRadius: 6 }} /></a>)}</div>}
            </Card>); })}
          {j.corrections?.length > 0 && <Card title="Corrections (audit trail)" flush><Table rows={j.corrections} cols={[{ h: 'When', r: (c) => dt(c.at) }, { h: 'By', k: 'by' }, { h: 'Field', k: 'field' }, { h: 'Reason', k: 'reason' }]} /></Card>}
        </div>
        <Card title="QA checklist">
          {CHECKS.map((c) => <label key={c} className="row small" style={{ marginBottom: 6 }}><input type="checkbox" checked={checks.includes(c)} onChange={(e) => setChecks(e.target.checked ? [...checks, c] : checks.filter((x) => x !== c))} />{c}</label>)}
          <hr className="sep" />
          <F label="Remark (mandatory for return)" type="textarea" v={remark} set={setRemark} />
          <div className="grid" style={{ gap: 8, marginTop: 10 }}>
            <Btn cls="pri" disabled={j.status !== 'Submitted' || mine || checks.length < CHECKS.length} onClick={async () => { const r = await post(`/jobs/${j._id}/approve`, { remark, checklist: checks }); toast(`${r.certs.length} certificates generated${r.invoice ? ` · invoice draft updated` : ''}`); nav('/qa'); }}>Approve & generate certificates ({j.readings.length})</Btn>
            {checks.length < CHECKS.length && j.status === 'Submitted' && <div className="small muted">Tick all checklist items to approve.</div>}
            <Btn disabled={j.status !== 'Submitted'} onClick={async () => { if (!remark) throw new Error('Write a remark for the engineer'); await post(`/jobs/${j._id}/return`, { remark }); toast('Returned to engineer app'); nav('/qa'); }}>Return to engineer</Btn>
            <Btn cls="danger" onClick={() => setDev(true)}>Raise deviation</Btn>
          </div>
          {j.deviation?.raised && <div className="alert warn" style={{ marginTop: 8 }}>Deviation: {j.deviation.text}</div>}
          <p className="small muted">Approve → certificate number + PDF + QR for each test. Every QA change is saved with old value, new value and reason.</p>
        </Card>
      </div>
      {correct && <ReadingModal job={j} entry={correct} meta={meta} reasonRequired onClose={() => setCorrect(null)} onSaved={() => { setCorrect(null); reload(); }} />}
      {dev && <DevModal j={j} onClose={() => setDev(false)} onDone={() => { setDev(false); reload(); }} />}
    </Page>
  );
}
function DevModal({ j, onClose, onDone }) {
  const [t, setT] = useState('');
  return <Modal title="Raise deviation" onClose={onClose} footer={<Btn cls="pri" onClick={async () => { await post(`/jobs/${j._id}/deviation`, { text: t }); onDone(); }}>Raise & inform client</Btn>}><F label="Deviation details" type="textarea" v={t} set={setT} /></Modal>;
}
