// Test-template calculations. The mobile app runs the same maths for instant
// feedback; the server re-runs it on submit so the stored result is authoritative.

const ISO_LIMITS = { // particles / m3  (ISO 14644-1:2015, Table 1)
  'ISO 5': { '0.5': 3520, '5.0': null },
  'ISO 6': { '0.5': 35200, '5.0': 293 },
  'ISO 7': { '0.5': 352000, '5.0': 2930 },
  'ISO 8': { '0.5': 3520000, '5.0': 29300 },
};
const ACPH_MIN = { 'ISO 5': 0, 'ISO 6': 30, 'ISO 7': 20, 'ISO 8': 10 };

// ISO 14644-1:2015 Table A.1 – minimum sampling locations by area (m2)
const LOC_TABLE = [[2, 1], [4, 2], [6, 3], [8, 4], [10, 5], [24, 6], [28, 7], [32, 8], [36, 9], [52, 10], [56, 11], [64, 12], [68, 13], [72, 14], [76, 15], [104, 16], [108, 17], [116, 18], [148, 19], [156, 20], [192, 21], [232, 22], [276, 23], [352, 24], [436, 25], [636, 26], [1000, 27]];
function minLocations(area) {
  const a = Number(area) || 0;
  if (a <= 0) return 1;
  for (const [max, n] of LOC_TABLE) if (a <= max) return n;
  return Math.ceil(27 * (a / 1000));
}

const num = (v) => (v === '' || v === null || v === undefined ? NaN : Number(v));
const avg = (arr) => { const v = arr.map(num).filter((x) => !isNaN(x)); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : 0; };
const r = (x, d = 2) => Math.round(x * 10 ** d) / 10 ** d;

