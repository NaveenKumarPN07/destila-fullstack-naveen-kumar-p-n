// Plan Readiness Score. PRS = SUM(ExpectedOnTimeQty) / SUM(PlannedQty), always aggregated from the same plan-line results,
// so month, day, order and product views can never disagree.
import { makeCutoff, classifyCommonMaterials } from './historical-state.service.js';
import { buildUniverse, matchActuals, splitCredit, planTotals } from './demand.service.js';
import { buildSupplierModel } from './supplier.service.js';
import { buildQualityModel } from './quality.service.js';
import { buildApprovalModel } from './approval.service.js';
import { buildInitialInventory } from './inventory.service.js';
import { buildSources } from './incoming-stock.service.js';
import { allocate } from './allocation.service.js';
import { rankBottlenecks } from './bottleneck.service.js';
import { unitPriceFor, valueAtRisk } from './valuation.service.js';
import { scoringConfig } from '../config/scoring.config.js';
import { executionYield } from './calibration.service.js';

export function prepareContext(ds, req, cfg = scoringConfig) {
  const month = req.month || cfg.defaultMonth;
  const asOfDate = req.asOfDate || cfg.defaultAsOfDate;
  const cutoff = makeCutoff({ asOfDate, mode: req.cutoffMode || 'opening' });
  const universe = buildUniverse(ds, month, req.planVersion, cfg);
  if (!universe.targetPlanVersion) { const e = new Error(`No production plan exists for ${month}`); e.status = 404; throw e; }
  const knownActuals = ds.actuals.filter((a) => cutoff.known(a.buildDate));
  const { credit, surplus } = matchActuals(universe.lines, knownActuals);
  const supplier = buildSupplierModel(ds, cutoff, cfg);
  const quality = buildQualityModel(ds, cutoff, cfg);
  const approval = buildApprovalModel(ds, cutoff, cfg, quality);
  const inventory = buildInitialInventory(ds, cutoff);
  const commonParts = classifyCommonMaterials(ds, cutoff);
  const ctx = { ds, cfg, month, asOfDate, cutoff, universe, credit, surplus, supplier, quality, approval, inventory, commonParts };
  ctx.executionYield = req.noCalibration || cfg.useExecutionYield === false
    ? { value: 1, months: [], note: 'not applied' }
    : executionYield(ds, month, cutoff, cfg, prepareContext, runReadiness);
  return ctx;
}

