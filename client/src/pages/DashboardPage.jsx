import { AlertTriangle } from 'lucide-react';
import { useDashboard } from '../hooks/useApi.js';
import { Query } from '../components/common/States.jsx';
import ReadinessScore from '../components/dashboard/ReadinessScore.jsx';
import KpiCards from '../components/dashboard/KpiCards.jsx';
import DailyReadinessChart from '../components/dashboard/DailyReadinessChart.jsx';
import BottleneckTable from '../components/dashboard/BottleneckTable.jsx';
import TopActions from '../components/dashboard/TopActions.jsx';

export default function DashboardPage() {
  const q = useDashboard();
  return (
    <Query q={q}>{(d) => (
      <div className="space-y-4">
        <ReadinessScore d={d} />
        <section className="card p-4 grid sm:grid-cols-3 gap-3 text-sm">
          <div><b>Material readiness (before execution yield)</b><p>{d.summary.materialReadinessScore == null ? 'n/a' : d.summary.materialReadinessScore.toFixed(2)+'%'}</p></div>
          <div><b>Adjusted plan (current cancellations)</b><p>{d.adjustedPlan.readinessScore == null ? 'n/a' : d.adjustedPlan.readinessScore.toFixed(2)+'%'} · {d.excludedCancelledQty} excluded units</p><p className="text-xs text-slate-500">{d.adjustedPlanNote}</p></div>
          <div><b>Forecast starts {d.forecastStart}</b><p>Actuals reported through {d.productionReportedThrough}; {d.snapshotAgeDays ?? 'unknown'} days since snapshot.</p><p className="text-xs text-slate-500">Common material policy: {d.commonPartsPolicy}. Evaluated {d.actionEvaluatedCount} of {d.actionCandidateCount} action candidates.</p></div>
        </section>
        <TopActions actions={d.topActions} month={d.month} asOfDate={d.asOfDate} evaluatedCount={d.actionEvaluatedCount} candidateCount={d.actionCandidateCount} />
        <KpiCards s={d.summary} />
        <DailyReadinessChart rows={d.dailyReadiness} thresholds={d.riskThresholds} />
        <BottleneckTable rows={d.topBottlenecks} />
        {d.dataWarnings.length > 0 && (
          <section className="card p-4" aria-labelledby="dw"><h3 id="dw" className="font-semibold flex items-center gap-2"><AlertTriangle size={16} className="text-amber-600" />Data warnings</h3>
            <ul className="list-disc pl-5 mt-2 text-sm text-slate-700 space-y-1">{d.dataWarnings.map((w) => <li key={w}>{w}</li>)}</ul></section>)}
        <p className="text-xs text-slate-500">Score = expected on-time units ÷ planned units. Expected output uses available stock, expected incoming usable material and an execution yield of {(d.executionYield * 100).toFixed(0)}% learned from completed months. {d.cutoff}.</p>
      </div>)}</Query>
  );
}
