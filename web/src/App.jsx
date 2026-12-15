import React, { useCallback, useEffect, useState } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { auth, get, post, setOnExpire } from './api';
import { Ctx, Toast, initials, useApp, dtt } from './ui';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Leads from './pages/Leads';
import Surveys from './pages/Surveys';
import { Quotations, QuotationEdit } from './pages/Quotations';
import { Clients, ClientProfile } from './pages/Clients';
import Assets from './pages/Assets';
import { WorkOrders, WorkOrderDetail } from './pages/WorkOrders';
import Schedule from './pages/Schedule';
import { Jobs, JobDetail } from './pages/Jobs';
import RefInstruments from './pages/RefInstruments';
import { QAQueue, QAReview } from './pages/QA';
import Certificates from './pages/Certificates';
import Due from './pages/Due';
import { Invoices, InvoiceDetail, Payments } from './pages/Invoices';
import AMC from './pages/AMC';
import Expenses from './pages/Expenses';
import { Ledger, PartyLedger, Proformas, ProformaDetail, PurchaseOrders, PurchaseOrderDetail } from './pages/Accounts';
import Documents from './pages/Documents';
import Users from './pages/Users';
import Settings from './pages/Settings';
import Analytics from './pages/Analytics';
import Activity from './pages/Activity';
import Requests from './pages/Requests';
import Portal from './pages/Portal';
import Verify from './pages/Verify';

const MENU = {
  admin: [
    ['MAIN', [['/', 'Dashboard']]],
    ['SALES', [['/leads', 'Leads & Enquiries', 'leads'], ['/surveys', 'Site Surveys'], ['/quotations', 'Quotations', 'quotes'], ['/clients', 'Clients'], ['/amc', 'AMC / Contracts']]],
    ['OPERATIONS', [['/workorders', 'Work Orders', 'wo'], ['/schedule', 'Schedule / Calendar'], ['/jobs', 'Jobs (Field)'], ['/assets', 'Client Assets']]],
    ['QUALITY', [['/qa', 'QA Review', 'qa'], ['/certificates', 'Certificates & Reports'], ['/refinstruments', 'Reference Instruments', 'ref'], ['/due', 'Due Reminders', 'due']]],
    ['ACCOUNTS', [['/invoices', 'Invoices', 'bill'], ['/proformas', 'Proforma Invoices'], ['/payments', 'Payments'], ['/ledger', 'Party Ledger & Statements'], ['/purchaseorders', 'Purchase Orders'], ['/expenses', 'Expenses & Claims', 'claims']]],
    ['ADMIN', [['/documents', 'Documents / SOP'], ['/requests', 'Client Requests', 'req'], ['/analytics', 'Analytics'], ['/users', 'Users & Roles'], ['/activity', 'Activity Log'], ['/settings', 'Settings']]],
  ],
  sales: [
    ['MAIN', [['/', 'Dashboard']]],
    ['SALES', [['/leads', 'Leads & Enquiries', 'leads'], ['/leads?follow=1', 'Follow-ups', 'follow'], ['/surveys', 'Site Surveys'], ['/quotations', 'Quotations', 'quotes'], ['/proformas', 'Proforma Invoices'], ['/clients', 'Clients'], ['/amc', 'AMC / Contracts'], ['/due', 'Due Reminders', 'due'], ['/requests', 'Client Requests', 'req']]],
    ['REPORTS', [['/analytics', 'Sales Report']]],
  ],
  ops: [
    ['MAIN', [['/', 'Dashboard']]],
    ['OPERATIONS', [['/workorders', 'Work Orders', 'wo'], ['/schedule', 'Schedule / Calendar'], ['/jobs', 'Jobs (Field)'], ['/assets', 'Client Assets'], ['/users', 'Engineers'], ['/refinstruments', 'Reference Instruments', 'ref'], ['/due', 'Due Reminders', 'due'], ['/expenses', 'Engineer Claims', 'claims'], ['/purchaseorders', 'Purchase Orders'], ['/requests', 'Client Requests', 'req'], ['/documents', 'Documents / SOP']]],
  ],
  qa: [
    ['MAIN', [['/', 'Dashboard']]],
    ['QUALITY', [['/qa', 'QA Review', 'qa'], ['/certificates', 'Certificates & Reports'], ['/refinstruments', 'Reference Instruments', 'ref'], ['/jobs', 'Jobs'], ['/settings', 'Test Templates'], ['/documents', 'Documents / SOP'], ['/activity', 'Audit Trail']]],
  ],
  accounts: [
    ['MAIN', [['/', 'Dashboard']]],
    ['ACCOUNTS', [['/invoices', 'Invoices', 'bill'], ['/proformas', 'Proforma Invoices'], ['/payments', 'Payments'], ['/invoices?status=Issued,Part Paid,Overdue', 'Outstanding'], ['/ledger', 'Party Ledger & Statements'], ['/purchaseorders', 'Purchase Orders'], ['/expenses', 'Expenses & Claims', 'claims'], ['/clients', 'Clients']]],
    ['REPORTS', [['/analytics', 'GST & P&L']]],
  ],
};

