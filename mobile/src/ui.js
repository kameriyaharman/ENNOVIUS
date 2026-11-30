import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

export const C = { navy: '#0B3C6F', teal: '#0E9F8E', bg: '#f3f6fa', line: '#e3e8ef', text: '#16202c', muted: '#66727f', ok: '#12925f', okL: '#e4f6ee', bad: '#c0392b', badL: '#fdecea', warn: '#b7791f', warnL: '#fdf3e0' };

export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  pad: { padding: 14 },
  card: { backgroundColor: '#fff', borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: C.line },
  h1: { fontSize: 20, fontWeight: '700', color: C.text },
  h2: { fontSize: 16, fontWeight: '700', color: C.navy, marginBottom: 6 },
  small: { fontSize: 12, color: C.muted },
  txt: { fontSize: 14, color: C.text },
  row: { flexDirection: 'row', alignItems: 'center' },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: '#fff', fontSize: 15, color: C.text },
  cell: { borderWidth: 1, borderColor: C.line, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 6, backgroundColor: '#fff', fontSize: 14, minWidth: 54, textAlign: 'center', color: C.text },
  label: { fontSize: 12, color: C.muted, marginBottom: 4, marginTop: 10, fontWeight: '600' },
});

export function Btn({ title, onPress, kind = 'pri', disabled, busy, style, small }) {
  const bg = { pri: C.navy, teal: C.teal, light: '#fff', danger: '#fff' }[kind];
  const fg = { pri: '#fff', teal: '#fff', light: C.navy, danger: C.bad }[kind];
  return (
    <Pressable onPress={onPress} disabled={disabled || busy} style={({ pressed }) => [{ backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.8 : 1, borderRadius: 9, paddingVertical: small ? 7 : 12, paddingHorizontal: small ? 10 : 16, alignItems: 'center', borderWidth: kind === 'light' || kind === 'danger' ? 1 : 0, borderColor: kind === 'danger' ? '#f1c4bf' : C.line }, style]}>
      {busy ? <ActivityIndicator color={fg} /> : <Text style={{ color: fg, fontWeight: '700', fontSize: small ? 13 : 15 }}>{title}</Text>}
    </Pressable>
  );
}
export function Badge({ text, tone }) {
  const t = { ok: [C.okL, C.ok], bad: [C.badL, C.bad], warn: [C.warnL, C.warn], info: ['#e8efff', '#2563eb'] }[tone] || ['#eef2f6', '#445'];
  return <View style={{ backgroundColor: t[0], borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2, alignSelf: 'flex-start' }}><Text style={{ color: t[1], fontSize: 12, fontWeight: '700' }}>{text}</Text></View>;
}
export function Field({ label, value, onChange, keyboardType, placeholder, multiline }) {
  return <View><Text style={s.label}>{label}</Text><TextInput style={[s.input, multiline && { minHeight: 70, textAlignVertical: 'top' }]} value={value == null ? '' : String(value)} onChangeText={onChange} keyboardType={keyboardType} placeholder={placeholder} multiline={multiline} placeholderTextColor="#9aa5b1" /></View>;
}
export function NumCell({ value, onChange, width = 58 }) {
  return <TextInput style={[s.cell, { width }]} keyboardType="decimal-pad" value={value == null ? '' : String(value)} onChangeText={(t) => onChange(t === '' ? '' : t.replace(',', '.'))} />;
}
export const dt = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) : '—');
export const days = (d) => (d ? Math.round((new Date(d) - new Date()) / 86400000) : null);
