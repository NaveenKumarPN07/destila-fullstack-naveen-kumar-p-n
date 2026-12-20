import test from 'node:test';
import assert from 'node:assert/strict';
import { mini, cfg } from '../fixtures/builder.js';
import { prepareContext } from '../../src/services/readiness.service.js';

test('pass rate = passed / (passed + rejected) = 95%, with fallback hierarchy', () => {
  const rec = Array.from({ length: 5 }, (_, i) => ({ id: `R${i}`, line: 'POL1', gate: '2026-10-10', grn: '2026-10-10', qty: 200 }));
  const ds = mini({ pos: [{ id: 'PO1', so: 'SO-A' }], pols: [{ id: 'POL1', po: 'PO1', rm: 'RM-A', qty: 1000, promised: '2026-10-09' }], receipts: rec,
    qc: rec.map((r, i) => ({ receipt: r.id, at: '2026-10-11 09:00', passed: i === 0 ? 150 : 200, rejected: i === 0 ? 50 : 0 })),
    inv: [{ rm: 'RM-Z', qty: 1, date: '2026-12-10' }], rms: ['RM-A', 'RM-B'], plan: [{ id: 'PL1', date: '2026-12-20', so: 'SO-A', fg: 'FG-1', qty: 10 }] });
  const ctx = prepareContext(ds, { month: '2026-12', asOfDate: '2026-12-15', cutoffMode: 'endOfDay' }, { ...cfg });
  const pr = ctx.quality.passRate('V1', 'RM-A');
  assert.equal(pr.rate, 0.95 + 0 * 1); assert.equal(pr.source, 'supplier+material');
  assert.equal(ctx.quality.passRate('V1', 'RM-B').source, 'supplier');   // material has no history -> supplier level
});
test('no quality history never defaults to 100%', () => {
  const ds = mini({ inv: [{ rm: 'RM-Z', qty: 1, date: '2026-12-10' }], rms: ['RM-A'], plan: [{ id: 'PL1', date: '2026-12-20', so: 'SO-A', fg: 'FG-1', qty: 10 }] });
  const ctx = prepareContext(ds, { month: '2026-12', asOfDate: '2026-12-15', cutoffMode: 'endOfDay' }, { ...cfg });
  assert.equal(ctx.quality.passRate('V1', 'RM-A').rate, null);
});
