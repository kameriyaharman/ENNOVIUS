const { Setting, Counter, Activity, Notification, User } = require('../models');
const defaults = require('./defaults');

async function getSetting(key) {
  const s = await Setting.findOne({ key }).lean();
  return s ? s.value : defaults[key];
}
async function setSetting(key, value) {
  await Setting.updateOne({ key }, { $set: { value } }, { upsert: true });
  return value;
}

function fy(date = new Date()) {
  const d = new Date(date);
  const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  return `${String(y).slice(2)}-${String(y + 1).slice(2)}`;
}

// format e.g. ENV/QT/{FY}/{####}
async function nextNumber(kind, { prefix = '', date = new Date(), tag = '' } = {}) {
  const numbering = await getSetting('numbering');
  const fmt = numbering?.[kind] || defaults.numbering[kind] || `${kind.toUpperCase()}-{####}`;
  const d = new Date(date);
  const yymm = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}`;
  const fy4 = fy(d).replace('-', '');
  const scope = fmt.includes('{FY}') || fmt.includes('{FY4}') ? fy(d) : fmt.includes('{YYMM}') ? yymm : 'all';
  const key = `${kind}:${prefix}:${scope}`;
  const c = await Counter.findOneAndUpdate({ key }, { $inc: { seq: 1 } }, { returnDocument: 'after', upsert: true });
  return fmt
    .replace('{FY4}', fy4)
    .replace('{FY}', fy(d))
    .replace('{TAG}', tag)
    .replace('{YYMM}', yymm)
    .replace('{PREFIX}', prefix)
    .replace(/\{(#+)\}/, (_, h) => String(c.seq).padStart(h.length, '0'));
}

async function log(req, action, entity, entityId, extra = {}) {
  try {
    const u = req?.user;
    await Activity.create({
      user: u?.name || extra.user || 'system', userId: u?._id, role: u?.role,
      action, entity, entityId: entityId ? String(entityId) : undefined,
      old: extra.old, new: extra.new, reason: extra.reason,
      ip: req?.ip, device: req?.headers?.['user-agent']?.slice(0, 120),
    });
  } catch (e) { console.error('activity log failed', e.message); }
}

// Outbox — WhatsApp Business API / SMTP get plugged in here (see README).
async function notify({ channel = 'inapp', to, subject, body, forUser, meta }) {
  const n = await Notification.create({ channel, to, subject, body, forUser, meta, status: channel === 'inapp' ? 'Delivered' : 'Queued' });
  if (channel === 'whatsapp' && process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID && to) {
    try {
      const r = await fetch(`https://graph.facebook.com/v19.0/${process.env.WHATSAPP_PHONE_ID}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ messaging_product: 'whatsapp', to: to.replace(/\D/g, ''), type: 'text', text: { body } }),
      });
      n.status = r.ok ? 'Sent' : 'Failed'; await n.save();
    } catch { n.status = 'Failed'; await n.save(); }
  }
  return n;
}
async function notifyRole(role, subject, body, meta) {
  const users = await User.find({ role, active: true }).select('_id').lean();
  await Promise.all(users.map((u) => notify({ forUser: u._id, subject, body, meta })));
}

// GST: CGST+SGST if place of supply is same state as company, else IGST.
async function gst(taxable, clientState) {
  const c = await getSetting('company');
  const same = (clientState || c.state).toLowerCase() === c.state.toLowerCase();
  const t = Math.round(taxable * 0.18);
  return same ? { cgst: Math.round(t / 2), sgst: t - Math.round(t / 2), igst: 0, total: taxable + t } : { cgst: 0, sgst: 0, igst: t, total: taxable + t };
}

const addMonths = (d, m) => { const x = new Date(d); x.setMonth(x.getMonth() + Number(m || 0)); return x; };
const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000);

module.exports = { getSetting, setSetting, nextNumber, log, notify, notifyRole, gst, fy, addMonths, daysBetween };
