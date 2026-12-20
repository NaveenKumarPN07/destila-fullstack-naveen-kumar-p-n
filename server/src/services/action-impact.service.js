// Counterfactual action engine: every candidate is applied to a clone-free overlay, scored by the SAME engine, and ranked
// by measured improvement. Single-action impacts are not additive (complementary bottlenecks), and we say so.
import { changesToMods, compare } from './scenario.service.js';
import { knownReceipts } from './historical-state.service.js';
import { runReadiness } from './readiness.service.js';
import { addDays, diffDays } from '../utils/date.js';
import { weightedQuantile } from '../utils/stats.js';
import { scoringConfig } from '../config/scoring.config.js';

const emptyMods = () => ({ addInventory: [], movePo: new Map(), approvePo: new Map(), clearQuality: new Map(), approveBom: new Set(), expedite: new Set(), raisePo: [], realloc: [] });
const nm = (ds, id) => (id ? ds.people.get(id)?.name ?? null : null);
const mostCommon = (arr) => { const m = new Map(); for (const x of arr) if (x) m.set(x, (m.get(x) || 0) + 1); return [...m.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0] ?? null; };

export function generateActions(ctx, baseline = runReadiness(ctx), cfg = ctx.cfg || scoringConfig) {
  const { ds } = ctx; const asOfDate=ctx.cutoff.forecastStart;
  const cand = [];
  const at = baseline.lines.filter((l) => l.qtyAtRisk > 0 && ctx.cutoff.known(ds.salesOrders.get(l.soId)?.createdDate) && (l.status === 'open' || l.status === 'blocked'));
  const pairs = new Map();
  const blockedFg = new Map();
  for (const l of at) {
    if (l.status === 'blocked') { if (!blockedFg.has(l.fgCode)) blockedFg.set(l.fgCode, []); blockedFg.get(l.fgCode).push(l); continue; }
    for (const m of [l.bottleneck?.primary, ...(l.bottleneck?.secondary || [])].filter(Boolean)) {
      const k = `${l.soId}|${m.rm}`;
      const e = pairs.get(k) || { soId: l.soId, rm: m.rm, shortage: 0, lines: [] };
      e.shortage += m.shortage; e.lines.push(l); pairs.set(k, e);
    }
  }
  const sup = baseline._supplies;
  const ordered = [...pairs.values()].sort((a, b) => b.lines.reduce((s, l) => s + l.qtyAtRisk, 0) - a.lines.reduce((s, l) => s + l.qtyAtRisk, 0));
  for (const p of ordered) {
    const dates = [...new Set(p.lines.map((l) => l.buildDate))].sort();
    const orders = [p.soId];
    const mine = sup.filter((s) => s.rm === p.rm && s.soId === p.soId);
    const poLines = mine.filter((s) => s.kind === 'PO_LINE');
    for (const poId of [...new Set(poLines.filter((s) => s.approved).map((s) => s.poId))]) {
      const ls = poLines.filter((s) => s.poId === poId && s.approved);
      const m = emptyMods(); ls.forEach((s) => m.expedite.add(s.polId));
      cand.push({ type: 'EXPEDITE_PO', id: `EXPEDITE_PO:${poId}:${p.rm}`, mods: m, rm: p.rm, poId, supplier: ls[0].vendorName, owner: nm(ds, ls[0].buyerId), ownerBasis: 'Buyer on the purchase order', orders, dates,
        title: `Expedite ${poId} (${ds.products.get(p.rm)?.name || p.rm}) with ${ls[0].vendorName}`,
        rootCause: `Supplier delivery risk: ${Math.round(ls.reduce((s, x) => s + x.outQty, 0))} units outstanding; promised ${ls[0].promised}${ls[0].overdueDays > 0 ? `, already ${ls[0].overdueDays} day(s) past promise` : ''}.`,
        assumptions: [`Optimistic scenario: the supplier ships ${cfg.expediteDays} days from today and the usual inspection lag follows. No supplier has committed to this.`] });
    }
    for (const poId of [...new Set(poLines.filter((s) => !s.approved).map((s) => s.poId))]) {
      const ls = poLines.filter((s) => s.poId === poId); const m = emptyMods(); m.approvePo.set(poId, asOfDate);
      cand.push({ type: 'APPROVE_PO', id: `APPROVE_PO:${poId}:${p.rm}`, mods: m, rm: p.rm, poId, supplier: ls[0].vendorName, owner: nm(ds, ls[0].buyerId), ownerBasis: 'Buyer as coordination owner (approver is not recorded in the data)', orders, dates,
        title: `Approve ${poId} (${ds.products.get(p.rm)?.name || p.rm})`, rootCause: `Purchase order is waiting for approval; its ${Math.round(ls.reduce((s, x) => s + x.outQty, 0))} units cannot ship until approved.`,
        assumptions: ['Approved today; arrival then follows the historical post-approval lead time and inspection lag.'] });
    }
    for (const s of mine.filter((x) => x.kind === 'PENDING_RECEIPT')) {
      const pass = ctx.quality.passRate(s.vendorId, s.rm).rate ?? 0; const m = emptyMods();
      m.clearQuality.set(s.receiptId, { passedQty: s.knownPassedQty ?? Math.round(s.outQty * pass), usableDate: addDays(asOfDate, 1) });
      const histInspector = mostCommon(knownReceipts(ds,ctx.cutoff).list.filter(x=>x.qc && x.line.rm===p.rm).map(x=>x.qc.by));
      cand.push({ type: 'CLEAR_QUALITY_CHECK', id: `CLEAR_QC:${s.receiptId}`, mods: m, rm: p.rm, poId: s.poId, supplier: s.vendorName, owner: nm(ds, s.checkedBy || histInspector), ownerBasis: s.checkedBy ? 'Inspector on the check' : 'Inspector who most often checks this material (inferred)', orders, dates,
        title: `Clear inspection of receipt ${s.receiptId} (${ds.products.get(p.rm)?.name || p.rm})`, rootCause: `${s.outQty} units reached the gate on ${s.arrival} but are still awaiting ${s.pendingStage}.`,
        assumptions: [`Inspected tomorrow with the historical pass rate (${Math.round(pass * 100)}%).`] });
    }
    if (!poLines.length) {
      const lead = leadDays(ctx, p.rm, cfg);
      const qty = Math.ceil(p.shortage);
      const m = emptyMods(); m.raisePo.push({ rm: p.rm, quantity: qty, soId: p.soId, availableDate: addDays(asOfDate, lead) });
      const buyer = mostCommon([...ds.poLines.values()].filter((l) => l.rm === p.rm && ctx.cutoff.known(ds.pos.get(l.poId)?.createdDate)).map((l) => ds.pos.get(l.poId)?.buyerId));
      cand.push({ type: 'RAISE_PO', id: `RAISE_PO:${p.soId}:${p.rm}`, mods: m, rm: p.rm, poId: undefined, supplier: undefined, owner: nm(ds, buyer), ownerBasis: buyer ? 'Buyer who most often purchases this material (inferred)' : 'Unassigned: no purchasing history for this material', orders, dates,
        title: `Raise a purchase order for ${qty} x ${ds.products.get(p.rm)?.name || p.rm} for ${p.soId}`, rootCause: 'No open purchase order exists and available stock does not cover the planned builds.',
        assumptions: [`Hypothetical PO arriving and usable ${lead} days from today (median historical lead time for this material). No supplier has committed to this.`] });
    }
    const left = [...baseline._alloc.leftover.reserved.entries()].filter(([so, mp]) => so !== p.soId && ctx.cutoff.known(ds.salesOrders.get(so)?.createdDate) && (mp.get(p.rm) || 0) > 0 && (ctx.inventory.reserved.get(so)?.get(p.rm)||0)>0).sort((a,b)=>b[1].get(p.rm)-a[1].get(p.rm))[0];
    if (left) {
      const qty = Math.min(Math.floor(left[1].get(p.rm)), Math.floor(ctx.inventory.reserved.get(left[0])?.get(p.rm)||0), Math.ceil(p.shortage));
      if (qty > 0) { const m = emptyMods(); m.realloc.push({ rm: p.rm, fromSo: left[0], toSo: p.soId, qty });
        cand.push({ type: 'REALLOCATE_STOCK', id: `REALLOC:${left[0]}>${p.soId}:${p.rm}`, mods: m, rm: p.rm, owner: null, ownerBasis: 'Unassigned: the data records no stock-allocation owner', orders: [p.soId, left[0]], dates,
          title: `Move ${qty} x ${ds.products.get(p.rm)?.name || p.rm} from ${left[0]} to ${p.soId}`, rootCause: `${left[0]} holds reserved stock that the model does not expect it to use.`,
          assumptions: ['Only currently usable reserved stock, limited by predicted leftover, is moved; donor performance is recalculated within the selected plan horizon.'] }); }
    }
  }
  for (const [fg, ls] of blockedFg) {
    const b = ds.bomByFg.get(fg); if(!b || b.invalid) continue; const m = emptyMods(); m.approveBom.add(fg);
    const inbox = ctx.asOfDate >= cfg.defaultAsOfDate && ctx.cutoff.mode==='endOfDay' ? ds.inbox.find((r) => r.stage === 'BOM not approved' && r.fg_code === fg)?.owner : null;
    cand.push({ type: 'REVIEW_BOM', id: `REVIEW_BOM:${fg}`, mods: m, rm: ls[0]?.materials?.[0]?.rm || '', owner: inbox || null, ownerBasis: inbox ? 'Owner shown for this item in the Value Chain Inbox' : 'Unassigned', orders: [...new Set(ls.map((l) => l.soId))], dates: [...new Set(ls.map((l) => l.buildDate))].sort(),
      title: `Approve bill of materials v${b?.version} for ${ds.products.get(fg)?.name || fg}`, rootCause: ls[0].reason, assumptions: ['BOM approved today as written; part availability is still checked afterwards.'] });
  }

  // Interleave candidate types (each already ordered by units at risk) so one type cannot crowd out the others under the cap.
  const byType = new Map();
  for (const c of [...new Map(cand.map(c=>[c.id,c])).values()]) { if (!byType.has(c.type)) byType.set(c.type, []); byType.get(c.type).push(c); }
  const mixed = [];
  for (let i = 0; i < Math.max(0,...[...byType.values()].map(a=>a.length)); i++) for (const arr of byType.values()) if (arr[i]) mixed.push(arr[i]);
  const results = [];
  for (const c of mixed.slice(0, cfg.maxActionCandidates)) {
    const changes = toScenarioChanges(ctx, c.mods, sup, cfg);
    const canonical = changesToMods(ctx, changes, cfg);
    const scn = runReadiness(ctx, { mods: canonical.mods });
    const cmp = compare(ctx, baseline, scn, canonical.assumptions);
    const changed = scn.lines.filter((l,i)=>Math.abs(l.expectedOnTimeQty-baseline.lines[i].expectedOnTimeQty)>1e-6);
    const add = scn.summary.expectedOnTimeQty - baseline.summary.expectedOnTimeQty;
    results.push({
      actionId: c.id, actionType: c.type, title: c.title, rootCause: c.rootCause, materialCode: c.rm, purchaseOrderId: c.poId, supplierName: c.supplier, ownerName: c.owner ?? undefined,
      ownerBasis: c.ownerBasis, affectedOrderIds: changed.length?[...new Set(changed.map(l=>l.soId))]:c.orders, affectedBuildDates: changed.length?[...new Set(changed.map(l=>l.buildDate))].sort():c.dates,
      baselinePrs: baseline.summary.readinessScore, scenarioPrs: scn.summary.readinessScore, impactPercentagePoints: cmp.readinessImprovementPoints,
      additionalBuildableUnits: add,
      estimatedValueUnlocked: baseline.summary.valueAtRisk !== null && scn.summary.valueAtRisk !== null ? baseline.summary.valueAtRisk - scn.summary.valueAtRisk : null,
      daysToFirstAffectedBuild: diffDays((changed.length?changed.map(l=>l.buildDate).sort():c.dates)[0], asOfDate), assumptions: [...c.assumptions,...canonical.assumptions], scenarioChanges: changes,
      note: add < -1e-6 ? 'This action reduces expected on-time output.' : add <= 1e-6 ? 'No immediate production improvement under current timing and other constraints.' : undefined,
      candidateCount:mixed.length,evaluatedCount:Math.min(mixed.length,cfg.maxActionCandidates),candidateLimitReached:mixed.length>cfg.maxActionCandidates,
    });
  }
  return results.sort((a, b) => b.additionalBuildableUnits - a.additionalBuildableUnits || (b.estimatedValueUnlocked ?? 0) - (a.estimatedValueUnlocked ?? 0) || (a.affectedBuildDates[0] < b.affectedBuildDates[0] ? -1 : a.affectedBuildDates[0] > b.affectedBuildDates[0] ? 1 : 0) || (a.actionId < b.actionId ? -1 : 1))
    .map((a, i) => ({ priority: i + 1, ...a }));
}