export function runReadiness(ctx, { mods = {}, model = 'improved', yieldOverride = null } = {}) {
  const { ds, cutoff, universe, credit, month, asOfDate, cfg } = ctx;
  const supplies = buildSources(ctx, mods, model);
  const yieldValue = yieldOverride ?? (model === 'naive' ? 1 : ctx.executionYield.value);
  const base = universe.lines.map((l) => {
    const c = credit.get(l.id);
    const { onTime, late } = splitCredit(c, l.buildDate);
    const open = l.buildDate >= cutoff.forecastStart;
    return { ...l, creditOnTime: onTime, creditLate: late, remaining: Math.max(0, l.qty - c.credited), open };
  });
  const openLines = base.filter((l) => l.open && l.remaining > 0);
  const alloc = allocate({ ds, openLines, inventory: ctx.inventory, supplies, mods, cfg, commonParts: ctx.commonParts });

  const target = base.filter((l) => l.month === month);
  const lines = target.map((l) => {
    const a = alloc.results.get(l.id);
    let additional = 0, status, reason;
    if (l.remaining === 0) { status = 'completed'; reason = 'Fully built.'; }
    else if (!l.open) { status = l.buildDate > cfg.productionReportedThrough ? 'unreported' : 'missed'; reason = status === 'unreported' ? 'Actual reporting is incomplete for this elapsed date; unreported units are not credited or forecast as on time.' : 'Build date has passed; remaining quantity cannot count as on-time production.'; }
    else if (a?.blocked) { status = 'blocked'; reason = a.blockReason; }
    else { status = 'open'; additional = a.buildable * yieldValue; reason = a.bottleneck ? limitingText(a.bottleneck.primary, l.remaining, ds) : 'All parts are available or expected in time.'; }
    const expectedOnTime = Math.min(l.qty, l.creditOnTime + additional);
    const qtyAtRisk = Math.max(0, l.qty - expectedOnTime);
    const price = unitPriceFor(ds, l.soId, l.fg);
    return {
      planLineId: l.id, soId: l.soId, fgCode: l.fg, fgName: ds.products.get(l.fg)?.name, buildDate: l.buildDate, dueDate: l.dueDate,
      plannedQty: l.qty, actualOnTimeQty: l.creditOnTime, actualLateQty: l.creditLate, actualCompletedQty: l.creditOnTime + l.creditLate,
      materialFeasibleRemainingQty: a?.buildable || 0, materialFeasibleOnTimeQty: Math.min(l.qty,l.creditOnTime+(a?.buildable||0)), expectedAdditionalQty: additional, expectedOnTimeQty: expectedOnTime, qtyAtRisk,
      readinessScore: l.qty > 0 ? (expectedOnTime / l.qty) * 100 : null,
      status, reason, unitPrice: price, valueAtRisk: valueAtRisk(qtyAtRisk, price),
      bottleneck: a?.bottleneck || null, materials: a?.materials || [], blockType: a?.blockType || null,
    };
  });

  const rank = (arr, key) => aggregate(arr, key);
  const bottlenecks = rankBottlenecks(lines, supplies, ds, 5);
  const warnings = buildWarnings(ctx, lines, supplies);
  return {
    meta: {
      month, asOfDate, cutoffMode: cutoff.mode, cutoffLabel: cutoff.label, forecastStart:cutoff.forecastStart, productionReportedThrough: cfg.productionReportedThrough < cutoff.limit ? cfg.productionReportedThrough : new Date(Date.parse(cutoff.limit)-86400000).toISOString().slice(0,10), commonPartsPolicy:cfg.commonPartsPolicy, commonParts:[...ctx.commonParts], model, planVersion: universe.targetPlanVersion,
      planStatus: target[0]?.status, snapshotDate: ctx.inventory.snapshotDate, snapshotAgeDays: ctx.inventory.snapshotAgeDays,
      reconciliation: ctx.inventory.reconciliation, executionYield: yieldValue, executionYieldDetail: ctx.executionYield, planTotals: planTotals(ds).filter((p) => p.month === month),
    },
    summary: summarise(lines),
    lines,
    daily: rank(lines, (l) => l.buildDate),
    orders: rank(lines, (l) => l.soId),
    products: rank(lines, (l) => l.fgCode),
    bottlenecks, warnings, excluded: universe.excluded,
    _supplies: supplies, _alloc: alloc,
  };
}

export const computeReadiness = (ds, req, opts, cfg = scoringConfig) => runReadiness(prepareContext(ds, req, cfg), opts);

function limitingText(p, remaining, ds) {
  if (!p) return 'Limited by available parts.';
  const name = ds.products.get(p.rm)?.name || p.rm;
  return `Limited by ${name} (${p.rm}): ${fmt(p.available)} available for ${fmt(remaining * p.qtyPerFg)} needed${p.hasStockRecord ? '' : '; no stock record exists for this part'}.`;
}
const fmt = (n) => Math.round(n * 10) / 10;

