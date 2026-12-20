// Runs the mandatory 1 Nov back-test, the partial 1 Dec back-test and a sensitivity sweep. Prints JSON.
// Usage: node scripts/run-backtest.js [dataDir]
import path from 'node:path';
import { readAllTables } from '../src/ingestion/csv-reader.js';
import { buildDataset } from '../src/services/dataset.service.js';
import { runBacktest } from '../src/services/backtest.service.js';
import { scoringConfig } from '../src/config/scoring.config.js';

const dir = process.argv[2] || process.env.DATA_DIR || path.resolve(process.cwd(), '../data');
const ds = buildDataset(readAllTables(dir));
const runs = { nov: { month: '2026-11', asOfDate: '2026-11-01' }, dec: { month: '2026-12', asOfDate: '2026-12-01', evalThrough: '2026-12-14' } };
const slim = (b) => ({ predicted: b.improved.predictedRate, actualOnTime: b.improved.actualOnTimeRate, signedErr: b.improved.signedErrorPts, absErr: b.improved.absoluteErrorPts, dailyMAE: b.improved.dailyMAE, baselineAbsErr: b.baseline.absoluteErrorPts, baselinePredicted: b.baseline.predictedRate });
const out = { main: {}, sensitivity: [] };
for (const [k, r] of Object.entries(runs)) out.main[k] = runBacktest(ds, r);
const variants = [
  ['default', {}], ['supplierPriorStrength=2', { supplierPriorStrength: 2 }], ['supplierPriorStrength=10', { supplierPriorStrength: 10 }],
  ['overdueFallbackProbability=0.05', { overdueFallbackProbability: 0.05 }], ['overdueFallbackProbability=0.2', { overdueFallbackProbability: 0.2 }],
  ['commonPartsPolicy=snapshot', { commonPartsPolicy: 'snapshot' }], ['useExecutionYield=false', { useExecutionYield: false }], ['excludeCancelledOrders=true (current status sensitivity)', { excludeCancelledOrders: true }],
];
for (const [name, over] of variants) {
  const cfg = { ...scoringConfig, ...over };
  out.sensitivity.push({ variant: name, nov: slim(runBacktest(ds, { ...runs.nov, cfg })), dec: slim(runBacktest(ds, { ...runs.dec, cfg })) });
}
console.log(JSON.stringify(out, null, 1));
