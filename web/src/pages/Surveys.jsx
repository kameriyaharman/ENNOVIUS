import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { get, post, put } from '../api';
import { Badge, Btn, Card, F, Modal, Page, Table, Tabs, dt, useApp, useFetch } from '../ui';

const EQUIP = ['Laminar Air Flow', 'Bio Safety Cabinet', 'Pass box (dynamic)', 'Fume hood', 'Air shower', 'FBD', 'Tunnel', 'Autoclave', 'Dispensing booth', 'AHU'];
const INSTR = ['Pressure gauge', 'Magnehelic gauge', 'Temp/RH indicator', 'Data logger', 'Weighing balance', 'Thermometer', 'Hygrometer'];

export default function Surveys() {
  const [sp, setSp] = useSearchParams();
  const { data, reload } = useFetch('/surveys');
  const [open, setOpen] = useState(null);
  useEffect(() => { if (sp.get('new') === '1') setOpen({ lead: sp.get('lead'), client: sp.get('client'), date: new Date().toISOString(), rooms: [], equipment: [], instruments: [], surveyedBy: [] }); }, [sp]);
  return (
    <Page title="Site Surveys" crumb="Sales › Surveys — rooms, equipment and instruments decide the price" actions={<button className="btn pri" onClick={() => setOpen({ date: new Date().toISOString(), rooms: [], equipment: [], instruments: [], surveyedBy: [] })}>+ New survey</button>}>
      <Card flush><Table rows={data} onRow={(s) => setOpen(s)} cols={[{ h: 'Lead / Client', r: (s) => s.client?.name || s.lead?.company }, { h: 'Site', k: 'siteName' }, { h: 'Date', r: (s) => dt(s.date) }, { h: 'By', r: (s) => s.surveyedBy?.join(', ') }, { h: 'Rooms', r: (s) => s.rooms.length, num: true }, { h: 'Equipment', r: (s) => s.equipment.reduce((a, e) => a + (e.qty || 0), 0), num: true }, { h: 'Instruments', r: (s) => s.instruments.reduce((a, e) => a + (e.qty || 0), 0), num: true }, { h: 'Status', r: (s) => <Badge s={s.status} /> }]} /></Card>
      {open && <SurveyEdit s={open} onClose={() => { setOpen(null); setSp({}); }} onSaved={reload} />}
    </Page>
  );
}

