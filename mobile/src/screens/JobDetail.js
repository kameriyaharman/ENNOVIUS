import React, { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import * as Location from 'expo-location';
import { patchCachedJobFields, request, send } from '../api';
import { Badge, Btn, C, Field, s } from '../ui';

export default function JobDetail({ ctx, job }) {
  const { nav, refresh, data } = ctx;
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  if (!job) return <View style={s.pad}><Text>Job not found. Pull to refresh on Jobs.</Text><Btn title="Back" onPress={nav.back} /></View>;
  const locked = ['Submitted', 'QA Approved'].includes(job.status);
  const readings = job.readings || [];
  const doneFor = (a) => (a.templates || []).filter((t) => readings.some((r) => String(r.asset) === a._id && r.template === t)).length;
  const assetsDone = (job.assets || []).filter((a) => (a.templates || []).length && doneFor(a) === a.templates.length).length;
  const tpl = (c) => data?.templates?.find((t) => t.code === c);

  const checkIn = async () => {
    setBusy(true);
    try {
      let lat, lng;
      const p = await Location.requestForegroundPermissionsAsync();
      if (p.status === 'granted') { const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }); lat = pos.coords.latitude; lng = pos.coords.longitude; }
      const r = await send(`/jobs/${job._id}/checkin`, { lat, lng, at: new Date().toISOString() }, `Check-in ${job.number}`);
      await patchCachedJobFields(job._id, { checkIn: { at: new Date().toISOString(), lat, lng }, status: 'Started' });
      Alert.alert('Checked in', `${new Date().toLocaleTimeString()}${lat ? ' · GPS ✔' : ' · GPS not available'}${r.queued ? '\nSaved offline — will sync.' : ''}`);
      await refresh();
    } catch (e) { Alert.alert('Check-in failed', e.message); }
    setBusy(false);
  };

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.pad}>
      <Pressable onPress={nav.back}><Text style={{ color: C.teal, fontWeight: '700', marginBottom: 6 }}>‹ Jobs</Text></Pressable>
      <Text style={s.h1}>{job.client?.name} · {job.site}</Text>
      <Text style={s.small}>{job.number} · {job.checkIn?.at ? `Checked-in ${new Date(job.checkIn.at).toLocaleTimeString().slice(0, 5)}${job.checkIn.lat ? ' (GPS ✔)' : ''}` : 'Not checked in'}</Text>
      {job.status === 'Returned' && <View style={[s.card, { backgroundColor: C.badL, borderColor: C.badL, marginTop: 10 }]}><Text style={{ color: C.bad, fontWeight: '700' }}>Returned by QA</Text><Text>{job.returnRemark}</Text></View>}
      {!job.checkIn?.at && !locked && <Btn title="Check-in (GPS + time)" kind="teal" onPress={checkIn} busy={busy} style={{ marginVertical: 12 }} />}
      <Text style={[s.h2, { marginTop: 12 }]}>ROOMS / ASSETS ({assetsDone} / {(job.assets || []).length} done)</Text>
      {(job.assets || []).map((a) => {
        const d = doneFor(a), n = (a.templates || []).length;
        return (
          <View key={a._id} style={s.card}>
            <View style={s.between}><View style={{ flex: 1 }}><Text style={{ fontWeight: '800', color: C.text }}>{a.tag} {a.name}</Text><Text style={s.small}>{a.type}{a.isoClass ? ` · ${a.isoClass}` : ''} · {n} tests{a.area ? ` · ${a.area}` : ''}</Text></View><Badge text={d === n && n ? 'Done' : `${d}/${n}`} tone={d === n && n ? 'ok' : d ? 'warn' : ''} /></View>
            <View style={[s.row, { flexWrap: 'wrap', marginTop: 8, gap: 6 }]}>
              {(a.templates || []).map((t) => { const r = readings.find((x) => String(x.asset) === a._id && x.template === t); return (
                <Pressable key={t} disabled={locked} onPress={() => (job.checkIn?.at ? nav.push('TestEntry', { id: job._id, asset: a, template: t }) : Alert.alert('Check-in first', 'Please check in at site before entering readings.'))} style={{ borderWidth: 1, borderColor: r ? (r.pass ? C.ok : C.bad) : C.line, backgroundColor: r ? (r.pass ? C.okL : C.badL) : '#fff', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 }}>
                  <Text style={{ fontWeight: '700', color: r ? (r.pass ? C.ok : C.bad) : C.navy, fontSize: 12.5 }}>{tpl(t)?.name || t}{r ? (r.pass ? ' ✔' : ' ✖') : ''}</Text>
                </Pressable>); })}
            </View>
          </View>
        );
      })}
      {!locked && <View style={[s.row, { gap: 8, marginTop: 4 }]}><Btn title="+ Add asset found" kind="light" onPress={() => setAdding(true)} style={{ flex: 1 }} /><Btn title="Scan QR" kind="light" onPress={() => nav.push('Scan')} style={{ flex: 1 }} /></View>}
      {!locked && readings.length > 0 && <Btn title="Client sign-off & submit to QA →" onPress={() => nav.push('SignOff', { id: job._id })} style={{ marginTop: 14 }} />}
      {locked && <View style={[s.card, { marginTop: 12 }]}><Text style={{ fontWeight: '700', color: C.ok }}>Submitted to QA ✔</Text><Text style={s.small}>Data is locked. You'll be notified if QA returns it.</Text></View>}
      <AddAsset visible={adding} job={job} templates={data?.templates || []} onClose={() => setAdding(false)} onDone={async () => { setAdding(false); await refresh(); }} />
    </ScrollView>
  );
}

