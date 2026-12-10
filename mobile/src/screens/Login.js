import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Text, View } from 'react-native';
import { request, saveSession, API } from '../api';
import { Btn, C, Field, s } from '../ui';

export default function Login({ onLogin }) {
  const [id, setId] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async () => {
    setBusy(true); setErr('');
    try { const r = await request('/auth/login', { method: 'POST', body: { id: id.trim(), password: pw, app: true } }); await saveSession(r.token, r.user); onLogin(r.user); }
    catch (e) { setErr(e.status ? e.message : 'No network — connect to internet for first login'); }
    setBusy(false);
  };
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: C.navy, justifyContent: 'center', padding: 24 }}>
      <View style={{ alignItems: 'center', marginBottom: 28 }}>
        <View style={{ width: 64, height: 64, borderRadius: 14, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 34, fontWeight: '900', color: C.navy }}>E</Text></View>
        <Text style={{ color: '#fff', fontSize: 22, fontWeight: '800', letterSpacing: 3, marginTop: 12 }}>ENNOVIUS</Text>
        <Text style={{ color: '#9fc3e6' }}>Field Engineer App</Text>
      </View>
      <View style={[s.card, { padding: 18 }]}>
        <Field label="Email or mobile" value={id} onChange={setId} placeholder="you@ennovius.in" />
        <View><Text style={s.label}>Password</Text><PasswordInput value={pw} onChange={setPw} /></View>
        {!!err && <Text style={{ color: C.bad, marginTop: 10 }}>{err}</Text>}
        <Btn title="Login" onPress={go} busy={busy} style={{ marginTop: 16 }} disabled={!id || !pw} />
        <Text style={[s.small, { marginTop: 12, textAlign: 'center' }]}>Works offline after first login · {API.replace('https://', '')}</Text>
      </View>
    </KeyboardAvoidingView>
  );
}
function PasswordInput({ value, onChange }) {
  const { TextInput, Pressable } = require('react-native');
  const [show, setShow] = useState(false);
  return <View style={{ justifyContent: 'center' }}>
    <TextInput style={[s.input, { paddingRight: 64 }]} value={value} onChangeText={onChange} secureTextEntry={!show} autoCapitalize="none" autoCorrect={false} />
    <Pressable onPress={() => setShow(!show)} hitSlop={10} style={{ position: 'absolute', right: 12, paddingVertical: 6 }} accessibilityLabel={show ? 'Hide password' : 'Show password'}>
      <Text style={{ color: C.teal, fontWeight: '700' }}>{show ? 'Hide' : 'Show'}</Text>
    </Pressable>
  </View>;
}
