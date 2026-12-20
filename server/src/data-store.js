// Holds the in-memory dataset (loaded once at start-up from PostgreSQL or the CSV folder).
import { loadRawTables } from './repositories/data.repository.js';
import { buildDataset } from './services/dataset.service.js';
import { clearCache } from './services/cache.service.js';
import { clearQualityCache } from './services/data-quality.service.js';
import { logger } from './config/logger.js';

let ds = null;
export async function loadDataset() {
  const raw = await loadRawTables();
  ds = buildDataset(raw);
  clearCache(); clearQualityCache();
  logger.info({ plan: ds.plan.length, poLines: ds.poLines.size }, 'dataset loaded');
  return ds;
}
export const setDataset = (d) => { ds = d; clearCache(); clearQualityCache(); };
export function getDataset() {
  if (!ds) { const e = new Error('Dataset is not loaded yet'); e.status = 503; throw e; }
  return ds;
}