function AddAsset({ visible, job, templates, onClose, onDone }) {
  const [f, setF] = useState({ type: 'Instrument', templates: [] });
  const set = (k) => (v) => setF({ ...f, [k]: v });
  const svc = [...new Set(templates.map((t) => t.service))];
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <ScrollView contentContainerStyle={s.pad}>
        <Text style={s.h1}>Add asset found at site</Text>
        <Text style={s.small}>Goes to the work order as extra scope — Sales approves the price.</Text>
        <Field label="Tag no. (client ID)" value={f.tag} onChange={set('tag')} />
        <Field label="Name" value={f.name} onChange={set('name')} />
        <Field label="Area / room" value={f.area} onChange={set('area')} />
        <Text style={s.label}>Type</Text>
        <View style={[s.row, { flexWrap: 'wrap', gap: 6 }]}>{['Room', 'Equipment', 'Instrument', 'Utility'].map((t) => <Chip key={t} on={f.type === t} t={t} onPress={() => set('type')(t)} />)}</View>
        {f.type === 'Room' && <><Field label="ISO class (e.g. ISO 8)" value={f.isoClass} onChange={set('isoClass')} /><Field label="Area m²" value={f.roomArea} onChange={(v) => set('roomArea')(Number(v))} keyboardType="decimal-pad" /><Field label="Height m" value={f.roomHeight} onChange={(v) => set('roomHeight')(Number(v))} keyboardType="decimal-pad" /></>}
        <Field label="Make / range" value={f.make} onChange={set('make')} />
        <Text style={s.label}>Tests</Text>
        {svc.map((sv) => <View key={sv} style={{ marginBottom: 6 }}><Text style={s.small}>{sv}</Text><View style={[s.row, { flexWrap: 'wrap', gap: 6 }]}>{templates.filter((t) => t.service === sv).map((t) => <Chip key={t.code} t={t.name} on={f.templates.includes(t.code)} onPress={() => set('templates')(f.templates.includes(t.code) ? f.templates.filter((x) => x !== t.code) : [...f.templates, t.code])} />)}</View></View>)}
        <Btn title="Save asset" style={{ marginTop: 14 }} disabled={!f.tag || !f.templates.length} onPress={async () => { try { await request(`/jobs/${job._id}/assets`, { method: 'POST', body: { ...f, service: templates.find((t) => t.code === f.templates[0])?.service, frequencyMonths: templates.find((t) => t.code === f.templates[0])?.validityMonths || 12 } }); onDone(); } catch (e) { Alert.alert('Needs network', e.message); } }} />
        <Btn title="Cancel" kind="light" style={{ marginTop: 8 }} onPress={onClose} />
      </ScrollView>
    </Modal>
  );
}
export const Chip = ({ t, on, onPress }) => <Pressable onPress={onPress} style={{ borderWidth: 1, borderColor: on ? C.navy : C.line, backgroundColor: on ? C.navy : '#fff', borderRadius: 16, paddingHorizontal: 10, paddingVertical: 5 }}><Text style={{ color: on ? '#fff' : C.text, fontSize: 12.5 }}>{t}</Text></Pressable>;
