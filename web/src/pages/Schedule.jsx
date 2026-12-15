import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { post } from '../api';
import { Btn, Card, Chips, F, Page, Table, dt, isoDate, useApp, useFetch } from '../ui';

const COLORS = { HVAC: '#0B3C6F', Equipment: '#1d6fa5', Calibration: '#0E9F8E', 'Temp & RH': '#b7791f', Compressed: '#7c3aed', 'Pure Steam': '#be185d', CSV: '#475569' };
const color = (s = '') => COLORS[Object.keys(COLORS).find((k) => s.includes(k))] || '#0B3C6F';
const startOfWeek = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };

export default function Schedule() {
  const { meta, toast, can } = useApp();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [from, setFrom] = useState(startOfWeek(new Date()));
  const [mode, setMode] = useState('Week');
  const span = mode === 'Month' ? 35 : 7;
  const to = new Date(from.getTime() + span * 86400e3);
  const { data: jobs, reload } = useFetch(`/jobs?dateFrom_to=${to.toISOString()}&limit=1000`, [from, mode]);
  const { data: wos } = useFetch('/workorders?status=Open,Scheduled,In Progress,Partially Done');
  const engineers = (meta?.users || []).filter((u) => u.role === 'engineer');
  const { data: refs } = useFetch('/refinstruments');
  const kitInst = (kitId) => (refs || []).filter((r) => String(r.kit?._id || r.kit) === String(kitId?._id || kitId));
  const instNames = (j) => [...kitInst(j.kit), ...(j.instruments || [])].map((r) => r.name || r.code).filter((v, i, a) => a.indexOf(v) === i);
  const [f, setF] = useState({ workOrder: sp.get('wo') || '', dateFrom: isoDate(new Date(Date.now() + 86400e3)), dateTo: isoDate(new Date(Date.now() + 86400e3)), engineers: [], kit: '', instruments: [] });
  const [chk, setChk] = useState({ errors: [], warnings: [] });
  const wo = (wos || []).find((w) => w._id === f.workOrder);
  useEffect(() => {
    if (!f.workOrder || !f.dateFrom) return;
    const t = setTimeout(() => post('/schedule/check', { ...f, dateTo: f.dateTo || f.dateFrom }).then(setChk).catch(() => {}), 300);
    return () => clearTimeout(t);
  }, [f]);
  const daysArr = Array.from({ length: span }, (_, i) => new Date(from.getTime() + i * 86400e3));
  const inDay = (j, d) => { const a = new Date(j.dateFrom); a.setHours(0, 0, 0, 0); const b = new Date(j.dateTo || j.dateFrom); b.setHours(23, 59, 59); return d >= a && d <= b; };
  const visible = useMemo(() => (jobs || []).filter((j) => new Date(j.dateTo || j.dateFrom) >= from), [jobs, from]);
  const save = async () => {
    const j = await post('/jobs', { ...f, dateFrom: new Date(f.dateFrom + 'T09:30:00').toISOString(), dateTo: new Date((f.dateTo || f.dateFrom) + 'T18:00:00').toISOString(), kit: f.kit || undefined, instruments: f.instruments || [] });
    toast(`${j.number} scheduled — engineer & client notified`); reload(); setF({ ...f, workOrder: '', engineers: [], instruments: [] });
  };
  return (
    <Page title="Schedule / Calendar" crumb="Operations › Schedule — clash check, kit validity check and auto notifications">
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 330px' }}>
        <div className="grid" style={{ alignContent: 'start' }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div className="row"><button className="btn" onClick={() => setFrom(new Date(from.getTime() - span * 86400e3))}>◀</button><b>{dt(from)} – {dt(new Date(to.getTime() - 86400e3))}</b><button className="btn" onClick={() => setFrom(new Date(from.getTime() + span * 86400e3))}>▶</button><button className="btn sm" onClick={() => setFrom(startOfWeek(new Date()))}>Today</button></div>
            <Chips options={['Week', 'Month', 'List']} value={mode} onChange={setMode} />
          </div>
          {mode === 'List' ? <Card flush><Table rows={visible} onRow={(j) => nav(`/jobs/${j._id}`)} cols={[{ h: 'Job', k: 'number' }, { h: 'Date', r: (j) => `${dt(j.dateFrom)} – ${dt(j.dateTo)}` }, { h: 'Client', r: (j) => j.client?.name }, { h: 'Engineers', r: (j) => j.engineers.map((e) => e.name).join(', ') }, { h: 'Kit', r: (j) => j.kit?.code }, { h: 'Instruments', r: (j) => <span className="small">{instNames(j).join(', ') || '—'}</span> }, { h: 'Status', k: 'status' }]} /></Card> :
            <div className="scroll"><div className="cal" style={{ gridTemplateColumns: `150px repeat(${mode === 'Month' ? 7 : 7}, minmax(110px, 1fr))` }}>
              <div className="h">Engineer</div>{daysArr.slice(0, 7).map((d) => <div key={d} className="h">{d.toLocaleDateString('en-GB', { weekday: 'short' })}{mode === 'Week' ? ' ' + d.getDate() : ''}</div>)}
              {mode === 'Week' && engineers.map((e) => <React.Fragment key={e._id}>
                <div><b>{e.name}</b><div className="small muted">{meta?.kits?.find((k) => k._id === (e.kit?._id || e.kit))?.code || ''}</div></div>
                {daysArr.map((d) => <div key={d}>{visible.filter((j) => j.engineers.some((x) => x._id === e._id) && inDay(j, d)).map((j) => <div key={j._id} className="ev" style={{ background: color(j.service) }} onClick={() => nav(`/jobs/${j._id}`)}>{j.client?.name} · {j.service?.split(',')[0]}<div style={{ opacity: .8 }}>{j.number} · {j.status}</div>{instNames(j).length > 0 && <div style={{ opacity: .9, fontSize: 10.5, marginTop: 2 }}>🧰 {instNames(j).join(', ')}</div>}</div>)}</div>)}
              </React.Fragment>)}
              {mode === 'Month' && Array.from({ length: 5 }, (_, w) => <React.Fragment key={w}><div className="small muted">Week of {dt(daysArr[w * 7])}</div>{daysArr.slice(w * 7, w * 7 + 7).map((d) => <div key={d}><div className="small muted">{d.getDate()}</div>{visible.filter((j) => inDay(j, d)).map((j) => <div key={j._id} className="ev" style={{ background: color(j.service) }} onClick={() => nav(`/jobs/${j._id}`)}>{j.engineers.map((x) => x.name.split(' ')[0]).join(', ')} · {j.client?.name}</div>)}</div>)}</React.Fragment>)}
            </div></div>}
          <Card title="Unscheduled work orders" flush><Table rows={(wos || []).filter((w) => w.status === 'Open' || w.assetLines.some((l) => !l.done))} onRow={(w) => setF({ ...f, workOrder: w._id })} cols={[{ h: 'WO', k: 'number' }, { h: 'Client', r: (w) => w.client?.name }, { h: 'Scope', r: (w) => w.scope.map((s) => `${s.qty} ${s.unit || ''}`).join(' + ') }, { h: 'Pending', r: (w) => w.assetLines.filter((l) => !l.done).length, num: true }, { h: 'Status', k: 'status' }]} /></Card>
        </div>
        {can('jobs', true) && <Card title="Schedule a job" className="sticky">
          <div className="grid" style={{ gap: 9 }}>
            <F label="Work order" type="select" v={f.workOrder} set={(v) => setF({ ...f, workOrder: v })} options={(wos || []).map((w) => [w._id, `${w.number} · ${w.client?.name}`])} />
            {wo && <div className="small muted">{wo.site} · {wo.scope.map((s) => `${s.qty} × ${s.test?.split('–')[0]}`).join('; ')} · pending {wo.assetLines.filter((l) => !l.done).length} items</div>}
            <div className="form"><F label="From" type="date" v={f.dateFrom} set={(v) => setF({ ...f, dateFrom: v, dateTo: f.dateTo < v ? v : f.dateTo })} /><F label="To" type="date" v={f.dateTo} set={(v) => setF({ ...f, dateTo: v })} /></div>
            <label className="f"><span>Engineer(s)</span><Chips multi options={engineers.map((e) => [e._id, e.name])} value={f.engineers} onChange={(v) => setF({ ...f, engineers: v })} /></label>
            <F label="Kit" type="select" v={f.kit} set={(v) => setF({ ...f, kit: v })} options={(meta?.kits || []).map((k) => [k._id, `${k.code} · ${k.name || ''}`])} />
            {f.kit && <div className="small"><b>Instruments in kit:</b> {kitInst(f.kit).map((r) => <span key={r._id} className={`b ${r.status === 'Expired' ? 'bad' : r.status === 'Due Soon' ? 'warn' : ''}`} style={{ marginRight: 4 }}>{r.code} {r.name}</span>)}{!kitInst(f.kit).length && <span className="muted">none linked</span>}</div>}
            <label className="f"><span>Other instruments for this visit</span>
              <select className="in" value="" onChange={(e) => e.target.value && setF({ ...f, instruments: [...(f.instruments || []), e.target.value] })}><option value="">+ Add instrument…</option>{(refs || []).filter((r) => !(f.instruments || []).includes(r._id) && String(r.kit?._id || r.kit) !== String(f.kit)).map((r) => <option key={r._id} value={r._id} disabled={r.status === 'Expired'}>{r.code} · {r.name}{r.status !== 'Valid' ? ` (${r.status})` : ''}</option>)}</select></label>
            {(f.instruments || []).length > 0 && <div className="row" style={{ flexWrap: 'wrap', gap: 4 }}>{f.instruments.map((id) => { const r = (refs || []).find((x) => x._id === id); return <span key={id} className="b">{r?.code} {r?.name} <a style={{ cursor: 'pointer' }} onClick={() => setF({ ...f, instruments: f.instruments.filter((x) => x !== id) })}>✕</a></span>; })}</div>}
            {chk.errors.map((e, i) => <div key={i} className="alert danger">⛔ {e}</div>)}
            {chk.warnings.map((e, i) => <div key={i} className="alert warn">⚠ {e}</div>)}
            <Btn cls="pri" disabled={!f.workOrder || !f.engineers.length || chk.errors.length > 0} onClick={save}>Save & notify engineer + client</Btn>
            <div className="small muted">System blocks: engineer busy, kit already issued, expired master in kit. Warns if a master expires before the visit ends. Long tests (72 h mapping) block the logger kit for the whole period.</div>
          </div>
        </Card>}
      </div>
    </Page>
  );
}
