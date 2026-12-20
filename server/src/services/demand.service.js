// Plan selection and matching of actual builds to plan lines.
import { monthBounds } from '../utils/date.js';

/** Months from the earliest plan month up to and including `month`. */
export function monthsUpTo(ds, month) {
  return [...new Set(ds.plan.map((p) => p.month))].filter((m) => m <= month).sort();
}

/**
 * One plan version per build month (versions are never combined): final preferred over draft, then latest version label.
 * An explicit planVersion overrides the choice for the requested month only.
 */
export function selectPlanVersion(ds, month, planVersion) {
  const lines = ds.plan.filter((p) => p.month === month);
  if (!lines.length) return null;
  const versions = [...new Set(lines.map((p) => p.version))];
  if (planVersion) return versions.includes(planVersion) ? planVersion : null;
  versions.sort((a, b) => {
    const fa = lines.find((p) => p.version === a).status === 'final' ? 1 : 0;
    const fb = lines.find((p) => p.version === b).status === 'final' ? 1 : 0;
    return fb - fa || (a < b ? 1 : -1);
  });
  return versions[0];
}

export function planTotals(ds) {
  const m = new Map();
  for (const p of ds.plan) {
    const k = `${p.month}|${p.version}|${p.status}`;
    const e = m.get(k) || { month: p.month, version: p.version, status: p.status, lines: 0, units: 0 };
    e.lines += 1; e.units += p.qty; m.set(k, e);
  }
  return [...m.values()].sort((a, b) => (a.month < b.month ? -1 : 1));
}

/** Lines in scope: the target month plus every earlier month (their unfinished work competes for stock/credit). */
export function buildUniverse(ds, month, planVersion, cfg) {
  const picked = new Map();
  for (const m of monthsUpTo(ds, month)) picked.set(m, selectPlanVersion(ds, m, m === month ? planVersion : undefined));
  const excluded = [];
  const lines = [];
  for (const p of ds.plan) {
    if (picked.get(p.month) !== p.version) continue;
    const so = ds.salesOrders.get(p.soId);
    if (cfg.excludeCancelledOrders && so?.status === 'cancelled') { excluded.push({ ...p, reason: 'Sales order is cancelled' }); continue; }
    lines.push({ ...p, dueDate: so?.dueDate || null });
  }
  lines.sort((a, b) => a.buildDate.localeCompare(b.buildDate) || (a.dueDate || '9999').localeCompare(b.dueDate || '9999') || a.id.localeCompare(b.id));
  return { lines, excluded, targetPlanVersion: picked.get(month), targetBounds: monthBounds(month) };
}

/**
 * Credits actual builds to plan lines. production_actuals has no plan_line_id, so each batch (chronological) fills the
 * earliest still-unfulfilled plan line of the same sales order + finished good. Credit is capped at plan demand, so one
 * batch can never satisfy two lines and nothing is double counted. Surplus beyond all lines is reported, not credited.
 * Identical rows are kept as separate batches (no evidence they are duplicates).
 * Returns Map(lineId -> {chunks:[{date,qty}], credited}) and the surplus by (so|fg).
 */
export function matchActuals(lines, actuals) {
  const byKey = new Map();
  for (const l of lines) {
    const k = `${l.soId}|${l.fg}`;
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k).push(l);
  }
  const credit = new Map(lines.map((l) => [l.id, { chunks: [], credited: 0 }]));
  const surplus = new Map();
  const batches = [...actuals].sort((a, b) => a.buildDate.localeCompare(b.buildDate) || a.internalId - b.internalId);
  for (const b of batches) {
    const k = `${b.soId}|${b.fg}`;
    let left = b.qty;
    for (const l of byKey.get(k) || []) {
      if (left <= 0) break;
      const c = credit.get(l.id);
      const take = Math.min(left, l.qty - c.credited);
      if (take > 0) { c.credited += take; c.chunks.push({ date: b.buildDate, qty: take }); left -= take; }
    }
    if (left > 0) surplus.set(k, (surplus.get(k) || 0) + left);
  }
  return { credit, surplus };
}

export const splitCredit = (c, buildDate) => {
  let onTime = 0, late = 0;
  for (const ch of c.chunks) { if (ch.date <= buildDate) onTime += ch.qty; else late += ch.qty; }
  return { onTime, late };
};