const calcs = {
  // Air velocity & ACPH. data: { filters:[{id, areaFt2, readings:[fpm]}], roomVolume (m3), isoClass, equipment:bool, limits }
  velocity(data, lim = {}) {
    const filters = (data.filters || []).map((f) => {
      const a = avg(f.readings || []);
      return { id: f.id, avg: r(a, 1), cfm: r(a * (num(f.areaFt2) || 0), 1), mps: r(a * 0.00508, 3) };
    });
    const totalCfm = r(filters.reduce((s, f) => s + f.cfm, 0), 1);
    const volFt3 = (num(data.roomVolume) || 0) * 35.3147;
    const acph = volFt3 ? r((totalCfm * 60) / volFt3, 1) : null;
    if (data.equipment || data.isoClass === 'ISO 5') {
      // unidirectional flow (LAF / BSC / ISO 5): average velocity per filter in ft/min
      const lo = lim.velFpmMin ?? 72, hi = lim.velFpmMax ?? 108;
      const pass = filters.length > 0 && filters.every((f) => f.avg >= lo && f.avg <= hi);
      return { filters, totalCfm, acph, unidirectional: true, limit: lim.velLabel || `${lo}–${hi} ft/min`, pass };
    }
    const min = lim.acphMin?.[data.isoClass] ?? ACPH_MIN[data.isoClass] ?? 20;
    return { filters, totalCfm, acph, limit: `≥ ${min} ACPH`, pass: acph !== null && acph >= min };
  },

  // PAO filter leak. data: { upstream, filters:[{id, leak, retest}] }
  pao(data, lim = {}) {
    const limit = lim.maxLeak ?? 0.01;
    const filters = (data.filters || []).map((f) => {
      const first = num(f.leak);
      const re = num(f.retest);
      const finalLeak = !isNaN(re) ? re : first;
      return { id: f.id, leak: first, retest: isNaN(re) ? null : re, final: finalLeak, pass: finalLeak <= limit, repaired: !isNaN(re) && first > limit };
    });
    return { filters, limit: `≤ ${limit} %`, upstream: num(data.upstream), repaired: filters.filter((f) => f.repaired).length, pass: filters.length > 0 && filters.every((f) => f.pass) };
  },

  // Non-viable particle count. data: { area, isoClass, locations:[{id, p05, p50}] }
  nvpc(data, lim = {}) {
    const table = lim.isoTable || ISO_LIMITS;
    const L = table[data.isoClass] || ISO_LIMITS['ISO 8'];
    const locs = data.locations || [];
    const max05 = Math.max(0, ...locs.map((l) => num(l.p05) || 0));
    const max50 = Math.max(0, ...locs.map((l) => num(l.p50) || 0));
    const required = minLocations(data.area);
    const enough = locs.length >= required;
    const pass = enough && max05 <= L['0.5'] && (L['5.0'] == null || max50 <= L['5.0']);
    const max10 = Math.max(0, ...locs.map((l) => num(l.p10) || 0));
    return { max10, requiredLocations: required, locations: locs.length, max05, max50, limit05: L['0.5'], limit50: L['5.0'], enoughLocations: enough, pass };
  },

  // Recovery: data: { minutes }
  recovery(data, lim = {}) {
    const max = lim.maxMinutes ?? 15;
    const m = num(data.minutes);
    return { minutes: m, rows: data.rows || [], limit: `NMT ${max} Min.`, pass: !isNaN(m) && m <= max };
  },

  // Differential pressure: data: { pairs:[{from,to,pa}] }
  dp(data, lim = {}) {
    const min = lim.minPa ?? 10;
    const pairs = (data.pairs || []).map((p) => ({ ...p, pa: num(p.pa), pass: num(p.pa) >= min }));
    return { pairs, limit: `≥ ${min} Pa`, pass: pairs.length > 0 && pairs.every((p) => p.pass) };
  },

  // Lux & sound: data: { lux:[...], sound:[...] }
  luxsound(data, lim = {}) {
    const luxMin = lim.luxMin ?? 300, soundMax = lim.soundMax ?? 75;
    const lux = avg(data.lux || []), sound = Math.max(0, ...(data.sound || []).map((x) => num(x) || 0));
    return { luxAvg: r(lux, 0), soundMax: sound, limit: `Lux ≥ ${luxMin}, Sound ≤ ${soundMax} dB`, pass: lux >= luxMin && sound <= soundMax };
  },

  // Calibration (Ennovius CALIBRATION REPORT formats). data: { mode, unit, fullScale, accuracyPct | toleranceAbs, points, outcome }
  //  mode 'single' : points [{ up: UUC, std }]                       — temperature indicator, IR gun, controller…
  //  mode 'updown' : points [{ up, std, down, stdDown }]             — pressure / magnehelic gauges (ascending + descending)
  //  mode 'switch' : points [{ set, reset }]                         — pressure switch (set / reset point)
  //  error = | UUC reading − standard reading |
  calibration(data, lim = {}) {
    const fs = num(data.fullScale);
    const tol = !isNaN(num(data.toleranceAbs)) ? num(data.toleranceAbs) : r(((num(data.accuracyPct) || 0) * (fs || 0)) / 100, 4);
    const has = (v) => v !== undefined && v !== null && v !== '';
    const mode = data.mode || lim.mode || ((data.points || []).some((p) => has(p.down)) ? 'updown' : (data.points || []).some((p) => has(p.set)) ? 'switch' : 'single');
    const ok = (e) => !isNaN(e) && (!tol || e <= tol + 1e-9);
    let points;
    if (mode === 'switch') {
      points = (data.points || []).map((p) => {
        const set = num(p.set), reset = num(p.reset);
        const err = isNaN(set) || isNaN(reset) ? NaN : Math.abs(set - reset);
        return { set: isNaN(set) ? null : set, reset: isNaN(reset) ? null : reset, error: isNaN(err) ? null : r(err, 4), pass: !isNaN(err) };
      });
    } else {
      points = (data.points || []).map((p) => {
        const std = num(p.std), up = num(p.up), down = num(p.down);
        const stdDown = has(p.stdDown) ? num(p.stdDown) : std;
        const errUp = isNaN(up) || isNaN(std) ? NaN : Math.abs(up - std);
        const errDown = mode === 'updown' && !isNaN(down) && !isNaN(stdDown) ? Math.abs(down - stdDown) : NaN;
        const err = Math.max(isNaN(errUp) ? 0 : errUp, isNaN(errDown) ? 0 : errDown);
        const pass = ok(errUp) && (mode !== 'updown' || isNaN(down) || ok(errDown));
        return { std: isNaN(std) ? null : std, up: isNaN(up) ? null : up, down: isNaN(down) ? null : down, stdDown: isNaN(stdDown) ? null : stdDown,
          errUp: isNaN(errUp) ? null : r(errUp, 4), errDown: isNaN(errDown) ? null : r(errDown, 4), error: r(err, 4), pass };
      });
    }
    const pass = points.length > 0 && points.every((p) => p.pass);
    return { mode, unit: data.unit || lim.unit || '', tolerance: tol, points, maxError: r(Math.max(0, ...points.map((p) => p.error || 0)), 4),
      outcome: data.outcome || (pass ? 'Pass' : 'Fail'), pass: data.outcome === 'Adjusted' ? true : data.outcome === 'Fail' ? false : pass };
  },

  // Generic parameter checks (compressed air, pure steam): data: { checks:[{param, value, limit, op:'<=|>=' }] }
  checks(data, lim = {}) {
    const defaults = lim.checks || [];
    const checks = (data.checks && data.checks.length ? data.checks : defaults).map((c) => {
      const v = num(c.value), l = num(c.limit);
      const pass = isNaN(v) ? false : c.op === '>=' ? v >= l : v <= l;
      return { ...c, value: v, limit: l, pass };
    });
    return { checks, pass: checks.length > 0 && checks.every((c) => c.pass) };
  },

  // Temp & RH mapping / thermal validation (Val-Room Mapping, Val-Equipment, Val-Autoclave formats).
  // Legacy summary: data: { range:{tMin,tMax,rhMin,rhMax}, loggers:[{id, min, max, avg, rhMin, rhMax}] }
  // Raw data:       data: { format:'room'|'equipment'|'autoclave', range, interval (min), setPoint,
  //                         loggers:[{pos, id, serial, certNo, ch, level}],
  //                         cycles:[{ type, date, endDate, start, end, sterStart, sterEnd,
  //                                   channels:['P1',…], rows:[[time, v1, v2…]], rhRows:[[time, rh1…]],
  //                                   events:[{desc, date, time}], minutes, recoverMin }] }
  mapping(data, lim = {}) {
    const format = data.format || lim.format || 'room';
    const rg = { tMin: lim.tMin ?? 2, tMax: lim.tMax ?? 8, rhMin: lim.rhMin, rhMax: lim.rhMax, ...(data.range || {}) };
    const tMin = num(rg.tMin), tMax = num(rg.tMax), rhMin = num(rg.rhMin), rhMax = num(rg.rhMax);
    if (!(data.cycles || []).some((c) => (c.rows || []).length || (c.events || []).length)) {
      const loggers = (data.loggers || []).map((l) => {
        const ex = num(l.min) < tMin || num(l.max) > tMax ||
          (!isNaN(rhMax) && num(l.rhMax) > rhMax) || (!isNaN(rhMin) && num(l.rhMin) < rhMin);
        return { ...l, excursion: !!ex };
      });
      const excursions = loggers.filter((l) => l.excursion).length;
      return { format, loggers, range: rg, excursions, overallMin: Math.min(...loggers.map((l) => num(l.min))), overallMax: Math.max(...loggers.map((l) => num(l.max))), pass: loggers.length > 0 && excursions === 0 };
    }
    const sec = (t) => { const m = String(t || '').match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/); return m ? +m[1] * 3600 + +m[2] * 60 + +(m[3] || 0) : NaN; };
    const zRef = num(lim.tRef ?? data.tRef ?? 121), z = num(lim.z ?? data.z ?? 10);
    const dt = num(data.interval) || 1; // minutes between readings
    const statsOf = (rows, chs) => chs.map((ch, i) => {
      const v = rows.map((row) => num(row[i + 1])).filter((x) => !isNaN(x));
      if (!v.length) return { ch, min: null, max: null, avg: null, diff: null };
      const mn = Math.min(...v), mx = Math.max(...v);
      return { ch, min: r(mn, 1), max: r(mx, 1), avg: r(v.reduce((a, b) => a + b, 0) / v.length, 1), diff: r(mx - mn, 1) };
    });
    const pick = (arr, k, f) => arr.filter((x) => x[k] !== null).reduce((a, b) => (!a || f(b[k], a[k]) ? b : a), null);
    const cycles = (data.cycles || []).map((cy) => {
      if ((cy.events || []).length && !(cy.rows || []).length) {
        return { type: cy.type, event: true, events: cy.events, minutes: cy.minutes, recoverMin: cy.recoverMin, pass: cy.ok !== false };
      }
      const chs = cy.channels || [];
      let rows = cy.rows || [];
      const hold = format === 'autoclave' && cy.sterStart && cy.sterEnd;
      if (hold) { const a = sec(cy.sterStart), b = sec(cy.sterEnd); rows = rows.filter((row) => { const t = sec(row[0]); return t >= a && t <= b; }); }
      const stats = statsOf(rows, chs);
      const rhStats = (cy.rhRows || []).length ? statsOf(cy.rhRows, cy.rhChannels || chs) : [];
      const vals = stats.filter((x) => x.min !== null);
      const overallMin = vals.length ? Math.min(...vals.map((x) => x.min)) : null, overallMax = vals.length ? Math.max(...vals.map((x) => x.max)) : null;
      // F0 = Σ Δt·10^((T−121)/Z), each step rounded to 2 decimals (as in Ennovius F0 sheet: =ROUND(0.08*(10^((T-121)/10)),2), Δt 0.08 min for 5 s)
      const f0 = format === 'autoclave' ? chs.map((ch, i) => ({ ch, f0: r(rows.reduce((acc, row) => { const t = num(row[i + 1]); return isNaN(t) ? acc : acc + r(dt * 10 ** ((t - zRef) / z), 2); }, 0), 2) })) : [];
      const exT = vals.filter((x) => (!isNaN(tMin) && x.min < tMin) || (!isNaN(tMax) && x.max > tMax)).map((x) => x.ch);
      const exRH = rhStats.filter((x) => x.min !== null && ((!isNaN(rhMin) && x.min < rhMin) || (!isNaN(rhMax) && x.max > rhMax))).map((x) => x.ch);
      // F0 acceptance: NLT the sterilization hold time in minutes (15 min hold → F0 ≥ 15), unless set explicitly
      const holdMin = hold ? r((sec(cy.sterEnd) - sec(cy.sterStart)) / 60, 1) : NaN;
      const f0Min = format !== 'autoclave' ? NaN : !isNaN(num(data.f0Min)) ? num(data.f0Min) : !isNaN(num(data.sterMinutes)) ? num(data.sterMinutes) : !isNaN(holdMin) && holdMin > 0 ? holdMin : num(lim.f0Min);
      const f0Fail = !isNaN(f0Min) && f0.some((x) => x.f0 < f0Min);
      return {
        type: cy.type, readings: rows.length, stats, rhStats, overallMin, overallMax,
        hot: pick(stats, 'avg', (a, b) => a > b), cold: pick(stats, 'avg', (a, b) => a < b),
        minAt: pick(stats, 'min', (a, b) => a < b), maxAt: pick(stats, 'max', (a, b) => a > b),
        rhMinAt: pick(rhStats, 'min', (a, b) => a < b), rhMaxAt: pick(rhStats, 'max', (a, b) => a > b),
        avgMin: vals.length ? r(vals.reduce((a, x) => a + x.min, 0) / vals.length, 1) : null, avgMax: vals.length ? r(vals.reduce((a, x) => a + x.max, 0) / vals.length, 1) : null,
        f0, minF0: f0.length ? Math.min(...f0.map((x) => x.f0)) : null, f0Min: isNaN(f0Min) ? null : f0Min, f0Low: f0.filter((x) => !isNaN(f0Min) && x.f0 < f0Min).map((x) => x.ch),
        excursions: exT.length + exRH.length, excursionAt: [...exT, ...exRH, ...(f0Fail ? f0.filter((x) => x.f0 < f0Min).map((x) => `${x.ch} (F0)`) : [])], pass: vals.length > 0 && !exT.length && !exRH.length && !f0Fail,
      };
    });
    const excursions = cycles.reduce((a, c) => a + (c.excursions || 0), 0);
    const first = cycles.find((c) => !c.event) || {};
    return { format, range: rg, cycles, excursions, overallMin: first.overallMin, overallMax: first.overallMax,
      loggers: (first.stats || []).map((x) => ({ id: x.ch, pos: x.ch, min: x.min, max: x.max, avg: x.avg, excursion: (first.excursionAt || []).includes(x.ch) })),
      pass: cycles.length > 0 && cycles.every((c) => c.pass) };
  },

  // CSV / PLC checklist: data: { items:[{text, ok}] }
  checklist(data) {
    const items = data.items || [];
    return { total: items.length, ok: items.filter((i) => i.ok).length, pass: items.length > 0 && items.every((i) => i.ok) };
  },
};

function runCalc(calcName, data, limits) {
  const fn = calcs[calcName];
  if (!fn) return { pass: !!data?.pass };
  try { return fn(data || {}, limits || {}); } catch (e) { return { error: e.message, pass: false }; }
}

module.exports = { runCalc, minLocations, ISO_LIMITS, ACPH_MIN };
