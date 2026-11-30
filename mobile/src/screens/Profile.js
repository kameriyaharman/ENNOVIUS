import React, { useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { API, request, send } from '../api';
import { Btn, Field, dt, s } from '../ui';

export default function Profile({ ctx }) {
  const { user, logout, data } = ctx;
  const [leave, setLeave] = useState({});
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.pad}>
      <Text style={s.h1}>{user.name}</Text>
      <Text style={s.small}>Field Engineer · {user.email || user.mobile}</Text>
      <View style={[s.card, { marginTop: 12 }]}>
        <Text style={s.h2}>Attendance (check-ins)</Text>
        {[...(data?.jobs || []), ...(data?.recent || [])].filter((j) => j.checkIn?.at).slice(0, 10).map((j) => <Text key={j._id} style={s.txt}>{dt(j.checkIn.at)} {new Date(j.checkIn.at).toLocaleTimeString().slice(0, 5)} · {j.number} · {j.client?.name}{j.checkIn.lat ? ' · GPS ✔' : ''}</Text>)}
      </View>
      <View style={s.card}>
        <Text style={s.h2}>Leave request</Text>
        <Field label="From (DD-MM-YYYY)" value={leave.from} onChange={(v) => setLeave({ ...leave, from: v })} />
        <Field label="To" value={leave.to} onChange={(v) => setLeave({ ...leave, to: v })} />
        <Field label="Reason" value={leave.reason} onChange={(v) => setLeave({ ...leave, reason: v })} />
        <Btn small title="Send to Ops" style={{ marginTop: 10 }} onPress={async () => { try { await send('/requests', { type: 'Leave request', details: `${user.name}: ${leave.from} – ${leave.to} · ${leave.reason || ''}` }, 'Leave request'); Alert.alert('Sent'); setLeave({}); } catch (e) { Alert.alert('Error', e.message); } }} />
      </View>
      <View style={s.card}>
        <Text style={s.h2}>SOP / format library</Text>
        <SopList />
      </View>
      <Btn title="Logout" kind="danger" onPress={() => Alert.alert('Logout?', 'Unsynced items stay on the phone.', [{ text: 'Cancel' }, { text: 'Logout', onPress: logout }])} />
      <Text style={[s.small, { marginTop: 12, textAlign: 'center' }]}>Ennovius Field v1.0 · {API.replace('https://', '')}</Text>
    </ScrollView>
  );
}
function SopList() {
  const [docs, setDocs] = useState(null);
  React.useEffect(() => { request('/documents').then(setDocs).catch(() => setDocs([])); }, []);
  if (!docs) return <Text style={s.small}>Loading…</Text>;
  return docs.map((d) => <Text key={d._id} style={s.txt}>{d.docNo} · {d.title} (v{d.version})</Text>);
}
