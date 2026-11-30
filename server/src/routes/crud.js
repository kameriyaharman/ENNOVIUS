const express = require('express');
const { can, access } = require('../auth');
const { log } = require('../services/core');

const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Generic list/get/create/update/delete with role-based scoping and audit trail.
function crud(Model, resource, o = {}) {
  const r = express.Router();
  const scope = (req) => (o.scope ? o.scope(req) : {}) || {};
  const pop = (q) => { (o.populate || []).forEach((p) => q.populate(p)); return q; };

  r.get('/', can(resource), ah(async (req, res) => {
    const f = { ...scope(req) };
    const { q, limit = 500, sort, ...rest } = req.query;
    for (const [k, v] of Object.entries(rest)) {
      if (k === 'token' || v === '' || v === undefined) continue;
      if (k.endsWith('_from')) { f[k.slice(0, -5)] = { ...(f[k.slice(0, -5)] || {}), $gte: new Date(v) }; continue; }
      if (k.endsWith('_to')) { f[k.slice(0, -3)] = { ...(f[k.slice(0, -3)] || {}), $lte: new Date(v) }; continue; }
      if (f[k] !== undefined && typeof f[k] !== 'object') continue; // scope wins
      f[k] = String(v).includes(',') ? { $in: String(v).split(',') } : v;
    }
    if (q && o.search) f.$or = o.search.map((s) => ({ [s]: { $regex: String(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } }));
    const rows = await pop(Model.find(f).sort(sort || o.sort || { createdAt: -1 }).limit(Math.min(Number(limit), 2000))).lean({ virtuals: true });
    res.json(rows);
  }));

  r.get('/:id', can(resource), ah(async (req, res) => {
    const d = await pop(Model.findOne({ _id: req.params.id, ...scope(req) })).lean({ virtuals: true });
    if (!d) return res.status(404).json({ error: 'Not found' });
    res.json(d);
  }));

  r.post('/', can(resource, 'write'), ah(async (req, res) => {
    if (req.user.role === 'client' && !o.clientCanCreate) return res.status(403).json({ error: 'Read-only' });
    let body = { ...req.body };
    delete body._id;
    if (o.beforeCreate) body = (await o.beforeCreate(body, req)) || body;
    const d = await Model.create({ ...body, ...(o.forceOnCreate ? o.forceOnCreate(req) : {}) });
    if (o.afterCreate) await o.afterCreate(d, req);
    await log(req, 'Create', Model.modelName, d._id, { new: o.logFields ? pick(d, o.logFields) : undefined });
    res.status(201).json(d);
  }));

  r.put('/:id', can(resource, 'write'), ah(async (req, res) => {
    if (req.user.role === 'client') return res.status(403).json({ error: 'Read-only' });
    const d = await Model.findOne({ _id: req.params.id, ...scope(req) });
    if (!d) return res.status(404).json({ error: 'Not found' });
    if (o.beforeUpdate) { const err = await o.beforeUpdate(d, req.body, req); if (err) return res.status(400).json({ error: err }); }
    const old = {};
    const body = { ...req.body }; delete body._id; delete body.createdAt; delete body.updatedAt; delete body.id;
    (o.readOnlyFields || []).forEach((k) => delete body[k]);
    for (const k of Object.keys(body)) {
      const before = JSON.stringify(d.get(k));
      d.set(k, body[k]);
      if (before !== JSON.stringify(d.get(k)) && !(o.noDiff || []).includes(k)) old[k] = before && before.length < 400 ? JSON.parse(before) : '(changed)';
    }
    if (o.beforeSave) await o.beforeSave(d, req);
    await d.save();
    const changed = Object.keys(old);
    if (changed.length) await log(req, 'Edit', Model.modelName, d._id, { old, new: pick(d, changed.filter((k) => !(o.noDiff || []).includes(k))), reason: req.body.reason });
    res.json(d);
  }));

  r.delete('/:id', can(resource, 'write'), ah(async (req, res) => {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Only Super Admin can delete' });
    const d = await Model.findById(req.params.id);
    if (!d) return res.status(404).json({ error: 'Not found' });
    await d.deleteOne();
    await log(req, 'Delete', Model.modelName, d._id, { old: d.toObject(), reason: req.query.reason });
    res.json({ ok: true });
  }));

  return r;
}

function pick(d, keys) {
  const o = {};
  keys.forEach((k) => { const v = d.get ? d.get(k) : d[k]; const s = JSON.stringify(v); o[k] = s && s.length < 400 ? v : '(changed)'; });
  return o;
}

module.exports = { crud, ah, access };
