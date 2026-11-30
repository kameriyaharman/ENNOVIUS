import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { get, openFile, post, put } from '../api';
import { Btn, Card, DueBadge, F, Modal, PassBadge, Page, Table, Tabs, days, dt, parseTable, useApp, useFetch } from '../ui';

export default function Assets() {
  const { can, meta, toast } = useApp();
  const [sp] = useSearchParams();
  const [tab, setTab] = useState('All assets');
  const [client, setClient] = useState('');
  const [site, setSite] = useState('');
  const [q, setQ] = useState(sp.get('q') || '');
  const { data: clients } = useFetch('/clients');
  const { data, reload } = useFetch(`/assets?q=${encodeURIComponent(q)}${client ? `&client=${client}` : ''}`, [q, client]);
  const [edit, setEdit] = useState(null);
  const [hist, setHist] = useState(null);
  const [imp, setImp] = useState(false);
  const cl = (clients || []).find((c) => c._id === client);
  const rows = useMemo(() => (data || []).filter((a) => (!site || a.site === site) && ({ 'All assets': true, Rooms: a.type === 'Room', Equipment: a.type === 'Equipment', Instruments: a.type === 'Instrument', 'Comp. air points': a.type === 'Utility', 'Due in 30 d': a.nextDue && days(a.nextDue) >= 0 && days(a.nextDue) <= 30, Overdue: a.nextDue && days(a.nextDue) < 0 })[tab]), [data, tab, site]);
  const cnt = (t) => (data || []).filter((a) => ({ 'All assets': true, Rooms: a.type === 'Room', Equipment: a.type === 'Equipment', Instruments: a.type === 'Instrument', 'Comp. air points': a.type === 'Utility', 'Due in 30 d': a.nextDue && days(a.nextDue) >= 0 && days(a.nextDue) <= 30, Overdue: a.nextDue && days(a.nextDue) < 0 })[t]).length;
  const printQR = async (list) => {
    const w = window.open('', '_blank');
    const imgs = await Promise.all(list.map(async (a) => ({ a, src: await QRCode.toDataURL(`${location.origin}/assets?q=${encodeURIComponent(a.tag)}`, { margin: 1, width: 160 }) })));
    w.document.write(`<html><body style="font-family:sans-serif;display:flex;flex-wrap:wrap;gap:10px">${imgs.map(({ a, src }) => `<div style="border:1px solid #999;padding:8px;width:220px;display:flex;gap:8px;align-items:center"><img src="${src}" width="80"/><div style="font-size:11px"><b>ENNOVIUS</b><br/><b style="font-size:14px">${a.tag}</b><br/>${a.name || ''}<br/>Due: ${dt(a.nextDue)}</div></div>`).join('')}<script>setTimeout(()=>print(),300)</script></body></html>`);
  };
  return (
    <Page title="Client Assets Register" crumb="Operations › Client Assets — every item that gets a certificate" actions={<>
      <button className="btn" onClick={() => printQR(rows)}>Print QR stickers ({rows.length})</button>
      {can('assets', true) && <button className="btn" onClick={() => (client ? setImp(true) : toast('Select a client first', true))}>Import Excel</button>}
      {can('assets', true) && <button className="btn pri" onClick={() => setEdit({ client, site, type: 'Instrument', frequencyMonths: 12 })}>+ Add asset</button>}</>}>
      <Tabs tabs={['All assets', 'Rooms', 'Equipment', 'Instruments', 'Comp. air points', 'Due in 30 d', 'Overdue'].map((t) => [t, `${t} (${cnt(t)})`])} value={tab} onChange={setTab} />
      <div className="row" style={{ marginBottom: 10 }}>
        <select className="in" style={{ width: 220 }} value={client} onChange={(e) => { setClient(e.target.value); setSite(''); }}><option value="">All clients</option>{(clients || []).map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</select>
        <select className="in" style={{ width: 170 }} value={site} onChange={(e) => setSite(e.target.value)}><option value="">All sites</option>{(cl?.sites || []).map((s) => <option key={s._id}>{s.name}</option>)}</select>
        <input className="in" style={{ width: 220 }} placeholder="Search tag, name, serial…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <Card flush><Table rows={data ? rows : null} onRow={setHist} cols={[
        { h: 'Tag / ID', r: (a) => <b>{a.tag}</b> }, { h: 'Asset', k: 'name' }, { h: 'Type', r: (a) => `${a.type}${a.isoClass ? ' · ' + a.isoClass : ''}` }, { h: 'Client', r: (a) => a.client?.name }, { h: 'Area / Room', r: (a) => `${a.site || ''}${a.area ? ' · ' + a.area : ''}` },
        { h: 'Make / Range', r: (a) => [a.make, a.range].filter(Boolean).join(' · ') || '—' }, { h: 'Freq.', r: (a) => `${a.frequencyMonths} M` }, { h: 'Last done', r: (a) => dt(a.lastDone) }, { h: 'Next due', r: (a) => dt(a.nextDue) }, { h: 'Cert no.', k: 'lastCertNo' }, { h: 'Status', r: (a) => <DueBadge date={a.nextDue} /> },
        { h: '', r: (a) => can('assets', true) && <button className="btn sm" onClick={(e) => { e.stopPropagation(); setEdit(a); }}>Edit</button> }]} /></Card>
      {edit && <AssetForm a={edit} clients={clients} templates={meta?.templates} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
      {hist && <History a={hist} onClose={() => setHist(null)} printQR={printQR} />}
      {imp && <ImportAssets client={client} site={site} onClose={() => setImp(false)} onDone={() => { setImp(false); reload(); }} />}
    </Page>
  );
}

