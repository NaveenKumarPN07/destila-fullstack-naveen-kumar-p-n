// Compare only additional forecast production with additional on-time actuals for the same future plan lines.
import { monthBounds } from '../utils/date.js';
import { monthsUpTo, matchActuals, splitCredit } from './demand.service.js';

export function calibrationAsOf(ds, month, outerCutoff) {
  const start = `${month}-01`;
  const eligible = ds.snapshotDates.filter(d=>!outerCutoff||outerCutoff.knownSnapshot(d));
  if (eligible.some(d=>d<start)) return start;
  return eligible.find(d=>d>=start&&d<=monthBounds(month).end) || start;
}

export function executionYield(ds,targetMonth,cutoff,cfg,prepare,run) {
  const used=[];let pred=0,act=0;
  for(const m of monthsUpTo(ds,targetMonth)){
    if(m===targetMonth||monthBounds(m).end>=cutoff.limit||monthBounds(m).end>cfg.productionReportedThrough)continue;
    const origin=calibrationAsOf(ds,m,cutoff);
    if(origin>=cutoff.limit)continue;
    // First October origin is the opening snapshot, not a claimed 1 October prediction.
    const mode=origin===m+'-01'?'before':'opening';
    const c=prepare(ds,{month:m,asOfDate:origin,cutoffMode:mode,noCalibration:true},{...cfg,excludeCancelledOrders:false});
    const res=run(c,{model:'improved',yieldOverride:1});
    const {credit}=matchActuals(c.universe.lines,ds.actuals.filter(a=>cutoff.known(a.buildDate)));
    const relevant=res.lines.filter(l=>l.buildDate>=c.cutoff.forecastStart);
    const p=relevant.reduce((s,l)=>s+l.materialFeasibleRemainingQty,0);
    const a=relevant.reduce((s,l)=>s+Math.max(0,splitCredit(credit.get(l.planLineId),l.buildDate).onTime-l.actualOnTimeQty),0);
    if(p>0){pred+=p;act+=a;used.push({month:m,calibratedAsOf:origin,cutoffMode:mode,predictedFeasibleQty:p,actualOnTimeQty:a,planLines:relevant.length});}
  }
  const value=pred>0?Math.max(0,Math.min(1,act/pred)):1;
  return {value,months:used,numerator:act,denominator:pred,note:used.length?'Historical additional on-time output / additional material-feasible forecast on comparable future plan lines; clipped to [0,1]. Not causal.':'No eligible completed calibration period; no adjustment applied'};
}
