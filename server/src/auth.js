const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { User } = require('./models');
const { log, notifyRole } = require('./services/core');

const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const SESSION_MIN = Number(process.env.SESSION_MINUTES || 30);

// Access matrix from the design doc (page 4). full = add/edit, view = read only, own = own records only.
const MATRIX = {
  leads:        { admin: 'full', sales: 'own' },
  surveys:      { admin: 'full', sales: 'full', ops: 'view' },
  quotations:   { admin: 'full', sales: 'full', ops: 'view', accounts: 'view', client: 'own' },
  clients:      { admin: 'full', sales: 'full', ops: 'view', engineer: 'view', qa: 'view', accounts: 'view', client: 'own' },
  assets:       { admin: 'full', sales: 'view', ops: 'full', engineer: 'full', qa: 'view', client: 'own' },
  workorders:   { admin: 'full', sales: 'view', ops: 'full', engineer: 'view', qa: 'view', accounts: 'view', client: 'own' },
  jobs:         { admin: 'full', sales: 'view', ops: 'full', engineer: 'own', qa: 'full', accounts: 'view' },
  refinstruments: { admin: 'full', ops: 'view', engineer: 'view', qa: 'full' },
  kits:         { admin: 'full', ops: 'full', engineer: 'view', qa: 'full' },
  certificates: { admin: 'full', sales: 'view', ops: 'view', engineer: 'own', qa: 'full', accounts: 'view', client: 'own' },
  due:          { admin: 'full', sales: 'full', ops: 'full', qa: 'view', client: 'own' },
  invoices:     { admin: 'full', sales: 'view', accounts: 'full', client: 'own' },
  payments:     { admin: 'full', accounts: 'full', client: 'own' },
  proformas:    { admin: 'full', sales: 'full', accounts: 'full' },
  purchaseorders: { admin: 'full', ops: 'full', accounts: 'full' },
  ledger:       { admin: 'view', accounts: 'view', sales: 'view' },
  amc:          { admin: 'full', sales: 'full', ops: 'view', accounts: 'view' },
  expenses:     { admin: 'full', ops: 'full', engineer: 'own', accounts: 'full' },
  documents:    { admin: 'full', sales: 'view', ops: 'view', engineer: 'view', qa: 'full', accounts: 'view' },
  requests:     { admin: 'full', sales: 'full', ops: 'full', client: 'own', engineer: 'own' },
  users:        { admin: 'full', ops: 'view' },
  settings:     { admin: 'full', qa: 'view', sales: 'view', ops: 'view', accounts: 'view', engineer: 'view' },
  activity:     { admin: 'view', qa: 'view' },
  analytics:    { admin: 'view', accounts: 'view', sales: 'own' },
};

function sign(user) {
  return jwt.sign({ id: user._id, role: user.role, v: user.tokenVersion }, SECRET, { expiresIn: `${SESSION_MIN}m` });
}

async function authenticate(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : req.query.token;
  if (!token) return res.status(401).json({ error: 'Login required' });
  try {
    const p = jwt.verify(token, SECRET);
    const user = await User.findById(p.id).lean();
    if (!user || !user.active || user.tokenVersion !== p.v) return res.status(401).json({ error: 'Session ended — please login again' });
    req.user = user;
    // sliding session: hand back a fresh token so active users stay logged in
    res.setHeader('x-token', sign(user));
    next();
  } catch { return res.status(401).json({ error: 'Session expired — please login again' }); }
}

function access(resource, user) {
  if (!user) return null;
  return MATRIX[resource]?.[user.role] || null;
}
// need: 'view' | 'write'
function can(resource, need = 'view') {
  return (req, res, next) => {
    const a = access(resource, req.user);
    if (!a) return res.status(403).json({ error: 'Not allowed for your role' });
    if (need === 'write' && a === 'view') return res.status(403).json({ error: 'Read-only for your role' });
    req.access = a;
    next();
  };
}
const roles = (...r) => (req, res, next) => (r.includes(req.user.role) ? next() : res.status(403).json({ error: 'Not allowed for your role' }));