function Layout({ children }) {
  const { user, logout, counts } = useApp();
  const nav = useNavigate();
  const loc = useLocation();
  const [q, setQ] = useState('');
  const [res, setRes] = useState([]);
  const [notif, setNotif] = useState(null);
  const [menu, setMenu] = useState(false);
  useEffect(() => { if (q.length < 2) return setRes([]); const t = setTimeout(() => get(`/search?q=${encodeURIComponent(q)}`).then(setRes).catch(() => {}), 250); return () => clearTimeout(t); }, [q]);
  useEffect(() => { setRes([]); setQ(''); }, [loc.pathname]);
  const groups = MENU[user.role] || MENU.admin;
  const unread = (notif || []).filter((n) => !n.read).length;
  const openNotif = async () => { const n = await get('/notifications/mine'); setNotif(n); setMenu('n'); post('/notifications/read'); };
  return (
    <div className="app">
      <aside className="side">
        <div className="brand"><div className="logo">E</div><div><b>ENNOVIUS</b><small>Validation & Calibration CRM</small></div></div>
        {groups.map(([g, items]) => (
          <div key={g}>
            <div className="grp">{g}</div>
            {items.map(([to, label, cnt]) => (
              <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => (isActive && (to.includes('?') ? loc.search === to.slice(to.indexOf('?')) : !loc.search || !items.some((i) => i[0].startsWith(to + '?'))) ? 'active' : '')}>
                <span>{label}</span>{cnt && counts?.[cnt] ? <span className={`cnt ${cnt === 'ref' ? 'red' : ''}`}>{counts[cnt]}</span> : null}
              </NavLink>
            ))}
          </div>
        ))}
      </aside>
      <div className="main">
        <div className="top">
          <div className="search">
            <input placeholder="Search client, cert no, tag no, lead, invoice…" value={q} onChange={(e) => setQ(e.target.value)} />
            {res.length > 0 && <div className="results">{res.map((r, i) => <a key={i} onClick={() => nav(r.to)} href={r.to} onMouseDown={(e) => { e.preventDefault(); nav(r.to); }}><span className="b">{r.type}</span> {r.label}</a>)}</div>}
          </div>
          <div style={{ flex: 1 }} />
          <button className="btn ghost" onClick={openNotif} title="Notifications">🔔{counts?.unread ? <span className="b bad" style={{ marginLeft: 4 }}>{counts.unread}</span> : null}</button>
          <div style={{ textAlign: 'right', lineHeight: 1.2 }}><div className="bold">{user.name}</div><div className="small muted">{{ admin: 'Super Admin', sales: 'Sales Executive', ops: 'Operations Manager', qa: 'QA Reviewer', accounts: 'Accounts', engineer: 'Field Engineer' }[user.role]}</div></div>
          <div className="avatar" onClick={() => setMenu(menu === 'u' ? false : 'u')}>{initials(user.name)}</div>
          {menu === 'u' && <div className="card" style={{ position: 'absolute', right: 18, top: 56, width: 220, zIndex: 30 }}><a className="btn ghost" style={{ width: '100%' }} onClick={() => { setMenu(false); nav('/settings?tab=password'); }}>Change password</a><button className="btn ghost" style={{ width: '100%' }} onClick={logout}>Logout</button></div>}
          {menu === 'n' && <div className="card" style={{ position: 'absolute', right: 18, top: 56, width: 380, maxHeight: 460, overflow: 'auto', zIndex: 30 }} onMouseLeave={() => setMenu(false)}>
            <h3>Notifications</h3>{(notif || []).length === 0 && <div className="muted">No notifications</div>}
            {(notif || []).map((n) => <div key={n._id} style={{ padding: '7px 0', borderBottom: '1px solid var(--line)' }}><div className="bold small">{n.subject}</div><div className="small">{n.body}</div><div className="small muted">{dtt(n.createdAt)}</div></div>)}
          </div>}
          {unread > 0 && null}
        </div>
        {children}
      </div>
    </div>
  );
}

