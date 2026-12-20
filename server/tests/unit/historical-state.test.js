import test from 'node:test';
import assert from 'node:assert/strict';
import { mini, cfg } from '../fixtures/builder.js';
import { makeCutoff } from '../../src/services/historical-state.service.js';
import { prepareContext } from '../../src/services/readiness.service.js';
import { buildInitialInventory } from '../../src/services/inventory.service.js';

test('cutoff conventions are explicit and differ on the boundary day', () => {
  const before = makeCutoff({ asOfDate: '2026-11-01', mode: 'before' }), eod = makeCutoff({ asOfDate: '2026-11-01', mode: 'endOfDay' });
  assert.equal(before.known('2026-10-31'), true); assert.equal(before.known('2026-11-01'), false);
  assert.equal(eod.known('2026-11-01'), true); assert.equal(eod.known('2026-11-02'), false);
  assert.throws(() => makeCutoff({ asOfDate: '2026-11-01' }));
});
const leak = () => mini({
  plan: [{ id: 'PL1', date: '2026-11-10', so: 'SO-A', fg: 'FG-1', qty: 100, version: '2026-11 final' }], bom: [{ fg: 'FG-1', rm: 'RM-A', q: 1 }],
  pos: [{ id: 'PO1', so: 'SO-A', created: '2026-10-05 09:00', approved: '2026-10-06 09:00' }], pols: [{ id: 'POL1', po: 'PO1', rm: 'RM-A', qty: 100, promised: '2026-10-20' }],
  receipts: [{ id: 'R1', line: 'POL1', gate: '2026-11-05', grn: '2026-11-05', qty: 100 }], qc: [{ receipt: 'R1', at: '2026-11-06 10:00', passed: 100, rejected: 0 }],
  inv: [{ rm: 'RM-Z', so: 'SO-A', qty: 1, date: '2026-10-26' }],
});
test('6 a receipt dated after the cutoff does not touch the historical prediction', () => {
  const ctx = prepareContext(leak(), { month: '2026-11', asOfDate: '2026-11-01', cutoffMode: 'before' }, cfg);
  assert.equal(ctx.supplier.receivedByLine.get('POL1') ?? 0, 0);       // outstanding stays 100
  assert.equal(ctx.supplier.obs.length, 0);                              // not a delay observation
  assert.equal(ctx.inventory.reserved.get('SO-A')?.get('RM-A') ?? 0, 0);
});
test('7 quality rejection: only passed quantity becomes usable', () => {
  const ds = mini({ pos: [{ id: 'PO1', so: 'SO-A' }], pols: [{ id: 'POL1', po: 'PO1', rm: 'RM-A', qty: 100, promised: '2026-12-10' }],
    receipts: [{ id: 'R1', line: 'POL1', gate: '2026-12-11', grn: '2026-12-11', qty: 100 }], qc: [{ receipt: 'R1', at: '2026-12-12 10:00', passed: 80, rejected: 20 }], plan: [{ id: 'PL1', date: '2026-12-20', so: 'SO-A', fg: 'FG-1', qty: 10 }],
    inv: [{ rm: 'RM-Z', so: 'SO-A', qty: 1, date: '2026-12-10' }], bom: [{ fg: 'FG-1', rm: 'RM-A', q: 1 }], fgs: ['FG-1'] });
  const ctx = prepareContext(ds, { month: '2026-12', asOfDate: '2026-12-15', cutoffMode: 'endOfDay' }, cfg);
  assert.equal(ctx.inventory.reserved.get('SO-A').get('RM-A'), 80);
});
test('13 a receipt already inside the chosen snapshot is not added again', () => {
  const ds = mini({ pos: [{ id: 'PO1', so: 'SO-A' }], pols: [{ id: 'POL1', po: 'PO1', rm: 'RM-A', qty: 100, promised: '2026-12-01' }],
    receipts: [{ id: 'R1', line: 'POL1', gate: '2026-12-05', grn: '2026-12-05', qty: 100 }], qc: [{ receipt: 'R1', at: '2026-12-06 10:00', passed: 100, rejected: 0 }],
    inv: [{ rm: 'RM-A', so: 'SO-A', qty: 100, date: '2026-12-10' }], bom: [{ fg: 'FG-1', rm: 'RM-A', q: 1 }], fgs: ['FG-1'] });
  const cut = makeCutoff({ asOfDate: '2026-12-15', mode: 'endOfDay' });
  const inv = buildInitialInventory(ds, cut);
  assert.equal(inv.reserved.get('SO-A').get('RM-A'), 100);   // not 200
  assert.equal(inv.snapshotDate, '2026-12-10');
});
test('latest eligible snapshot is used; snapshots are never summed', () => {
  const ds = mini({ inv: [{ rm: 'RM-A', qty: 10, date: '2026-12-01' }, { rm: 'RM-A', qty: 20, date: '2026-12-07' }, { rm: 'RM-A', qty: 30, date: '2026-12-14' }, { rm: 'RM-A', qty: 40, date: '2026-12-15' }] });
  assert.equal(buildInitialInventory(ds, makeCutoff({ asOfDate: '2026-12-15', mode: 'endOfDay' })).free.get('RM-A'), 40);
  assert.equal(buildInitialInventory(ds, makeCutoff({ asOfDate: '2026-12-15', mode: 'before' })).free.get('RM-A'), 30);
});
