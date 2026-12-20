// Expected incoming USABLE supply. Each source exposes cum(R): cumulative expected usable quantity by date R.
//   improved: Outstanding x P(arrives AND is inspected/booked by R) x ExpectedQualityPassRate
// P combines the delivery-delay distribution (conditioned on "still not arrived"), the inspection/booking lag
// (a convolution, so timing is joint rather than a product of two marginals) and, for unapproved POs, the approval wait.
import { addDays, diffDays } from '../utils/date.js';
import { conditionalCdf } from '../utils/stats.js';
import { knownReceipts } from './historical-state.service.js';

function memo(fn) { const c = new Map(); return (R) => { let v = c.get(R); if (v === undefined) { v = fn(R); c.set(R, v); } return v; }; }

export function buildSources(ctx, mods = {}, model = 'improved') {
  const { ds, cutoff, cfg, supplier, approval, quality } = ctx;
  const out = [];
  const asOf = cutoff.forecastStart;

  for (const line of ds.poLines.values()) {
    const po = ds.pos.get(line.poId);
    if (!po || !cutoff.known(po.createdDate)) continue;
    const outQty = Math.max(0, line.qty - (supplier.receivedByLine.get(line.id) || 0)); // rebuilt from receipts, not qty_received
    if (outQty <= 0) continue;
    const vendor = ds.vendors.get(po.vendorId);
    const lane = vendor?.lane || 'Unknown';
    const promised = mods.movePo?.get(line.id) ?? line.promised;
    const approvalOverride = mods.approvePo?.get(po.id) ?? null;
    const approvedKnown = cutoff.known(po.approvedDate);
    const approved = approvedKnown || approvalOverride !== null;
    const pass = quality.passRate(po.vendorId, line.rm);
    const passRate = pass.rate ?? 0;
    let cum;
    if (model === 'naive') {
      cum = (R) => (approved && promised <= R ? outQty : 0);
    } else if (mods.expedite?.has(line.id)) {
      const usableDay = mods.expedite.get(line.id);
      cum = (R) => (R >= usableDay ? outQty * passRate : 0);
    } else if (approvalOverride !== null) {
      cum = memo((R) => outQty * approval.probUsableFromApproval(approvalOverride, R, lane) * passRate);
    } else if (approvedKnown) {
      const surv = supplier.survivalFor(po.vendorId).surv;
      const minDelay = diffDays(cutoff.limit, promised);
      const lag = quality.lagMass(lane).mass;
      cum = memo((R) => {
        const slack = diffDays(R, promised);
        let p = 0;
        for (let l = 0; l < lag.length; l++) {
          if (!lag[l]) continue;
          const s = slack - l;
          const c = conditionalCdf({ surv }, minDelay, s);
          p += lag[l] * (c === null ? (s >= minDelay ? cfg.overdueFallbackProbability : 0) : c);
        }
        return outQty * p * passRate;
      });
    } else {
      cum = memo((R) => outQty * approval.probUsableUnapproved(po, R, lane) * passRate);
    }
    out.push({
      key: `POL:${line.id}`, kind: 'PO_LINE', polId: line.id, poId: po.id, rm: line.rm, soId: po.soId, outQty, promised,
      vendorId: po.vendorId, vendorName: vendor?.name || po.vendorId, lane, buyerId: po.buyerId, approved,
      overdueDays: Math.max(0, diffDays(cutoff.limit, promised) - 0), passRate, passSource: pass.source, cum,
    });
  }

  if (model !== 'naive') {
    // Material that already reached the gate but is not yet inspected/booked.
    for (const x of knownReceipts(ds, cutoff).list) {
      if (x.usableDate) continue;
      const lane = ds.vendors.get(x.po.vendorId)?.lane || 'Unknown';
      const pass = quality.passRate(x.po.vendorId, x.line.rm);
      const clear = mods.clearQuality?.get(x.r.id);
      const qtyUsable = x.qc ? Math.min(x.r.qty,x.qc.passed) : x.r.qty * (pass.rate ?? 0);
      const age = diffDays(cutoff.limit, x.arrival);
      let cum;
      if (clear) cum = (R) => (R >= clear.usableDate ? clear.passedQty : 0);
      else cum = memo((R) => {
        if (R < cutoff.forecastStart) return 0;
        const c = quality.conditionalLagCdf(lane, age, diffDays(R, x.arrival));
        return qtyUsable * (c === null ? cfg.overdueFallbackProbability : c);
      });
      out.push({
        key: `RCPT:${x.r.id}`, kind: 'PENDING_RECEIPT', receiptId: x.r.id, polId: x.line.id, poId: x.po.id, rm: x.line.rm, soId: x.po.soId,
        outQty: x.r.qty, vendorId: x.po.vendorId, vendorName: ds.vendors.get(x.po.vendorId)?.name, buyerId: x.po.buyerId, arrival: x.arrival,
        checkedBy: x.qc?.by ?? null, knownPassedQty: x.qc ? Math.min(x.r.qty,x.qc.passed) : null, pendingStage: x.qc ? 'booking' : 'inspection', cum,
      });
    }
  }
  for (const [i, a] of (mods.addInventory || []).entries()) {
    out.push({ key: `HYP-INV:${i}`, kind: 'HYPOTHETICAL', rm: a.rm, soId: a.soId || null, outQty: a.quantity, cum: (R) => (R >= a.availableDate ? a.quantity : 0) });
  }
  for (const [i, a] of (mods.raisePo || []).entries()) {
    out.push({ key: `HYP-PO:${i}`, kind: 'HYPOTHETICAL', rm: a.rm, soId: a.soId || null, outQty: a.quantity, cum: (R) => (R >= a.availableDate ? a.quantity : 0) });
  }
  return out;
}
