import React, { useMemo } from 'react';
import { runCalc, minLocations } from '../calc';

// Data-entry form for one test template. value = reading.data; onChange(newData)
// Mirrors the field-app screens (velocity/ACPH, PAO, NVPC, calibration, checks, mapping, checklist…)
const n = (v) => (v === '' ? '' : Number(v));

export default function TestForm({ template, asset, value = {}, onChange, readOnly }) {
  const d = value;
  const set = (k, v) => onChange({ ...d, [k]: v });
  const setRow = (list, i, k, v) => { const a = [...(d[list] || [])]; a[i] = { ...a[i], [k]: v }; set(list, a); };
  const addRow = (list, row) => set(list, [...(d[list] || []), row]);
  const delRow = (list, i) => set(list, (d[list] || []).filter((_, j) => j !== i));
  const full = useMemo(() => ({ isoClass: asset?.isoClass, area: asset?.roomArea, roomVolume: asset?.roomArea && asset?.roomHeight ? asset.roomArea * asset.roomHeight : undefined, equipment: asset?.type === 'Equipment', ...d }), [d, asset]);
  const res = template ? runCalc(template.calc, full, template.limits) : {};
  const inp = (val, on, w = 70, type = 'number') => <input className="in sm" style={{ width: w }} type={type} disabled={readOnly} value={val ?? ''} onChange={(e) => on(type === 'number' ? n(e.target.value) : e.target.value)} />;
  const X = (list, i) => !readOnly && <button className="btn sm ghost" onClick={() => delRow(list, i)}>✕</button>;
  if (!template) return <div className="muted">Unknown template</div>;

  let body;
  switch (template.calc) {
    case 'velocity':
      body = <>
        <div className="row small" style={{ marginBottom: 6 }}>ISO class {inp(full.isoClass, (v) => set('isoClass', v), 80, 'text')} Room volume (m³) {inp(full.roomVolume, (v) => set('roomVolume', v))}</div>
        <table className="tbl"><thead><tr><th>Filter tag no.</th><th>Area (ft²)</th><th>Readings fpm (5 pts)</th><th className="num">Avg</th><th className="num">CFM</th><th /></tr></thead><tbody>
          {(d.filters || []).map((f, i) => <tr key={i}><td>{inp(f.id, (v) => setRow('filters', i, 'id', v), 100, 'text')}</td><td>{inp(f.areaFt2, (v) => setRow('filters', i, 'areaFt2', v), 60)}</td>
            <td>{[0, 1, 2, 3, 4].map((k) => <span key={k}>{inp(f.readings?.[k], (v) => { const r = [...(f.readings || [])]; r[k] = v; setRow('filters', i, 'readings', r); }, 56)} </span>)}</td>
            <td className="num">{res.filters?.[i]?.avg}</td><td className="num">{res.filters?.[i]?.cfm}</td><td>{X('filters', i)}</td></tr>)}
        </tbody></table>
        {!readOnly && <button className="btn sm" onClick={() => addRow('filters', { id: `F${(d.filters || []).length + 1}`, areaFt2: 4, readings: [] })}>+ Filter</button>}
        <div className="bold" style={{ marginTop: 8 }}>Total CFM {res.totalCfm} · ACPH {res.acph ?? '—'} · Limit {res.limit}</div>
      </>; break;
    case 'pao':
      body = <>
        <div className="row small" style={{ marginBottom: 6 }}>Upstream conc. (µg/L) {inp(d.upstream, (v) => set('upstream', v))}</div>
        <table className="tbl"><thead><tr><th>Filter</th><th>Max leak %</th><th>Re-test after repair %</th><th>Limit</th><th>Result</th><th /></tr></thead><tbody>
          {(d.filters || []).map((f, i) => <tr key={i}><td>{inp(f.id, (v) => setRow('filters', i, 'id', v), 100, 'text')}</td><td>{inp(f.leak, (v) => setRow('filters', i, 'leak', v), 80)}</td><td>{inp(f.retest, (v) => setRow('filters', i, 'retest', v), 80)}</td><td>{res.limit}</td><td>{res.filters?.[i] && <span className={res.filters[i].pass ? 'ok-t bold' : 'bad-t bold'}>{res.filters[i].pass ? (res.filters[i].repaired ? 'Pass after repair' : 'Pass') : 'Fail'}</span>}</td><td>{X('filters', i)}</td></tr>)}
        </tbody></table>
        {!readOnly && <button className="btn sm" onClick={() => addRow('filters', { id: `F${(d.filters || []).length + 1}` })}>+ Filter</button>}
      </>; break;
    case 'nvpc':
      body = <>
        <div className="row small" style={{ marginBottom: 6 }}>ISO class {inp(full.isoClass, (v) => set('isoClass', v), 80, 'text')} Area (m²) {inp(full.area, (v) => set('area', v))} → min. locations (ISO 14644-1:2015) = <b>{minLocations(full.area)}</b></div>
        <table className="tbl"><thead><tr><th>Loc</th><th>≥0.5 µm /m³</th><th>≥1.0 µm /m³ (optional)</th><th>≥5.0 µm /m³</th><th /></tr></thead><tbody>
          {(d.locations || []).map((l, i) => <tr key={i}><td>{inp(l.id, (v) => setRow('locations', i, 'id', v), 60, 'text')}</td><td>{inp(l.p05, (v) => setRow('locations', i, 'p05', v), 110)}</td><td>{inp(l.p10, (v) => setRow('locations', i, 'p10', v), 110)}</td><td>{inp(l.p50, (v) => setRow('locations', i, 'p50', v), 110)}</td><td>{X('locations', i)}</td></tr>)}
        </tbody></table>
        {!readOnly && <button className="btn sm" onClick={() => set('locations', [...(d.locations || []), ...Array.from({ length: Math.max(1, minLocations(full.area) - (d.locations || []).length) }, (_, k) => ({ id: `L${(d.locations || []).length + k + 1}` }))])}>+ Locations</button>}
        <div className="bold" style={{ marginTop: 8 }}>Max 0.5 µm {res.max05} (limit {res.limit05}) · Max 5.0 µm {res.max50} (limit {res.limit50 ?? 'n/a'}) {!res.enoughLocations && <span className="bad-t">· need {res.requiredLocations} locations</span>}</div>
      </>; break;
    case 'recovery':
      body = <>
        <div className="row">Recovery time (min) {inp(d.minutes, (v) => set('minutes', v))} <span className="muted">acceptance {res.limit}</span></div>
        <table className="tbl" style={{ marginTop: 8 }}><thead><tr><th>AHU status</th><th>Time</th><th>≥0.5 µm /m³</th><th>≥5.0 µm /m³</th><th /></tr></thead><tbody>
          {(d.rows || []).map((r, i) => <tr key={i}><td><select className="in sm" disabled={readOnly} value={r.status || 'ON'} onChange={(e) => setRow('rows', i, 'status', e.target.value)}><option>ON</option><option>OFF</option></select></td><td>{inp(r.time, (v) => setRow('rows', i, 'time', v), 90, 'text')}</td><td>{inp(r.p05, (v) => setRow('rows', i, 'p05', v), 110)}</td><td>{inp(r.p50, (v) => setRow('rows', i, 'p50', v), 110)}</td><td>{X('rows', i)}</td></tr>)}
        </tbody></table>
        {!readOnly && <button className="btn sm" onClick={() => addRow('rows', { status: (d.rows || []).length === 1 ? 'OFF' : 'ON', time: new Date().toTimeString().slice(0, 8) })}>+ Reading</button>}
      </>; break;
    case 'dp':
      body = <><table className="tbl"><thead><tr><th>From</th><th>To</th><th>DP (Pa)</th><th /></tr></thead><tbody>{(d.pairs || []).map((p, i) => <tr key={i}><td>{inp(p.from, (v) => setRow('pairs', i, 'from', v), 150, 'text')}</td><td>{inp(p.to, (v) => setRow('pairs', i, 'to', v), 150, 'text')}</td><td>{inp(p.pa, (v) => setRow('pairs', i, 'pa', v))}</td><td>{X('pairs', i)}</td></tr>)}</tbody></table>{!readOnly && <button className="btn sm" onClick={() => addRow('pairs', { from: asset?.name, to: 'Corridor' })}>+ Room pair</button>} <span className="muted">limit {res.limit}</span></>; break;
    case 'luxsound':
      body = <div className="grid g2"><div>Lux readings {[0, 1, 2, 3, 4].map((k) => <span key={k}>{inp(d.lux?.[k], (v) => { const a = [...(d.lux || [])]; a[k] = v; set('lux', a); }, 60)} </span>)}</div><div>Sound dB {[0, 1, 2].map((k) => <span key={k}>{inp(d.sound?.[k], (v) => { const a = [...(d.sound || [])]; a[k] = v; set('sound', a); }, 60)} </span>)}</div><div className="muted">{res.limit} · Avg lux {res.luxAvg} · Max dB {res.soundMax}</div></div>; break;
    case 'calibration': {
      const mode = d.mode || res.mode || template.limits?.mode || 'single';
      const unit = d.unit ?? template.limits?.unit ?? '';
      const txt = (k, ph, w = 130) => <input className="in sm" style={{ width: w }} placeholder={ph} disabled={readOnly} value={d[k] ?? ''} onChange={(e) => set(k, e.target.value)} />;
      const ok = (p) => p && (p.pass ? <span className="ok-t">✔</span> : <span className="bad-t">✖</span>);
      body = <>
        <div className="row small" style={{ marginBottom: 6, flexWrap: 'wrap', gap: 6 }}>
          Format <select className="in sm" style={{ width: 210 }} disabled={readOnly} value={mode} onChange={(e) => set('mode', e.target.value)}>
            <option value="single">UUC / Standard / ±Error (temp., IR gun…)</option><option value="updown">Ascending + Descending (gauges)</option><option value="switch">Set / Reset point (switch)</option></select>
          Unit {txt('unit', '°C / bar / Pascal', 80)}
          Type <select className="in sm" style={{ width: 90 }} disabled={readOnly} value={d.instType || ''} onChange={(e) => set('instType', e.target.value)}><option value="">—</option><option>Digital</option><option>Analog</option></select>
        </div>
        <div className="row small" style={{ marginBottom: 6, flexWrap: 'wrap', gap: 6 }}>
          Full scale {inp(d.fullScale, (v) => set('fullScale', v))} Accuracy % FS {inp(d.accuracyPct, (v) => set('accuracyPct', v))} or ± {inp(d.toleranceAbs, (v) => set('toleranceAbs', v))} → <b>±{res.tolerance} {unit}</b>
          · Equipment {txt('equipment', 'e.g. BOD Incubator')} Equipment ID {txt('equipmentId', 'e.g. MB-BOD-001', 110)}
        </div>
        {mode === 'switch' ? <table className="tbl"><thead><tr><th>Set point</th><th>Reset point</th><th className="num">±Error</th><th /></tr></thead><tbody>
          {(d.points || []).map((p, i) => <tr key={i}><td>{inp(p.set, (v) => setRow('points', i, 'set', v))}</td><td>{inp(p.reset, (v) => setRow('points', i, 'reset', v))}</td><td className="num">{res.points?.[i]?.error}</td><td>{X('points', i)}</td></tr>)}
        </tbody></table>
        : mode === 'updown' ? <table className="tbl"><thead><tr><th colSpan={3}>Ascending</th><th colSpan={3}>Descending</th><th /></tr><tr><th>UUC</th><th>Standard</th><th className="num">±Err</th><th>UUC</th><th>Standard</th><th className="num">±Err</th><th /></tr></thead><tbody>
          {(d.points || []).map((p, i) => <tr key={i}><td>{inp(p.up, (v) => setRow('points', i, 'up', v))}</td><td>{inp(p.std, (v) => setRow('points', i, 'std', v))}</td><td className="num">{res.points?.[i]?.errUp}</td><td>{inp(p.down, (v) => setRow('points', i, 'down', v))}</td><td>{inp(p.stdDown, (v) => setRow('points', i, 'stdDown', v))}</td><td className="num">{res.points?.[i]?.errDown}</td><td>{ok(res.points?.[i])} {X('points', i)}</td></tr>)}
        </tbody></table>
        : <table className="tbl"><thead><tr><th>UUC reading</th><th>Standard reading</th><th className="num">±Error</th><th /></tr></thead><tbody>
          {(d.points || []).map((p, i) => <tr key={i}><td>{inp(p.up, (v) => setRow('points', i, 'up', v))}</td><td>{inp(p.std, (v) => setRow('points', i, 'std', v))}</td><td className="num">{res.points?.[i]?.errUp ?? res.points?.[i]?.error}</td><td>{ok(res.points?.[i])} {X('points', i)}</td></tr>)}
        </tbody></table>}
        {!readOnly && <button className="btn sm" onClick={() => {
          if (mode === 'switch' || (d.points || []).length) return set('points', [...(d.points || []), {}]);
          const fs = Number(d.fullScale) || 0, ks = [0, 0.25, 0.5, 0.75, 1];
          set('points', ks.map((k, i) => (mode === 'updown' ? { up: Math.round(fs * k * 100) / 100, down: Math.round(fs * ks[4 - i] * 100) / 100 } : { up: Math.round(fs * k * 100) / 100 })));
        }}>{(d.points || []).length || mode === 'switch' ? '+ Point' : '+ 5 points (0–100 %)'}</button>}
        <div className="row" style={{ marginTop: 8 }}>Outcome <select className="in sm" style={{ width: 160 }} disabled={readOnly} value={d.outcome || ''} onChange={(e) => set('outcome', e.target.value)}><option value="">Auto</option><option>Pass</option><option>Adjusted</option><option>Fail</option></select> Ambient {inp(d.ambientT, (v) => set('ambientT', v), 60)} °C {inp(d.ambientRH, (v) => set('ambientRH', v), 60)} %RH</div>
      </>; break;
    }
    case 'checks': {
      const rows = d.checks?.length ? d.checks : (template.limits?.checks || []).map((c) => ({ ...c, value: '' }));
      body = <table className="tbl"><thead><tr><th>Parameter</th><th>Observed</th><th>Acceptance</th><th>Gas detector tube (batch / QC no. / expiry)</th><th>Result</th></tr></thead><tbody>{rows.map((c, i) => <tr key={i}><td>{c.param}</td><td>{inp(c.value, (v) => { const a = rows.map((x) => ({ ...x })); a[i].value = v; set('checks', a); }, 100)}</td><td>{c.op} {c.limit}</td><td>{inp(c.tube, (v) => { const a = rows.map((x) => ({ ...x })); a[i].tube = v; set('checks', a); }, 200, 'text')}</td><td>{res.checks?.[i] && (res.checks[i].pass ? <span className="ok-t">Complies</span> : <span className="bad-t">Fails</span>)}</td></tr>)}</tbody></table>;
      break;
    }
    case 'mapping': {
      const fmt = d.format || template.limits?.format || 'room';
      const rg = d.range || {};
      const setRg = (k, v) => set('range', { ...rg, [k]: v });
      const t = (val, on, w = 110) => inp(val, on, w, 'text');
      const cyc = d.cycles || [];
      const setCy = (i, patch) => { const a = cyc.map((x) => ({ ...x })); a[i] = { ...a[i], ...patch }; set('cycles', a); };
      const typeList = fmt === 'autoclave' ? ['Empty Chamber Heat Distribution Cycle', 'Half Load Heat Distribution Cycle', 'Full Load Heat Penetration Cycle'] : fmt === 'equipment' ? ['Empty Cycle', 'Loaded Cycle'] : ['Mapping'];
      const upload = (i, key) => <label className="btn sm">{key === 'rh' ? 'RH' : 'Temperature'} raw data (Excel / CSV)<input type="file" accept=".csv,.txt,.xlsx,.xls,.xlsm" hidden onChange={async (e) => {
        const p = await fileToCycle(e.target.files[0]); e.target.value = '';
        if (!p.rows.length) return alert('No readings found. The sheet needs a Time column and one column per position.');
        if (key === 'rh') setCy(i, { rhRows: p.rows, rhChannels: p.channels });
        else {
          setCy(i, { rows: p.rows, channels: p.channels, date: cyc[i].date || p.date, start: cyc[i].start || p.rows[0]?.[0], end: cyc[i].end || p.rows[p.rows.length - 1]?.[0] });
          if (!(d.loggers || []).length) onChange({ ...d, cycles: cyc.map((x, j) => (j === i ? { ...x, rows: p.rows, channels: p.channels, date: x.date || p.date, start: x.start || p.rows[0]?.[0], end: x.end || p.rows[p.rows.length - 1]?.[0] } : x)), loggers: p.channels.map((ch) => ({ pos: ch, ch, id: '' })) });
        }
      }} /></label>;
      const layoutPick = (label, get, put) => <span className="row" style={{ gap: 6, alignItems: 'center' }}>
        {get() ? <><img src={get()} alt="" style={{ height: 46, border: '1px solid #ccc' }} />{!readOnly && <button className="btn sm ghost" onClick={() => put(undefined)}>✕</button>}</> : null}
        {!readOnly && <label className="btn sm">{get() ? 'Replace' : label}<input type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) put(await imageToDataUrl(f)); }} /></label>}
      </span>;
      body = <>
        <div className="row small" style={{ marginBottom: 6, flexWrap: 'wrap', gap: 6 }}>
          Report format <select className="in sm" style={{ width: 230 }} disabled={readOnly} value={fmt} onChange={(e) => set('format', e.target.value)}><option value="room">Room / area T & RH mapping (Val-Room Mapping)</option><option value="equipment">Equipment mapping (Val-Equipment)</option><option value="autoclave">Autoclave HD / HP with F0 (Val-Autoclave)</option></select>
          Set point °C {inp(d.setPoint, (v) => set('setPoint', v), 60)} ± {inp(d.tolerance, (v) => set('tolerance', v), 50)}
          Acceptance °C {inp(rg.tMin ?? template.limits?.tMin, (v) => setRg('tMin', v), 60)} to {inp(rg.tMax ?? template.limits?.tMax, (v) => setRg('tMax', v), 60)}
          {fmt === 'room' && <>RH % NLT {inp(rg.rhMin, (v) => setRg('rhMin', v), 50)} NMT {inp(rg.rhMax, (v) => setRg('rhMax', v), 50)}</>}
        </div>
        <div className="row small" style={{ marginBottom: 8, flexWrap: 'wrap', gap: 6 }}>
          Reading interval (min) {inp(d.interval, (v) => set('interval', v), 60)} <span className="muted">(Δt: 5 s = 0.08, 30 s = 0.5, 1 min = 1)</span> Duration (h) {inp(d.hours, (v) => set('hours', v), 60)}
          {fmt === 'autoclave' && <>Sterilization period (min) {inp(d.sterMinutes, (v) => set('sterMinutes', v), 60)}</>}
          {fmt === 'room' && <>Routine monitoring location {t(d.monitorAt, (v) => set('monitorAt', v), 60)}</>}
        </div>
        <div className="row small" style={{ gap: 10, flexWrap: 'wrap', marginBottom: 8 }}>
          <b>Layout (sensor positions)</b> {layoutPick('Attach layout image', () => d.layout, (v) => set('layout', v))}
          {fmt === 'room' && <><b>Min / max locations layout</b> {layoutPick('Attach', () => d.layoutMinMax, (v) => set('layoutMinMax', v))}</>}
          <span className="muted">JPG / PNG — printed on the diagram page. Without it, the report draws a schematic.</span>
        </div>
        <div className="bold small">Data loggers / sensors</div>
        <table className="tbl"><thead><tr><th>Position</th><th>Logger / sensor ID</th><th>Serial no.</th><th>Certificate no.</th><th>Raw-data column</th>{fmt !== 'room' && <th>Level</th>}<th>Result</th><th /></tr></thead><tbody>
          {(d.loggers || []).map((l, i) => { const st = res.cycles?.find((c) => !c.event)?.stats?.find((x) => x.ch === (l.ch || l.pos)); return <tr key={i}><td>{t(l.pos, (v) => setRow('loggers', i, 'pos', v), 50)}</td><td>{t(l.id, (v) => setRow('loggers', i, 'id', v), 100)}</td><td>{t(l.serial, (v) => setRow('loggers', i, 'serial', v), 90)}</td><td>{t(l.certNo, (v) => setRow('loggers', i, 'certNo', v), 120)}</td><td>{t(l.ch, (v) => setRow('loggers', i, 'ch', v), 60)}</td>
            {fmt !== 'room' && <td><select className="in sm" disabled={readOnly} value={l.level || ''} onChange={(e) => setRow('loggers', i, 'level', e.target.value)}><option value="">auto</option><option>Top</option><option>Middle</option><option>Bottom</option></select></td>}
            <td className="small">{st ? `${st.min}–${st.max} (avg ${st.avg})` : l.min != null ? `${l.min}–${l.max}` : ''} {res.loggers?.[i]?.excursion && <span className="bad-t">excursion</span>}</td><td>{X('loggers', i)}</td></tr>; })}
        </tbody></table>
        {!readOnly && <button className="btn sm" onClick={() => addRow('loggers', { pos: `${fmt === 'room' ? 'L' : 'P'}${(d.loggers || []).length + 1}` })}>+ Logger</button>}
        <div className="bold small" style={{ marginTop: 10 }}>Loggers were calibrated by using (master instruments)</div>
        <table className="tbl"><thead><tr><th>Instrument</th><th>Make / Model</th><th>ID / Serial no.</th><th>Certificate no.</th><th>Next due</th><th /></tr></thead><tbody>
          {(d.masters || []).map((m, i) => <tr key={i}><td>{t(m.name, (v) => setRow('masters', i, 'name', v), 200)}</td><td>{t(m.makeModel, (v) => setRow('masters', i, 'makeModel', v))}</td><td>{t(m.serial, (v) => setRow('masters', i, 'serial', v))}</td><td>{t(m.certNo, (v) => setRow('masters', i, 'certNo', v))}</td><td>{inp(m.due, (v) => setRow('masters', i, 'due', v), 130, 'date')}</td><td>{X('masters', i)}</td></tr>)}
        </tbody></table>
        {!readOnly && <button className="btn sm" onClick={() => addRow('masters', {})}>+ Master</button>}
        <div className="bold small" style={{ marginTop: 10 }}>Cycles (raw data from the logger software, CSV: Time column + one column per position)</div>
        {cyc.map((cy, i) => { const cr = res.cycles?.[i] || {}; const ev = (cy.events || []).length || /door|power/i.test(cy.type || ''); return <div key={i} className="card" style={{ padding: 8, marginBottom: 6 }}>
          <div className="row small" style={{ flexWrap: 'wrap', gap: 6 }}>
            <b>{i + 1}.</b> <input className="in sm" style={{ width: 250 }} list={`cyt-${fmt}`} disabled={readOnly} value={cy.type || ''} onChange={(e) => setCy(i, { type: e.target.value })} />
            Date {inp(cy.date?.slice?.(0, 10), (v) => setCy(i, { date: v }), 130, 'date')}
            {!ev && <>End date {inp(cy.endDate?.slice?.(0, 10), (v) => setCy(i, { endDate: v }), 130, 'date')} Start {t(cy.start, (v) => setCy(i, { start: v }), 70)} End {t(cy.end, (v) => setCy(i, { end: v }), 70)}</>}
            {fmt === 'autoclave' && <>Sterilization start {t(cy.sterStart, (v) => setCy(i, { sterStart: v }), 70)} end {t(cy.sterEnd, (v) => setCy(i, { sterEnd: v }), 70)}</>}
            {fmt === 'autoclave' && <>Layout for this cycle {layoutPick('Attach', () => cy.layout, (v) => setCy(i, { layout: v }))}</>}
            {!readOnly && <button className="btn sm ghost" onClick={() => set('cycles', cyc.filter((_, j) => j !== i))}>✕</button>}
          </div>
          {ev ? <div className="small" style={{ marginTop: 4 }}>
            <table className="tbl"><thead><tr><th>Description</th><th>Date</th><th>Time</th></tr></thead><tbody>{(cy.events || []).map((e, k) => <tr key={k}><td>{e.desc}</td><td>{inp(e.date, (v) => { const a = cy.events.map((x) => ({ ...x })); a[k].date = v; setCy(i, { events: a }); }, 130, 'date')}</td><td>{t(e.time, (v) => { const a = cy.events.map((x) => ({ ...x })); a[k].time = v; setCy(i, { events: a }); }, 80)}</td></tr>)}</tbody></table>
            {/power/i.test(cy.type) ? 'Power off for' : 'Door open for'} {inp(cy.minutes, (v) => setCy(i, { minutes: v }), 50)} min · {/power/i.test(cy.type) ? 'maintained acceptance criteria for' : 'regained acceptance criteria within'} {inp(cy.recoverMin, (v) => setCy(i, { recoverMin: v }), 50)} min
          </div> : <div className="row small" style={{ marginTop: 4, gap: 6, flexWrap: 'wrap' }}>
            {!readOnly && upload(i, 't')} {!readOnly && fmt === 'room' && upload(i, 'rh')}
            <span className="muted">{(cy.rows || []).length} temp. readings × {(cy.channels || []).length} positions{(cy.rhRows || []).length ? ` · ${(cy.rhRows || []).length} RH readings` : ''}</span>
            {cr.stats && <span>· Min {cr.overallMin} / Max {cr.overallMax} °C{cr.minF0 != null ? ` · min F0 ${cr.minF0} (NLT ${cr.f0Min ?? '—'})` : ''} · <b className={cr.pass ? 'ok-t' : 'bad-t'}>{cr.pass ? 'within limits' : `excursion ${(cr.excursionAt || []).join(', ')}`}</b></span>}
          </div>}
        </div>; })}
        <datalist id={`cyt-${fmt}`}>{typeList.map((x) => <option key={x} value={x} />)}</datalist>
        {!readOnly && <div className="row" style={{ gap: 6 }}>
          <button className="btn sm" onClick={() => set('cycles', [...cyc, { type: typeList[Math.min(cyc.filter((c) => !(c.events || []).length).length, typeList.length - 1)] }])}>+ Data cycle</button>
          {fmt === 'equipment' && <><button className="btn sm" onClick={() => set('cycles', [...cyc, { type: 'Door Opening Cycle', events: [{ desc: 'Door Open' }, { desc: 'Door Close' }] }])}>+ Door opening cycle</button>
            <button className="btn sm" onClick={() => set('cycles', [...cyc, { type: 'Power Failure Cycle', events: [{ desc: 'Power Off' }, { desc: 'Power On' }] }])}>+ Power failure cycle</button></>}
        </div>}
        {!cyc.length && <div className="small muted" style={{ marginTop: 8 }}>No raw data yet — the report will use the min / max entered per logger (quick summary). Logger CSV with one column per logger also works:
          {!readOnly && <label className="btn sm" style={{ marginLeft: 6 }}>Upload min/max CSV<input type="file" accept=".csv" hidden onChange={async (e) => { const txt = await e.target.files[0].text(); set('loggers', csvToLoggers(txt)); }} /></label>}</div>}
      </>; break;
    }
    case 'checklist': {
      const items = d.items?.length ? d.items : ['IQ: documents & drawings verified', 'IQ: hardware/software installed as per spec', 'OQ: alarms & interlocks tested', 'OQ: user access & audit trail tested', 'OQ: data backup & restore', 'PQ: performance as per URS'].map((text) => ({ text, ok: false }));
      body = <div>{items.map((it, i) => <div key={i} className="row"><input type="checkbox" disabled={readOnly} checked={!!it.ok} onChange={(e) => { const a = items.map((x) => ({ ...x })); a[i].ok = e.target.checked; set('items', a); }} /><input className="in sm" style={{ flex: 1 }} disabled={readOnly} value={it.text} onChange={(e) => { const a = items.map((x) => ({ ...x })); a[i].text = e.target.value; set('items', a); }} /></div>)}{!readOnly && <button className="btn sm" onClick={() => set('items', [...items, { text: '', ok: false }])}>+ Item</button>}</div>;
      break;
    }
    default: body = <div className="muted">No form for this template</div>;
  }
  return <div>{body}<div className={`alert ${res.pass ? 'ok' : 'danger'}`} style={{ marginTop: 10 }}><b>{res.pass ? 'PASS' : 'FAIL / incomplete'}</b> {template.standard ? `· ${template.standard}` : ''}</div></div>;
}

