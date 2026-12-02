import React, { useMemo, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { patchCachedJob, send } from '../api';
import { runCalc, minLocations } from '../calc';
import { Btn, C, Field, NumCell, s } from '../ui';
import { Chip } from './JobDetail';

export default function TestEntry({ ctx, job, asset, template }) {
  const { data, nav, refresh } = ctx;
  const tpl = data?.templates?.find((t) => t.code === template);
  const prev = (job?.readings || []).find((r) => String(r.asset) === asset._id && r.template === template);
  const [d, setD] = useState(prev?.data || initial(tpl, asset));
  const [instr, setInstr] = useState(prev?.instruments || []);
  const [remark, setRemark] = useState(prev?.remark || '');
  const [photos, setPhotos] = useState(prev?.photos || []);
  const [busy, setBusy] = useState(false);
  const full = useMemo(() => ({ isoClass: asset.isoClass, area: asset.roomArea, roomVolume: asset.roomArea && asset.roomHeight ? asset.roomArea * asset.roomHeight : undefined, equipment: asset.type === 'Equipment', ...d }), [d, asset]);
  const res = tpl ? runCalc(tpl.calc, full, tpl.limits) : {};
  const instruments = data?.instruments || [];
  if (!tpl) return <View style={s.pad}><Text>Unknown test template {template}</Text><Btn title="Back" onPress={nav.back} /></View>;

  const set = (k, v) => setD({ ...d, [k]: v });
  const setRow = (list, i, k, v) => { const a = [...(d[list] || [])]; a[i] = { ...a[i], [k]: v }; set(list, a); };
  const photo = async () => {
    const p = await ImagePicker.requestCameraPermissionsAsync();
    if (!p.granted) return Alert.alert('Camera permission needed');
    const r = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.35, base64: true, allowsEditing: false });
    if (!r.canceled && r.assets?.[0]?.base64) setPhotos([...photos, `data:image/jpeg;base64,${r.assets[0].base64}`]);
  };
  const save = async () => {
    setBusy(true);
    try {
      const reading = { asset: asset._id, template, data: d, instruments: instr, remark, photos, at: new Date().toISOString() };
      const r = await send(`/jobs/${job._id}/readings`, reading, `${asset.tag} · ${tpl.name}`);
      await patchCachedJob(job._id, { ...reading, pass: !!res.pass, result: { ...res, calc: tpl.calc }, test: tpl.name });
      await refresh();
      if (r.queued) Alert.alert('Saved on phone', 'No network — this test will sync automatically.');
      nav.back();
    } catch (e) { Alert.alert('Not saved', e.message); }
    setBusy(false);
  };

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
      <Pressable onPress={nav.back}><Text style={{ color: C.teal, fontWeight: '700', marginBottom: 6 }}>‹ {job.number}</Text></Pressable>
      <Text style={s.h1}>{tpl.name}</Text>
      <Text style={s.small}>{asset.tag} {asset.name}{asset.isoClass ? ` · ${asset.isoClass}` : ''} · {tpl.standard}</Text>

      <Text style={s.label}>Instrument used (only valid masters)</Text>
      <View style={[s.row, { flexWrap: 'wrap', gap: 6 }]}>
        {instruments.map((i) => <Chip key={i._id} t={`${i.code} ${i.usable ? (i.status === 'Due Soon' ? '⚠' : '✔') : '⛔ locked'}`} on={instr.includes(i.code)} onPress={() => (i.usable ? setInstr(instr.includes(i.code) ? instr.filter((x) => x !== i.code) : [...instr, i.code]) : Alert.alert('Locked', `${i.code} ${i.name} is ${i.status} and cannot be used.`))} />)}
        {instruments.length === 0 && <Text style={s.small}>No kit instruments on this job</Text>}
      </View>

      <View style={[s.card, { marginTop: 12 }]}>{form(tpl, d, set, setRow, full, res)}</View>

      <View style={[s.card, { backgroundColor: res.pass ? C.okL : C.badL, borderColor: res.pass ? C.okL : C.badL }]}>
        <Text style={{ fontWeight: '800', color: res.pass ? C.ok : C.bad, fontSize: 16 }}>{res.pass ? 'PASS' : 'FAIL / incomplete'}</Text>
        <Text style={s.txt}>{summary(tpl.calc, res)}</Text>
      </View>

      <Field label="Remark / observation" value={remark} onChange={setRemark} multiline />
      <Text style={s.label}>Photos ({photos.length})</Text>
      <View style={[s.row, { flexWrap: 'wrap', gap: 8 }]}>
        {photos.map((p, i) => <Pressable key={i} onLongPress={() => setPhotos(photos.filter((_, j) => j !== i))}><Image source={{ uri: p }} style={{ width: 70, height: 70, borderRadius: 8 }} /></Pressable>)}
        <Pressable onPress={photo} style={{ width: 70, height: 70, borderRadius: 8, borderWidth: 1, borderColor: C.line, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 26, color: C.muted }}>+</Text></Pressable>
      </View>
      <Btn title="Save & next test →" onPress={save} busy={busy} style={{ marginTop: 16, marginBottom: 30 }} />
    </ScrollView>
  );
}

