import React, { useCallback, useEffect, useState } from 'react';
import { Alert, BackHandler, Pressable, StatusBar, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { clearSession, getQueue, loadMine, loadSession, onQueueChange, syncQueue } from './src/api';
import { C, s } from './src/ui';
import Login from './src/screens/Login';
import Jobs from './src/screens/Jobs';
import JobDetail from './src/screens/JobDetail';
import TestEntry from './src/screens/TestEntry';
import SignOff from './src/screens/SignOff';
import Claims from './src/screens/Claims';
import Scan from './src/screens/Scan';
import SyncScreen from './src/screens/Sync';
import Profile from './src/screens/Profile';

// Simple stack navigation: [{ name, params }]
export default function App() {
  const [user, setUser] = useState(undefined);
  const [stack, setStack] = useState([{ name: 'Jobs' }]);
  const [data, setData] = useState(null);
  const [queue, setQueue] = useState([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try { await syncQueue(); setData(await loadMine()); }
    catch (e) { if (e.status === 401) { await clearSession(); setUser(null); } else Alert.alert('Could not load jobs', e.message); }
    setLoading(false);
  }, []);

  useEffect(() => { loadSession().then((u) => setUser(u)); getQueue().then(setQueue); return onQueueChange(setQueue); }, []);
  useEffect(() => { if (user) refresh(); }, [user, refresh]);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { if (stack.length > 1) { setStack(stack.slice(0, -1)); return true; } return false; });
    return () => sub.remove();
  }, [stack]);

  if (user === undefined) return <View style={[s.screen, { justifyContent: 'center', alignItems: 'center' }]}><Text>Loading…</Text></View>;
  if (!user) return <SafeAreaProvider><Login onLogin={setUser} /></SafeAreaProvider>;

  const top = stack[stack.length - 1];
  const nav = {
    push: (name, params) => setStack([...stack, { name, params }]),
    back: () => setStack(stack.length > 1 ? stack.slice(0, -1) : stack),
    reset: (name) => setStack([{ name }]),
  };
  const ctx = { user, data, refresh, loading, queue, nav, logout: async () => { await clearSession(); setUser(null); setStack([{ name: 'Jobs' }]); } };
  const job = (id) => data?.jobs?.find((j) => j._id === id);
  let screen;
  switch (top.name) {
    case 'JobDetail': screen = <JobDetail ctx={ctx} job={job(top.params.id)} />; break;
    case 'TestEntry': screen = <TestEntry ctx={ctx} job={job(top.params.id)} asset={top.params.asset} template={top.params.template} />; break;
    case 'SignOff': screen = <SignOff ctx={ctx} job={job(top.params.id)} />; break;
    case 'Claims': screen = <Claims ctx={ctx} />; break;
    case 'Scan': screen = <Scan ctx={ctx} />; break;
    case 'Sync': screen = <SyncScreen ctx={ctx} />; break;
    case 'Profile': screen = <Profile ctx={ctx} />; break;
    default: screen = <Jobs ctx={ctx} />;
  }
  const tabs = [['Jobs', 'Jobs'], ['Scan', 'Scan'], ['Sync', `Sync${queue.length ? ` (${queue.length})` : ''}`], ['Claims', 'Claims'], ['Profile', 'Profile']];
  const root = stack[0].name;
  return (
    <SafeAreaProvider><SafeAreaView style={s.screen} edges={['top', 'bottom']}>
      <StatusBar barStyle="light-content" backgroundColor={C.navy} />
      <View style={{ flex: 1 }}>{screen}</View>
      <View style={{ flexDirection: 'row', borderTopWidth: 1, borderColor: C.line, backgroundColor: '#fff' }}>
        {tabs.map(([k, l]) => <Pressable key={k} onPress={() => nav.reset(k)} style={{ flex: 1, paddingVertical: 12, alignItems: 'center' }}><Text style={{ color: root === k && stack.length === 1 ? C.teal : C.muted, fontWeight: '700', fontSize: 13 }}>{l}</Text></Pressable>)}
      </View>
    </SafeAreaView></SafeAreaProvider>
  );
}