export function csvToLoggers(txt) {
  const lines = txt.trim().split(/\r?\n/);
  const heads = lines[0].split(',').map((x) => x.trim());
  const cols = heads.map(() => []);
  lines.slice(1).forEach((l) => l.split(',').forEach((v, i) => { const x = Number(v); if (!isNaN(x) && v.trim() !== '') cols[i].push(x); }));
  return heads.map((h, i) => ({ id: h, min: Math.min(...cols[i]), max: Math.max(...cols[i]), avg: Math.round((cols[i].reduce((a, b) => a + b, 0) / (cols[i].length || 1)) * 10) / 10 })).filter((l) => isFinite(l.min) && !/time|date/i.test(l.id));
}

// Raw logger export (CSV or Excel) → { channels, rows:[[time, v1…]], date }.
// Handles "Date,Time,P1,P2…", a combined "Date Time" column, a units row (°C / %RH) under the names, and Excel time serials.
const two = (n) => String(n).padStart(2, '0');
const fracToTime = (v) => { const sec = Math.round((v % 1) * 86400) % 86400; return `${two(Math.floor(sec / 3600))}:${two(Math.floor(sec / 60) % 60)}:${two(sec % 60)}`; };
export function parseGrid(grid) {
  const g = grid.map((r) => (r || []).map((c) => (typeof c === 'string' ? c.trim() : c)));
  let hr = g.slice(0, 8).findIndex((r) => r.some((c) => typeof c === 'string' && /time/i.test(c)));
  if (hr < 0) hr = 0;
  const H = g[hr] || [];
  let ti = H.findIndex((c) => typeof c === 'string' && /time/i.test(c)); const di = H.findIndex((c) => typeof c === 'string' && /date/i.test(c) && !/time/i.test(c));
  if (ti < 0) ti = 0;
  const width = Math.max(...g.slice(0, hr + 1).map((r) => r.length));
  const isUnit = (c) => /^(°|º|deg|%|rh\b|c$)/i.test(String(c)) || /^°?[CF]$/i.test(String(c));
  const names = [];
  for (let j = 0; j < width; j++) {
    if (j === ti || j === di) continue;
    let nm = null;
    for (let i = 0; i <= hr; i++) { const c = g[i]?.[j]; if (c !== undefined && c !== null && c !== '' && !isUnit(c) && !/^(date|time)$/i.test(String(c))) { nm = String(c); break; } }
    if (nm) names.push([j, nm]);
  }
  const timeOf = (c) => {
    if (c instanceof Date) return `${two(c.getHours())}:${two(c.getMinutes())}:${two(c.getSeconds())}`;
    if (typeof c === 'number') return fracToTime(c);
    const m = String(c ?? '').match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/); return m ? `${two(m[1])}:${m[2]}:${two(m[3] || 0)}` : null;
  };
  let date;
  const dateOf = (c) => {
    if (typeof c === 'number' && c > 20000) { const d = new Date(Math.round((Math.floor(c) - 25569) * 86400e3)); return d.toISOString().slice(0, 10); }
    const dm = String(c ?? '').match(/(\d{1,4})[/.-](\d{1,2})[/.-](\d{1,4})/);
    if (!dm) return undefined;
    return dm[1].length === 4 ? `${dm[1]}-${two(dm[2])}-${two(dm[3])}` : `${dm[3].length === 2 ? '20' + dm[3] : dm[3]}-${two(dm[2])}-${two(dm[1])}`;
  };
  const rows = [];
  for (const r of g.slice(hr + 1)) {
    const t = timeOf(r[ti]); if (!t) continue;
    const vals = names.map(([j]) => { const v = typeof r[j] === 'number' ? r[j] : Number(String(r[j] ?? '').replace(',', '.')); return r[j] === undefined || r[j] === null || r[j] === '' || isNaN(v) ? '' : Math.round(v * 100) / 100; });
    if (vals.every((v) => v === '')) continue;
    if (!date) date = dateOf(di >= 0 ? r[di] : r[ti]);
    rows.push([t, ...vals]);
  }
  return { channels: names.map(([, n]) => n), rows, date };
}
export function csvToCycle(txt) {
  const lines = txt.trim().split(/\r?\n/);
  const sep = lines[0].includes(';') && !lines[0].includes(',') ? ';' : lines[0].includes('\t') ? '\t' : ',';
  return parseGrid(lines.map((l) => l.split(sep).map((x) => x.trim().replace(/^"|"$/g, ''))));
}
// .xlsx / .xls / .csv file → parsed cycle. For Excel, uses the sheet named like "Graph Data" if present, else the first sheet with a Time column.
export async function fileToCycle(file) {
  if (!/\.xlsx?$|\.xlsm$/i.test(file.name)) return csvToCycle(await file.text());
  const XLSX = await import('xlsx');
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const grids = wb.SheetNames.map((n) => [n, XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, blankrows: false })]);
  const hasTime = ([, g]) => g.slice(0, 8).some((r) => (r || []).some((c) => typeof c === 'string' && /time/i.test(c)));
  const pick = grids.find((x) => /graph/i.test(x[0]) && hasTime(x)) || grids.find((x) => /raw|data/i.test(x[0]) && hasTime(x)) || grids.find(hasTime) || grids[0];
  return { ...parseGrid(pick[1]), sheet: pick[0] };
}
// image file → compressed JPEG data URL (for layout / sensor-position diagrams)
export function imageToDataUrl(file, max = 1600) {
  return new Promise((res, rej) => {
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', 0.85)); };
    img.onerror = rej; img.src = url;
  });
}