export default function App() {
  const [me, setMe] = useState(undefined);
  const [meta, setMeta] = useState(null);
  const [toastMsg, setToastMsg] = useState(null);
  const [counts, setCounts] = useState({});
  const nav = useNavigate();
  const loc = useLocation();
  const toast = useCallback((msg, err) => { setToastMsg({ msg, err }); setTimeout(() => setToastMsg(null), err ? 5500 : 3200); }, []);
  const load = useCallback(async () => {
    if (!auth.token) return setMe(null);
    try { const m = await get('/auth/me'); setMe(m); setMeta(await get('/meta')); } catch { setMe(null); }
  }, []);
  useEffect(() => { setOnExpire(() => { setMe(null); }); load(); }, [load]);
  const refreshCounts = useCallback(() => { if (me?.user && me.user.role !== 'client') get('/counts').then(setCounts).catch(() => {}); }, [me]);
  useEffect(() => { refreshCounts(); const t = setInterval(refreshCounts, 60000); return () => clearInterval(t); }, [refreshCounts, loc.pathname]);
  const logout = () => { auth.clear(); setMe(null); nav(loc.pathname.startsWith('/portal') ? '/portal' : '/login'); };

  if (loc.pathname.startsWith('/verify/')) return <Verify />;
  if (me === undefined) return <div className="empty">Loading…</div>;
  const ctx = { user: me?.user, perms: me?.perms || {}, client: me?.client, meta, toast, logout, reload: load, counts, refreshCounts, can: (r, w) => { const a = me?.perms?.[r]; return w ? a && a !== 'view' : !!a; } };

  if (loc.pathname.startsWith('/portal')) return <Ctx.Provider value={ctx}><Routes><Route path="/portal/*" element={<Portal onLogin={load} />} /></Routes><Toast t={toastMsg} /></Ctx.Provider>;
  if (!me) return <Ctx.Provider value={ctx}><Routes><Route path="*" element={<Login onLogin={load} />} /></Routes><Toast t={toastMsg} /></Ctx.Provider>;
  if (me.user.role === 'client') return <Navigate to="/portal" />;

  return (
    <Ctx.Provider value={ctx}>
      <Layout>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/login" element={<Navigate to="/" />} />
          <Route path="/leads" element={<Leads />} />
          <Route path="/surveys" element={<Surveys />} />
          <Route path="/quotations" element={<Quotations />} />
          <Route path="/quotations/:id" element={<QuotationEdit />} />
          <Route path="/clients" element={<Clients />} />
          <Route path="/clients/:id" element={<ClientProfile />} />
          <Route path="/assets" element={<Assets />} />
          <Route path="/workorders" element={<WorkOrders />} />
          <Route path="/workorders/:id" element={<WorkOrderDetail />} />
          <Route path="/schedule" element={<Schedule />} />
          <Route path="/jobs" element={<Jobs />} />
          <Route path="/jobs/:id" element={<JobDetail />} />
          <Route path="/refinstruments" element={<RefInstruments />} />
          <Route path="/qa" element={<QAQueue />} />
          <Route path="/qa/:id" element={<QAReview />} />
          <Route path="/certificates" element={<Certificates />} />
          <Route path="/due" element={<Due />} />
          <Route path="/invoices" element={<Invoices />} />
          <Route path="/invoices/:id" element={<InvoiceDetail />} />
          <Route path="/payments" element={<Payments />} />
          <Route path="/amc" element={<AMC />} />
          <Route path="/expenses" element={<Expenses />} />
          <Route path="/proformas" element={<Proformas />} />
          <Route path="/proformas/:id" element={<ProformaDetail />} />
          <Route path="/purchaseorders" element={<PurchaseOrders />} />
          <Route path="/purchaseorders/:id" element={<PurchaseOrderDetail />} />
          <Route path="/ledger" element={<Ledger />} />
          <Route path="/ledger/:id" element={<PartyLedger />} />
          <Route path="/documents" element={<Documents />} />
          <Route path="/requests" element={<Requests />} />
          <Route path="/users" element={<Users />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/analytics" element={<Analytics />} />
          <Route path="/activity" element={<Activity />} />
          <Route path="*" element={<div className="page"><h1>Page not found</h1></div>} />
        </Routes>
      </Layout>
      <Toast t={toastMsg} />
    </Ctx.Provider>
  );
}
