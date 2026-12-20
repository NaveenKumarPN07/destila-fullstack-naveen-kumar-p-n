import test from 'node:test';
import assert from 'node:assert/strict';
import { mini, cfg, dec } from '../fixtures/builder.js';
import { prepareContext, runReadiness } from '../../src/services/readiness.service.js';
import { generateActions } from '../../src/services/action-impact.service.js';
import { simulate } from '../../src/services/scenario.service.js';

// Product needs 1 motor + 2 filters. Stock: 80 motors, 80 filters (=> 40 units). Open POs: 60 filters, 20 motors.
function fixture() {
  const hist = Array.from({ length: 5 }, (_, i) => ({ id: `RH${i}`, line: 'POL-H', gate: '2026-10-10', grn: '2026-10-10', qty: 100 }));
  return mini({
    plan: [{ id: 'PL1', date: '2026-12-20', so: 'SO-A', fg: 'FG-1', qty: 100 }],
    bom: [{ fg: 'FG-1', rm: 'RM-MOTOR', q: 1 }, { fg: 'FG-1', rm: 'RM-FILTER', q: 2 }],
    inv: [{ rm: 'RM-MOTOR', so: 'SO-A', qty: 80 }, { rm: 'RM-FILTER', so: 'SO-A', qty: 80 }],
    pos: [{ id: 'PO-H', so: 'SO-A', created: '2026-10-01 09:00' }, { id: 'PO-F', so: 'SO-A', created: '2026-12-01 09:00', approved: '2026-12-02 09:00' }, { id: 'PO-M', so: 'SO-A', created: '2026-12-01 09:00', approved: '2026-12-02 09:00' }],
    pols: [{ id: 'POL-H', po: 'PO-H', rm: 'RM-FILTER', qty: 500, promised: '2026-10-10' }, { id: 'POL-F', po: 'PO-F', rm: 'RM-FILTER', qty: 60, promised: '2026-12-10' }, { id: 'POL-M', po: 'PO-M', rm: 'RM-MOTOR', qty: 20, promised: '2026-12-10' }],
    receipts: hist, qc: hist.map((r) => ({ receipt: r.id, at: '2026-10-10 12:00', passed: 100, rejected: 0 })),
  });
}
test('action ranking: expediting the limiting part wins; the non-limiting part shows zero impact', () => {
  const ctx = prepareContext(fixture(), dec, cfg);
  const acts = generateActions(ctx);
  const f = acts.find((a) => a.actionId.startsWith('EXPEDITE_PO:PO-F')), m = acts.find((a) => a.actionId.startsWith('EXPEDITE_PO:PO-M'));
  assert.ok(f && m);
  assert.ok(f.impactPercentagePoints > 20);
  assert.ok(Math.abs(m.impactPercentagePoints) < 1e-9);
  assert.ok(m.note);
  assert.equal(acts[0].actionId, f.actionId);
  assert.equal(f.ownerName, 'Buyer One');
  assert.equal(f.priority, 1);
});
test('11 scenarios never mutate the dataset or the prepared context', () => {
  const ds = fixture();
  const ctx = prepareContext(ds, dec, cfg);
  const before = JSON.stringify([...ctx.inventory.reserved].map(([k, v]) => [k, [...v]])) + JSON.stringify(ds.inventory);
  const baseA = JSON.stringify(runReadiness(ctx).summary);
  const r = simulate(ds, { ...dec, changes: [{ type: 'ADD_INVENTORY', rmCode: 'RM-FILTER', quantity: 500, availableDate: '2026-12-16', soId: 'SO-A' }] }, cfg, ctx);
  assert.ok(r.readinessImprovementPoints > 0);
  assert.equal(JSON.stringify([...ctx.inventory.reserved].map(([k, v]) => [k, [...v]])) + JSON.stringify(ds.inventory), before);
  assert.equal(JSON.stringify(runReadiness(ctx).summary), baseA);
});
test('scenario validation rejects bad input', () => {
  const ds = fixture();
  const bad = (changes) => assert.throws(() => simulate(ds, { ...dec, changes }, cfg), (e) => e.status === 400);
  bad([{ type: 'ADD_INVENTORY', rmCode: 'FG-1', quantity: 5, availableDate: '2026-12-16' }]);
  bad([{ type: 'ADD_INVENTORY', rmCode: 'RM-FILTER', quantity: -5, availableDate: '2026-12-16' }]);
  bad([{ type: 'MOVE_PO_DATE', poLineId: 'NOPE', newPromisedDate: '2026-12-16' }]);
  bad([{ type: 'APPROVE_PO', poId: 'PO-F', approvalDate: '2026-12-16' }]);   // already approved
  bad([{ type: 'WHATEVER' }]);
  bad(Array.from({ length: 21 }, () => ({ type: 'ADD_INVENTORY', rmCode: 'RM-FILTER', quantity: 1, availableDate: '2026-12-16' })));
});

test('every ranked action can be replayed in the what-if simulator', () => {
  const ds = fixture();
  const ctx = prepareContext(ds, dec, cfg);
  for (const a of generateActions(ctx).filter((x) => x.scenarioChanges.length)) {
    const r = simulate(ds, { ...dec, changes: a.scenarioChanges }, cfg, ctx);
    assert.ok(Number.isFinite(r.readinessImprovementPoints));
  }
});
