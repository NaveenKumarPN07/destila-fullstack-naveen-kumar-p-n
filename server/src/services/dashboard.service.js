import { getBaseline, getContext, getActions, resolveRequest } from './cache.service.js';
import { prepareContext, runReadiness } from './readiness.service.js';
import { knownReceipts } from './historical-state.service.js';
import { scoringConfig } from '../config/scoring.config.js';

const strip = ({ _supplies, _alloc, lines, ...rest }) => rest;
const cleanAction = (a) => a;

export function dashboard(ds, q) {
  const req = resolveRequest(q);
  const r = getBaseline(ds, req);
  const actions = getActions(ds, req);
  const cancelled = r.lines.filter(l=>ds.salesOrders.get(l.soId)?.status==='cancelled');
  const excludedCancelledQty=cancelled.reduce((s,l)=>s+l.plannedQty,0);
  const adjusted=excludedCancelledQty>0 ? runReadiness(prepareContext(ds,{...req,noCalibration:true},{...scoringConfig,excludeCancelledOrders:true}),{yieldOverride:r.meta.executionYield}).summary : r.summary;
  return {
    month: req.month, asOfDate: req.asOfDate, cutoff: r.meta.cutoffLabel, planVersion: r.meta.planVersion, planStatus: r.meta.planStatus,
    snapshotDate:r.meta.snapshotDate,snapshotAgeDays:r.meta.snapshotAgeDays,forecastStart:r.meta.forecastStart, productionReportedThrough:r.meta.productionReportedThrough,commonPartsPolicy:r.meta.commonPartsPolicy,commonParts:r.meta.commonParts, executionYield: r.meta.executionYield, executionYieldDetail: r.meta.executionYieldDetail,
    riskThresholds: scoringConfig.riskThresholds,
    summary:r.summary, originalPlan:r.summary, adjustedPlan:adjusted, excludedCancelledQty, adjustedPlanNote:'Optional current-status scenario; cancellation dates unavailable. Original plan is the headline and chase-list denominator.', actionCandidateCount:actions[0]?.candidateCount??0, actionEvaluatedCount:actions[0]?.evaluatedCount??0, dailyReadiness: r.daily, topBottlenecks: r.bottlenecks, topActions: actions.slice(0, 5).map(cleanAction),
    dataWarnings: r.warnings,
  };
}

export function readinessView(ds, q, view) {
  const req = resolveRequest(q);
  const r = getBaseline(ds, req);
  let lines = r.lines;
  if (q.date) lines = lines.filter((l) => l.buildDate === q.date);
  if (q.soId) lines = lines.filter((l) => l.soId === q.soId);
  if (q.fgCode) lines = lines.filter((l) => l.fgCode === q.fgCode);
  if (view === 'monthly') return { ...strip(r), month: req.month, asOfDate: req.asOfDate };
  // Filtered views re-aggregate the SAME plan-line results; allocation is never recalculated for a filter.
  const key = { daily: (l) => l.buildDate, orders: (l) => l.soId, products: (l) => l.fgCode }[view];
  const groups = new Map();
  for (const l of lines) { const k = key(l); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(l); }
  return {
    month: req.month, asOfDate: req.asOfDate, filters: { date: q.date, soId: q.soId, fgCode: q.fgCode },
    rows: [...groups.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, ls]) => ({ key: k, ...summaryOf(ls), lines: ls.map(lineBrief) })),
  };
}
const lineBrief = (l) => ({ planLineId: l.planLineId, soId: l.soId, fgCode: l.fgCode, fgName: l.fgName, buildDate: l.buildDate, plannedQty: l.plannedQty, expectedOnTimeQty: l.expectedOnTimeQty, actualOnTimeQty: l.actualOnTimeQty, qtyAtRisk: l.qtyAtRisk, readinessScore: l.readinessScore, status: l.status, reason: l.reason, valueAtRisk: l.valueAtRisk });
import { summarise } from './readiness.service.js';
const summaryOf = (ls) => summarise(ls);