function AssetForm({ a, clients, templates, onClose, onSaved }) {
  const { toast } = useApp();
  const [f, setF] = useState({ ...a, client: a.client?._id || a.client });
  const s = (k) => (v) => setF({ ...f, [k]: v });
  const cl = (clients || []).find((c) => c._id === f.client);
  return (
    <Modal wide title={f._id ? `Edit ${f.tag}` : 'Add asset'} onClose={onClose} footer={<Btn cls="pri" onClick={async () => { if (!f.client || !f.tag) throw new Error('Client and tag no. are required'); f._id ? await put(`/assets/${f._id}`, f) : await post('/assets', f); toast('Saved'); onSaved(); }}>Save</Btn>}>
      <div className="form" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
        <F label="Client" type="select" v={f.client} set={s('client')} options={(clients || []).map((c) => [c._id, c.name])} />
        <F label="Site" type="select" v={f.site} set={s('site')} options={(cl?.sites || []).map((x) => x.name)} />
        <F label="Area / Room" v={f.area} set={s('area')} />
        <F label="AHU No. (rooms of one AHU share a report)" v={f.ahu} set={s('ahu')} />
        <F label="Department" v={f.department} set={s('department')} />
        <F label="Occupancy state" type="select" v={f.occupancy} set={s('occupancy')} options={['At Rest', 'In Operation', 'As Built']} />
        <F label="Type" type="select" v={f.type} set={s('type')} options={['Room', 'Equipment', 'Instrument', 'Utility', 'Warehouse']} />
        <F label="Tag no. (client ID)" v={f.tag} set={s('tag')} required />
        <F label="Asset name" v={f.name} set={s('name')} />
        <F label="ISO class" type="select" v={f.isoClass} set={s('isoClass')} options={['ISO 5', 'ISO 6', 'ISO 7', 'ISO 8']} />
        <F label="Service" type="select" v={f.service} set={s('service')} options={[...new Set((templates || []).map((t) => t.service))]} />
        <F label="Make" v={f.make} set={s('make')} /><F label="Model" v={f.model} set={s('model')} /><F label="Serial" v={f.serial} set={s('serial')} /><F label="Range" v={f.range} set={s('range')} />
        <F label="Least count" v={f.leastCount} set={s('leastCount')} /><F label="Accuracy" v={f.accuracy} set={s('accuracy')} />
        <F label="Room area (m²)" type="number" v={f.roomArea} set={s('roomArea')} /><F label="Room height (m)" type="number" v={f.roomHeight} set={s('roomHeight')} />
        <F label="HEPA count" type="number" v={f.hepaCount} set={s('hepaCount')} />
        <F label="Test frequency" type="select" v={f.frequencyMonths} set={(v) => s('frequencyMonths')(Number(v))} options={[[3, '3 months'], [6, '6 months'], [12, '12 months'], [24, '24 months']]} />
        <F label="Last done" type="date" v={f.lastDone} set={s('lastDone')} />
        <F label="Next due (auto from last + freq.)" type="date" v={f.nextDue} set={s('nextDue')} />
        <label className="f full"><span>Test templates for this asset</span><div className="chips">{(templates || []).map((t) => <span key={t.code} className={`chip ${(f.templates || []).includes(t.code) ? 'on' : ''}`} onClick={() => s('templates')((f.templates || []).includes(t.code) ? f.templates.filter((x) => x !== t.code) : [...(f.templates || []), t.code])}>{t.code}</span>)}</div></label>
      </div>
    </Modal>
  );
}

function History({ a, onClose, printQR }) {
  const { data } = useFetch(`/assets/${a._id}/history`);
  return (
    <Modal title={`Asset history — ${a.tag} ${a.name || ''}`} onClose={onClose} footer={<button className="btn" onClick={() => printQR([a])}>Print QR sticker</button>}>
      <div className="form" style={{ marginBottom: 12 }}><div><span className="small muted">Location</span><div>{a.site} · {a.area}</div></div><div><span className="small muted">Next due</span><div>{dt(a.nextDue)} <DueBadge date={a.nextDue} /></div></div><div><span className="small muted">Make / model / serial</span><div>{[a.make, a.model, a.serial].filter(Boolean).join(' · ') || '—'}</div></div><div><span className="small muted">Templates</span><div>{(a.templates || []).join(', ')}</div></div></div>
      <Table rows={data} cols={[{ h: 'Date', r: (c) => dt(c.testDate) }, { h: 'Test', k: 'test' }, { h: 'Result', r: (c) => <PassBadge pass={c.pass} /> }, { h: 'Cert', k: 'number' }, { h: 'By', k: 'testedBy' }, { h: '', r: (c) => <button className="btn sm" onClick={() => openFile(`/certificates/${c._id}/pdf`)}>PDF</button> }]} empty="No tests yet" />
    </Modal>
  );
}

function ImportAssets({ client, site, onClose, onDone }) {
  const { toast } = useApp();
  const [text, setText] = useState('');
  const rows = parseTable(text).map((r) => ({ ...r, frequencyMonths: Number(r.frequencyMonths || r.freq || 12) || 12 }));
  return (
    <Modal title="Import client's asset list" onClose={onClose} footer={<Btn cls="pri" disabled={!rows.length} onClick={async () => { const r = await post('/assets/import', { client, site, rows }); toast(`${r.imported} assets imported/updated`); onDone(); }}>Import {rows.length}</Btn>}>
      <p className="small muted">Paste from Excel with header row. Columns: <b>Tag, Name, Type, Area, Make, Model, Serial, Range, FrequencyMonths, LastDone (YYYY-MM-DD), Service</b>. Existing tags are updated.</p>
      <input type="file" accept=".csv,.txt" onChange={async (e) => setText(await e.target.files[0].text())} />
      <textarea className="in" rows={10} style={{ marginTop: 8 }} value={text} onChange={(e) => setText(e.target.value)} />
    </Modal>
  );
}
