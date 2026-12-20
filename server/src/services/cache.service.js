// Small in-memory cache of prepared contexts and ranked actions. The dataset is immutable after load,
// so a (month, as-of, cutoff mode) key is enough. Cleared when the dataset is reloaded.
import { prepareContext, runReadiness } from './readiness.service.js';
import { generateActions } from './action-impact.service.js';
import { scoringConfig } from '../config/scoring.config.js';

let stores = new WeakMap();
export const clearCache = () => { stores = new WeakMap(); };
function cacheFor(ds){if(!stores.has(ds))stores.set(ds,new Map());return stores.get(ds);}

export function resolveRequest(q = {}, cfg = scoringConfig) {
  return { month: q.month || cfg.defaultMonth, asOfDate: q.asOfDate || cfg.defaultAsOfDate, cutoffMode: q.cutoffMode || 'opening', planVersion: q.planVersion };
}
const keyOf = (r) => `${r.month}|${r.asOfDate}|${r.cutoffMode}|${r.planVersion || ''}|${JSON.stringify(scoringConfig)}`;

export function getContext(ds, q) {
  const store=cacheFor(ds);
  const req = resolveRequest(q);
  const k = `ctx:${keyOf(req)}`;
  if (!store.has(k)) store.set(k, prepareContext(ds, req));
  return store.get(k);
}
export function getBaseline(ds, q) {
  const store=cacheFor(ds);
  const req = resolveRequest(q);
  const k = `base:${keyOf(req)}`;
  if (!store.has(k)) store.set(k, runReadiness(getContext(ds, req)));
  return store.get(k);
}
export function getActions(ds, q) {
  const store=cacheFor(ds);
  const req = resolveRequest(q);
  const k = `act:${keyOf(req)}`;
  if (!store.has(k)) store.set(k, generateActions(getContext(ds, req), getBaseline(ds, req)));
  return store.get(k);
}
