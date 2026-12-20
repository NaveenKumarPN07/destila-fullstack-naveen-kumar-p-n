import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readAllTables } from '../../src/ingestion/csv-reader.js';
import { buildDataset } from '../../src/services/dataset.service.js';
import { dashboard, planLineDetail, readinessView } from '../../src/services/dashboard.service.js';
import { simulate } from '../../src/services/scenario.service.js';
import { runBacktest } from '../../src/services/backtest.service.js';
import { inbox } from '../../src/services/inbox.service.js';
import { computeQualityReport } from '../../src/ingestion/quality-report.js';
const dir=process.env.DATA_DIR||path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../data');
const available=fs.existsSync(path.join(dir,'tables','bom.csv'));
const opts={skip:!available && 'original data not present'};
const raw=available?readAllTables(dir):null;
const ds=available?buildDataset(raw):null;
const dec={month:'2026-12',asOfDate:'2026-12-15'};
const close=(actual, expected, tolerance=0.00001)=>assert.ok(Math.abs(actual-expected)<=tolerance,`${actual} != ${expected}`);

test('audited December reference and immutable repeat simulation',opts,()=>{
 const d=dashboard(ds,dec), s=d.summary;
 assert.equal(s.plannedQty,25250); assert.equal(s.actualCompletedQty,3290);assert.equal(s.actualOnTimeQty,2660);assert.equal(s.actualLateQty,630);assert.equal(s.unpricedAtRiskQty,800);
 close(s.readinessScore,23.880936033301825);
 close(s.expectedOnTimeQty,6029.936348408711);
 close(s.quantityAtRisk,19220.063651591292);
 close(s.materialReadinessScore,28.16237623762376);
 close(d.adjustedPlan.readinessScore,24.168081556748337);
 close(d.executionYield,0.7571189279731994);
 close(s.valueAtRisk,173416725.00730318,0.01);
 const changes=[{type:'EXPEDITE_PO',poLineIds:['PO-4827-3'],expectedUsableDate:'2026-12-21'}];
 const r=simulate(ds,{...dec,changes});
 close(r.scenario.readinessScore,26.414660762558668);close(r.readinessImprovementPoints,2.533724729256843);close(r.additionalBuildableUnits,639.7654941373521);close(r.valueUnlocked,5440770.487102181,0.01);
 assert.deepEqual(simulate(ds,{...dec,changes}),r);
 assert.deepEqual(dashboard(ds,dec).summary,s);
});
test('audited November back-test and inbox deduplicated totals',opts,()=>{
 const b=runBacktest(ds,{month:'2026-11',asOfDate:'2026-11-01'});
 assert.equal(b.improved.predictedRate,38.49);assert.equal(b.improved.actualOnTimeRate,34.45);assert.equal(b.improved.absoluteErrorPts,4.04);assert.equal(b.baseline.absoluteErrorPts,8.22);
 const i=inbox(ds);
 assert.equal(i.totals.rows,518);assert.equal(i.totals.orders,46);assert.equal(i.totals.orderValueDeduplicated,493333032);assert.equal(i.totals.valueAtRiskDeduplicated,347967769);
 assert.equal(i.stageCounts.reduce((n,r)=>n+r.count,0),518);
 assert.equal(i.ownerCounts.reduce((n,r)=>n+r.count,0),518);
});
test('PO-line provenance survives simulated DB readback with persisted import metadata',opts,()=>{
 const originalReport=computeQualityReport(raw,ds);
 const pol=[...new Map(raw.purchase_order_lines.map(r=>[r.po_line_id,r])).values()];
 assert.equal(raw.purchase_order_lines.length,2164); assert.equal(pol.length,2159);
 const dbShape={...raw,purchase_order_lines:pol,importMetadata:{rowCounts:{purchase_order_lines:pol.length},report:originalReport}};
 const dbReport=computeQualityReport(dbShape,buildDataset(dbShape));
 assert.equal(dbReport.datasets.find(x=>x.name==='purchase_order_lines').rows,2159);
 assert.equal(dbReport.checks.find(x=>x.id==='dup_po_line').count,5);
 assert.match(dbReport.checks.find(x=>x.id==='po_line_count').decision,/5 repeated PO-line IDs/);
 const withoutEvidence={...dbShape,importMetadata:null};
 assert.match(computeQualityReport(withoutEvidence,buildDataset(withoutEvidence)).checks.find(x=>x.id==='po_line_count').decision,/cannot be attributed/);
});
test('past plan-line drill-down exposes a static reference BOM without inventing historical allocation',opts,()=>{
 const past=planLineDetail(ds,dec,'PL-00461');
 assert.equal(past.planLine.status,'missed');
 assert.equal(past.planLine.plannedQty,150);
 assert.equal(past.planLine.expectedOnTimeQty,130);
 close(past.planLine.readinessScore,130/150*100);
 assert.deepEqual(past.materials,[]);
 const bom=ds.bomByFg.get(past.planLine.fgCode);
 assert.equal(past.referenceBom.parts.length,12);
 assert.equal(past.referenceBom.version,bom.version);
 for(const p of past.referenceBom.parts){
  assert.equal(p.qtyPerFg,bom.lines.find(m=>m.rm===p.rm).qty);
  assert.equal(p.plannedRequirement,150*p.qtyPerFg);
  for(const key of ['available','reservedStock','freeStock','shortage','sources']) assert.ok(!(key in p));
 }
 const lines=readinessView(ds,dec,'daily').rows.flatMap(r=>r.lines);
 const open=lines.filter(l=>l.status==='open');
 assert.equal(open.length,137);
 for(const l of open){
  const detail=planLineDetail(ds,dec,l.planLineId);
  assert.ok(detail.materials.length>0,l.planLineId);
  assert.equal(detail.referenceBom,null);
 }
});
