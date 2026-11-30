import React, { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Btn, C, s } from '../ui';

// Scan an asset QR sticker → opens the job/test for that asset (or shows its due date)
export default function Scan({ ctx }) {
  const [perm, requestPerm] = useCameraPermissions();
  const [done, setDone] = useState(false);
  const jobs = ctx.data?.jobs || [];
  if (!perm) return <View style={s.pad}><Text>Loading camera…</Text></View>;
  if (!perm.granted) return <View style={s.pad}><Text style={s.h1}>Scan QR tag</Text><Text style={[s.txt, { marginVertical: 10 }]}>Camera permission is needed to scan asset stickers.</Text><Btn title="Allow camera" onPress={requestPerm} /></View>;
  const onScan = ({ data }) => {
    if (done) return; setDone(true);
    let tag = data;
    try { const u = new URL(data); tag = u.searchParams.get('q') || data; } catch {}
    for (const j of jobs) {
      const a = (j.assets || []).find((x) => x.tag === tag);
      if (a) { ctx.nav.push('JobDetail', { id: j._id }); return; }
    }
    Alert.alert('Asset not in your jobs', `Tag ${tag} is not part of your current jobs.`, [{ text: 'OK', onPress: () => setDone(false) }]);
  };
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={done ? undefined : onScan} />
      <View style={{ position: 'absolute', bottom: 30, left: 0, right: 0, alignItems: 'center' }}><Text style={{ color: '#fff', backgroundColor: 'rgba(11,60,111,.8)', padding: 10, borderRadius: 8 }}>Point at the ENNOVIUS QR sticker on the asset</Text></View>
      {done && <Btn title="Scan again" onPress={() => setDone(false)} style={{ position: 'absolute', top: 20, alignSelf: 'center', backgroundColor: C.teal }} />}
    </View>
  );
}
