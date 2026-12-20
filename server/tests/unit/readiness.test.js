import test from 'node:test';
import assert from 'node:assert/strict';
import { mini, cfg, dec } from '../fixtures/builder.js';
import { computeReadiness, summarise, prepareContext, runReadiness } from '../../src/services/readiness.service.js';

const one = (qty, stock, extra = {}) => mini({
  plan: [{ id: 'PL1', date: '2026-12-18', so: 'SO-A', fg: 'FG-1', qty }], bom: [{ fg: 'FG-1', rm: 'RM-A', q: 1 }],
  inv: [{ rm: 'RM-A', so: 'SO-A', qty: stock }], ...extra,
});
const run = (ds) => computeReadiness(ds, dec, {}, cfg);

test('1 all materials available -> 100%', () => assert.equal(run(one(100, 100)).summary.readinessScore, 100));
test('2 material shortage -> 60%', () => assert.equal(run(one(100, 60)).summary.readinessScore, 60));
test('3 multiple constraints -> min capacity wins', () => {
  const ds = mini({ plan: [{ id: 'PL1', date: '2026-12-18', so: 'SO-A', fg: 'FG-1', qty: 100 }], bom: ['A', 'B', 'C'].map((x) => ({ fg: 'FG-1', rm: `RM-${x}`, q: 1 })),
    inv: [{ rm: 'RM-A', so: 'SO-A', qty: 80 }, { rm: 'RM-B', so: 'SO-A', qty: 50 }, { rm: 'RM-C', so: 'SO-A', qty: 100 }] });
  const r = run(ds);
  assert.equal(r.lines[0].expectedAdditionalQty, 50);
  assert.equal(r.lines[0].bottleneck.primary.rm, 'RM-B');
  assert.equal(r.lines[0].bottleneck.secondary[0].rm, 'RM-A');
});
test('3b worked example: filter is primary, shortage 60', () => {
  const ds = mini({ plan: [{ id: 'PL1', date: '2026-12-18', so: 'SO-A', fg: 'FG-1', qty: 100 }],
    bom: [['MOTOR', 1], ['GLASS', 1], ['FILTER', 2], ['SCREW', 12]].map(([x, q]) => ({ fg: 'FG-1', rm: `RM-${x}`, q })),
    inv: [['MOTOR', 80], ['GLASS', 100], ['FILTER', 140], ['SCREW', 1200]].map(([x, qty]) => ({ rm: `RM-${x}`, so: 'SO-A', qty })) });
  const l = run(ds).lines[0];
  assert.equal(l.expectedAdditionalQty, 70);
  assert.equal(l.bottleneck.primary.rm, 'RM-FILTER');
  assert.equal(l.bottleneck.primary.shortage, 60);
  assert.equal(l.bottleneck.secondary[0].rm, 'RM-MOTOR');
});
test('9 aggregation is quantity weighted, not an average of percentages', () => {
  const mk = (p, e) => ({ plannedQty: p, expectedOnTimeQty: e, actualCompletedQty: 0, actualOnTimeQty: 0, actualLateQty: 0, qtyAtRisk: p - e, unitPrice: null, valueAtRisk: null, status: 'open' });
  assert.equal(Math.round(summarise([mk(100, 80), mk(900, 450)]).readinessScore), 53);
});
test('10 financial exposure = qty at risk x price', () => {
  const l = run(one(100, 70)).lines[0];
  assert.equal(l.qtyAtRisk, 30);
  assert.equal(l.valueAtRisk, 240000);
});
test('10b missing price is unknown, never zero', () => {
  const ds = one(100, 70, { soLines: [] });
  const r = run(ds);
  assert.equal(r.lines[0].valueAtRisk, null);
  assert.equal(r.summary.valueAtRisk, null);
  assert.equal(r.summary.unpricedQuantity, 100);
});
test('18 zero planned quantity -> not applicable, no NaN', () => {
  assert.equal(summarise([]).readinessScore, null);
  const r = run(one(0, 10));
  assert.equal(r.summary.readinessScore, null);
  assert.ok(!JSON.stringify(r.summary).includes('NaN'));
});
test('19 missing and pending BOM are blocked with a reason, never 100%', () => {
  const ds = mini({ plan: [{ id: 'PL1', date: '2026-12-18', so: 'SO-A', fg: 'FG-X', qty: 50 }, { id: 'PL2', date: '2026-12-19', so: 'SO-A', fg: 'FG-P', qty: 50 }],
    bom: [{ fg: 'FG-P', rm: 'RM-A', q: 1, status: 'pending' }], inv: [{ rm: 'RM-A', so: 'SO-A', qty: 999 }], fgs: ['FG-X'] });
  const r = run(ds);
  assert.deepEqual(r.lines.map((l) => l.status), ['blocked', 'blocked']);
  assert.equal(r.summary.readinessScore, 0);
  assert.match(r.lines[0].reason, /No bill of materials/);
  assert.match(r.lines[1].reason, /not approved/);
});
test('8 material usable after the build date cannot count; one usable on/before can', () => {
  const ds = one(100, 0);
  const ctx = prepareContext(ds, dec, cfg);
  const late = runReadiness(ctx, { mods: { addInventory: [{ rm: 'RM-A', quantity: 100, availableDate: '2026-12-20', soId: 'SO-A' }] } });
  const ok = runReadiness(ctx, { mods: { addInventory: [{ rm: 'RM-A', quantity: 100, availableDate: '2026-12-18', soId: 'SO-A' }] } });
  assert.equal(late.summary.expectedOnTimeQty, 0);
  assert.equal(ok.summary.expectedOnTimeQty, 100);
});
test('20 identical inputs give identical results (deterministic engine, no random draws)', () => {
  const a = JSON.stringify(run(one(100, 60)).summary), b = JSON.stringify(run(one(100, 60)).summary);
  assert.equal(a, b);
});
test('16 views aggregate the same plan-line results (filter invariance)', () => {
  const ds = mini({ plan: [{ id: 'PL1', date: '2026-12-18', so: 'SO-A', fg: 'FG-1', qty: 80 }, { id: 'PL2', date: '2026-12-19', so: 'SO-B', fg: 'FG-1', qty: 60 }],
    bom: [{ fg: 'FG-1', rm: 'RM-A', q: 1 }], inv: [{ rm: 'RM-A', qty: 100 }] , sos: ['SO-A', 'SO-B'] });
  const r = run(ds);
  const sum = (arr, k) => arr.reduce((s, x) => s + x[k], 0);
  for (const view of [r.daily, r.orders, r.products]) assert.equal(sum(view, 'expectedOnTimeQty'), r.summary.expectedOnTimeQty);
  const a = r.lines.find((l) => l.soId === 'SO-A'), b = r.lines.find((l) => l.soId === 'SO-B');
  assert.equal(a.expectedOnTimeQty, 80); assert.equal(b.expectedOnTimeQty, 20);   // B's allocation is fixed by the full competition
  assert.equal(r.orders.find((o) => o.key === 'SO-B').expectedOnTimeQty, 20);
});
