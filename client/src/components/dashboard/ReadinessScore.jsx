import RiskBadge from '../common/RiskBadge.jsx';
import { num, pct } from '../../utils/format.js';

// The 10-second answer: one number, one sentence.
export default function ReadinessScore({ d }) {
  const s = d.summary;
  return (
    <section className="card p-6 flex flex-wrap items-center gap-8" aria-labelledby="prs-h">
      <div>
        <h2 id="prs-h" className="text-sm font-semibold uppercase tracking-wide text-slate-600">Plan Readiness Score · {d.month}</h2>
        <div className="text-6xl font-bold text-navy-800 mt-1">{pct(s.readinessScore)}</div>
        <div className="mt-2"><RiskBadge score={s.readinessScore} thresholds={d.riskThresholds} showScore={false} /></div>
      </div>
      <p className="max-w-xl text-lg text-slate-800">
        We expect <b>{num(s.expectedOnTimeQty)}</b> of <b>{num(s.plannedQty)}</b> planned units to be built on time as of {d.asOfDate}.
        About <b>{num(s.quantityAtRisk)}</b> units are at risk. <span className="text-slate-600 text-sm block mt-1">Plan version {d.planVersion} ({d.planStatus}). Stock snapshot {d.snapshotDate}.</span>
      </p>
    </section>
  );
}
