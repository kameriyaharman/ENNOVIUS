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
  // daily automations at 07:00 IST (01:30 UTC) + once on boot
  cron.schedule('30 1 * * *', () => dailyRun().then((r) => console.log('daily run', r)).catch(console.error));
  dailyRun().then((r) => console.log('boot run', r)).catch(console.error);
  app.listen(PORT, () => console.log(`Ennovius CRM on :${PORT}`));
}).catch((e) => { console.error('Mongo connection failed', e.message); process.exit(1); });
