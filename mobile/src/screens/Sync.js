import React, { useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { syncQueue } from '../api';
import { Btn, C, s } from '../ui';

export default function SyncScreen({ ctx }) {
  const { queue, refresh, data } = ctx;
  const [busy, setBusy] = useState(false);
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.pad}>
      <Text style={s.h1}>Sync</Text>
      <Text style={s.small}>{data?.offline ? 'Offline — working from saved data' : 'Online'} · last loaded {data?.at ? new Date(data.at).toLocaleTimeString().slice(0, 5) : 'now'}</Text>
      <View style={[s.card, { marginTop: 12 }]}>
        <Text style={{ fontSize: 28, fontWeight: '800', color: queue.length ? C.warn : C.ok }}>{queue.length}</Text>
        <Text style={s.txt}>{queue.length ? 'items waiting to upload' : 'Everything is uploaded ✔'}</Text>
      </View>
      {queue.map((q) => <View key={q.id} style={s.card}><Text style={s.txt}>{q.label || q.path}</Text><Text style={s.small}>Saved {new Date(q.at).toLocaleString()}</Text></View>)}
      <Btn title="Sync now" busy={busy} onPress={async () => { setBusy(true); const r = await syncQueue(); await refresh(); setBusy(false); if (r.failed.length) Alert.alert('Some items were rejected', r.failed.map((f) => `${f.label}: ${f.error}`).join('\n')); else Alert.alert('Sync', `${r.synced} item(s) uploaded`); }} style={{ marginTop: 8 }} />
      <Text style={[s.small, { marginTop: 12 }]}>Readings, check-ins, sign-offs and claims are saved on the phone first. They upload automatically when network returns.</Text>
    </ScrollView>
  );
}