export function planLineDetail(ds, q, id) {
  const ctx = getContext(ds, q);
  const r = getBaseline(ds, q);
  const l = r.lines.find((x) => x.planLineId === id);
  if (!l) { const e = new Error(`Plan line ${id} is not in ${ctx.month}`); e.status = 404; throw e; }
  const materials = l.materials.map((m) => {
    const sources = r._supplies.filter((s) => s.rm === m.rm && (s.soId === l.soId || s.soId === null)).map((s) => ({
      kind: s.kind, purchaseOrderId: s.poId, receiptId: s.receiptId, supplierName: s.vendorName, ownerName: ds.people.get(s.buyerId)?.name ?? null,
      outstandingQty: s.outQty, promisedDate: s.promised, approved: s.approved, qualityPassRate: s.passRate, expectedUsableByBuildDate: s.cum(l.buildDate), pendingStage:s.pendingStage, knownPassedQty:s.knownPassedQty,
    }));
    return { ...m, name: ds.products.get(m.rm)?.name, sources };
  });
  // Allocation details exist only for eligible, unfinished forecast builds with a
  // valid BOM. Expose the exported BOM separately when allocation is unavailable:
  // it describes theoretical requirements, not historical stock or consumption.
  const bom = materials.length === 0 ? ds.bomByFg.get(l.fgCode) : null;
  const referenceBom = bom ? {
    version: bom.version,
    approved: bom.approved,
    invalid: bom.invalid,
    parts: bom.lines.map(m => {
      const qty = Number.isFinite(m.qty) && m.qty > 0 ? m.qty : null;
      const product = ds.products.get(m.rm);
      return { rm: m.rm, name: product?.name, uom: product?.uom, qtyPerFg: qty,
        plannedRequirement: qty === null ? null : l.plannedQty * qty, status: m.status };
    }),
  } : null;
  return {
    planLine: lineBrief(l), formula: 'ExpectedOnTime = ActualOnTime + (buildable quantity x execution yield), capped at plan; PRS = ExpectedOnTime / Planned',
    explanation: { actualOnTimeQty: l.actualOnTimeQty, actualLateQty: l.actualLateQty, expectedAdditionalQty: l.expectedAdditionalQty, materialBuildableQty:l.materialFeasibleRemainingQty, executionYield: r.meta.executionYield, unitPrice: l.unitPrice },
    bottleneck: l.bottleneck, materials, referenceBom,
  };
}

export function orderDetail(ds, q, soId) {
  const so = ds.salesOrders.get(soId);
  if (!so) { const e = new Error(`Unknown sales order ${soId}`); e.status = 404; throw e; }
  const ctx=getContext(ds,q);
  if(!ctx.cutoff.known(so.createdDate)){const e=new Error('Sales order not known at cutoff');e.status=404;throw e;}
  const r = getBaseline(ds, q);
  const lines = r.lines.filter((l) => l.soId === soId);
  return {
    order: { ...so, statusNote:'Current export status; no status change history is available', customerName: ds.customers.get(so.customerId)?.name, salespersonName: ds.people.get(so.salespersonId)?.name },
    summary: summarise(lines), lines: lines.map(lineBrief),
    salesLines: ds.soLines.filter((l) => l.soId === soId),
  };
}

export function materialDetail(ds, q, code) {
  const p = ds.products.get(code);
  if (!p) { const e = new Error(`Unknown product ${code}`); e.status = 404; throw e; }
  const ctx = getContext(ds, q), r = getBaseline(ds, q);
  const reserved = [...ctx.inventory.reserved].map(([so, m]) => ({ soId: so, qty: m.get(code) || 0 })).filter((x) => x.qty > 0);
  return {
    product: p, snapshotDate: ctx.inventory.snapshotDate, freeStock: ctx.inventory.free.get(code) || 0, reservedStock: reserved,
    commonPart: ctx.commonParts.has(code), stockRebuiltFromLedger: ctx.inventory.reconstructed.has(code),
    supplies: r._supplies.filter((s) => s.rm === code).map((s) => ({ kind: s.kind, purchaseOrderId: s.poId, soId: s.soId, supplierName: s.vendorName, outstandingQty: s.outQty, promisedDate: s.promised, approved: s.approved, ownerName: ds.people.get(s.buyerId)?.name ?? null })),
    usedBy: [...ds.bomByFg.values()].filter((b) => b.lines.some((l) => l.rm === code)).map((b) => ({ fgCode: b.fg, qtyPerFg: b.lines.find((l) => l.rm === code).qty, bomApproved: b.approved })),
  };
}