function leadDays(ctx, rm, cfg) {
  const items = [];
  for (const l of ctx.ds.poLines.values()) {
    if (l.rm !== rm) continue;
    const po = ctx.ds.pos.get(l.poId);
    for (const r of ctx.ds.receiptsByLine.get(l.id) || []) { const a = r.gate || r.grn; if (ctx.cutoff.known(a) && ctx.cutoff.known(po.createdDate)) items.push({ v: diffDays(a, po.createdDate), w: r.qty }); }
  }
  return Math.max(1, weightedQuantile(items, 0.5) ?? cfg.newPoLeadDaysFallback);
}

/** Canonical scenario changes: no extra inventory for existing PO expedites/transfers. */
function toScenarioChanges(ctx, mods, sup, cfg) {
  const { ds } = ctx; const asOfDate=ctx.cutoff.forecastStart;
  const out = [];
  for (const polId of mods.expedite) {
    const x = sup.find((s) => s.polId === polId && s.kind === 'PO_LINE');
    if (x) out.push({ type: 'EXPEDITE_PO', poLineIds:[polId], expectedUsableDate:addDays(asOfDate,cfg.expediteDays+ctx.quality.medianLag(x.lane)) });
  }
  for (const [poId, d] of mods.approvePo) out.push({ type: 'APPROVE_PO', poId, approvalDate: d });
  for (const [receiptId, v] of mods.clearQuality) out.push({ type: 'CLEAR_QUALITY', receiptId, passedQuantity: v.passedQty, usableDate: v.usableDate });
  for (const fg of mods.approveBom) out.push({ type: 'APPROVE_BOM', fgCode: fg, bomVersion: String(ds.bomByFg.get(fg)?.version) });
  for (const a of mods.raisePo) out.push({ type: 'RAISE_PO', rmCode:a.rm, quantity:a.quantity, expectedUsableDate:a.availableDate, soId:a.soId||undefined });
  for (const t of mods.realloc) out.push({ type:'REALLOCATE_STOCK', fromSoId:t.fromSo,toSoId:t.toSo,rmCode:t.rm,quantity:t.qty,transferDate:asOfDate });
  return out;
}
