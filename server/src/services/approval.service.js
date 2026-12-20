// Purchase-order approval timing. An unapproved PO is modelled end-to-end:
//   created -> (remaining approval wait, conditioned on age) -> post-approval lead -> inspection/booking lag
// so approval risk is counted once, inside the arrival probability, never as an extra multiplier.
import { diffDays } from '../utils/date.js';
import { kaplanMeier, massArray, convolveMass, cdfFromMass } from '../utils/stats.js';
import { knownReceipts } from './historical-state.service.js';

export function buildApprovalModel(ds, cutoff, cfg, quality) {
  const obs = [];
  for (const po of ds.pos.values()) {
    if (!cutoff.known(po.createdDate)) continue;
    if (cutoff.known(po.approvedDate)) obs.push({ t: diffDays(po.approvedDate, po.createdDate), w: 1, event: true });
    else obs.push({ t: diffDays(cutoff.limit, po.createdDate) - 1, w: 1, event: false }); // still waiting at cutoff
  }
  const km = kaplanMeier(obs);

  const { list } = knownReceipts(ds, cutoff);
  const lead = { all: [], byLane: new Map() };
  for (const x of list) {
    if (!cutoff.known(x.po.approvedDate)) continue;
    const l = Math.max(0, diffDays(x.arrival, x.po.approvedDate));
    const lane = ds.vendors.get(x.po.vendorId)?.lane || 'Unknown';
    lead.all.push(l);
    if (!lead.byLane.has(lane)) lead.byLane.set(lane, []);
    lead.byLane.get(lane).push(l);
  }
  const wCache = new Map();
  /** CDF over days after approval until the material is USABLE (post-approval lead + inspection lag). */
  function usableAfterApprovalCdf(lane) {
    if (wCache.has(lane)) return wCache.get(lane);
    const s = lead.byLane.get(lane);
    const samples = s && s.length >= cfg.minLagObservations ? s : lead.all;
    const leadMass = massArray(samples) || [1];
    const cdf = cdfFromMass(convolveMass(leadMass, quality.lagMass(lane).mass));
    const res = { cdf, n: samples.length };
    wCache.set(lane, res);
    return res;
  }
  const cdfAt = (cdf, x) => (x < 0 ? 0 : x >= cdf.length ? 1 : cdf[x]);

  /** P(usable by requiredDate) when the PO is approved (or will be) on a known date. */
  const probUsableFromApproval = (approvalDate, requiredDate, lane) => cdfAt(usableAfterApprovalCdf(lane).cdf, diffDays(requiredDate, approvalDate));

  /** P(usable by requiredDate) for a PO still unapproved at the cutoff. */
  function probUsableUnapproved(po, requiredDate, lane) {
    const T = diffDays(requiredDate, po.createdDate);
    const minA = diffDays(cutoff.limit, po.createdDate); // approval date >= limit
    if (T < minA) return 0;
    const base = km.surv(minA - 1);
    const { cdf } = usableAfterApprovalCdf(lane);
    let p = 0, mass = 0;
    if (base > 1e-9) {
      for (const s of km.steps) if (s.t >= minA) { const m = s.mass / base; mass += m; p += m * cdfAt(cdf, T - s.t); }
    }
    if (mass <= 1e-9) return cfg.overdueFallbackProbability; // no comparable history left: documented conservative fallback
    return p;
  }
  return { km, usableAfterApprovalCdf, probUsableFromApproval, probUsableUnapproved, observations: obs.length };
}
