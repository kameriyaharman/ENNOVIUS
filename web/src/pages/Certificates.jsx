import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { get, openFile, post } from '../api';
import TestForm from '../components/TestForm';
import { Badge, Btn, Card, Chips, F, Modal, PassBadge, Page, Table, Tabs, dt, isoDate, useApp, useFetch } from '../ui';

export default function Certificates() {
  const { user, toast } = useApp();
  const [sp] = useSearchParams();
  const [q, setQ] = useState(sp.get('q') || '');
  const [st, setSt] = useState('All');
  const { data, reload } = useFetch(`/certificates?q=${encodeURIComponent(q)}`, [q]);
  const [sel, setSel] = useState([]);
  const [amend, setAmend] = useState(null);
  const [view, setView] = useState('Reports');
  const [editId, setEditId] = useState(null);
  const [tick, setTick] = useState(0);
  const { data: reports } = useFetch(view === 'Reports' ? `/reports?q=${encodeURIComponent(q)}&t=${tick}` : null, [q, view, tick]);
  const rows = (data || []).filter((c) => st === 'All' || c.status === st);
  const send = async (ids, channel) => { const r = await post('/certificates/send', { ids, channel }); toast(`${r.sent} certificate(s) sent by ${channel}`); };
  return (
    <Page title="Certificates & Reports" crumb="Auto-generated after QA approval — ISO/WHO/GMP format with QR verification" actions={<>
      <button className="btn" disabled={!sel.length} onClick={() => openFile(`/certificates-zip?ids=${sel.join(',')}`)}>⬇ ZIP ({sel.length})</button>
      <Btn disabled={!sel.length} onClick={() => send(sel, 'email')}>✉ Email selected</Btn>
      <Btn disabled={!sel.length} onClick={() => send(sel, 'whatsapp')}>📱 WhatsApp selected</Btn></>}>
      <Tabs tabs={[['Reports', 'Reports (Ennovius format)'], ['Tests', 'Individual test certificates']]} value={view} onChange={setView} />
      <div className="row" style={{ marginBottom: 10 }}><input className="in" style={{ width: 260 }} placeholder={view === 'Reports' ? 'Search report no, client, AHU…' : 'Search cert no, tag, test, area…'} value={q} onChange={(e) => setQ(e.target.value)} />{view === 'Tests' && <Chips options={['All', 'Valid', 'Issued', 'Due Soon', 'Expired', 'Superseded']} value={st} onChange={setSt} />}</div>
      {view === 'Reports' && <Card flush><Table rows={reports} empty="No reports yet — reports are generated when QA approves a job" cols={[
        { h: 'Report No.', r: (r) => <b>{r.reportNo}</b> }, { h: 'Client', r: (r) => r.client?.name }, { h: 'Site', k: 'site' }, { h: 'AHU / Equipment', k: 'group' }, { h: 'Service', k: 'service' },
        { h: 'Rooms / items', k: 'assets', num: true }, { h: 'Tests', k: 'tests', num: true }, { h: 'Result', r: (r) => <PassBadge pass={r.pass} /> }, { h: 'Test date', r: (r) => dt(r.testDate) }, { h: 'Next due', r: (r) => dt(r.nextDue) },
        { h: '', r: (r) => <span className="row"><button className="btn sm pri" onClick={() => openFile(`/certificates/${r.certId}/pdf`)}>⬇ Report</button><button className="btn sm" onClick={() => openFile(`/certificates/${r.certId}/pdf?graphs=1`)}>With graphs</button>{['qa', 'admin'].includes(user.role) && <button className="btn sm" onClick={() => setEditId(r.certId)}>✎ Edit</button>}</span> }]} /></Card>}
      {editId && <EditReport id={editId} onClose={() => setEditId(null)} onSaved={() => { setEditId(null); setTick((t) => t + 1); reload(); }} />}
      {view === 'Tests' && <Card flush><Table rows={data ? rows : null} cols={[
        { h: <input type="checkbox" onChange={(e) => setSel(e.target.checked ? rows.map((r) => r._id) : [])} />, r: (c) => <input type="checkbox" checked={sel.includes(c._id)} onChange={(e) => setSel(e.target.checked ? [...sel, c._id] : sel.filter((x) => x !== c._id))} /> },
        { h: 'Cert no.', r: (c) => <><b>{c.number}{c.version ? ` R${c.version}` : ''}</b>{c.reportNo && <div className="small muted">{c.reportNo}</div>}</> }, { h: 'Client', r: (c) => c.client?.name }, { h: 'Asset', r: (c) => `${c.assetTag} ${c.assetName || ''}` }, { h: 'Area', k: 'area' }, { h: 'Test', k: 'test' }, { h: 'Result', r: (c) => <PassBadge pass={c.pass} /> }, { h: 'Tested', r: (c) => dt(c.testDate) }, { h: 'Issued', r: (c) => dt(c.issueDate) }, { h: 'Due', r: (c) => dt(c.nextDue) }, { h: 'Status', r: (c) => <Badge s={c.status} /> },
        { h: '', r: (c) => <span className="row"><button className="btn sm" onClick={() => openFile(`/certificates/${c._id}/pdf`)}>⬇ Report</button><a className="btn sm" href={`/verify/${c.verifyCode}`} target="_blank" rel="noreferrer">QR</a>{['qa', 'admin'].includes(user.role) && <button className="btn sm" onClick={() => setAmend({ c, f: { observation: c.observation, nextDue: isoDate(c.nextDue) } })}>Re-issue</button>}</span> }]} /></Card>}
      {amend && <Modal title={`Re-issue / amend ${amend.c.number}`} onClose={() => setAmend(null)} footer={<Btn cls="pri" onClick={async () => { await post(`/certificates/${amend.c._id}/amend`, amend.f); toast(`Re-issued as R${(amend.c.version || 0) + 1}`); setAmend(null); reload(); }}>Re-issue</Btn>}>
        <div className="form"><F label="Observation" full type="textarea" v={amend.f.observation} set={(v) => setAmend({ ...amend, f: { ...amend.f, observation: v } })} /><F label="Next due" type="date" v={amend.f.nextDue} set={(v) => setAmend({ ...amend, f: { ...amend.f, nextDue: v } })} /><F label="Reason (mandatory)" v={amend.f.reason} set={(v) => setAmend({ ...amend, f: { ...amend.f, reason: v } })} /></div>
        <p className="small muted">Keeps the same certificate number with version R{(amend.c.version || 0) + 1}; reason stored in audit trail.</p>
      </Modal>}
    </Page>
  );
}

