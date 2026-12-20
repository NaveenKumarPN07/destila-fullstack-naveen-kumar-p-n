// Honest back-test: predict as of a past date using ONLY data known then (cutoff mode 'before'),
// freeze the prediction, THEN load actual production and compare. Two models are scored on the same target.
import { prepareContext, runReadiness } from './readiness.service.js';
import { matchActuals, splitCredit } from './demand.service.js';
import { monthBounds } from '../utils/date.js';
import { scoringConfig } from '../config/scoring.config.js';

const r2 = (n) => (n === null || n === undefined ? null : Math.round(n * 100) / 100);

export function runBacktest(ds, { month = '2026-11', asOfDate = '2026-11-01', evalThrough = null, cfg = scoringConfig, retrospective = true } = {}) {
  const ctx = prepareContext(ds, { month, asOfDate, cutoffMode: 'before' }, cfg);
  const improved = runReadiness(ctx, { model: 'improved' });   // frozen before any actual is looked at
  const naive = runReadiness(ctx, { model: 'naive' });

  // ---- evaluation only: actual production, including data after the cutoff ----
  const dataEnd = cfg.productionReportedThrough;
  const through = [evalThrough||monthBounds(month).end, monthBounds(month).end, cfg.productionReportedThrough].sort()[0];
  if(through<monthBounds(month).start){const e=new Error('No reported evaluation days in selected month');e.status=400;throw e;}
  const { credit } = matchActuals(ctx.universe.lines, ds.actuals.filter(a=>a.buildDate<=through));
  const lineIds = new Set(improved.lines.filter((l) => l.buildDate <= through).map((l) => l.planLineId));
  const actualFor = new Map();
  for (const l of ctx.universe.lines) {
    if (!lineIds.has(l.id)) continue;
    const c = credit.get(l.id);
    const { onTime, late } = splitCredit(c, l.buildDate);
    const byMonthEnd = c.chunks.filter((ch) => ch.date <= monthBounds(month).end).reduce((s, ch) => s + ch.qty, 0);
    const byThrough = c.chunks.filter((ch) => ch.date <= through).reduce((s, ch) => s + ch.qty, 0);
    actualFor.set(l.id, { onTime, late, byMonthEnd, byThrough, total: c.credited });
  }

  const evalModel = (res) => {
    const L = res.lines.filter((l) => lineIds.has(l.planLineId));
    const planned = sum(L, (l) => l.plannedQty);
    const predicted = sum(L, (l) => l.expectedOnTimeQty);
    const actOnTime = sum(L, (l) => actualFor.get(l.planLineId).onTime);
    const actMonth = sum(L, (l) => actualFor.get(l.planLineId).byThrough);
    const predRate = planned>0?(predicted/planned)*100:null, actRate=planned>0?(actOnTime/planned)*100:null;
    const daily = group(L, (l) => l.buildDate).map(([date, ls]) => {
      const p = sum(ls, (l) => l.expectedOnTimeQty), a = sum(ls, (l) => actualFor.get(l.planLineId).onTime);
      return { date, plannedQty: sum(ls, (l) => l.plannedQty), predictedQty: r2(p), actualQty: a, errorQty: r2(p - a) };
    });
    const dim = (keyFn) => group(L, keyFn).map(([key, ls]) => {
      const pl = sum(ls, (l) => l.plannedQty), p = sum(ls, (l) => l.expectedOnTimeQty), a = sum(ls, (l) => actualFor.get(l.planLineId).onTime);
      return { key, plannedQty: pl, predictedQty: r2(p), actualOnTimeQty: a, predictedRate: r2((p / pl) * 100), actualRate: r2((a / pl) * 100), signedErrorPts: r2((p / pl - a / pl) * 100) };
    }).sort((x, y) => Math.abs(y.signedErrorPts) - Math.abs(x.signedErrorPts));
    const over = sum(L, (l) => Math.max(0, l.expectedOnTimeQty - actualFor.get(l.planLineId).onTime));
    const under = sum(L, (l) => Math.max(0, actualFor.get(l.planLineId).onTime - l.expectedOnTimeQty));
    const model_said_zero_but_built = sum(L.filter((l) => l.expectedOnTimeQty - l.actualOnTimeQty <= 0 && l.status === 'open'), (l) => Math.max(0, actualFor.get(l.planLineId).onTime - l.expectedOnTimeQty));
    const materialOkNotBuilt = sum(L.filter((l) => l.status === 'open' && !l.bottleneck), (l) => Math.max(0, l.expectedOnTimeQty - actualFor.get(l.planLineId).onTime));
    return {
      plannedQty: planned, predictedQty: r2(predicted), actualOnTimeQty: actOnTime, actualBuiltByEndQty: actMonth,
      predictedRate:r2(predRate),actualOnTimeRate:r2(actRate),actualBuiltByEndRate:planned>0?r2(actMonth/planned*100):null,
      materialFeasibleQty:r2(sum(L,l=>l.materialFeasibleOnTimeQty)),materialReadinessRate:planned>0?r2(sum(L,l=>l.materialFeasibleOnTimeQty)/planned*100):null,
      creditedLateByThroughQty:Math.max(0,actMonth-actOnTime),
      signedErrorPts:planned>0?r2(predRate-actRate):null,absoluteErrorPts:planned>0?r2(Math.abs(predRate-actRate)):null,
      dailyMAE: r2(daily.reduce((s, d) => s + Math.abs(d.errorQty), 0) / (daily.length || 1)), daysEvaluated: daily.length,
      lineLevelOverPredictedUnits: r2(over), lineLevelUnderPredictedUnits: r2(under),
      overPredictedWhereMaterialsWereFine: r2(materialOkNotBuilt), underPredictedWhereModelSawNoSupply: r2(model_said_zero_but_built),
      daily, byProduct: dim((l) => l.fgCode), byOrder: dim((l) => l.soId).slice(0, 15),
    };
  };

  const partial = through < monthBounds(month).end;
  return {
    month, predictionDate: asOfDate, cutoffRule: ctx.cutoff.label, evaluatedThrough: through, actualDataEndsOn: dataEnd,
    partial, retrospective, planVersion: improved.meta.planVersion,
    rawActualWithinMonth:sum(ds.actuals.filter(a=>a.buildDate.startsWith(month)&&a.buildDate<=through),a=>a.qty),
    executionYield:improved.meta.executionYield, executionYieldDetail:improved.meta.executionYieldDetail,
    snapshotUsed: improved.meta.snapshotDate, snapshotAgeDays: improved.meta.snapshotAgeDays, reconciliation: improved.meta.reconciliation,
    eligibleData: {
      purchaseOrders: [...ds.pos.values()].filter((p) => ctx.cutoff.known(p.createdDate)).length,
      approvedPurchaseOrders: [...ds.pos.values()].filter((p) => ctx.cutoff.known(p.approvedDate)).length,
      receipts: ds.receipts.filter((r) => ctx.cutoff.known(r.gate || r.grn)).length,
      qualityChecks: [...ds.qc.values()].filter((q) => ctx.cutoff.known(q.checkedDate)).length,
      inventorySnapshots: ds.snapshotDates.filter((d) => ctx.cutoff.known(d)).length,
      actualBuildRows: ds.actuals.filter((a) => ctx.cutoff.known(a.buildDate)).length,
    },
    excludedFutureData: {
      purchaseOrders: [...ds.pos.values()].filter((p) => !ctx.cutoff.known(p.createdDate)).length,
      receipts: ds.receipts.filter((r) => !ctx.cutoff.known(r.gate || r.grn)).length,
      qualityChecks: [...ds.qc.values()].filter((q) => !ctx.cutoff.known(q.checkedDate)).length,
      inventorySnapshots: ds.snapshotDates.filter((d) => !ctx.cutoff.known(d)).length,
      actualBuildRows: ds.actuals.filter((a) => !ctx.cutoff.known(a.buildDate)).length,
    },
    improved: evalModel(improved), baseline: evalModel(naive),
    limitations: [
      'Plan versions, BOM approval status and PO promised dates have no change history: the selected plan, the current BOM status and the latest promised dates are used as given.',
      'Actual builds are matched to plan lines first-in-first-out (production_actuals has no plan line id), so earlier unfinished lines absorb later batches.',
      'Execution yield adjusts material feasibility using historical outcomes, but specific labour, machine and scheduling causes are not observed.',
      'Expected quantities are deterministic approximations (a minimum of expected part quantities is not the expected minimum).',
      'Actuals are credited FIFO to plan lines, including early production when it satisfies the target plan. Raw actuals occurring within the month are shown separately.',
      'Model-design choices were informed by November outcomes: retrospective evaluation, not independent validation.',
    ],
  };
}
const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
function group(arr, f) { const m = new Map(); for (const x of arr) { const k = f(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)); }

// Explicitly one-at-a-time sensitivity, with no tuning against evaluation outcomes.
export function backtestSensitivity(ds,args,cfg=scoringConfig) {
 const variants=[
 ['Default',{}],['Supplier prior 2',{supplierPriorStrength:2}],['Supplier prior 10',{supplierPriorStrength:10}],
 ['Overdue fallback 5%',{overdueFallbackProbability:.05}],['Overdue fallback 20%',{overdueFallbackProbability:.2}],
 ['Snapshot-constrained common stock',{commonPartsPolicy:'snapshot'}],['No execution yield',{useExecutionYield:false}],
 ['Exclude current cancelled orders (not historical status)',{excludeCancelledOrders:true}]];
 return variants.map(([variant,over])=>{
   const r=runBacktest(ds,{...args,cfg:{...cfg,...over}}).improved;
   return {variant,predictedRate:r.predictedRate,actualOnTimeRate:r.actualOnTimeRate,absoluteErrorPts:r.absoluteErrorPts};
 });
}
