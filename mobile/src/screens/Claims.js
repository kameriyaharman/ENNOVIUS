import React, { useEffect, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { request, send } from '../api';
import { Badge, Btn, C, Field, dt, s } from '../ui';
import { Chip } from './JobDetail';

const TYPES = ['Travel – bike', 'Travel – car', 'Travel – bus/train', 'Stay', 'Food', 'Other'];

export default function Claims({ ctx }) {
  const jobs = [...(ctx.data?.jobs || []), ...(ctx.data?.recent || [])];
  const [list, setList] = useState([]);
  const [f, setF] = useState({ type: 'Travel – bike', job: jobs[0]?._id });
  const [busy, setBusy] = useState(false);
  const load = () => request('/expenses').then(setList).catch(() => {});
  useEffect(() => { load(); }, []);
  const rate = { 'Travel – bike': 6, 'Travel – car': 12 }[f.type];
  const bill = async () => {
    const p = await ImagePicker.requestCameraPermissionsAsync(); if (!p.granted) return;
    const r = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.3, base64: true });
    if (!r.canceled && r.assets?.[0]?.base64) setF({ ...f, bill: `data:image/jpeg;base64,${r.assets[0].base64}` });
  };
  const save = async () => {
    const amount = Number(f.amount) || (rate && f.km ? Number(f.km) * rate : 0);
    if (!amount) return Alert.alert('Enter amount');
    setBusy(true);
    try {
      const r = await send('/expenses', { kind: 'Claim', job: f.job, category: f.type.startsWith('Travel') ? 'Travel' : f.type, description: f.type + (f.note ? ` · ${f.note}` : ''), km: Number(f.km) || undefined, amount, bill: f.bill, date: new Date().toISOString() }, `Claim ₹${amount}`);
      Alert.alert(r.queued ? 'Saved on phone' : 'Claim submitted', r.queued ? 'Will sync when online' : 'Ops will approve, then Accounts pays.');
      setF({ type: f.type, job: f.job }); load();
    } catch (e) { Alert.alert('Not saved', e.message); }
    setBusy(false);
  };
  const month = new Date().toLocaleString('en-GB', { month: 'long', year: 'numeric' });
  const total = list.filter((e) => new Date(e.date).getMonth() === new Date().getMonth()).reduce((a, e) => a + (e.amount || 0), 0);
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.pad}>
      <Text style={s.h1}>My Claims</Text>
      <Text style={s.small}>{month} · total ₹{total.toLocaleString('en-IN')}</Text>
      <View style={[s.card, { marginTop: 10 }]}>
        <Text style={s.h2}>Add expense</Text>
        <Text style={s.label}>Job</Text>
        <View style={[s.row, { flexWrap: 'wrap', gap: 6 }]}>{jobs.slice(0, 8).map((j) => <Chip key={j._id} t={j.number} on={f.job === j._id} onPress={() => setF({ ...f, job: j._id })} />)}</View>
        <Text style={s.label}>Type</Text>
        <View style={[s.row, { flexWrap: 'wrap', gap: 6 }]}>{TYPES.map((t) => <Chip key={t} t={t} on={f.type === t} onPress={() => setF({ ...f, type: t })} />)}</View>
        {rate ? <Field label={`KM (₹${rate}/km)`} value={f.km} onChange={(v) => setF({ ...f, km: v, amount: v ? String(Number(v) * rate) : '' })} keyboardType="decimal-pad" /> : null}
        <Field label="Amount ₹" value={f.amount} onChange={(v) => setF({ ...f, amount: v })} keyboardType="decimal-pad" />
        <Field label="Note" value={f.note} onChange={(v) => setF({ ...f, note: v })} />
        <View style={[s.row, { gap: 10, marginTop: 10 }]}><Btn small kind="light" title={f.bill ? 'Bill photo ✔ (retake)' : '📷 Bill photo'} onPress={bill} />{f.bill && <Image source={{ uri: f.bill }} style={{ width: 44, height: 44, borderRadius: 6 }} />}</View>
        <Btn title="Submit claim" onPress={save} busy={busy} style={{ marginTop: 12 }} />
      </View>
      {list.map((e) => <View key={e._id} style={[s.card, s.between]}><View><Text style={s.txt}>{dt(e.date)} · {e.job?.number || '—'}</Text><Text style={s.small}>{e.description || e.category}</Text></View><View style={{ alignItems: 'flex-end' }}><Text style={{ fontWeight: '800' }}>₹{(e.amount || 0).toLocaleString('en-IN')}</Text><Badge text={e.status === 'Ops Approved' ? 'Ops ✔' : e.status} tone={e.status === 'Paid' ? 'ok' : e.status === 'Rejected' ? 'bad' : 'warn'} /></View></View>)}
    </ScrollView>
  );
}
