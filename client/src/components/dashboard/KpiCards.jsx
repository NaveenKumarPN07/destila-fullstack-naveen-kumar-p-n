import { inr, num } from '../../utils/format.js';

export default function KpiCards({ s }) {
  const items = [
    ['Planned units', num(s.plannedQty)], ['Actual completed units', num(s.actualCompletedQty), `${num(s.actualOnTimeQty)} on time · ${num(s.actualLateQty)} late`],
    ['Expected on-time units', num(s.expectedOnTimeQty), `${num(s.expectedAdditionalQty,1)} forecast additional units`], ['Units at risk', num(s.quantityAtRisk), `${num(s.missedQty)} already missed · ${num(s.blockedQty)} blocked by BOM · ${num(s.unreportedQty)} unreported`],
    ['Estimated order value at risk', inr(s.valueAtRisk), s.unpricedAtRiskQty ? `${num(s.unpricedAtRiskQty, 1)} at-risk units have no price (excluded, not zero)` : 'Order value, not lost profit'],
  ];
  return (
    <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
      {items.map(([k, v, sub]) => (<div key={k} className="card p-4"><div className="text-xs font-semibold uppercase text-slate-600">{k}</div><div className="text-2xl font-bold mt-1">{v}</div>{sub && <div className="text-xs text-slate-500 mt-1">{sub}</div>}</div>))}
    </div>
  );
}
