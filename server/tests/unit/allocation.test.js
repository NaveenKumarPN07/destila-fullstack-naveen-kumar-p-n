import test from 'node:test';
import assert from 'node:assert/strict';
import { mini, cfg, dec } from '../fixtures/builder.js';
import { computeReadiness, prepareContext, runReadiness } from '../../src/services/readiness.service.js';
import { matchActuals } from '../../src/services/demand.service.js';

test('4 shared free stock is never double counted: A=80, B=20, combined 71.43%', () => {
  const ds = mini({ plan: [{ id: 'PL-A', date: '2026-12-18', so: 'SO-A', fg: 'FG-1', qty: 80 }, { id: 'PL-B', date: '2026-12-19', so: 'SO-B', fg: 'FG-1', qty: 60 }],
    bom: [{ fg: 'FG-1', rm: 'RM-A', q: 1 }], inv: [{ rm: 'RM-A', qty: 100 }], sos: ['SO-A', 'SO-B'] });
  const r = computeReadiness(ds, dec, {}, cfg);
  assert.equal(r.lines.find((l) => l.planLineId === 'PL-A').expectedAdditionalQty, 80);
  assert.equal(r.lines.find((l) => l.planLineId === 'PL-B').expectedAdditionalQty, 20);
  assert.equal(r.summary.readinessScore.toFixed(2), '71.43');
});
test('5 reserved stock of another order cannot be consumed', () => {
  const ds = mini({ plan: [{ id: 'PL-B', date: '2026-12-18', so: 'SO-B', fg: 'FG-1', qty: 60 }],
    bom: [{ fg: 'FG-1', rm: 'RM-A', q: 1 }], inv: [{ rm: 'RM-A', so: 'SO-A', qty: 50 }, { rm: 'RM-A', qty: 20 }], sos: ['SO-A', 'SO-B'] });
  const r = computeReadiness(ds, dec, {}, cfg);
  assert.equal(r.lines[0].expectedAdditionalQty, 20);
  assert.equal(r._alloc.leftover.reserved.get('SO-A').get('RM-A'), 50);
});
test('own reservation is used before free stock', () => {
  const ds = mini({ plan: [{ id: 'PL-A', date: '2026-12-18', so: 'SO-A', fg: 'FG-1', qty: 30 }],
    bom: [{ fg: 'FG-1', rm: 'RM-A', q: 1 }], inv: [{ rm: 'RM-A', so: 'SO-A', qty: 50 }, { rm: 'RM-A', qty: 20 }] });
  const r = computeReadiness(ds, dec, {}, cfg);
  assert.equal(r._alloc.leftover.reserved.get('SO-A').get('RM-A'), 20);
  assert.equal(r._alloc.leftover.free.get('RM-A'), 20);
});
test('12 interacting bottlenecks: fixing one part can give zero improvement', () => {
  const ds = mini({ plan: [{ id: 'PL1', date: '2026-12-18', so: 'SO-A', fg: 'FG-1', qty: 100 }],
    bom: [{ fg: 'FG-1', rm: 'RM-MOTOR', q: 1 }, { fg: 'FG-1', rm: 'RM-FILTER', q: 2 }], inv: [{ rm: 'RM-MOTOR', so: 'SO-A', qty: 80 }, { rm: 'RM-FILTER', so: 'SO-A', qty: 140 }] });
  const ctx = prepareContext(ds, dec, cfg);
  const add = (rm, quantity) => ({ addInventory: [{ rm, quantity, availableDate: '2026-12-16', soId: 'SO-A' }] });
  const base = runReadiness(ctx).summary.readinessScore;
  const filters = runReadiness(ctx, { mods: add('RM-FILTER', 60) }).summary.readinessScore;
  const motors = runReadiness(ctx, { mods: add('RM-MOTOR', 20) }).summary.readinessScore;
  const both = runReadiness(ctx, { mods: { addInventory: [...add('RM-FILTER', 60).addInventory, ...add('RM-MOTOR', 20).addInventory] } }).summary.readinessScore;
  assert.equal(base, 70); assert.equal(filters, 80); assert.equal(motors, 70); assert.equal(both, 100);
});
test('14 cumulative incoming supply is added once, not on every production day', () => {
  const ds = mini({ plan: [18, 19, 20].map((d, i) => ({ id: `PL${i}`, date: `2026-12-${d}`, so: 'SO-A', fg: 'FG-1', qty: 100 })), bom: [{ fg: 'FG-1', rm: 'RM-A', q: 1 }], rms: ['RM-A'] });
  const ctx = prepareContext(ds, dec, cfg);
  const r = runReadiness(ctx, { mods: { addInventory: [{ rm: 'RM-A', quantity: 100, availableDate: '2026-12-18', soId: 'SO-A' }] } });
  assert.equal(r.summary.expectedOnTimeQty, 100); // not 300
});
test('15 one actual build never satisfies two plan lines', () => {
  const lines = [{ id: 'L1', soId: 'SO-A', fg: 'FG-1', buildDate: '2026-12-10', qty: 60 }, { id: 'L2', soId: 'SO-A', fg: 'FG-1', buildDate: '2026-12-12', qty: 60 }];
  const { credit, surplus } = matchActuals(lines, [{ internalId: 1, buildDate: '2026-12-10', soId: 'SO-A', fg: 'FG-1', qty: 100 }]);
  assert.equal(credit.get('L1').credited, 60); assert.equal(credit.get('L2').credited, 40);
  const over = matchActuals(lines, [{ internalId: 1, buildDate: '2026-12-10', soId: 'SO-A', fg: 'FG-1', qty: 500 }]);
  assert.equal(over.credit.get('L1').credited + over.credit.get('L2').credited, 120); // capped at plan
  assert.equal(over.surplus.get('SO-A|FG-1'), 380);
});
test('missed build dates are never forecast as on-time', () => {
  const ds = mini({ plan: [{ id: 'PL1', date: '2026-12-10', so: 'SO-A', fg: 'FG-1', qty: 100 }], bom: [{ fg: 'FG-1', rm: 'RM-A', q: 1 }], inv: [{ rm: 'RM-A', so: 'SO-A', qty: 500 }] });
  const l = computeReadiness(ds, dec, {}, cfg).lines[0];
  assert.equal(l.status, 'missed'); assert.equal(l.expectedOnTimeQty, 0);
});

test('common parts (free stock only, no POs) are replenished and never constrain, when that policy is on', () => {
  const ds = mini({ plan: [{ id: 'PL1', date: '2026-12-18', so: 'SO-A', fg: 'FG-1', qty: 100 }], bom: [{ fg: 'FG-1', rm: 'RM-SCREW', q: 12 }], inv: [{ rm: 'RM-SCREW', qty: 5 }] });
  assert.equal(computeReadiness(ds, dec, {}, { ...cfg, commonPartsPolicy: 'replenished' }).summary.readinessScore, 100);
  assert.equal(computeReadiness(ds, dec, {}, cfg).summary.readinessScore, 0);   // snapshot policy: 5 screws build 0 units
});
