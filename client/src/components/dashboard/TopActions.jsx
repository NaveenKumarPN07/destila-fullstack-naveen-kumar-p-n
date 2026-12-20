import { Link, useNavigate } from 'react-router-dom';
import { FlaskConical } from 'lucide-react';
import { inr, num, pts } from '../../utils/format.js';

export default function TopActions({ actions, month, asOfDate, evaluatedCount, candidateCount }) {
  const nav = useNavigate();
  const best = actions[0];
  if (!best) return <div className="card p-4">No corrective action improves readiness right now.</div>;
  return (
    <section className="card p-5 border-l-4 border-l-navy-700" aria-labelledby="best-h">
      <h3 id="best-h" className="text-sm font-semibold uppercase tracking-wide text-slate-600">{evaluatedCount < candidateCount ? "Highest-impact evaluated action" : "Most impactful single action"}</h3>
      {evaluatedCount < candidateCount && <p className="text-xs text-amber-800">Evaluated {evaluatedCount} of {candidateCount} candidate actions; ranking is not exhaustive.</p>}
      <p className="text-xl font-semibold mt-1">{best.title}</p>
      <p className="text-slate-700 mt-1">{best.rootCause}</p>
      <div className="flex flex-wrap gap-6 mt-3 text-sm">
        <div><div className="text-slate-500">Readiness</div><b className="text-lg text-green-800">{pts(best.impactPercentagePoints, 2)}</b></div>
        <div><div className="text-slate-500">Extra on-time units</div><b className="text-lg">{num(best.additionalBuildableUnits)}</b></div>
        <div><div className="text-slate-500">Order value unlocked</div><b className="text-lg">{inr(best.estimatedValueUnlocked)}</b></div>
        <div><div className="text-slate-500">Owner</div><b className="text-lg">{best.ownerName || 'Assignment required'}</b></div>
      </div>
      <ul className="mt-3 text-xs text-slate-600 list-disc pl-5">{best.assumptions.map((a) => <li key={a}>{a}</li>)}</ul>
      <div className="mt-3 flex gap-2">
        <button className="btn btn-primary" onClick={() => nav('/what-if', { state: { title: best.title, changes: best.scenarioChanges, month, asOfDate } })}><FlaskConical size={14} />Open in what-if</button>
        <Link className="btn" to="/chase">See all {actions.length}+ ranked actions</Link>
      </div>
    </section>
  );
}