export function summarise(lines) {
  const planned = sum(lines, 'plannedQty'), expected = sum(lines, 'expectedOnTimeQty');
  const priced = lines.filter((l) => l.unitPrice != null);
  const materialQty=lines.reduce((s,l)=>s+(l.materialFeasibleOnTimeQty ?? l.expectedOnTimeQty),0);
  return {
    plannedQty: planned, expectedAdditionalQty:lines.reduce((s,l)=>s+(l.expectedAdditionalQty??0),0), actualCompletedQty: sum(lines, 'actualCompletedQty'), actualOnTimeQty: sum(lines, 'actualOnTimeQty'),
    actualLateQty: sum(lines, 'actualLateQty'), expectedOnTimeQty: expected, quantityAtRisk: sum(lines, 'qtyAtRisk'),
    readinessScore: planned > 0 ? (expected / planned) * 100 : null,
    materialFeasibleOnTimeQty:materialQty, materialReadinessScore:planned>0?materialQty/planned*100:null,
    unreportedQty:lines.filter(l=>l.status==='unreported').reduce((s,l)=>s+l.qtyAtRisk,0),
    unpricedAtRiskQty:lines.filter(l=>l.unitPrice==null).reduce((s,l)=>s+l.qtyAtRisk,0),
    valueAtRisk: priced.length ? priced.reduce((s, l) => s + l.valueAtRisk, 0) : lines.length ? null : 0,
    unpricedQuantity: lines.filter((l) => l.unitPrice == null).reduce((s, l) => s + l.plannedQty, 0),
    blockedQty: lines.filter((l) => l.status === 'blocked').reduce((s, l) => s + l.qtyAtRisk, 0),
    missedQty: lines.filter((l) => l.status === 'missed').reduce((s, l) => s + l.qtyAtRisk, 0),
  };
}
const sum = (a, k) => a.reduce((s, x) => s + x[k], 0);

export function aggregate(lines, keyFn) {
  const m = new Map();
  for (const l of lines) { const k = keyFn(l); if (!m.has(k)) m.set(k, []); m.get(k).push(l); }
  return [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([key, ls]) => ({ key, planLines: ls.length, ...summarise(ls) }));
}

function buildWarnings(ctx, lines, supplies) {
  const w = [];
  const { inventory, ds } = ctx;
  if (inventory.snapshotAgeDays > 0) w.push(`Latest stock snapshot is ${inventory.snapshotAgeDays} day(s) old (${inventory.snapshotDate}); stock was rolled forward with receipts and builds.`);
  w.push(...inventory.warnings);
  if (ctx.cfg.commonPartsPolicy==='replenished' && ctx.commonParts.size) w.push(`Assumed external replenishment (not guaranteed): ${[...ctx.commonParts].join(', ')}. Switch to snapshot policy for sensitivity.`);
  if(lines.some(l=>l.status==='unreported')) w.push('Some elapsed build dates are not covered by actual production reporting; their uncredited quantity is uncertain, not confirmed missed.');
  const blocked = [...new Set(lines.filter((l) => l.status === 'blocked').map((l) => l.fgCode))];
  if (blocked.length) w.push(`Bill of materials not approved for ${blocked.join(', ')}; these builds are counted as not ready.`);
  const unpriced = lines.filter((l) => l.unitPrice == null);
  if (unpriced.length) w.push(`${unpriced.reduce((s, l) => s + l.plannedQty, 0)} planned units have no selling price (order ${[...new Set(unpriced.map((l) => l.soId))].join(', ')}); they are excluded from value at risk, not valued at zero.`);
  if (ctx.universe.excluded.length) w.push(`${ctx.universe.excluded.length} plan line(s) (${ctx.universe.excluded.reduce((s, l) => s + l.qty, 0)} units) belong to cancelled orders and are not scored.`);
  const over = new Map();
  for (const l of lines) over.set(`${l.soId}|${l.fgCode}`, (over.get(`${l.soId}|${l.fgCode}`) || 0) + l.plannedQty);
  for (const [k, q] of over) { const e = ds.priceByKey.get(k); if (e && q > e.qty) w.push(`Plan for ${k.replace('|', ' / ')} (${q}) exceeds the sales order quantity (${e.qty}).`); }
  const proxy = ctx.supplier.obs.filter((o) => o.proxy).length;
  if (proxy) w.push(`${proxy} past deliveries had no gate date; stock-booking (GRN) date was used as a lower-confidence proxy.`);
  return w;
}
