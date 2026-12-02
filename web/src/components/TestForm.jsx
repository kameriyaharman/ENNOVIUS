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
    case 'mapping':
      body = <>
        <div className="row small" style={{ marginBottom: 6 }}>Range °C {inp(d.range?.tMin ?? template.limits?.tMin, (v) => set('range', { ...(d.range || {}), tMin: v }))} to {inp(d.range?.tMax ?? template.limits?.tMax, (v) => set('range', { ...(d.range || {}), tMax: v }))} Duration (h) {inp(d.hours, (v) => set('hours', v))} Interval (min) {inp(d.interval, (v) => set('interval', v))}</div>
        <table className="tbl"><thead><tr><th>Logger</th><th>Position</th><th>Min</th><th>Max</th><th>Avg</th><th /></tr></thead><tbody>{(d.loggers || []).map((l, i) => <tr key={i}><td>{inp(l.id, (v) => setRow('loggers', i, 'id', v), 80, 'text')}</td><td>{inp(l.pos, (v) => setRow('loggers', i, 'pos', v), 80, 'text')}</td><td>{inp(l.min, (v) => setRow('loggers', i, 'min', v))}</td><td>{inp(l.max, (v) => setRow('loggers', i, 'max', v))}</td><td>{inp(l.avg, (v) => setRow('loggers', i, 'avg', v))}</td><td>{res.loggers?.[i]?.excursion && <span className="bad-t">excursion</span>} {X('loggers', i)}</td></tr>)}</tbody></table>
        {!readOnly && <><button className="btn sm" onClick={() => addRow('loggers', { id: `DL-0${(d.loggers || []).length + 5}`, pos: `${(d.loggers || []).length + 1}` })}>+ Logger</button> <label className="btn sm">Upload logger CSV<input type="file" accept=".csv" hidden onChange={async (e) => { const txt = await e.target.files[0].text(); set('loggers', csvToLoggers(txt)); }} /></label></>}
        <div className="small muted">CSV: one column per logger (header = logger ID), one row per reading → min/max/avg computed.</div>
      </>; break;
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
