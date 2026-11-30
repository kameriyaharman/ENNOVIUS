import React, { useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import SignatureScreen from 'react-native-signature-canvas';
import * as Location from 'expo-location';
import { patchCachedJobFields, send } from '../api';
import { Btn, C, Field, s } from '../ui';

export default function SignOff({ ctx, job }) {
  const { nav, refresh, user } = ctx;
  const contacts = job?.client?.contacts || [];
  const [name, setName] = useState(contacts[0] ? `${contacts[0].name}${contacts[0].role ? ' – ' + contacts[0].role : ''}` : '');
  const [cSig, setCSig] = useState(null);
  const [eSig, setESig] = useState(null);
  const [busy, setBusy] = useState(false);
  const [scroll, setScroll] = useState(true);
  const cRef = useRef(); const eRef = useRef();
  if (!job) return null;
  const rs = job.readings || [];
  const passed = rs.filter((r) => r.pass).length;
  const repaired = rs.filter((r) => r.result?.repaired).length;
  const submit = async () => {
    if (!name || !cSig) return Alert.alert('Client signature needed', 'Please get the client representative to sign.');
    setBusy(true);
    try {
      let lat, lng;
      try { const pos = await Location.getLastKnownPositionAsync(); lat = pos?.coords.latitude; lng = pos?.coords.longitude; } catch {}
      const r = await send(`/jobs/${job._id}/submit`, { clientSign: { name, image: cSig }, engineerSign: { name: user.name, image: eSig }, lat, lng }, `Submit ${job.number}`);
      await patchCachedJobFields(job._id, { status: 'Submitted' });
      await refresh();
      Alert.alert('Submitted to QA ✔', r.queued ? 'Saved on phone — will submit when network returns.' : 'Client gets the service report on WhatsApp.');
      nav.reset('Jobs');
    } catch (e) { Alert.alert('Not submitted', e.message); }
    setBusy(false);
  };
  const pad = (ref, onOK) => <View style={{ height: 170, borderWidth: 1, borderColor: C.line, borderRadius: 8, overflow: 'hidden' }}>
    <SignatureScreen ref={ref} onOK={onOK} onBegin={() => setScroll(false)} onEnd={() => { setScroll(true); ref.current?.readSignature(); }} descriptionText="" webStyle={'.m-signature-pad--footer{display:none;margin:0}.m-signature-pad{box-shadow:none;border:none}body,html{height:100%}'} autoClear={false} imageType="image/png" />
  </View>;
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.pad} scrollEnabled={scroll}>
      <Pressable onPress={nav.back}><Text style={{ color: C.teal, fontWeight: '700', marginBottom: 6 }}>‹ {job.number}</Text></Pressable>
      <Text style={s.h1}>Client Sign-off</Text>
      <Text style={s.small}>{job.number} · {job.client?.name} {job.site}</Text>
      <View style={[s.card, { marginTop: 10 }]}>
        <Text style={s.h2}>Summary</Text>
        <Text style={s.txt}>{new Set(rs.map((r) => String(r.asset))).size} items · {rs.length} tests</Text>
        <Text style={s.txt}>Passed: {passed - repaired}{repaired ? ` · Repaired & passed: ${repaired}` : ''}{rs.length - passed ? ` · Failed: ${rs.length - passed}` : ''}</Text>
        <Text style={s.small}>Start {job.checkIn?.at ? new Date(job.checkIn.at).toLocaleTimeString().slice(0, 5) : '—'} · End {new Date().toLocaleTimeString().slice(0, 5)}</Text>
      </View>
      <Field label="Client representative" value={name} onChange={setName} />
      <Text style={s.label}>Client signature {cSig ? '✔' : ''}</Text>
      {pad(cRef, setCSig)}
      <Btn small kind="light" title="Clear" onPress={() => { cRef.current?.clearSignature(); setCSig(null); }} style={{ alignSelf: 'flex-end', marginTop: 4 }} />
      <Text style={s.label}>Engineer — {user.name} {eSig ? '✔' : ''}</Text>
      {pad(eRef, setESig)}
      <Btn title="Submit to QA ✔" onPress={submit} busy={busy} style={{ marginTop: 16, marginBottom: 30 }} />
    </ScrollView>
  );
}