// Edit a whole report: header details + every test's readings. Saves as a new revision (Rev. 01, 02…) with a mandatory reason.
function EditReport({ id, onClose, onSaved }) {
  const { meta, toast } = useApp();
  const { data } = useFetch(`/reports/${id}/edit`);
  const [h, setH] = useState(null);
  const [items, setItems] = useState({});
  const [open, setOpen] = useState(0);
  const [reason, setReason] = useState('');
  if (data && !h) {
    const c = data.certs[0] || {};
    setH({ site: c.site || '', reportGroup: c.reportGroup || c.assetTag || '', testDate: isoDate(c.testDate), nextDue: isoDate(c.nextDue), testedBy: c.testedBy || '', approvedBy: c.approvedBy || '' });
    setItems(Object.fromEntries(data.certs.map((x) => [x._id, { data: x.reading?.data || {}, observation: x.observation || '', nextDue: isoDate(x.nextDue) }])));
  }
  const setIt = (cid, patch) => setItems({ ...items, [cid]: { ...items[cid], ...patch } });
  const save = async () => {
    if (!reason.trim()) throw new Error('Please write the reason for change');
    const r = await post(`/reports/${id}/edit`, { reason, header: h, items: Object.entries(items).map(([cid, v]) => ({ id: cid, ...v })) });
    toast(`Report saved as Rev. ${String(r.version).padStart(2, '0')}`); onSaved();
  };
  return <Modal wide title={`Edit report ${data?.reportNo || ''}`} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn" disabled={!data} onClick={() => openFile(`/certificates/${id}/pdf`)}>Preview current PDF</button><Btn cls="pri" disabled={!h || !reason.trim()} onClick={save}>Save as new revision</Btn></>}>
    {!data || !h ? <div className="empty">Loading…</div> : <>
      <div className="small muted" style={{ marginBottom: 8 }}>{data.client?.name} · {data.certs.length} test(s). Results recalculate automatically. Report number stays the same; the PDF shows “Rev. {String(Math.max(0, ...data.certs.map((c) => c.version || 0)) + 1).padStart(2, '0')}” and the change is kept in the audit trail.</div>
      <div className="form" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
        <F label="Site" v={h.site} set={(v) => setH({ ...h, site: v })} />
        <F label="AHU / Equipment / Group" v={h.reportGroup} set={(v) => setH({ ...h, reportGroup: v })} />
        <F label="Test date" type="date" v={h.testDate} set={(v) => setH({ ...h, testDate: v })} />
        <F label="Next due (all tests)" type="date" v={h.nextDue} set={(v) => { setH({ ...h, nextDue: v }); setItems(Object.fromEntries(Object.entries(items).map(([k, x]) => [k, { ...x, nextDue: v }]))); }} />
        <F label="Done by" v={h.testedBy} set={(v) => setH({ ...h, testedBy: v })} />
        <F label="Approved by" v={h.approvedBy} set={(v) => setH({ ...h, approvedBy: v })} />
      </div>
      <h3 style={{ margin: '14px 0 6px' }}>Tests & readings</h3>
      {data.certs.map((c, i) => { const tpl = (meta?.templates || []).find((t) => t.code === c.template); const it = items[c._id] || {}; return <div key={c._id} className="card" style={{ padding: 10, marginBottom: 8 }}>
        <div className="row" style={{ justifyContent: 'space-between', cursor: 'pointer' }} onClick={() => setOpen(open === i ? -1 : i)}>
          <b>{i + 1}. {c.assetTag} {c.assetName ? `· ${c.assetName}` : ''} — {c.test}</b><span className="row"><PassBadge pass={c.pass} /><span className="muted">{open === i ? '▲' : '▼ edit'}</span></span></div>
        {open === i && <div style={{ marginTop: 8 }}>
          {tpl ? <TestForm template={tpl} asset={c.assetDoc} value={it.data} onChange={(d) => setIt(c._id, { data: d })} /> : <div className="small muted">Template {c.template} not found — only observation can be changed.</div>}
          <div className="form" style={{ gridTemplateColumns: '3fr 1fr', marginTop: 8 }}>
            <F label="Observation / remark" v={it.observation} set={(v) => setIt(c._id, { observation: v })} />
            <F label="Next due (this test)" type="date" v={it.nextDue} set={(v) => setIt(c._id, { nextDue: v })} />
          </div>
        </div>}
      </div>; })}
      <div className="form" style={{ marginTop: 10 }}><F full required label="Reason for change (printed in audit trail)" v={reason} set={setReason} placeholder="e.g. Typing error in room 3 velocity reading corrected as per raw data" /></div>
    </>}
  </Modal>;
}
