import { useState } from 'react';
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useBacktest } from '../hooks/useApi.js';
import { Query } from '../components/common/States.jsx';
import DataTable from '../components/common/DataTable.jsx';
import { num, pct, pts } from '../utils/format.js';
import { shortDate } from '../utils/date.js';

const RUNS = { nov: { label: '1 Nov prediction → November (mandatory)', params: { month: '2026-11', asOfDate: '2026-11-01' } }, dec: { label: '1 Dec prediction → 1–14 Dec only (partial)', params: { month: '2026-12', asOfDate: '2026-12-01', evalThrough: '2026-12-14' } } };

export default function BacktestPage() {
  const [run, setRun] = useState('nov');
  const q = useBacktest(RUNS[run].params);
  return (
    <div className="space-y-4">
      <div className="flex gap-2">{Object.entries(RUNS).map(([k, v]) => <button key={k} className={`btn ${run === k ? 'btn-primary' : ''}`} onClick={() => setRun(k)}>{v.label}</button>)}</div>
      <Query q={q}>{(b) => (
        <>
          <div className="card p-4 text-sm space-y-1">
            <div><b>Cutoff:</b> {b.cutoffRule}. Stock snapshot used: {b.snapshotUsed} (rolled forward {b.reconciliation.fromDate} → cutoff). Plan: {b.planVersion}.</div>
            <div><b>Eligible data:</b> {num(b.eligibleData.purchaseOrders)} POs, {num(b.eligibleData.receipts)} receipts, {num(b.eligibleData.qualityChecks)} quality checks, {b.eligibleData.inventorySnapshots} snapshots, {num(b.eligibleData.actualBuildRows)} build rows. <b>Excluded as future:</b> {num(b.excludedFutureData.purchaseOrders)} POs, {num(b.excludedFutureData.receipts)} receipts, {num(b.excludedFutureData.qualityChecks)} checks, {num(b.excludedFutureData.actualBuildRows)} build rows.</div>
            <div><b>Target:</b> credited on-time units / original planned units for evaluated build dates. Raw actual production in month: {num(b.rawActualWithinMonth)} units; credited by evaluation end: {num(b.improved.actualBuiltByEndQty)} units; material-only prediction: {pct(b.improved.materialReadinessRate)}.</div>
            {b.partial && <div className="text-amber-800">Partial evaluation: only build dates up to {b.evaluatedThrough} (actuals end {b.actualDataEndsOn}). This is not a full-month validation.</div>}
            {b.retrospective && <div className="text-amber-800">Retrospective: the model design was refined after seeing the first November result.</div>}
          </div>
          <div className="grid md:grid-cols-3 gap-3">
            {[['Predicted on-time rate', pct(b.improved.predictedRate)], ['Actual on-time rate', pct(b.improved.actualOnTimeRate), `${num(b.improved.actualOnTimeQty)} of ${num(b.improved.plannedQty)} units`], ['Error (predicted − actual)', pts(b.improved.signedErrorPts, 2), `absolute ${b.improved.absoluteErrorPts} pts · positive = over-prediction`]].map(([k, v, s]) => (
              <div key={k} className="card p-4"><div className="text-xs font-semibold uppercase text-slate-600">{k}</div><div className="text-3xl font-bold">{v}</div>{s && <div className="text-xs text-slate-500">{s}</div>}</div>))}
          </div>
          <div className="card"><h3 className="font-semibold p-4 pb-2">Baseline vs improved model (same target)</h3>
            <DataTable data={[{ m: 'Baseline: stock + approved POs on promised dates', ...b.baseline }, { m: 'Improved: delay model, approvals, quality, shared stock, execution yield', ...b.improved }]}
              columns={[{ header: 'Model', accessorKey: 'm' }, { header: 'Predicted', accessorKey: 'predictedRate', cell: (c) => pct(c.getValue()) }, { header: 'Actual on time', accessorKey: 'actualOnTimeRate', cell: (c) => pct(c.getValue()) },
                { header: 'Signed error', accessorKey: 'signedErrorPts', cell: (c) => pts(c.getValue(), 2) }, { header: 'Absolute error', accessorKey: 'absoluteErrorPts', cell: (c) => `${c.getValue()} pts` }, { header: 'Daily MAE (units)', accessorKey: 'dailyMAE', cell: (c) => num(c.getValue(), 1) },
                { header: 'Total built by end', accessorKey: 'actualBuiltByEndRate', cell: (c) => pct(c.getValue()) }]} /></div>
          <div className="card"><h3 className="font-semibold p-4 pb-2">Sensitivity (one parameter changed at a time)</h3><DataTable data={b.sensitivity || []} columns={[{header:'Variant',accessorKey:'variant'},{header:'Predicted',accessorKey:'predictedRate',cell:c=>pct(c.getValue(),2)},{header:'Actual',accessorKey:'actualOnTimeRate',cell:c=>pct(c.getValue(),2)},{header:'Absolute error (pts)',accessorKey:'absoluteErrorPts'}]} /></div>
          <div className="card p-4"><h3 className="font-semibold mb-2">Daily predicted vs actual on-time units (by scheduled build date)</h3>
            <div role="img" aria-label="Daily predicted versus actual units" style={{ height: 280 }}><ResponsiveContainer><ComposedChart data={b.improved.daily.map((d) => ({ ...d, label: shortDate(d.date) }))}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="label" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} /><Tooltip formatter={(v) => num(v, 2)} /><Legend />
              <Bar dataKey="plannedQty" name="Planned" fill="#e2e8f0" /><Line dataKey="predictedQty" name="Predicted" stroke="#1f4e9c" strokeWidth={2} dot={false} /><Line dataKey="actualQty" name="Actual" stroke="#15803d" strokeWidth={2} dot={false} /></ComposedChart></ResponsiveContainer></div></div>
          <div className="grid lg:grid-cols-2 gap-4">
            <div className="card"><h3 className="font-semibold p-4 pb-2">Product-level errors</h3><DataTable data={b.improved.byProduct} columns={[{ header: 'Product', accessorKey: 'key' }, { header: 'Planned', accessorKey: 'plannedQty' }, { header: 'Predicted %', accessorKey: 'predictedRate' }, { header: 'Actual %', accessorKey: 'actualRate' }, { header: 'Error pts', accessorKey: 'signedErrorPts' }]} /></div>
            <div className="card"><h3 className="font-semibold p-4 pb-2">Order-level errors (largest 15)</h3><DataTable data={b.improved.byOrder} columns={[{ header: 'Order', accessorKey: 'key' }, { header: 'Planned', accessorKey: 'plannedQty' }, { header: 'Predicted %', accessorKey: 'predictedRate' }, { header: 'Actual %', accessorKey: 'actualRate' }, { header: 'Error pts', accessorKey: 'signedErrorPts' }]} /></div>
          </div>
          <div className="card p-4 text-sm"><h3 className="font-semibold">What drove the difference</h3>
            <ul className="list-disc pl-5"><li>Units predicted but not built on time although parts were fine: {num(b.improved.overPredictedWhereMaterialsWereFine)} (labour, machine or scheduling delay is not in the model).</li>
              <li>Units built on time that the model gave no chance: {num(b.improved.underPredictedWhereModelSawNoSupply)}.</li><li>Line-level over / under prediction: {num(b.improved.lineLevelOverPredictedUnits)} / {num(b.improved.lineLevelUnderPredictedUnits)} units.</li></ul>
            <h3 className="font-semibold mt-3">Limitations</h3><ul className="list-disc pl-5">{b.limitations.map((l) => <li key={l}>{l}</li>)}</ul></div>
        </>)}</Query>
    </div>
  );
}
