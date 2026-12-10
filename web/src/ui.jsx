import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { get } from './api';

export const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

// ---------- formatting ----------
export const inr = (n) => (n === null || n === undefined || n === '' ? '—' : '₹' + Math.round(Number(n)).toLocaleString('en-IN'));
export const lakh = (n) => (Number(n) >= 1e5 ? `₹${(Number(n) / 1e5).toFixed(Number(n) >= 1e7 ? 0 : 1)} L` : inr(n));
export const dt = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' }) : '—');
export const dtt = (d) => (d ? new Date(d).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
export const isoDate = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');
export const days = (d) => (d ? Math.round((new Date(d) - new Date()) / 86400000) : null);
export const initials = (n = '') => n.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase();

// ---------- data hook ----------
export function useFetch(path, deps = []) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [loading, setLoading] = useState(true);
  const load = useCallback(() => {
    if (!path) { setLoading(false); return Promise.resolve(); }
    setLoading(true);
    return get(path).then((d) => { setData(d); setErr(null); }).catch((e) => setErr(e.message)).finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, ...deps]);
  useEffect(() => { load(); }, [load]);
  return { data, err, loading, reload: load, setData };
}

// ---------- status badge ----------
const TONE = {
  ok: ['Won', 'Approved', 'Converted', 'Valid', 'Paid', 'QA Approved', 'Completed', 'Closed', 'Done', 'Active', 'Pass', 'Issued', 'Delivered', 'Sent', 'Ops Approved', 'On site', 'Complies'],
  warn: ['Due Soon', 'Part Paid', 'Pending', 'Pending approval', 'Partially Done', 'Submitted', 'Survey', 'Quoted', 'Revised', 'Returned', 'Draft', 'Queued', 'Travel', 'Upcoming', 'Open'],
  bad: ['Lost', 'Expired', 'Overdue', 'Rejected', 'Fail', 'Cancelled', 'Failed', 'Sent for Cal'],
  info: ['New', 'Contacted', 'Scheduled', 'In Progress', 'Assigned', 'Started', 'Data Entered', 'Generated', 'Planned', 'Free'],
};
export function Badge({ s, tone, children }) {
  const v = children ?? s;
  const t = tone || Object.keys(TONE).find((k) => TONE[k].includes(v)) || '';
  return <span className={`b ${t}`}>{v}</span>;
}
export const PassBadge = ({ pass }) => <Badge tone={pass ? 'ok' : 'bad'}>{pass ? 'Pass' : 'Fail'}</Badge>;
export function DueBadge({ date }) {
  const d = days(date);
  if (d === null) return <span className="muted">—</span>;
  if (d < 0) return <Badge tone="bad">Overdue {-d} d</Badge>;
  if (d <= 30) return <Badge tone="warn">Due {d} d</Badge>;
  return <Badge tone="ok">Valid</Badge>;
}

// ---------- layout bits ----------
export function Page({ title, crumb, actions, children }) {
  return (
    <div className="page">
      <div className="ph">
        <div><h1>{title}</h1>{crumb && <div className="crumb">{crumb}</div>}</div>
        {actions && <div className="row">{actions}</div>}
      </div>
      {children}
    </div>
  );
}
export function Card({ title, actions, children, flush, className = '' }) {
  return (
    <div className={`card ${flush ? 'flush' : ''} ${className}`}>
      {title && (flush ? <div className="hd"><h2>{title}</h2><div className="row">{actions}</div></div> : <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}><h2 style={{ margin: 0 }}>{title}</h2><div className="row">{actions}</div></div>)}
      {children}
    </div>
  );
}
export function Kpis({ items = [] }) {
  const nav = useNavigate();
  return (
    <div className={`grid g${Math.min(5, items.length || 1)}`} style={{ marginBottom: 14 }}>
      {items.map((k, i) => (
        <div key={i} className={`card kpi ${k.to ? 'link' : ''}`} onClick={() => k.to && nav(k.to)}>
          <div className="l">{k.label}</div>
          <div className="v">{k.money ? lakh(k.value) : k.value}</div>
          {k.sub && <div className="s">{k.sub}</div>}
        </div>
      ))}
    </div>
  );
}
export function Bars({ rows = [], money = true, max }) {
  const m = max || Math.max(1, ...rows.map((r) => r.value || 0));
  if (!rows.length) return <div className="empty">No data yet</div>;
  return rows.map((r) => (
    <div className="bar" key={r.name}><span>{r.name}</span><span className="t"><i style={{ width: `${Math.max(2, ((r.value || 0) / m) * 100)}%`, background: r.color }} /></span><span className="right bold">{money ? lakh(r.value) : r.value}{r.suffix || ''}</span></div>
  ));
}

