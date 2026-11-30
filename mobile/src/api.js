// API client with offline queue. Readings, check-ins, sign-offs and claims are saved on the phone
// first and synced when network returns — nothing is lost inside a clean room with no signal.
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import Constants from 'expo-constants';

export const API = (Constants.expoConfig?.extra?.apiUrl || 'http://localhost:4000').replace(/\/$/, '');
const K = { token: 'enn.token', user: 'enn.user', queue: 'enn.queue', cache: 'enn.cache' };
let token = null;
let listeners = [];
export const onQueueChange = (fn) => { listeners.push(fn); return () => { listeners = listeners.filter((x) => x !== fn); }; };
const emit = async () => { const q = await getQueue(); listeners.forEach((fn) => fn(q)); };

export async function loadSession() {
  token = await AsyncStorage.getItem(K.token);
  const u = await AsyncStorage.getItem(K.user);
  return token && u ? JSON.parse(u) : null;
}
export async function saveSession(t, user) { token = t; await AsyncStorage.multiSet([[K.token, t], [K.user, JSON.stringify(user)]]); }
export async function clearSession() { token = null; await AsyncStorage.multiRemove([K.token, K.user, K.cache]); }

export async function request(path, { method = 'GET', body } = {}) {
  const r = await fetch(`${API}/api${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const fresh = r.headers.get('x-token');
  if (fresh) { token = fresh; AsyncStorage.setItem(K.token, fresh); }
  const data = (r.headers.get('content-type') || '').includes('json') ? await r.json() : await r.text();
  if (!r.ok) { const e = new Error(data?.error || `Error ${r.status}`); e.status = r.status; throw e; }
  return data;
}

// ---------- offline queue ----------
export async function getQueue() { return JSON.parse((await AsyncStorage.getItem(K.queue)) || '[]'); }
async function setQueue(q) { await AsyncStorage.setItem(K.queue, JSON.stringify(q)); emit(); }
// Try now; if offline (network error), queue it. Server/validation errors are thrown to the UI.
export async function send(path, body, label) {
  const net = await NetInfo.fetch();
  if (net.isConnected && net.isInternetReachable !== false) {
    try { return { ok: true, data: await request(path, { method: 'POST', body }) }; }
    catch (e) { if (e.status) throw e; }
  }
  const q = await getQueue();
  q.push({ id: `${Date.now()}-${Math.random()}`, path, body, label, at: new Date().toISOString() });
  await setQueue(q);
  return { ok: true, queued: true };
}
let syncing = false;
export async function syncQueue() {
  if (syncing) return { synced: 0, failed: [] };
  syncing = true;
  let q = await getQueue(); let synced = 0; const failed = [];
  for (const item of [...q]) {
    try { await request(item.path, { method: 'POST', body: item.body }); synced++; q = q.filter((x) => x.id !== item.id); await setQueue(q); }
    catch (e) { if (!e.status) break; failed.push({ ...item, error: e.message }); q = q.filter((x) => x.id !== item.id); await setQueue(q); }
  }
  syncing = false;
  return { synced, failed };
}
NetInfo.addEventListener((s) => { if (s.isConnected && token) syncQueue().catch(() => {}); });

// ---------- cache of "my jobs" for offline use ----------
export async function loadMine() {
  try { const d = await request('/jobs/mine'); await AsyncStorage.setItem(K.cache, JSON.stringify({ ...d, at: new Date().toISOString() })); return { ...d, offline: false }; }
  catch (e) { if (e.status === 401) throw e; const c = await AsyncStorage.getItem(K.cache); if (c) return { ...JSON.parse(c), offline: true }; throw e; }
}
// apply local (queued) readings on top of cached job so the engineer sees progress offline
export async function patchCachedJob(jobId, reading) {
  const c = JSON.parse((await AsyncStorage.getItem(K.cache)) || 'null'); if (!c) return;
  const j = c.jobs.find((x) => x._id === jobId); if (!j) return;
  j.readings = (j.readings || []).filter((r) => !(String(r.asset) === String(reading.asset) && r.template === reading.template));
  j.readings.push(reading);
  await AsyncStorage.setItem(K.cache, JSON.stringify(c));
}
export async function patchCachedJobFields(jobId, fields) {
  const c = JSON.parse((await AsyncStorage.getItem(K.cache)) || 'null'); if (!c) return;
  const j = c.jobs.find((x) => x._id === jobId); if (!j) return;
  Object.assign(j, fields);
  await AsyncStorage.setItem(K.cache, JSON.stringify(c));
}
