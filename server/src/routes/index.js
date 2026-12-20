import { Router } from 'express';
import { asyncHandler } from '../middleware/error-handler.js';
import { validate } from '../middleware/validate.js';
import { readinessQuery, chaseQuery, backtestQuery, inboxQuery, idParam } from '../schemas/filters.schema.js';
import { scenarioBody } from '../schemas/scenario.schema.js';
import { getDataset } from '../data-store.js';
import * as dash from '../services/dashboard.service.js';
import { getActions, getContext, resolveRequest } from '../services/cache.service.js';
import { simulate } from '../services/scenario.service.js';
import { runBacktest, backtestSensitivity } from '../services/backtest.service.js';
import { inbox } from '../services/inbox.service.js';
import { dataQuality } from '../services/data-quality.service.js';

const r = Router();
const ok = (fn) => asyncHandler(async (req, res) => res.json(await fn(getDataset(), req)));

r.get('/health', (_req, res) => { try { const ds = getDataset(); res.json({ status: 'ok', planLines: ds.plan.length, purchaseOrders: ds.pos.size }); } catch { res.status(503).json({ status: 'starting' }); } });
r.get('/dashboard', validate(readinessQuery), ok((ds, req) => dash.dashboard(ds, req.valid.query)));
for (const view of ['monthly', 'daily', 'orders', 'products']) r.get(`/readiness/${view}`, validate(readinessQuery), ok((ds, req) => dash.readinessView(ds, req.valid.query, view)));
r.get('/readiness/plan-lines/:id', validate(idParam, 'params'), validate(readinessQuery), ok((ds, req) => dash.planLineDetail(ds, req.valid.query, req.valid.params.id)));
r.get('/orders/:id', validate(idParam, 'params'), validate(readinessQuery), ok((ds, req) => dash.orderDetail(ds, req.valid.query, req.valid.params.id)));
r.get('/materials/:id', validate(idParam, 'params'), validate(readinessQuery), ok((ds, req) => dash.materialDetail(ds, req.valid.query, req.valid.params.id)));
r.get('/purchase-orders/:id', validate(idParam, 'params'), validate(readinessQuery), ok((ds, req) => dash.purchaseOrderDetail(ds, req.valid.query, req.valid.params.id)));
r.get('/suppliers', validate(readinessQuery), ok((ds, req) => dash.suppliers(ds, req.valid.query)));
r.get('/suppliers/:id', validate(idParam, 'params'), validate(readinessQuery), ok((ds, req) => dash.supplierDetail(ds, req.valid.query, req.valid.params.id)));
r.get('/chase-list', validate(chaseQuery), ok((ds, req) => {
  const q = req.valid.query; const base = resolveRequest(q);
  let rows = getActions(ds, base);
  if (q.owner) rows = rows.filter((a) => a.ownerName === q.owner);
  if (q.supplier) rows = rows.filter((a) => a.supplierName === q.supplier);
  if (q.actionType) rows = rows.filter((a) => a.actionType === q.actionType);
  if (q.urgentWithinDays !== undefined) rows = rows.filter((a) => a.daysToFirstAffectedBuild <= q.urgentWithinDays);
  const all = getActions(ds, base);
  return {
    month: base.month, asOfDate: base.asOfDate, rows,
    facets: { owners: [...new Set(all.map((a) => a.ownerName).filter(Boolean))].sort(), suppliers: [...new Set(all.map((a) => a.supplierName).filter(Boolean))].sort(), actionTypes: [...new Set(all.map((a) => a.actionType))].sort() },
    candidateCount:all[0]?.candidateCount??0,evaluatedCount:all[0]?.evaluatedCount??0,candidateLimitReached:all[0]?.candidateLimitReached??false,
    caveat: 'Impacts are measured one action at a time and are not additive: complementary bottlenecks mean several actions may be needed together.',
  };
}));
r.post('/scenarios/simulate', validate(scenarioBody, 'body'), ok((ds, req) => {
  const body = req.valid.body, base = resolveRequest(body);
  return simulate(ds, { ...base, changes: body.changes }, undefined, getContext(ds, base));
}));
const btCaches = new WeakMap();
r.get('/backtest', validate(backtestQuery), ok((ds, req) => {
  const q = req.valid.query;
  const args = { month: q.month || '2026-11', asOfDate: q.asOfDate || '2026-11-01', evalThrough: q.evalThrough || null };
  if(!btCaches.has(ds))btCaches.set(ds,new Map());
  const btCache=btCaches.get(ds);
  const k = JSON.stringify(args);
  if (!btCache.has(k)) btCache.set(k, {...runBacktest(ds, { ...args, retrospective: true }),sensitivity:backtestSensitivity(ds,args)});
  return btCache.get(k);
}));
r.get('/inbox', validate(inboxQuery), ok((ds, req) => inbox(ds, req.valid.query)));
r.get('/data-quality', ok((ds) => dataQuality(ds)));
export default r;
