require('dotenv').config();
const path = require('path');
const fs = require('fs');
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
const cron = require('node-cron');
const api = require('./routes');
const { dailyRun } = require('./services/automation');

const app = express();
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
app.use(cors({ origin: true, exposedHeaders: ['x-token'] }));
app.use(compression());
app.use(express.json({ limit: '15mb' }));
app.use(morgan('tiny'));

// ---- Android app (APK) download, stored in MongoDB GridFS ----
const { authenticate, roles } = require('./auth');
const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'apps' });
app.post('/api/admin/app-upload', authenticate, roles('admin'), async (req, res, next) => {
  try {
    const name = String(req.query.name || 'ennovius-field.apk').replace(/[^\w.-]/g, '_');
    const old = await bucket().find({ filename: name }).toArray();
    await new Promise((ok, fail) => req.pipe(bucket().openUploadStream(name, { metadata: { version: req.query.version || '' } })).on('finish', ok).on('error', fail));
    for (const f of old) await bucket().delete(f._id);
    res.json({ ok: true, name });
  } catch (e) { next(e); }
});
app.get(['/download/android', '/download/ennovius-field.apk'], async (req, res) => {
  const f = (await bucket().find({ filename: 'ennovius-field.apk' }).sort({ uploadDate: -1 }).limit(1).toArray())[0];
  if (!f) return res.status(404).send('App not uploaded yet');
  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader('Content-Disposition', 'attachment; filename="Ennovius-Field.apk"');
  res.setHeader('Content-Length', f.length);
  bucket().openDownloadStream(f._id).pipe(res);
});

app.use('/api', api);
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// CRM web + client portal + public verify page (React SPA)
const dist = path.join(__dirname, '..', '..', 'web', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { index: false, maxAge: '1h' }));
  app.get(/^\/(?!api).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
} else {
  app.get('/', (req, res) => res.send('Ennovius CRM API is running. Web build not found.'));
}

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || (err.name === 'ValidationError' || err.name === 'CastError' ? 400 : 500);
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Server error — please try again' : err.message });
});

const PORT = process.env.PORT || 4000;
const MONGO = process.env.MONGO_URL || process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/ennovius';

mongoose.connect(MONGO, { dbName: process.env.MONGO_DB || 'ennovius' }).then(async () => {
  console.log('MongoDB connected');
  const { User, Setting, Lead, Invoice } = require('./models');
  // RESEED=<tag>: wipe and reload sample data once per tag (for demo environments only — never set on live data)
  if (process.env.RESEED && !(await Setting.exists({ key: 'reseed', value: process.env.RESEED }))) {
    console.log('RESEED requested → dropping database'); await mongoose.connection.dropDatabase();
    await Setting.create({ key: 'reseed', value: process.env.RESEED });
  }
  const seeded = await Setting.exists({ key: 'seeded' });
  if (!seeded && process.env.SEED !== '0') {
    // a previous seed that crashed half-way leaves partial demo data → start clean (only if it is clearly not live data)
    if ((await User.countDocuments()) > 0 && (await Lead.countDocuments()) < 50 && (await Invoice.countDocuments()) < 20) {
      console.log('Partial demo data found → resetting'); await mongoose.connection.dropDatabase();
    }
    if ((await User.countDocuments()) === 0) {
      console.log('Empty database → seeding sample data');
      await require('./seed').seed();
      await Setting.create({ key: 'seeded', value: new Date() });
    }
  }
  // one-time, additive: give older certificates a report no. (one per job + AHU / equipment)
  {
    const { Certificate, Asset } = require('./models');
    const { nextNumber } = require('./services/core');
    const legacy = await Certificate.find({ reportNo: { $in: [null, ''] } }).sort({ issueDate: 1 }).lean();
    const nos = {};
    for (const c of legacy) {
      const a = await Asset.findById(c.asset).lean();
      const group = a && a.type === 'Room' && a.ahu ? a.ahu : (a?.tag || c.assetTag || 'ITEM');
      const k = `${c.job}|${group}`;
      if (!nos[k]) nos[k] = await nextNumber('report', { date: c.issueDate || new Date(), tag: String(group).replace(/\s+/g, '-') });
      await Certificate.updateOne({ _id: c._id }, { reportNo: nos[k], reportGroup: group });
    }
    if (legacy.length) console.log(`report numbers given to ${legacy.length} older certificates`);
  }
  // additive: new report-format templates (calibration modes, pressure switch, equipment & autoclave mapping) for saved settings
  {
    const { Setting } = require('./models');
    const defs = require('./services/defaults');
    const st = await Setting.findOne({ key: 'templates' }).lean();
    if (st && Array.isArray(st.value)) {
      let changed = 0;
      const list = st.value.map((t) => {
        const d = defs.templates.find((x) => x.code === t.code);
        if (!d) return t;
        const lim = { ...(d.limits || {}), ...(t.limits || {}) };
        const missing = Object.keys(d.limits || {}).some((k) => !(t.limits || {}).hasOwnProperty(k));
        if (missing) { changed++; return { ...t, limits: lim }; }
        return t;
      });
      for (const d of defs.templates) if (!list.some((t) => t.code === d.code)) { list.push(d); changed++; }
      if (changed) { await Setting.updateOne({ key: 'templates' }, { $set: { value: list } }); console.log(`templates updated (${changed})`); }
    }
    const sv = await Setting.findOne({ key: 'services' }).lean();
    if (sv && Array.isArray(sv.value)) { const add = defs.services.filter((x) => !sv.value.includes(x)); if (add.length) await Setting.updateOne({ key: 'services' }, { $set: { value: [...sv.value, ...add] } }); }
    const co = await Setting.findOne({ key: 'company' }).lean();
    if (co?.value && co.value.phone === '+91-9970406080') await Setting.updateOne({ key: 'company' }, { $set: { 'value.phone': defs.company.phone } });
    const nb = await Setting.findOne({ key: 'numbering' }).lean();
    if (nb && nb.value) { const miss = Object.keys(defs.numbering).filter((k) => !nb.value[k]); if (miss.length) await Setting.updateOne({ key: 'numbering' }, { $set: Object.fromEntries(miss.map((k) => [`value.${k}`, defs.numbering[k]])) }); }
  }
  // daily automations at 07:00 IST (01:30 UTC) + once on boot
  cron.schedule('30 1 * * *', () => dailyRun().then((r) => console.log('daily run', r)).catch(console.error));
  dailyRun().then((r) => console.log('boot run', r)).catch(console.error);
  app.listen(PORT, () => console.log(`Ennovius CRM on :${PORT}`));
}).catch((e) => { console.error('Mongo connection failed', e.message); process.exit(1); });