async function login(req, res) {
  const { portal, app } = req.body || {};
  // trim spaces that sneak in when credentials are copied from a PDF / WhatsApp
  const id = String(req.body?.id || '').trim();
  const password = String(req.body?.password || '').trim();
  if (!id || !password) return res.status(400).json({ error: 'Enter email/mobile and password' });
  const q = id.includes('@') ? { email: id.toLowerCase().trim() } : { mobile: id.replace(/\D/g, '').slice(-10) };
  const user = await User.findOne(q).select('+password');
  if (!user || !user.active) return res.status(401).json({ error: 'Wrong login or password' });
  if (user.lockedUntil && user.lockedUntil > new Date()) return res.status(423).json({ error: 'Account locked after 5 wrong attempts. Ask admin to unlock.' });
  const ok = await bcrypt.compare(password, user.password || '');
  if (!ok) {
    user.failedLogins += 1;
    if (user.failedLogins >= 5) {
      user.lockedUntil = new Date(Date.now() + 24 * 3600e3);
      await notifyRole('admin', 'Account locked', `${user.name} (${user.email || user.mobile}) locked after 5 wrong passwords.`);
      await log(req, 'Account locked', 'User', user._id, { user: user.name });
    }
    await user.save();
    return res.status(401).json({ error: `Wrong login or password (${Math.max(0, 5 - user.failedLogins)} tries left)` });
  }
  // platform rules from the design: engineers use the app only; clients use the portal only
  if (user.role === 'engineer' && !app) return res.status(403).json({ error: 'Field engineers use the mobile app. Web login is blocked.' });
  if (user.role === 'client' && !portal) return res.status(403).json({ error: 'Clients please use the Client Portal.' });
  if (user.role !== 'client' && portal) return res.status(403).json({ error: 'Staff please use the CRM login.' });
  if (app && user.role !== 'engineer' && user.role !== 'admin') return res.status(403).json({ error: 'The app is for field engineers.' });
  user.failedLogins = 0; user.lockedUntil = undefined; user.lastLogin = new Date();
  await user.save();
  req.user = user;
  await log(req, 'Login', 'User', user._id);
  const u = user.toObject(); delete u.password; delete u.otp;
  res.json({ token: sign(user), user: u });
}

// OTP login — SMS gateway plugs in at notify(); in demo mode OTP is returned when DEMO_OTP=1
async function requestOtp(req, res) {
  const mobile = String(req.body?.mobile || '').replace(/\D/g, '').slice(-10);
  const user = await User.findOne({ mobile });
  if (!user || !user.active) return res.status(404).json({ error: 'Mobile not registered' });
  const code = String(Math.floor(100000 + Math.random() * 900000));
  user.otp = { code: await bcrypt.hash(code, 8), expires: new Date(Date.now() + 5 * 60e3) };
  await user.save();
  const { notify } = require('./services/core');
  await notify({ channel: 'sms', to: mobile, body: `Your Ennovius CRM OTP is ${code}`, forUser: user._id });
  res.json({ ok: true, ...(process.env.DEMO_OTP === '1' ? { demoOtp: code } : {}) });
}
async function verifyOtp(req, res) {
  const mobile = String(req.body?.mobile || '').replace(/\D/g, '').slice(-10);
  const user = await User.findOne({ mobile }).select('+otp');
  if (!user?.otp?.code || user.otp.expires < new Date() || !(await bcrypt.compare(String(req.body.otp), user.otp.code))) return res.status(401).json({ error: 'Invalid or expired OTP' });
  req.body.password = undefined;
  user.otp = undefined; user.failedLogins = 0; user.lastLogin = new Date(); await user.save();
  const portal = !!req.body.portal, app = !!req.body.app;
  if (user.role === 'engineer' && !app) return res.status(403).json({ error: 'Field engineers use the mobile app.' });
  if (user.role === 'client' && !portal) return res.status(403).json({ error: 'Clients please use the Client Portal.' });
  req.user = user; await log(req, 'Login (OTP)', 'User', user._id);
  const u = user.toObject(); delete u.password; delete u.otp;
  res.json({ token: sign(user), user: u });
}

module.exports = { authenticate, can, roles, access, login, requestOtp, verifyOtp, sign, MATRIX };
