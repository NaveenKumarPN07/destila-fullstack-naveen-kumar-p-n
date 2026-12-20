// HTTP-level tests with supertest. They need `npm install` (express, supertest) and are skipped when those are absent.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.NODE_ENV = 'test';
process.env.DATA_SOURCE = 'csv';
process.env.DATA_DIR = process.env.DATA_DIR || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../data');

let request, createApp, loadDataset, skip = false;
try {
  request = (await import('supertest')).default;
  ({ createApp } = await import('../../src/app.js'));
  ({ loadDataset } = await import('../../src/data-store.js'));
  await loadDataset();
} catch (e) { if(e.code==='ERR_MODULE_NOT_FOUND') skip = `dependencies not installed (${e.code})`; else throw e; }

const app = () => createApp();
test('GET /api/health', { skip }, async () => { const r = await request(app()).get('/api/health'); assert.equal(r.status, 200); assert.equal(r.body.status, 'ok'); });
test('GET /api/dashboard returns the documented contract', { skip }, async () => {
  const r = await request(app()).get('/api/dashboard?month=2026-12&asOfDate=2026-12-15');
  assert.equal(r.status, 200);
  for (const k of ['month', 'asOfDate', 'planVersion', 'summary', 'dailyReadiness', 'topBottlenecks', 'topActions', 'dataWarnings']) assert.ok(k in r.body, k);
  for (const k of ['plannedQty', 'actualCompletedQty', 'actualOnTimeQty', 'expectedOnTimeQty', 'quantityAtRisk', 'readinessScore', 'valueAtRisk', 'unpricedQuantity']) assert.ok(k in r.body.summary, k);
});
test('invalid parameters are rejected with 400 and no stack trace', { skip }, async () => {
  const r = await request(app()).get('/api/dashboard?month=2026-13'); assert.equal(r.status, 400); assert.ok(!JSON.stringify(r.body).includes('at '));
});
test('POST /api/scenarios/simulate validates and does not change the baseline', { skip }, async () => {
  const a = (await request(app()).get('/api/dashboard')).body.summary.readinessScore;
  const bad = await request(app()).post('/api/scenarios/simulate').send({ changes: [{ type: 'NOPE' }] }); assert.equal(bad.status, 400);
  const ok = await request(app()).post('/api/scenarios/simulate').send({ changes: [{ type: 'ADD_INVENTORY', rmCode: 'RM-MTR-BLDC', quantity: 500, availableDate: '2026-12-16' }] });
  assert.equal(ok.status, 200);
  assert.equal((await request(app()).get('/api/dashboard')).body.summary.readinessScore, a);
});
test('GET /api/inbox, /api/backtest, /api/data-quality', { skip }, async () => {
  assert.equal((await request(app()).get('/api/inbox')).body.rows.length, 518);
  assert.equal((await request(app()).get('/api/backtest')).body.predictionDate, '2026-11-01');
  assert.ok((await request(app()).get('/api/data-quality')).body.checks.length > 10);
});
test('ranked canonical actions replay via HTTP; invalid dates and duplicate transfers return 400', {skip}, async()=>{
 const api=request(app());const d=(await api.get('/api/dashboard')).body;
 for(const a of d.topActions){
  const r=await api.post('/api/scenarios/simulate').send({changes:a.scenarioChanges});
  assert.equal(r.status,200,JSON.stringify(r.body));
  assert.equal(r.body.additionalBuildableUnits,a.additionalBuildableUnits);
  assert.equal(r.body.readinessImprovementPoints,a.impactPercentagePoints);
  assert.equal(r.body.valueUnlocked,a.estimatedValueUnlocked);
 }
 assert.equal(d.summary.plannedQty,25250);assert.equal(d.adjustedPlan.plannedQty,24950);
 assert.equal((await api.get('/api/dashboard?asOfDate=2026-02-30')).status,400);
 const a=d.topActions.find(x=>x.actionType==='REALLOCATE_STOCK');
 assert.ok(a);
 const r=await api.post('/api/scenarios/simulate').send({changes:[{...a.scenarioChanges[0],quantity:1e9}]});
 assert.equal(r.status,400);
});
test('historical PO API never exposes future PO creation or approvals', {skip}, async()=>{
 const {readAllTables}=await import('../../src/ingestion/csv-reader.js');
 const raw=readAllTables(process.env.DATA_DIR);
 const date='2026-11-01';
 const future=raw.purchase_orders.find(p=>p.created_at.slice(0,10)>=date);
 const pending=raw.purchase_orders.find(p=>p.created_at.slice(0,10)<date&&p.approved_at.slice(0,10)>=date);
 const api=request(app());const q='?month=2026-11&asOfDate=2026-11-01&cutoffMode=before';
 assert.equal((await api.get('/api/purchase-orders/'+future.po_id+q)).status,404);
 const r=await api.get('/api/purchase-orders/'+pending.po_id+q);
 assert.equal(r.status,200);assert.equal(r.body.purchaseOrder.approvedDate,null);
 assert.equal(r.body.purchaseOrder.status,'pending');
});