function SurveyEdit({ s: init, onClose, onSaved }) {
  const { toast } = useApp();
  const nav = useNavigate();
  const [s, setS] = useState(init);
  const [tab, setTab] = useState('Rooms / Areas');
  const { data: clients } = useFetch('/clients');
  const { data: leads } = useFetch('/leads');
  const upd = (k) => (v) => setS({ ...s, [k]: v });
  const row = (list, i, k, v) => { const n = [...s[list]]; n[i] = { ...n[i], [k]: v }; if (list === 'rooms' && (k === 'area' || k === 'height')) n[i].volume = Math.round((n[i].area || 0) * (n[i].height || 0) * 10) / 10; setS({ ...s, [list]: n }); };
  const save = async () => { const body = { ...s, lead: s.lead?._id || s.lead || undefined, client: s.client?._id || s.client || undefined }; const d = s._id ? await put(`/surveys/${s._id}`, body) : await post('/surveys', body); setS(d); onSaved(); toast('Survey saved'); return d; };
  const quote = async () => { const d = await save(); const q = await post(`/surveys/${d._id}/quotation`); toast(`Quotation ${q.number} created`); nav(`/quotations/${q._id}`); };
  return (
    <Modal wide title={`Site survey ${s.lead?.company ? '— ' + s.lead.company : ''}`} onClose={onClose} footer={<><Btn onClick={save}>Save draft</Btn><Btn cls="pri" onClick={quote}>Create quotation from survey →</Btn></>}>
      <div className="form" style={{ gridTemplateColumns: 'repeat(4, 1fr)', marginBottom: 12 }}>
        <F label="Lead" type="select" v={s.lead?._id || s.lead} set={upd('lead')} options={(leads || []).map((l) => [l._id, `${l.code} ${l.company}`])} />
        <F label="or Client" type="select" v={s.client?._id || s.client} set={upd('client')} options={(clients || []).map((c) => [c._id, c.name])} />
        <F label="Site" v={s.siteName} set={upd('siteName')} />
        <F label="Survey date" type="date" v={s.date} set={upd('date')} />
        <F label="Surveyed by (comma separated)" full v={(s.surveyedBy || []).join(', ')} set={(v) => upd('surveyedBy')(v.split(',').map((x) => x.trim()))} />
      </div>
      <Tabs tabs={['Rooms / Areas', 'Equipment', 'Instruments', 'Utilities & Photos']} value={tab} onChange={setTab} />
      {tab === 'Rooms / Areas' && <>
        <Table dense rows={s.rooms} cols={[{ h: '#', r: (_, i) => i + 1 }, { h: 'Room / Area', r: (r, i) => <input className="in sm" value={r.name || ''} onChange={(e) => row('rooms', i, 'name', e.target.value)} /> },
          { h: 'Clean class', r: (r, i) => <select className="in sm" value={r.isoClass || ''} onChange={(e) => row('rooms', i, 'isoClass', e.target.value)}><option />{['ISO 5', 'ISO 6', 'ISO 7', 'ISO 8', 'Non-classified'].map((c) => <option key={c}>{c}</option>)}</select> },
          { h: 'Area (m²)', r: (r, i) => <input className="in sm" type="number" style={{ width: 80 }} value={r.area ?? ''} onChange={(e) => row('rooms', i, 'area', Number(e.target.value))} /> },
          { h: 'Height (m)', r: (r, i) => <input className="in sm" type="number" style={{ width: 70 }} value={r.height ?? ''} onChange={(e) => row('rooms', i, 'height', Number(e.target.value))} /> },
          { h: 'Volume (m³)', r: (r) => r.volume ?? '—', num: true },
          { h: 'HEPA', r: (r, i) => <input className="in sm" type="number" style={{ width: 60 }} value={r.hepa ?? ''} onChange={(e) => row('rooms', i, 'hepa', Number(e.target.value))} /> },
          { h: 'Tests required', r: (r, i) => <input className="in sm" value={(r.tests || []).join(', ')} onChange={(e) => row('rooms', i, 'tests', e.target.value.split(',').map((x) => x.trim()))} /> },
          { h: '', r: (_, i) => <button className="btn sm ghost" onClick={() => setS({ ...s, rooms: s.rooms.filter((__, j) => j !== i) })}>✕</button> }]} />
        <button className="btn sm" style={{ marginTop: 8 }} onClick={() => setS({ ...s, rooms: [...s.rooms, { height: 3, tests: ['Velocity', 'ACPH', 'PAO', 'NVPC', 'DP'] }] })}>+ Add room</button>
      </>}
      {tab === 'Equipment' && <>
        <Table dense rows={s.equipment} cols={[{ h: 'Type', r: (r, i) => <select className="in sm" value={r.type || ''} onChange={(e) => row('equipment', i, 'type', e.target.value)}><option />{EQUIP.map((x) => <option key={x}>{x}</option>)}</select> }, { h: 'Qty', r: (r, i) => <input className="in sm" type="number" style={{ width: 70 }} value={r.qty ?? ''} onChange={(e) => row('equipment', i, 'qty', Number(e.target.value))} /> }, { h: 'Tests', r: (r, i) => <input className="in sm" value={(r.tests || []).join(', ')} onChange={(e) => row('equipment', i, 'tests', e.target.value.split(',').map((x) => x.trim()))} /> }, { h: '', r: (_, i) => <button className="btn sm ghost" onClick={() => setS({ ...s, equipment: s.equipment.filter((__, j) => j !== i) })}>✕</button> }]} />
        <button className="btn sm" style={{ marginTop: 8 }} onClick={() => setS({ ...s, equipment: [...s.equipment, { qty: 1 }] })}>+ Add equipment</button>
      </>}
      {tab === 'Instruments' && <>
        <Table dense rows={s.instruments} cols={[{ h: 'Type', r: (r, i) => <select className="in sm" value={r.type || ''} onChange={(e) => row('instruments', i, 'type', e.target.value)}><option />{INSTR.map((x) => <option key={x}>{x}</option>)}</select> }, { h: 'Qty', r: (r, i) => <input className="in sm" type="number" style={{ width: 70 }} value={r.qty ?? ''} onChange={(e) => row('instruments', i, 'qty', Number(e.target.value))} /> }, { h: '', r: (_, i) => <button className="btn sm ghost" onClick={() => setS({ ...s, instruments: s.instruments.filter((__, j) => j !== i) })}>✕</button> }]} />
        <button className="btn sm" style={{ marginTop: 8 }} onClick={() => setS({ ...s, instruments: [...s.instruments, { qty: 1 }] })}>+ Add instrument type</button>
      </>}
      {tab === 'Utilities & Photos' && <div className="form">
        <F label="Compressed air / N₂ user points" type="number" v={s.airPoints} set={upd('airPoints')} />
        <label className="f"><span>Layout drawing & photos</span><input type="file" accept="image/*" multiple onChange={async (e) => { const imgs = await Promise.all([...e.target.files].map((f) => new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); }))); setS({ ...s, photos: [...(s.photos || []), ...imgs] }); }} /></label>
        <div className="full row">{(s.photos || []).map((p, i) => <img key={i} src={p} alt="" style={{ height: 90, borderRadius: 6 }} />)}</div>
      </div>}
      <p className="small muted" style={{ marginTop: 12 }}>‘Create quotation’ fills line items from the rate card. When the quote is approved, these rooms become Client Assets on the work order.</p>
    </Modal>
  );
}
