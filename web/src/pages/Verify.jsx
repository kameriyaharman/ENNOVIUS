import React, { useEffect, useState } from 'react';
import { useParams, useLocation } from 'react-router-dom';
import { get } from '../api';
import { dt } from '../ui';

export default function Verify() {
  const loc = useLocation();
  const code = loc.pathname.split('/verify/')[1];
  const [d, setD] = useState(undefined);
  useEffect(() => { get(`/public/verify/${code}`).then(setD).catch(() => setD(null)); }, [code]);
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 20, background: 'var(--bg)' }}>
      <div className="card" style={{ maxWidth: 520, width: '100%', padding: 26 }}>
        <div className="brand" style={{ color: 'var(--navy)', padding: 0, marginBottom: 14 }}><div className="logo" style={{ background: 'var(--navy)', color: '#fff' }}>E</div><div><b>ENNOVIUS</b><small style={{ color: 'var(--muted)' }}>Certificate verification</small></div></div>
        {d === undefined && <div className="muted">Checking…</div>}
        {d === null && <div className="alert danger"><b>Not found.</b> This QR code does not match any certificate issued by Ennovius Solutions Pvt. Ltd. Please contact us.</div>}
        {d && <>
          <div className={`alert ${d.status === 'Superseded' ? 'warn' : 'ok'}`} style={{ fontSize: 15 }}>✔ <b>Genuine certificate</b> issued by {d.company}{d.status === 'Superseded' ? ' — superseded by a newer certificate' : ''}</div>
          {[['Report No.', d.reportNo], ['Certificate no.', `${d.number}${d.version ? ' R' + d.version : ''}`], ['Client', d.client], ['Asset', d.asset], ['Area', d.area], ['Test', d.test], ['Result', d.pass ? 'Complies' : 'Does not comply'], ['Date of test', dt(d.testDate)], ['Date of issue', dt(d.issueDate)], ['Valid till', dt(d.nextDue)], ['Approved by (QA)', d.approvedBy], ['Status', d.status]].map(([k, v]) => <div key={k} className="row" style={{ justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--line)' }}><span className="muted">{k}</span><b>{v || '—'}</b></div>)}
          <p className="small muted" style={{ marginTop: 12 }}>Compare these details with the printed certificate. Any mismatch means the document has been altered.</p>
        </>}
      </div>
    </div>
  );
}
