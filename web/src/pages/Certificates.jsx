import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { openFile, post } from '../api';
import { Badge, Btn, Card, Chips, F, Modal, PassBadge, Page, Table, dt, isoDate, useApp, useFetch } from '../ui';

export default function Certificates() {
  const { user, toast } = useApp();
  const [sp] = useSearchParams();
  const [q, setQ] = useState(sp.get('q') || '');
  const [st, setSt] = useState('All');
  const { data, reload } = useFetch(`/certificates?q=${encodeURIComponent(q)}`, [q]);
  const [sel, setSel] = useState([]);
  const [amend, setAmend] = useState(null);
  const rows = (data || []).filter((c) => st === 'All' || c.status === st);
  const send = async (ids, channel) => { const r = await post('/certificates/send', { ids, channel }); toast(`${r.sent} certificate(s) sent by ${channel}`); };
  return (
    <Page title="Certificates & Reports" crumb="Auto-generated after QA approval — ISO/WHO/GMP format with QR verification" actions={<>
      <button className="btn" disabled={!sel.length} onClick={() => openFile(`/certificates-zip?ids=${sel.join(',')}`)}>⬇ ZIP ({sel.length})</button>
      <Btn disabled={!sel.length} onClick={() => send(sel, 'email')}>✉ Email selected</Btn>
      <Btn disabled={!sel.length} onClick={() => send(sel, 'whatsapp')}>📱 WhatsApp selected</Btn></>}>
      <div className="row" style={{ marginBottom: 10 }}><input className="in" style={{ width: 260 }} placeholder="Search cert no, tag, test, area…" value={q} onChange={(e) => setQ(e.target.value)} /><Chips options={['All', 'Valid', 'Issued', 'Due Soon', 'Expired', 'Superseded']} value={st} onChange={setSt} /></div>
      <Card flush><Table rows={data ? rows : null} cols={[
        { h: <input type="checkbox" onChange={(e) => setSel(e.target.checked ? rows.map((r) => r._id) : [])} />, r: (c) => <input type="checkbox" checked={sel.includes(c._id)} onChange={(e) => setSel(e.target.checked ? [...sel, c._id] : sel.filter((x) => x !== c._id))} /> },
        { h: 'Cert no.', r: (c) => <b>{c.number}{c.version ? ` R${c.version}` : ''}</b> }, { h: 'Client', r: (c) => c.client?.name }, { h: 'Asset', r: (c) => `${c.assetTag} ${c.assetName || ''}` }, { h: 'Area', k: 'area' }, { h: 'Test', k: 'test' }, { h: 'Result', r: (c) => <PassBadge pass={c.pass} /> }, { h: 'Tested', r: (c) => dt(c.testDate) }, { h: 'Issued', r: (c) => dt(c.issueDate) }, { h: 'Due', r: (c) => dt(c.nextDue) }, { h: 'Status', r: (c) => <Badge s={c.status} /> },
        { h: '', r: (c) => <span className="row"><button className="btn sm" onClick={() => openFile(`/certificates/${c._id}/pdf`)}>⬇ PDF</button><a className="btn sm" href={`/verify/${c.verifyCode}`} target="_blank" rel="noreferrer">QR</a>{['qa', 'admin'].includes(user.role) && <button className="btn sm" onClick={() => setAmend({ c, f: { observation: c.observation, nextDue: isoDate(c.nextDue) } })}>Re-issue</button>}</span> }]} /></Card>
      {amend && <Modal title={`Re-issue / amend ${amend.c.number}`} onClose={() => setAmend(null)} footer={<Btn cls="pri" onClick={async () => { await post(`/certificates/${amend.c._id}/amend`, amend.f); toast(`Re-issued as R${(amend.c.version || 0) + 1}`); setAmend(null); reload(); }}>Re-issue</Btn>}>
        <div className="form"><F label="Observation" full type="textarea" v={amend.f.observation} set={(v) => setAmend({ ...amend, f: { ...amend.f, observation: v } })} /><F label="Next due" type="date" v={amend.f.nextDue} set={(v) => setAmend({ ...amend, f: { ...amend.f, nextDue: v } })} /><F label="Reason (mandatory)" v={amend.f.reason} set={(v) => setAmend({ ...amend, f: { ...amend.f, reason: v } })} /></div>
        <p className="small muted">Keeps the same certificate number with version R{(amend.c.version || 0) + 1}; reason stored in audit trail.</p>
      </Modal>}
    </Page>
  );
}
