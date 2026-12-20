// Supplier delivery reliability, built only from observations known at the cutoff.
import { diffDays } from '../utils/date.js';
import { kaplanMeier, mixSurvival, weightedQuantile, weightedMean } from '../utils/stats.js';
import { knownReceipts } from './historical-state.service.js';

/** SmoothedProbability = (n*p + k*fallback) / (n + k). A modelling assumption, not a supplied business rule. */
export const smoothProbability = (n, p, fallback, k) => (n * p + k * fallback) / (n + k);

export function buildSupplierModel(ds, cutoff, cfg) {
  const { list, receivedByLine } = knownReceipts(ds, cutoff);
  const obs = list.map(({ r, line, po, arrival, proxy }) => ({
    vendorId: po.vendorId, lane: ds.vendors.get(po.vendorId)?.lane || 'Unknown', rm: line.rm, lineId: line.id, poId: po.id,
    delay: diffDays(arrival, line.promised), qty: r.qty, proxy,
  }));

  // Right-censored observations: approved lines still open and already past promise. We only know delay >= current age.
  const censored = [];
  for (const line of ds.poLines.values()) {
    const po = ds.pos.get(line.poId);
    if (!po || !cutoff.known(po.createdDate) || !cutoff.known(po.approvedDate)) continue;
    const out = line.qty - (receivedByLine.get(line.id) || 0);
    if (out > 0 && line.promised < cutoff.limit) {
      censored.push({ vendorId: po.vendorId, lane: ds.vendors.get(po.vendorId)?.lane || 'Unknown', t: diffDays(cutoff.limit, line.promised) - 1, w: out });
    }
  }

  const kmOf = (pred, cpred) => kaplanMeier([
    ...obs.filter(pred).map((o) => ({ t: o.delay, w: o.qty, event: true })),
    ...censored.filter(cpred).map((c) => ({ t: c.t, w: c.w, event: false })),
  ]);
  const distinctLines = (arr) => new Set(arr.map((o) => o.lineId)).size;
  const rate = (arr) => { const tot = arr.reduce((s, o) => s + o.qty, 0); return tot ? arr.filter((o) => o.delay <= 0).reduce((s, o) => s + o.qty, 0) / tot : null; };

  const globalKm = kmOf(() => true, () => true);
  const globalRate = rate(obs);
  const laneInfo = new Map();
  for (const lane of new Set(obs.map((o) => o.lane))) {
    const arr = obs.filter((o) => o.lane === lane);
    laneInfo.set(lane, { n: distinctLines(arr), rate: rate(arr), km: kmOf((o) => o.lane === lane, (c) => c.lane === lane) });
  }
  const fallbackFor = (lane) => {
    const li = laneInfo.get(lane);
    return li && li.n >= cfg.minSupplierObservations ? { km: li.km, rate: li.rate, source: `lane:${lane}` } : { km: globalKm, rate: globalRate, source: 'global' };
  };

  const survCache = new Map();
  const k = cfg.supplierPriorStrength;
  function survivalFor(vendorId) {
    if (survCache.has(vendorId)) return survCache.get(vendorId);
    const vObs = obs.filter((o) => o.vendorId === vendorId);
    const n = distinctLines(vObs);
    const lane = ds.vendors.get(vendorId)?.lane || 'Unknown';
    const fb = fallbackFor(lane);
    const vKm = kmOf((o) => o.vendorId === vendorId, (c) => c.vendorId === vendorId);
    const w = n / (n + k);
    const res = { surv: mixSurvival(vKm, fb.km, w).surv, n, weight: w, fallback: fb.source };
    survCache.set(vendorId, res);
    return res;
  }

  function statsFor(vendorId) {
    const vObs = obs.filter((o) => o.vendorId === vendorId);
    const n = distinctLines(vObs);
    const lane = ds.vendors.get(vendorId)?.lane || 'Unknown';
    const fb = fallbackFor(lane);
    const raw = rate(vObs);
    const items = vObs.map((o) => ({ v: o.delay, w: o.qty }));
    const smoothed = raw === null ? fb.rate : smoothProbability(n, raw, fb.rate, k);
    return {
      vendorId, observations: n, receipts: vObs.length, deliveredQty: vObs.reduce((s, o) => s + o.qty, 0),
      onTimeRateRaw: raw, onTimeRateSmoothed: smoothed, fallbackSource: fb.source,
      weightedAvgDelayDays: weightedMean(items), medianDelayDays: weightedQuantile(items, 0.5),
      p75DelayDays: weightedQuantile(items, 0.75), p90DelayDays: weightedQuantile(items, 0.9),
      proxyShare: vObs.length ? vObs.filter((o) => o.proxy).length / vObs.length : 0,
      openOverdueLines: censored.filter((c) => c.vendorId === vendorId).length,
      lowConfidence: n < cfg.minSupplierObservations,
    };
  }
  return { obs, censored, receivedByLine, globalKm, globalRate, survivalFor, statsFor, fallbackFor };
}