// generic table. cols: [{h, k | r(row), num, w}]
export function Table({ cols, rows, onRow, empty = 'Nothing here yet', dense }) {
  if (!rows) return <div className="empty">Loading…</div>;
  return (
    <div className="scroll">
      <table className="tbl" style={dense ? { fontSize: 12.5 } : undefined}>
        <thead><tr>{cols.map((c, i) => <th key={i} className={c.num ? 'num' : ''} style={{ width: c.w }}>{c.h}</th>)}</tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={cols.length} className="empty">{empty}</td></tr>}
          {rows.map((r, i) => (
            <tr key={r._id || i} className={onRow ? 'click' : ''} onClick={() => onRow && onRow(r)}>
              {cols.map((c, j) => <td key={j} className={c.num ? 'num' : ''}>{c.r ? c.r(r, i) : r[c.k] ?? '—'}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return <div className="tabs">{tabs.map((t) => { const [k, l] = Array.isArray(t) ? t : [t, t]; return <button key={k} className={value === k ? 'on' : ''} onClick={() => onChange(k)}>{l}</button>; })}</div>;
}
export function Chips({ options, value, onChange, multi }) {
  const on = (o) => (multi ? (value || []).includes(o) : value === o);
  const tog = (o) => (multi ? onChange(on(o) ? value.filter((x) => x !== o) : [...(value || []), o]) : onChange(o));
  return <div className="chips">{options.map((o) => { const [k, l] = Array.isArray(o) ? o : [o, o]; return <span key={k} className={`chip ${on(k) ? 'on' : ''}`} onClick={() => tog(k)}>{l}</span>; })}</div>;
}

export function Modal({ title, onClose, children, footer, wide }) {
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  return (
    <div className="ov" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`}>
        <div className="mh"><h2 style={{ margin: 0 }}>{title}</h2><button className="btn ghost" onClick={onClose}>✕</button></div>
        <div className="mb">{children}</div>
        {footer && <div className="mf">{footer}</div>}
      </div>
    </div>
  );
}

// Field: <F label="Company" v={form.company} set={(v)=>...} type="text|number|date|select|textarea" options={[...]}/>
// password box with show / hide (eye) button — used for every password field
export function PwInput({ value, onChange, placeholder, required, disabled, autoComplete }) {
  const [show, setShow] = useState(false);
  return <span className="pw-wrap"><input className="in" type={show ? 'text' : 'password'} value={value ?? ''} placeholder={placeholder} required={required} disabled={disabled} autoComplete={autoComplete} onChange={(e) => onChange(e.target.value)} />
    <button type="button" className="pw-eye" tabIndex={-1} title={show ? 'Hide password' : 'Show password'} aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>
      {show ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
        : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>}
    </button></span>;
}
export function F({ label, v, set, type = 'text', options, full, placeholder, disabled, required, step }) {
  let input;
  if (type === 'select') input = <select className="in" value={v ?? ''} disabled={disabled} onChange={(e) => set(e.target.value)}><option value="">—</option>{(options || []).map((o) => { const [k, l] = Array.isArray(o) ? o : typeof o === 'object' ? [o.value, o.label] : [o, o]; return <option key={k} value={k}>{l}</option>; })}</select>;
  else if (type === 'textarea') input = <textarea className="in" rows={3} value={v ?? ''} disabled={disabled} placeholder={placeholder} onChange={(e) => set(e.target.value)} />;
  else if (type === 'password') input = <PwInput value={v} onChange={set} placeholder={placeholder} required={required} disabled={disabled} autoComplete="new-password" />;
  else if (type === 'checkbox') input = <input type="checkbox" checked={!!v} disabled={disabled} onChange={(e) => set(e.target.checked)} />;
  else input = <input className="in" type={type} step={step} value={type === 'date' ? isoDate(v) : v ?? ''} placeholder={placeholder} disabled={disabled} required={required} onChange={(e) => set(type === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value)} />;
  return <label className={`f ${full ? 'full' : ''}`}><span>{label}{required ? ' *' : ''}</span>{input}</label>;
}
export const useForm = (init = {}) => {
  const [f, setF] = useState(init);
  const s = (k) => (v) => setF((o) => ({ ...o, [k]: v }));
  return [f, s, setF];
};

// toast
export function Toast({ t }) { if (!t) return null; return <div className={`toast ${t.err ? 'err' : ''}`}>{t.msg}</div>; }

// async button
export function Btn({ onClick, children, cls = '', disabled, title }) {
  const [busy, setBusy] = useState(false);
  const { toast } = useApp();
  return <button className={`btn ${cls}`} title={title} disabled={busy || disabled} onClick={async (e) => { e.stopPropagation(); setBusy(true); try { await onClick(); } catch (er) { toast(er.message, true); } finally { setBusy(false); } }}>{busy ? '…' : children}</button>;
}

// Signature pad (canvas → dataURL)
export function SignaturePad({ onChange }) {
  const ref = useRef(); const drawing = useRef(false);
  useEffect(() => { const c = ref.current; c.width = c.offsetWidth; c.height = c.offsetHeight; const x = c.getContext('2d'); x.lineWidth = 2; x.lineCap = 'round'; x.strokeStyle = '#0B3C6F'; }, []);
  const pos = (e) => { const r = ref.current.getBoundingClientRect(); const p = e.touches ? e.touches[0] : e; return [p.clientX - r.left, p.clientY - r.top]; };
  const down = (e) => { drawing.current = true; const x = ref.current.getContext('2d'); x.beginPath(); x.moveTo(...pos(e)); };
  const move = (e) => { if (!drawing.current) return; const x = ref.current.getContext('2d'); x.lineTo(...pos(e)); x.stroke(); };
  const up = () => { if (drawing.current) { drawing.current = false; onChange(ref.current.toDataURL('image/png')); } };
  return <div><canvas ref={ref} className="sig" style={{ width: '100%' }} onMouseDown={down} onMouseMove={move} onMouseUp={up} onMouseLeave={up} onTouchStart={down} onTouchMove={move} onTouchEnd={up} /><button className="btn sm ghost" onClick={() => { const c = ref.current; c.getContext('2d').clearRect(0, 0, c.width, c.height); onChange(null); }}>Clear</button></div>;
}

// CSV / Excel paste import → array of objects (first row = headers)
export function parseTable(text) {
  const lines = text.trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];
  const sep = lines[0].includes('\t') ? '\t' : ',';
  const split = (l) => { const out = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === sep && !q) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out.map((x) => x.trim()); };
  const heads = split(lines[0]).map((h) => h.replace(/\s+(\w)/g, (_, c) => c.toUpperCase()).replace(/^\w/, (c) => c.toLowerCase()).replace(/[^\w]/g, ''));
  return lines.slice(1).map((l) => Object.fromEntries(split(l).map((v, i) => [heads[i], v])));
}
export async function readFileText(file) { return await file.text(); }

export const waLink = (mobile, text) => `https://wa.me/91${String(mobile || '').replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(text || '')}`;
