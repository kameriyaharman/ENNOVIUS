import React, { useState } from 'react';
import { auth, post } from '../api';
import { useApp } from '../ui';

export default function Login({ onLogin, portal }) {
  const { toast } = useApp();
  const [id, setId] = useState('');
  const [pw, setPw] = useState('');
  const [remember, setRemember] = useState(true);
  const [otpMode, setOtpMode] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      let r;
      if (otpMode) {
        if (!otpSent) { const x = await post('/auth/otp', { mobile: id }); setOtpSent(true); toast(x.demoOtp ? `OTP sent (demo: ${x.demoOtp})` : 'OTP sent to your mobile'); setBusy(false); return; }
        r = await post('/auth/otp/verify', { mobile: id, otp, portal });
      } else r = await post('/auth/login', { id, password: pw, portal });
      auth.set(r.token, remember);
      await onLogin();
    } catch (e2) { setErr(e2.message); }
    setBusy(false);
  };

  return (
    <div className="login">
      <div className="l">
        <div className="brand"><div className="logo">E</div><div><b>ENNOVIUS</b><small style={{ color: '#bfe' }}>Ennovius Solutions Pvt. Ltd.</small></div></div>
        <div>
          <h1>{portal ? 'Client Portal' : 'Validation &\nCalibration CRM'}</h1>
          <p>{portal ? 'Download certificates, see due dates, approve quotations and raise requests — audit-ready records 24×7.' : 'Leads · Jobs · Certificates · Due reminders — one system for the whole team.'}</p>
        </div>
        <div className="stats">
          <div><b>HVAC</b>Validation</div><div><b>Calibration</b>Instruments</div><div><b>Mapping</b>Temp & RH</div><div><b>CSV / PLC</b>Validation</div>
        </div>
      </div>
      <div className="r">
        <form className="box card" style={{ padding: 26 }} onSubmit={submit}>
          <h2 style={{ fontSize: 20 }}>Sign in</h2>
          <p className="muted" style={{ marginTop: -4 }}>{portal ? 'Use the login given by Ennovius' : 'Use your company login'}</p>
          {!portal && <label className="f" style={{ marginBottom: 10 }}><span>Login as</span><select className="in" disabled><option>Staff (Admin / Sales / Ops / QA / Accounts)</option></select></label>}
          <label className="f" style={{ marginBottom: 10 }}><span>{otpMode ? 'Mobile number' : 'Email or mobile'}</span><input className="in" value={id} onChange={(e) => setId(e.target.value)} autoFocus required /></label>
          {!otpMode && <label className="f" style={{ marginBottom: 10 }}><span>Password</span><input className="in" type="password" value={pw} onChange={(e) => setPw(e.target.value)} required /></label>}
          {otpMode && otpSent && <label className="f" style={{ marginBottom: 10 }}><span>OTP</span><input className="in" value={otp} onChange={(e) => setOtp(e.target.value)} required /></label>}
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
            <label className="small"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Remember me</label>
            <a className="small" onClick={() => toast('Ask your Super Admin to reset your password from Users & Roles.')}>Forgot password?</a>
          </div>
          {err && <div className="alert danger">{err}</div>}
          <button className="btn pri" style={{ width: '100%', justifyContent: 'center', padding: 10 }} disabled={busy}>{busy ? 'Please wait…' : otpMode ? (otpSent ? 'Verify & login' : 'Send OTP') : 'Login'}</button>
          <div className="muted small" style={{ textAlign: 'center', margin: '12px 0' }}>— or —</div>
          <button type="button" className="btn" style={{ width: '100%', justifyContent: 'center' }} onClick={() => { setOtpMode(!otpMode); setOtpSent(false); setErr(''); }}>{otpMode ? 'Login with password' : 'Login with OTP on mobile'}</button>
          <div style={{ textAlign: 'center', marginTop: 16 }} className="small">{portal ? <a href="/login">Ennovius staff? Open CRM →</a> : <a href="/portal">Client? Open Client Portal →</a>}</div>
          <p className="small muted" style={{ marginTop: 14 }}>Session times out after 30 min of inactivity. 5 wrong passwords lock the account.</p>
        </form>
      </div>
    </div>
  );
}
