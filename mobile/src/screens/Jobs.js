import React from 'react';
import { Linking, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { Badge, C, days, dt, s } from '../ui';

const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();

export default function Jobs({ ctx }) {
  const { data, loading, refresh, user, nav } = ctx;
  const jobs = data?.jobs || [];
  const now = new Date();
  const today = jobs.filter((j) => new Date(j.dateFrom) <= new Date(now.toDateString() + ' 23:59') && new Date(j.dateTo || j.dateFrom) >= new Date(now.toDateString()));
  const week = jobs.filter((j) => !today.includes(j));
  const returned = jobs.filter((j) => j.status === 'Returned');
  const kit = data?.instruments || [];
  const hour = now.getHours();
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.pad} refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} />}>
      <Text style={s.h1}>Good {hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}, {user.name.split(' ')[0]}</Text>
      <Text style={s.small}>Field Engineer{data?.offline ? ' · OFFLINE (showing saved jobs)' : ''}</Text>
      <View style={[s.row, { marginVertical: 12 }]}>
        {[['Today', today.length], ['This week', jobs.length], ['Returned', returned.length]].map(([l, v]) => <View key={l} style={[s.card, { flex: 1, marginRight: l !== 'Returned' ? 8 : 0, alignItems: 'center', marginBottom: 0 }]}><Text style={{ fontSize: 22, fontWeight: '800', color: l === 'Returned' && v ? C.bad : C.navy }}>{v}</Text><Text style={s.small}>{l}</Text></View>)}
      </View>
      {returned.length > 0 && <Text style={[s.h2, { color: C.bad }]}>RETURNED BY QA</Text>}
      {returned.map((j) => <JobCard key={j._id} j={j} nav={nav} />)}
      <Text style={s.h2}>TODAY</Text>
      {today.filter((j) => j.status !== 'Returned').length === 0 && <Text style={[s.small, { marginBottom: 10 }]}>No jobs today</Text>}
      {today.filter((j) => j.status !== 'Returned').map((j) => <JobCard key={j._id} j={j} nav={nav} />)}
      {week.filter((j) => j.status !== 'Returned').length > 0 && <Text style={s.h2}>UPCOMING</Text>}
      {week.filter((j) => j.status !== 'Returned').map((j) => <JobCard key={j._id} j={j} nav={nav} />)}
      <Text style={s.h2}>KIT CHECK</Text>
      <View style={s.card}>
        {kit.length === 0 && <Text style={s.small}>No kit issued</Text>}
        {kit.map((i) => <View key={i._id} style={[s.between, { paddingVertical: 5 }]}><Text style={s.txt}>{i.code} {i.name}</Text><Badge text={i.status === 'Due Soon' ? `${days(i.dueDate)} d` : i.status === 'Expired' ? 'Expired – locked' : i.status} tone={i.usable ? (i.status === 'Due Soon' ? 'warn' : 'ok') : 'bad'} /></View>)}
      </View>
    </ScrollView>
  );
}

function JobCard({ j, nav }) {
  const site = j.client?.sites?.find((x) => x.name === j.site);
  const contact = j.client?.contacts?.[0];
  const done = new Set((j.readings || []).map((r) => String(r.asset))).size;
  const addr = encodeURIComponent(`${j.client?.name} ${site?.address || j.site || ''}`);
  return (
    <Pressable onPress={() => nav.push('JobDetail', { id: j._id })} style={[s.card, j.status === 'Returned' && { borderColor: C.bad }]}>
      <View style={s.between}><Text style={{ fontWeight: '800', fontSize: 15, color: C.text, flex: 1 }}>{j.client?.name} · {j.site}</Text><Badge text={j.status} tone={j.status === 'Returned' ? 'bad' : j.status === 'Submitted' ? 'ok' : 'info'} /></View>
      <Text style={s.small}>{j.number} · {dt(j.dateFrom)}{j.dateTo && !sameDay(j.dateFrom, j.dateTo) ? ` – ${dt(j.dateTo)}` : ''} · {j.assets?.length} items · {done} done</Text>
      <Text style={[s.txt, { marginTop: 4 }]}>{j.service}</Text>
      {j.returnRemark && j.status === 'Returned' && <Text style={{ color: C.bad, marginTop: 4 }}>QA: {j.returnRemark}</Text>}
      <View style={[s.row, { marginTop: 10, gap: 8 }]}>
        <Pressable onPress={() => nav.push('JobDetail', { id: j._id })} style={pill}><Text style={pillT}>{j.checkIn?.at ? 'Open' : 'Check-in'}</Text></Pressable>
        <Pressable onPress={() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${addr}`)} style={pill}><Text style={pillT}>Navigate</Text></Pressable>
        {contact?.mobile && <Pressable onPress={() => Linking.openURL(`tel:${contact.mobile}`)} style={pill}><Text style={pillT}>Call</Text></Pressable>}
      </View>
    </Pressable>
  );
}
const pill = { borderWidth: 1, borderColor: C.line, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 };
const pillT = { color: C.navy, fontWeight: '700' };
