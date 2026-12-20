// What-if simulator. Changes are translated into an overlay ("mods") consumed by the SAME readiness engine.
// Nothing in the dataset or in the prepared context is mutated, so a scenario can never leak into the baseline.
import { prepareContext, runReadiness } from './readiness.service.js';
import { buildSources } from './incoming-stock.service.js';
import { isIsoDate } from '../utils/date.js';
import { scoringConfig } from '../config/scoring.config.js';

const bad = (msg) => { const e = new Error(msg); e.status = 400; throw e; };

export function changesToMods(ctx, changes, cfg = ctx.cfg || scoringConfig) {
  if (!Array.isArray(changes)) bad('changes must be an array');
  if (changes.length > cfg.maxScenarioChanges) bad(`At most ${cfg.maxScenarioChanges} changes are allowed`);
  const { ds, cutoff } = ctx;
  const mods = { addInventory: [], movePo: new Map(), approvePo: new Map(), clearQuality: new Map(), approveBom: new Set(), expedite: new Map(), raisePo: [], realloc: [] };
  const assumptions = [], used = new Set(), transferTotals = new Map();
  const sources = buildSources(ctx);
  const outstanding = new Map(sources.filter(s=>s.kind==='PO_LINE').map(s=>[s.polId,s]));
  const pending = new Map(sources.filter(s=>s.kind==='PENDING_RECEIPT').map(s=>[s.receiptId,s]));
  const once = key => {if(used.has(key)) bad(`Conflicting or duplicate scenario change: ${key}`);used.add(key);};
  const date = (value, name) => {if(!isIsoDate(value)||value<cutoff.forecastStart) bad(`${name} must be a valid date on or after ${cutoff.forecastStart}`);};
  const qty = (v, min=0) => {if(!Number.isFinite(v)||v<=min||v>1e9)bad('Quantity must be finite, positive and at most 1 billion');};
  const rm = code=>{if(ds.products.get(code)?.type!=='RM')bad(`${code} is not a known raw material`);};
  const so = id=>{if(id && (!ds.salesOrders.has(id)||!cutoff.known(ds.salesOrders.get(id).createdDate)))bad(`Unknown sales order ${id} at cutoff`);};
  for (const c of changes) {
    switch (c.type) {
      case 'ADD_INVENTORY':
      case 'RAISE_PO': {
        rm(c.rmCode);qty(c.quantity);so(c.soId);
        const arrival=c.type==='RAISE_PO'?c.expectedUsableDate:c.availableDate;
        date(arrival,'Usable date');
        (c.type==='RAISE_PO'?mods.raisePo:mods.addInventory).push({rm:c.rmCode,quantity:c.quantity,availableDate:arrival,soId:c.soId||null});
        assumptions.push(`${c.type==='RAISE_PO'?'Hypothetical new PO: ':'Additional inventory: '}${c.quantity} of ${c.rmCode} usable on ${arrival}${c.soId?' for '+c.soId:' as free stock'}; not a supplier commitment.`);
        break;
      }
      case 'MOVE_PO_DATE': {
        const s=outstanding.get(c.poLineId);
        if(!s)bad(`Unknown or fully received PO line ${c.poLineId} at cutoff`);
        if(!s.approved)bad('Only approved outstanding PO lines support a promised-date change; approve pending orders first in a separate scenario.');
        once('poLine:'+c.poLineId); date(c.newPromisedDate,'Promised date');
        mods.movePo.set(c.poLineId,c.newPromisedDate);
        assumptions.push(`${c.poLineId} promised date becomes ${c.newPromisedDate}; historical delay pattern still applies.`);
        break;
      }
      case 'EXPEDITE_PO': {
        if(!Array.isArray(c.poLineIds)||!c.poLineIds.length||c.poLineIds.length>100)bad('Choose 1–100 outstanding PO lines');
        date(c.expectedUsableDate,'Expedited usable date');
        for(const id of c.poLineIds){
          const s=outstanding.get(id); if(!s?.approved)bad(`PO line ${id} must be approved and outstanding at cutoff`);
          once('poLine:'+id);mods.expedite.set(id,c.expectedUsableDate);
        }
        assumptions.push(`Replace the existing outstanding supply schedule for ${c.poLineIds.join(', ')} with a hypothetical usable arrival on ${c.expectedUsableDate}; historical quality pass rate still applies.`);
        break;
      }
      case 'APPROVE_PO': {
        const po=ds.pos.get(c.poId);
        if(!po||!cutoff.known(po.createdDate))bad(`Unknown PO ${c.poId} at cutoff`);
        if(cutoff.known(po.approvedDate))bad(`${c.poId} is already approved`);
        if(![...outstanding.values()].some(s=>s.poId===c.poId))bad('PO has no outstanding quantity');
        once('po:'+c.poId);date(c.approvalDate,'Approval date');
        mods.approvePo.set(c.poId,c.approvalDate);
        assumptions.push(`${c.poId} approved on ${c.approvalDate}; historical post-approval lead and inspection lag apply.`);
        break;
      }
      case 'CLEAR_QUALITY': {
        const p=pending.get(c.receiptId);if(!p)bad(`${c.receiptId} is not pending at cutoff`);
        const max=p.knownPassedQty??p.outQty;
        if(!Number.isFinite(c.passedQuantity)||c.passedQuantity<0||c.passedQuantity>max)bad(`passedQuantity must be between 0 and ${max}`);
        if(p.knownPassedQty!==null && c.passedQuantity!==p.knownPassedQty)bad('Inspection already known; only booking date can be changed, not accepted quantity');
        once('receipt:'+c.receiptId);date(c.usableDate,'Usable date');
        mods.clearQuality.set(c.receiptId,{passedQty:c.passedQuantity,usableDate:c.usableDate});
        assumptions.push(`${c.receiptId}: ${c.passedQuantity} units usable on ${c.usableDate}; no previously rejected parts are recovered.`);
        break;
      }
      case 'APPROVE_BOM': {
        const b=ds.bomByFg.get(c.fgCode);
        if(!b||b.invalid)bad(`No valid BOM exists for ${c.fgCode}`);
        if(String(b.version)!==String(c.bomVersion))bad(`${c.fgCode} has BOM version ${b.version}, not ${c.bomVersion}`);
        if(b.approved)bad('BOM is already approved');
        once('bom:'+c.fgCode);mods.approveBom.add(c.fgCode);
        assumptions.push(`BOM v${c.bomVersion} of ${c.fgCode} treated as approved; materials still required.`);
        break;
      }
      case 'REALLOCATE_STOCK': {
        rm(c.rmCode);so(c.fromSoId);so(c.toSoId);qty(c.quantity);
        if(!c.fromSoId||!c.toSoId||c.fromSoId===c.toSoId)bad('Select different donor and recipient orders');
        date(c.transferDate,'Transfer date');
        if(c.transferDate!==cutoff.forecastStart)bad('Transfers are supported only at forecast start using physically usable reserved stock; future transfers are not modelled');
        const k=c.fromSoId+'|'+c.rmCode;
        const usedQty=(transferTotals.get(k)||0)+c.quantity;
        const cap=ctx.inventory.reserved.get(c.fromSoId)?.get(c.rmCode)||0;
        if(usedQty>cap+1e-9)bad(`Insufficient opening reserved stock: ${cap} of ${c.rmCode}`);
        transferTotals.set(k,usedQty);
        mods.realloc.push({fromSo:c.fromSoId,toSo:c.toSoId,rm:c.rmCode,qty:c.quantity});
        assumptions.push(`Transfer ${c.quantity} of ${c.rmCode} from ${c.fromSoId} to ${c.toSoId} at forecast start; donor commitments are recalculated for the selected horizon.`);
        break;
      }
      default: bad(`Unknown change type ${c.type}`);
    }
  }
  return {mods,assumptions};
}

