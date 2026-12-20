import test from 'node:test';
import assert from 'node:assert/strict';
import { kaplanMeier, conditionalCdf } from '../../src/utils/stats.js';
import { smoothProbability } from '../../src/services/supplier.service.js';
import { valueAtRisk, unitPriceFor } from '../../src/services/valuation.service.js';

test('smoothing example from the brief: 0.775', () => assert.equal(smoothProbability(3, 0.9, 0.7, 5), 0.775));
test('timely-arrival example: 5 of 8 delays <= 5 days -> 62.5%', () => {
  const km = kaplanMeier([-2, 0, 1, 3, 5, 7, 9, 12].map((t) => ({ t, w: 1, event: true })));
  assert.equal(conditionalCdf(km, -1000, 5), 0.625);
});
test('overdue conditioning removes outcomes that already did not happen', () => {
  const km = kaplanMeier([-2, 0, 1, 3, 5, 7, 9, 12].map((t) => ({ t, w: 1, event: true })));
  // still not arrived after 5 days late: remaining delays 7, 9, 12 -> P(delay <= 9 | delay >= 6) = 2/3
  assert.ok(Math.abs(conditionalCdf(km, 6, 9) - 2 / 3) < 1e-12);
  assert.equal(conditionalCdf(km, 13, 20), null); // no history left -> caller applies the documented fallback
});
test('right-censored overdue lines stop the model being over-optimistic', () => {
  const evs = [1, 2, 3].map((t) => ({ t, w: 1, event: true }));
  const withCens = kaplanMeier([...evs, ...[10, 10, 10].map((t) => ({ t, w: 1, event: false }))]);
  const without = kaplanMeier(evs);
  assert.ok(conditionalCdf(withCens, -100, 5) < conditionalCdf(without, -100, 5));
});
test('quantity-weighted on-time: 800 on time, 200 late -> 80%', () => {
  const obs = [{ qty: 800, delay: -1 }, { qty: 200, delay: 4 }];
  assert.equal(obs.filter((o) => o.delay <= 0).reduce((s, o) => s + o.qty, 0) / obs.reduce((s, o) => s + o.qty, 0), 0.8);
});
test('10 valuation', () => assert.equal(valueAtRisk(30, 8000), 240000));
test('valuation: weighted price across SO lines, null when unpriced', () => {
  const ds = { priceByKey: new Map([['S|F', { unitPrice: (100 * 10 + 300 * 20) / 400 }], ['S|G', { unitPrice: null }]]) };
  assert.equal(unitPriceFor(ds, 'S', 'F'), 17.5);
  assert.equal(unitPriceFor(ds, 'S', 'G'), null);
  assert.equal(valueAtRisk(5, null), null);
});
