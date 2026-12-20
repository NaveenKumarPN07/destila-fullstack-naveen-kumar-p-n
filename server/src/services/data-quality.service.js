import { computeQualityReport } from '../ingestion/quality-report.js';
let cached = null;
export function dataQuality(ds) {
  if (!cached || cached.ds !== ds) cached = { ds, report: computeQualityReport(ds.raw, ds) };
  return cached.report;
}
export const clearQualityCache = () => { cached = null; };
