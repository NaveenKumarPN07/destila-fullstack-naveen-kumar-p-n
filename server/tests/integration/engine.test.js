// Runs the engine on the real assignment data (needs ../../data). Skipped automatically if the CSVs are absent.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readAllTables } from '../../src/ingestion/csv-reader.js';
import { buildDataset } from '../../src/services/dataset.service.js';
import { computeReadiness } from '../../src/services/readiness.service.js';
import { planTotals } from '../../src/services/demand.service.js';
import { runBacktest } from '../../src/services/backtest.service.js';
import { computeQualityReport } from '../../src/ingestion/quality-report.js';
import { datasetChecksum } from '../../src/ingestion/checksum.js';

const dataDir = process.env.DATA_DIR || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../data');
const have = fs.existsSync(path.join(dataDir, 'tables', 'bom.csv'));
const opts = { skip: have ? false : 'data/ directory not present' };
const raw = have ? readAllTables(dataDir) : null;
const ds = have ? buildDataset(raw) : null;
const DEC = { month: '2026-12', asOfDate: '2026-12-15', cutoffMode: 'endOfDay' };

test('plan totals are computed from the data', opts, () => {
  const t = Object.fromEntries(planTotals(ds).map((p) => [p.month, [p.lines, p.units, p.status]]));
  assert.deepEqual(t['2026-10'], [154, 17050, 'final']); assert.deepEqual(t['2026-11'], [208, 21800, 'final']);
  assert.deepEqual(t['2026-12'], [238, 25250, 'final']); assert.deepEqual(t['2027-01'], [225, 23400, 'draft']);
  assert.equal(ds.plan.length, 825);
});
test('December: month, day, order and product views agree and nothing is out of range', opts, () => {
  const r = computeReadiness(ds, DEC);
  const S = r.summary;
  for (const view of [r.daily, r.orders, r.products]) {
    assert.ok(Math.abs(view.reduce((s, x) => s + x.expectedOnTimeQty, 0) - S.expectedOnTimeQty) < 1e-6);
    assert.ok(Math.abs(view.reduce((s, x) => s + x.plannedQty, 0) - S.plannedQty) < 1e-6);
    assert.ok(Math.abs(view.reduce((s, x) => s + (x.valueAtRisk ?? 0), 0) - (S.valueAtRisk ?? 0)) < 1e-3);
  }
  for (const l of r.lines) { assert.ok(l.expectedOnTimeQty <= l.plannedQty + 1e-9 && l.expectedOnTimeQty >= 0); assert.ok(l.qtyAtRisk >= 0); }
  assert.ok(S.readinessScore >= 0 && S.readinessScore <= 100);
  assert.ok(!JSON.stringify(S).includes('NaN'));
  for (const [, m] of r._alloc.leftover.reserved) for (const q of m.values()) assert.ok(q >= -1e-9);   // no negative inventory
  for (const q of r._alloc.leftover.free.values()) assert.ok(q >= -1e-9);
  assert.equal(r.summary.unpricedQuantity, 800);   // SO-128 has no sales-order line
});
test('17 importer inputs are checksummed deterministically (unchanged data is not re-imported)', opts, () => {
  assert.equal(datasetChecksum(dataDir), datasetChecksum(dataDir));
});
test('data-quality report recalculates the known anomalies from the rows', opts, () => {
  const q = computeQualityReport(raw, ds);
  const c = Object.fromEntries(q.checks.map((x) => [x.id, x.count]));
  assert.equal(c.receipts_count, 9); assert.equal(c.qc_count, 9); assert.equal(c.po_unapproved, 65); assert.equal(c.receipt_no_gate, 346);
  assert.equal(c.dup_po_line, 5); assert.equal(c.qc_exceeds, 0);
  assert.equal(q.orphanedReferences.reduce((s, o) => s + o.count, 0), 0);
});
test('6 strict leakage test: deleting everything after 1 Nov leaves the 1 Nov prediction unchanged', opts, () => {
  const cut = '2026-11-01';
  const trimmed = {
    ...raw,
    production_actuals: raw.production_actuals.filter((a) => a.build_date < cut),
    inventory_snapshots: raw.inventory_snapshots.filter((r) => r.snapshot_date < cut),
    purchase_orders: raw.purchase_orders.filter((p) => p.created_at.slice(0, 10) < cut).map((p) => ({ ...p, approved_at: p.approved_at && p.approved_at.slice(0, 10) >= cut ? '' : p.approved_at })),
    receipts: raw.receipts.filter((r) => (r.gate_date || r.grn_date) < cut),
    quality_checks: raw.quality_checks.filter((q) => q.checked_at.slice(0, 10) < cut),
  };
  trimmed.purchase_order_lines = raw.purchase_order_lines.filter((l) => trimmed.purchase_orders.some((p) => p.po_id === l.po_id));
  const keepLines = new Set(trimmed.purchase_order_lines.map((l) => l.po_line_id));
  trimmed.receipts = trimmed.receipts.filter((r) => keepLines.has(r.po_line_id));
  const req = { month: '2026-11', asOfDate: cut, cutoffMode: 'before' };
  for (const model of ['improved', 'naive']) {
    const a = computeReadiness(ds, req, { model }), b = computeReadiness(buildDataset(trimmed), req, { model });
    assert.deepEqual(a.lines.map((l) => [l.planLineId, +l.expectedOnTimeQty.toFixed(9)]), b.lines.map((l) => [l.planLineId, +l.expectedOnTimeQty.toFixed(9)]), `${model} model changed when future data was deleted`);
  }
});
test('back-test runs, freezes the prediction first and reports both models on the same target', opts, () => {
  const b = runBacktest(ds, { month: '2026-11', asOfDate: '2026-11-01' });
  assert.equal(b.cutoffRule, 'events dated before 2026-11-01');
  assert.equal(b.improved.plannedQty, b.baseline.plannedQty);
  assert.equal(b.improved.actualOnTimeQty, b.baseline.actualOnTimeQty);
  assert.ok(b.excludedFutureData.actualBuildRows > 0 && b.eligibleData.actualBuildRows + b.excludedFutureData.actualBuildRows === ds.actuals.length);
  assert.ok(Math.abs(b.improved.signedErrorPts - (b.improved.predictedRate - b.improved.actualOnTimeRate)) < 0.011);
  assert.equal(b.snapshotUsed, '2026-10-26');
});
test('partial December back-test only evaluates elapsed dates', opts, () => {
  const b = runBacktest(ds, { month: '2026-12', asOfDate: '2026-12-01', evalThrough: '2026-12-14' });
  assert.equal(b.partial, true);
  assert.ok(b.improved.daily.every((d) => d.date <= '2026-12-14'));
});
import {prepareContext,runReadiness} from '../../src/services/readiness.service.js';
import {generateActions} from '../../src/services/action-impact.service.js';
import {simulate} from '../../src/services/scenario.service.js';
test('all evaluated December actions replay exactly in the public scenario engine',opts,()=>{
 const req={...DEC,cutoffMode:'opening'},ctx=prepareContext(ds,req),base=runReadiness(ctx),actions=generateActions(ctx,base);
 assert.equal(base.summary.plannedQty,25250);assert.ok(actions.length>0);
 assert.ok(actions.some(a=>a.actionType==='REALLOCATE_STOCK'));assert.ok(actions.some(a=>a.actionType==='EXPEDITE_PO'));
 for(const a of actions){
  const replay=simulate(ds,{...req,changes:a.scenarioChanges},ctx.cfg,ctx);
  assert.ok(Math.abs(replay.additionalBuildableUnits-a.additionalBuildableUnits)<1e-8,a.actionId);
  assert.equal(replay.readinessImprovementPoints,a.impactPercentagePoints,a.actionId);
  assert.equal(replay.valueUnlocked,a.estimatedValueUnlocked,a.actionId);
  assert.ok(!a.scenarioChanges.some(c=>c.type==='ADD_INVENTORY'),a.actionId);
 }
 assert.deepEqual(runReadiness(ctx).summary,base.summary);
});
test('each tracked material conserves opening inventory plus credited supply minus allocation',opts,()=>{
 const ctx=prepareContext(ds,{...DEC,cutoffMode:'opening'}),r=runReadiness(ctx);
 const sumStock=(inv,rm)=>(inv.free.get(rm)||0)+[...inv.reserved.values()].reduce((s,m)=>s+(m.get(rm)||0),0);
 const consumed=new Map();
 for(const a of r._alloc.results.values())for(const m of a.materials||[])if(!m.assumedReplenished)consumed.set(m.rm,(consumed.get(m.rm)||0)+a.buildable*m.qtyPerFg);
 const supply=new Map();
 for(const s of r._supplies){const q=r._alloc.credited.get(s.key)||0;assert.ok(q>=0&&q<=s.outQty+1e-8);supply.set(s.rm,(supply.get(s.rm)||0)+q);}
 for(const p of ds.products.values())if(p.type==='RM'){
  const rm=p.code;
  assert.ok(Math.abs(sumStock(ctx.inventory,rm)+(supply.get(rm)||0)-(consumed.get(rm)||0)-sumStock(r._alloc.leftover,rm))<1e-7,rm);
 }
});