function initial(tpl, asset) {
  switch (tpl?.calc) {
    case 'velocity': return { filters: Array.from({ length: Math.max(1, asset.hepaCount || 1) }, (_, i) => ({ id: `F${i + 1}`, areaFt2: 4, readings: [] })) };
    case 'pao': return { filters: Array.from({ length: Math.max(1, asset.hepaCount || 1) }, (_, i) => ({ id: `F${i + 1}` })) };
    case 'nvpc': return { locations: Array.from({ length: minLocations(asset.roomArea) }, (_, i) => ({ id: `L${i + 1}` })) };
    case 'calibration': return { points: [] };
    case 'checks': return { checks: (tpl.limits?.checks || []).map((c) => ({ ...c, value: '' })) };
    case 'dp': return { pairs: [{ from: asset.name, to: 'Corridor' }] };
    case 'mapping': return { loggers: [], range: { tMin: tpl.limits?.tMin, tMax: tpl.limits?.tMax }, hours: 72, interval: 5 };
    case 'checklist': return { items: ['IQ: documents & drawings verified', 'IQ: hardware/software as per spec', 'OQ: alarms & interlocks tested', 'OQ: user access & audit trail', 'OQ: backup & restore', 'PQ: performance as per URS'].map((text) => ({ text, ok: false })) };
    default: return {};
  }
}

const Row = ({ children }) => <View style={[s.row, { gap: 6, marginBottom: 6, flexWrap: 'wrap' }]}>{children}</View>;
const L = ({ t, w = 54 }) => <Text style={[s.small, { width: w, fontWeight: '700' }]}>{t}</Text>;