const keyOf = (l) => l.planLineId;
export function simulate(ds, req, cfg = scoringConfig, ctxIn = null) {
  const ctx = ctxIn || prepareContext(ds, { month: req.month, asOfDate: req.asOfDate, cutoffMode: req.cutoffMode || 'opening', planVersion:req.planVersion }, cfg);
  const { mods, assumptions } = changesToMods(ctx, req.changes || [], ctx.cfg);
  const base = runReadiness(ctx);
  const scn = runReadiness(ctx, { mods });
  return compare(ctx, base, scn, assumptions);
}

export function compare(ctx, base, scn, assumptions = []) {
  const bMap = new Map(base.lines.map((l) => [keyOf(l), l]));
  const affected = new Map();
  for (const l of scn.lines) {
    const b = bMap.get(keyOf(l));
    if (Math.abs(l.expectedOnTimeQty - b.expectedOnTimeQty) > 1e-6) {
      const e = affected.get(l.soId) || { soId: l.soId, baselineQty: 0, scenarioQty: 0, plannedQty: 0 };
      e.baselineQty += b.expectedOnTimeQty; e.scenarioQty += l.expectedOnTimeQty; e.plannedQty += l.plannedQty; affected.set(l.soId, e);
    }
  }
  const dMap = new Map(base.daily.map((d) => [d.key, d]));
  return {
    month: ctx.month, asOfDate: ctx.asOfDate,
    baseline: { readinessScore: base.summary.readinessScore, expectedOnTimeQty: base.summary.expectedOnTimeQty, valueAtRisk: base.summary.valueAtRisk, unpricedAtRiskQty:base.summary.unpricedAtRiskQty },
    scenario: { readinessScore: scn.summary.readinessScore, expectedOnTimeQty: scn.summary.expectedOnTimeQty, valueAtRisk: scn.summary.valueAtRisk, unpricedAtRiskQty:scn.summary.unpricedAtRiskQty },
    readinessImprovementPoints: scn.summary.readinessScore===null||base.summary.readinessScore===null?null:scn.summary.readinessScore - base.summary.readinessScore,
    additionalBuildableUnits: scn.summary.expectedOnTimeQty - base.summary.expectedOnTimeQty,
    valueUnlocked: base.summary.valueAtRisk !== null && scn.summary.valueAtRisk !== null ? base.summary.valueAtRisk - scn.summary.valueAtRisk : null,
    remainingBottlenecks: scn.bottlenecks,
    affectedOrders: [...affected.values()].sort((a, b) => (b.scenarioQty - b.baselineQty) - (a.scenarioQty - a.baselineQty)),
    dailyComparison: scn.daily.map((d) => ({ date: d.key, plannedQty: d.plannedQty, baselineQty: dMap.get(d.key).expectedOnTimeQty, scenarioQty: d.expectedOnTimeQty, baselineScore: dMap.get(d.key).readinessScore, scenarioScore: d.readinessScore })),
    assumptions: [...assumptions, 'Moving or adding supply never changes which builds are planned; the original plan stays the denominator in both scores.'],
  };
}
