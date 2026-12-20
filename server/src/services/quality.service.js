// Quality acceptance and inspection/booking lag, from checks known at the cutoff.
import { diffDays } from '../utils/date.js';
import { massArray, cdfFromMass } from '../utils/stats.js';
import { knownReceipts } from './historical-state.service.js';

export function buildQualityModel(ds, cutoff, cfg) {
  const { list } = knownReceipts(ds, cutoff);
  const lvl = { sm: new Map(), s: new Map(), m: new Map(), g: { passed: 0, total: 0, n: 0 } };
  const bump = (map, key, p, t) => { const e = map.get(key) || { passed: 0, total: 0, n: 0 }; e.passed += p; e.total += t; e.n += 1; map.set(key, e); };
  const lagSamples = { all: [], byLane: new Map() };
  for (const x of list) {
    if (x.qc) {
      const p = x.qc.passed, t = x.qc.passed + x.qc.rejected;
      bump(lvl.sm, `${x.po.vendorId}|${x.line.rm}`, p, t); bump(lvl.s, x.po.vendorId, p, t); bump(lvl.m, x.line.rm, p, t);
      lvl.g.passed += p; lvl.g.total += t; lvl.g.n += 1;
    }
    if (x.usableDate) {
      const lag = Math.max(0, diffDays(x.usableDate, x.arrival));
      const lane = ds.vendors.get(x.po.vendorId)?.lane || 'Unknown';
      lagSamples.all.push(lag);
      if (!lagSamples.byLane.has(lane)) lagSamples.byLane.set(lane, []);
      lagSamples.byLane.get(lane).push(lag);
    }
  }
  const ok = (e) => e && e.n >= cfg.minQualityChecks && e.total > 0;
  const pick = (vendorId, rm) => {
    const a = lvl.sm.get(`${vendorId}|${rm}`), b = lvl.s.get(vendorId), c = lvl.m.get(rm);
    if (ok(a)) return { rate: a.passed / a.total, source: 'supplier+material', n: a.n };
    if (ok(b)) return { rate: b.passed / b.total, source: 'supplier', n: b.n };
    if (ok(c)) return { rate: c.passed / c.total, source: 'material', n: c.n };
    if (lvl.g.total > 0) return { rate: lvl.g.passed / lvl.g.total, source: 'global', n: lvl.g.n };
    return { rate: null, source: 'none', n: 0 }; // never assume 100% when there is no history
  };
  const lagMassCache = new Map();
  function lagMass(lane) {
    if (lagMassCache.has(lane)) return lagMassCache.get(lane);
    const lane_ = lagSamples.byLane.get(lane);
    const samples = lane_ && lane_.length >= cfg.minLagObservations ? lane_ : lagSamples.all;
    const mass = massArray(samples) || [1]; // no history at all: assume immediate (flagged by n=0)
    const res = { mass, cdf: cdfFromMass(mass), n: samples.length };
    lagMassCache.set(lane, res);
    return res;
  }
  /** P(lag <= x | lag >= minLag): inspection/booking still pending after minLag days. null = no history left. */
  function conditionalLagCdf(lane, minLag, x) {
    const { mass } = lagMass(lane);
    let base = 0, hit = 0;
    for (let i = Math.max(0, minLag); i < mass.length; i++) { base += mass[i]; if (i <= x) hit += mass[i]; }
    return base <= 1e-9 ? null : hit / base;
  }
  const medianLag = (lane) => { const { cdf } = lagMass(lane); const i = cdf.findIndex((c) => c >= 0.5); return i < 0 ? 0 : i; };
  return { passRate: pick, lagMass, conditionalLagCdf, medianLag, global: lvl.g };
}