function form(tpl, d, set, setRow, full, res) {
  const add = (list, row) => set(list, [...(d[list] || []), row]);
  switch (tpl.calc) {
    case 'velocity': return <>
      <Text style={s.small}>Room volume (from survey): {full.roomVolume ?? '—'} m³ · ISO class {full.isoClass || '—'}</Text>
      {full.roomVolume == null && <Field label="Room volume m³" value={d.roomVolume} onChange={(v) => set('roomVolume', v)} keyboardType="decimal-pad" />}
      {(d.filters || []).map((f, i) => <View key={i} style={{ marginTop: 10 }}>
        <Row><L t={f.id} /><Text style={s.small}>Area ft²</Text><NumCell value={f.areaFt2} onChange={(v) => setRow('filters', i, 'areaFt2', v)} /><Text style={s.small}>Avg {res.filters?.[i]?.avg ?? '—'}</Text></Row>
        <Row>{[0, 1, 2, 3, 4].map((k) => <NumCell key={k} value={f.readings?.[k]} onChange={(v) => { const r = [...(f.readings || [])]; r[k] = v; setRow('filters', i, 'readings', r); }} />)}</Row>
      </View>)}
      <Btn small kind="light" title="+ HEPA filter" onPress={() => add('filters', { id: `F${(d.filters || []).length + 1}`, areaFt2: 4, readings: [] })} />
    </>;
    case 'pao': return <>
      <Row><Text style={s.small}>Upstream conc. (µg/L)</Text><NumCell width={80} value={d.upstream} onChange={(v) => set('upstream', v)} /></Row>
      <Row><L t="Filter" /><L t="Leak %" w={70} /><L t="Re-test %" w={70} /></Row>
      {(d.filters || []).map((f, i) => <Row key={i}><L t={f.id} /><NumCell width={70} value={f.leak} onChange={(v) => setRow('filters', i, 'leak', v)} /><NumCell width={70} value={f.retest} onChange={(v) => setRow('filters', i, 'retest', v)} /><Text style={{ color: res.filters?.[i]?.pass ? C.ok : C.bad, fontWeight: '700' }}>{res.filters?.[i] ? (res.filters[i].pass ? (res.filters[i].repaired ? 'Pass after repair' : 'Pass') : 'Fail') : ''}</Text></Row>)}
      <Text style={s.small}>Failed filter? Get it repaired, then enter the re-test value. Limit {res.limit}</Text>
      <Btn small kind="light" title="+ Filter" onPress={() => add('filters', { id: `F${(d.filters || []).length + 1}` })} />
    </>;
    case 'nvpc': return <>
      <Text style={s.small}>Area {full.area ?? '—'} m² → min. locations (ISO 14644-1:2015) = {minLocations(full.area)} (auto)</Text>
      {full.area == null && <Field label="Room area m²" value={d.area} onChange={(v) => set('area', v)} keyboardType="decimal-pad" />}
      <Row><L t="Loc" /><L t="0.5 µm/m³" w={100} /><L t="5.0 µm/m³" w={100} /></Row>
      {(d.locations || []).map((l, i) => <Row key={i}><L t={l.id} /><NumCell width={100} value={l.p05} onChange={(v) => setRow('locations', i, 'p05', v)} /><NumCell width={100} value={l.p50} onChange={(v) => setRow('locations', i, 'p50', v)} /></Row>)}
      <Btn small kind="light" title="+ Location" onPress={() => add('locations', { id: `L${(d.locations || []).length + 1}` })} />
    </>;
    case 'calibration': {
      const mode = d.mode || tpl.limits?.mode || 'single';
      const txt = (k, ph, w = 110) => <TextInput style={[s.cell, { width: w }]} placeholder={ph} value={d[k] ?? ''} onChangeText={(v) => set(k, v)} />;
      const errTxt = (p) => <Text style={{ color: p?.pass ? C.ok : C.bad, fontWeight: '700' }}>{p ? `${p.error ?? ''} ${p.pass ? '✔' : '✖'}` : ''}</Text>;
      return <>
        <View style={[s.row, { gap: 6, flexWrap: 'wrap' }]}>{[['single', 'UUC / Std'], ['updown', 'Asc + Desc (gauge)'], ['switch', 'Set / Reset (switch)']].map(([m, t]) => <Chip key={m} t={t} on={mode === m} onPress={() => set('mode', m)} />)}</View>
        <Row><Text style={s.small}>Unit</Text>{txt('unit', tpl.limits?.unit || '°C / bar', 70)}<Text style={s.small}>Type</Text>{['Digital', 'Analog'].map((t) => <Chip key={t} t={t} on={d.instType === t} onPress={() => set('instType', t)} />)}</Row>
        <Row><Text style={s.small}>Full scale</Text><NumCell value={d.fullScale} onChange={(v) => set('fullScale', v)} /><Text style={s.small}>Acc. % FS</Text><NumCell value={d.accuracyPct} onChange={(v) => set('accuracyPct', v)} /></Row>
        <Row><Text style={s.small}>or ± tolerance</Text><NumCell value={d.toleranceAbs} onChange={(v) => set('toleranceAbs', v)} /><Text style={s.small}>→ ±{res.tolerance}</Text></Row>
        <Row><Text style={s.small}>Equipment</Text>{txt('equipment', 'BOD Incubator')}{txt('equipmentId', 'Equip. ID', 90)}</Row>
        {mode === 'switch' ? <>
          <Row><L t="Set" w={58} /><L t="Reset" w={58} /><L t="±Error" w={60} /></Row>
          {(d.points || []).map((p, i) => <Row key={i}><NumCell value={p.set} onChange={(v) => setRow('points', i, 'set', v)} /><NumCell value={p.reset} onChange={(v) => setRow('points', i, 'reset', v)} /><Text style={s.small}>{res.points?.[i]?.error ?? ''}</Text></Row>)}
        </> : mode === 'updown' ? <>
          <Row><L t="UUC ↑" w={56} /><L t="Std ↑" w={56} /><L t="UUC ↓" w={56} /><L t="Std ↓" w={56} /><L t="Err" w={50} /></Row>
          {(d.points || []).map((p, i) => <Row key={i}><NumCell value={p.up} onChange={(v) => setRow('points', i, 'up', v)} /><NumCell value={p.std} onChange={(v) => setRow('points', i, 'std', v)} /><NumCell value={p.down} onChange={(v) => setRow('points', i, 'down', v)} /><NumCell value={p.stdDown} onChange={(v) => setRow('points', i, 'stdDown', v)} />{errTxt(res.points?.[i])}</Row>)}
        </> : <>
          <Row><L t="UUC" w={58} /><L t="Standard" w={64} /><L t="±Error" w={60} /></Row>
          {(d.points || []).map((p, i) => <Row key={i}><NumCell value={p.up} onChange={(v) => setRow('points', i, 'up', v)} /><NumCell value={p.std} onChange={(v) => setRow('points', i, 'std', v)} />{errTxt(res.points?.[i])}</Row>)}
        </>}
        <Btn small kind="light" title={(d.points || []).length || mode === 'switch' ? '+ Point' : '+ 5 points (0–100 %)'} onPress={() => { if (mode === 'switch' || (d.points || []).length) return set('points', [...(d.points || []), {}]); const fs = Number(d.fullScale) || 0, ks = [0, 0.25, 0.5, 0.75, 1]; set('points', ks.map((k, i) => (mode === 'updown' ? { up: Math.round(fs * k * 100) / 100, down: Math.round(fs * ks[4 - i] * 100) / 100 } : { up: Math.round(fs * k * 100) / 100 }))); }} />
        <Text style={s.label}>Result</Text>
        <View style={[s.row, { gap: 6 }]}>{['Pass', 'Adjusted', 'Fail'].map((o) => <Chip key={o} t={o === 'Adjusted' ? 'Adjusted → re-cal' : o === 'Fail' ? 'Fail – replace' : o} on={d.outcome === o} onPress={() => set('outcome', d.outcome === o ? '' : o)} />)}</View>
        <Row><Text style={s.small}>Ambient °C</Text><NumCell value={d.ambientT} onChange={(v) => set('ambientT', v)} /><Text style={s.small}>%RH</Text><NumCell value={d.ambientRH} onChange={(v) => set('ambientRH', v)} /></Row>
      </>;
    }
    case 'checks': return (d.checks || []).map((c, i) => <Row key={i}><Text style={[s.txt, { flex: 1 }]}>{c.param}</Text><NumCell width={90} value={c.value} onChange={(v) => setRow('checks', i, 'value', v)} /><Text style={s.small}>{c.op} {c.limit}</Text><Text style={{ color: res.checks?.[i]?.pass ? C.ok : C.bad }}>{res.checks?.[i]?.pass ? '✔' : '✖'}</Text></Row>);
    case 'recovery': return <Row><Text style={s.txt}>Recovery time to 1/100 (min)</Text><NumCell value={d.minutes} onChange={(v) => set('minutes', v)} /><Text style={s.small}>{res.limit}</Text></Row>;
    case 'dp': return <>{(d.pairs || []).map((p, i) => <Row key={i}><TextInput style={[s.cell, { width: 100 }]} value={p.from || ''} onChangeText={(v) => setRow('pairs', i, 'from', v)} /><Text>→</Text><TextInput style={[s.cell, { width: 100 }]} value={p.to || ''} onChangeText={(v) => setRow('pairs', i, 'to', v)} /><NumCell value={p.pa} onChange={(v) => setRow('pairs', i, 'pa', v)} /><Text style={s.small}>Pa</Text></Row>)}<Btn small kind="light" title="+ Room pair" onPress={() => add('pairs', {})} /></>;
    case 'luxsound': return <><Text style={s.label}>Lux (5 points)</Text><Row>{[0, 1, 2, 3, 4].map((k) => <NumCell key={k} value={d.lux?.[k]} onChange={(v) => { const a = [...(d.lux || [])]; a[k] = v; set('lux', a); }} />)}</Row><Text style={s.label}>Sound dB</Text><Row>{[0, 1, 2].map((k) => <NumCell key={k} value={d.sound?.[k]} onChange={(v) => { const a = [...(d.sound || [])]; a[k] = v; set('sound', a); }} />)}</Row></>;
    case 'mapping': return <>
      <Row><Text style={s.small}>Range °C</Text><NumCell value={d.range?.tMin} onChange={(v) => set('range', { ...(d.range || {}), tMin: v })} /><Text>to</Text><NumCell value={d.range?.tMax} onChange={(v) => set('range', { ...(d.range || {}), tMax: v })} /></Row>
      <Row><Text style={s.small}>Duration h</Text><NumCell value={d.hours} onChange={(v) => set('hours', v)} /><Text style={s.small}>Interval min</Text><NumCell value={d.interval} onChange={(v) => set('interval', v)} /></Row>
      <Text style={s.label}>Logger placement & results</Text>
      <Row><L t="Pos" w={40} /><L t="Logger" w={70} /><L t="Placed" w={60} /><L t="Min" w={54} /><L t="Max" w={54} /></Row>
      {(d.loggers || []).map((l, i) => <Row key={i}><L t={l.pos} w={40} /><TextInput style={[s.cell, { width: 70 }]} value={l.id || ''} onChangeText={(v) => setRow('loggers', i, 'id', v)} /><Text style={[s.small, { width: 60 }]}>{l.placedAt ? new Date(l.placedAt).toLocaleTimeString().slice(0, 5) : ''}</Text><NumCell value={l.min} onChange={(v) => setRow('loggers', i, 'min', v)} /><NumCell value={l.max} onChange={(v) => setRow('loggers', i, 'max', v)} /></Row>)}
      <Text style={s.small}>Tap a grid cell to place the next logger on the room layout:</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', width: 240, marginVertical: 8 }}>{[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => { const used = (d.loggers || []).some((l) => String(l.pos) === String(n)); return <Pressable key={n} onPress={() => !used && add('loggers', { pos: n, id: `DL-${String((d.loggers || []).length + 5).padStart(2, '0')}`, placedAt: new Date().toISOString() })} style={{ width: 80, height: 54, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center', backgroundColor: used ? C.okL : '#fff' }}><Text style={{ fontWeight: '700', color: used ? C.ok : C.muted }}>{n}</Text></Pressable>; })}</View>
      <Text style={s.small}>After removal, enter min/max per logger (or upload the logger CSV on the web CRM).</Text>
    </>;
    case 'checklist': return (d.items || []).map((it, i) => <View key={i} style={[s.between, { paddingVertical: 6 }]}><Text style={[s.txt, { flex: 1 }]}>{it.text}</Text><Switch value={!!it.ok} onValueChange={(v) => setRow('items', i, 'ok', v)} /></View>);
    default: return <Text>No form</Text>;
  }
}

function summary(calc, r) {
  switch (calc) {
    case 'velocity': return `Total CFM ${r.totalCfm ?? '—'} · ACPH ${r.acph ?? '—'} · Limit ${r.limit}`;
    case 'pao': return `Limit ${r.limit}${r.repaired ? ` · ${r.repaired} repaired & re-tested` : ''}`;
    case 'nvpc': return `Max 0.5 µm ${r.max05} (limit ${r.limit05}) · Max 5.0 µm ${r.max50} (limit ${r.limit50 ?? 'n/a'})${r.enoughLocations ? '' : ` · need ${r.requiredLocations} locations`}`;
    case 'calibration': return `Tolerance ±${r.tolerance} · Max error ${r.maxError} · ${r.outcome}`;
    case 'mapping': return `${r.excursions ?? 0} excursion(s)`;
    default: return r.limit || '';
  }
}
