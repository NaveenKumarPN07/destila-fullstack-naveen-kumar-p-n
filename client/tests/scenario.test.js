import { describe as suite, it, expect } from 'vitest';
import { TYPES, describe, defaultDraft, buildChange } from '../src/utils/scenario.js';
const DATE = '2026-12-15';
const draft = { ...defaultDraft(DATE), rmCode: 'RM-GLS-75S', quantity: '1000', soId: 'SO-168', poLineIds: 'PO-4827-3', poLineId: 'PO-4827-3', fromSoId: 'SO-172', toSoId: 'SO-168', poId: 'PO-4785', receiptId: 'GRN-01173', passedQuantity: '147', fgCode: 'HB-4B-BR' };
suite('scenario validation and lazy descriptions', () => {
  it.each(Object.keys(TYPES))('builds and describes %s without accessing unrelated properties', type => {
    const c = buildChange({ ...draft, type }, DATE);
    expect(c.type).toBe(type);
    expect(describe(c)).not.toMatch(/undefined|Unsupported/);
  });
  it.each([
    { quantity: '0' }, { quantity: '-2' }, { quantity: '' }, { quantity: 'Infinity' }, { rmCode: '' }, { rmCode: 'invalid code' }, { availableDate: '2026-02-30' }, { availableDate: '2026-12-14' }, { availableDate: '' },
    { type:'REALLOCATE_STOCK', toSoId: 'SO-172' },
    { type:'EXPEDITE_PO', poLineIds: '' }, { type:'EXPEDITE_PO', poLineIds:'PO-1,PO-1' },
    { type:'MOVE_PO_DATE', poLineId:'' }, { type:'APPROVE_PO', poId:'' }, { type:'CLEAR_QUALITY', passedQuantity:'' }, { type:'CLEAR_QUALITY', passedQuantity:'-1' }, { type:'APPROVE_BOM', fgCode:'' },
  ])('rejects invalid manual draft %j', overrides => expect(() => buildChange({ ...draft, ...overrides }, DATE)).toThrow());
  it('permits zero accepted quantity for quality clearance', () => expect(buildChange({ ...draft, type: 'CLEAR_QUALITY', passedQuantity: '0' }, DATE).passedQuantity).toBe(0));
});