export function purchaseOrderDetail(ds, q, poId) {
  const po = ds.pos.get(poId);
  if (!po) { const e = new Error(`Unknown purchase order ${poId}`); e.status = 404; throw e; }
  const ctx = getContext(ds, q), r = getBaseline(ds, q);
  if (!ctx.cutoff.known(po.createdDate)) {const e=new Error(`PO ${poId} not known at this cutoff`);e.status=404;throw e;}
  const receipts=knownReceipts(ds,ctx.cutoff).list.filter(x=>x.po.id===poId);
  const lines=(ds.linesByPo.get(poId)||[]).map(l=>{
    const {qtyReceivedLatest,...master}=l;
    const src=r._supplies.find(s=>s.polId===l.id&&s.kind==='PO_LINE');
    const receivedKnown=ctx.supplier.receivedByLine.get(l.id)||0;
    return {...master,name:ds.products.get(l.rm)?.name,receivedKnown,outstandingQty:src?.outQty??Math.max(0,l.qty-receivedKnown),
      receipts:receipts.filter(x=>x.line.id===l.id).map(x=>({...x.r,gate:ctx.cutoff.known(x.r.gate)?x.r.gate:null,grn:ctx.cutoff.known(x.r.grn)?x.r.grn:null,quality:x.qc}))};
  });
  const {status,approvedDate,...knownPo}=po;
  const approved=ctx.cutoff.known(approvedDate);
  return {purchaseOrder:{...knownPo,status:approved?'approved':'pending',approvedDate:approved?approvedDate:null,vendorName:ds.vendors.get(po.vendorId)?.name,buyerName:ds.people.get(po.buyerId)?.name,approved},lines,supplier:ctx.supplier.statsFor(po.vendorId),historicalNote:'Promised dates are static reference fields; change history is unavailable.'};
}

export function suppliers(ds, q) {
  const ctx = getContext(ds, q), r = getBaseline(ds, q);
  const out = [];
  for (const v of ds.vendors.values()) {
    const s = ctx.supplier.statsFor(v.id);
    const mine = r._supplies.filter((x) => x.vendorId === v.id && x.kind === 'PO_LINE');
    const affected = new Set(); let units = 0;
    for (const l of r.lines) if (l.qtyAtRisk > 0 && l.bottleneck?.primary && mine.some((x) => x.rm === l.bottleneck.primary.rm && x.soId === l.soId)) { affected.add(l.planLineId); units += l.qtyAtRisk; }
    out.push({
      vendorId: v.id, name: v.name, country: v.country, lane: v.lane, ...s, qualityPassRate: ctx.quality.passRate(v.id, '__supplier__').rate,
      pendingApprovalPOs: new Set(mine.filter((x) => !x.approved).map((x) => x.poId)).size,
      overduePOs: new Set(mine.filter((x) => x.approved && x.promised < ctx.cutoff.asOfDate).map((x) => x.poId)).size,
      openPOs: new Set(mine.map((x) => x.poId)).size, affectedPlanLines: affected.size, affectedUnitsAtRisk: units,
    });
  }
  return { asOfDate: ctx.asOfDate, rows: out.sort((a, b) => b.affectedUnitsAtRisk - a.affectedUnitsAtRisk || b.observations - a.observations) };
}
export function supplierDetail(ds, q, id) {
  const all = suppliers(ds, q).rows.find((x) => x.vendorId === id);
  if (!all) { const e = new Error(`Unknown supplier ${id}`); e.status = 404; throw e; }
  const r = getBaseline(ds, q);
  return { supplier: all, openPurchaseOrders: r._supplies.filter((x) => x.vendorId === id && x.kind === 'PO_LINE').map((x) => ({ purchaseOrderId: x.poId, poLineId: x.polId, rm: x.rm, soId: x.soId, outstandingQty: x.outQty, promisedDate: x.promised, approved: x.approved, ownerName: ds.people.get(x.buyerId)?.name ?? null })) };
}
