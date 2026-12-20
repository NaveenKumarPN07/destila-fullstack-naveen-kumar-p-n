// Bonus Value Chain Inbox: the supplied 518-row export, grouped customer > order > product > part > stage > owner/cause.
// Financial exposure is de-duplicated: an order's value is counted once per order, value at risk once per (order, product, build date).
export const STAGE_ORDER = ['BOM not approved', 'PO not raised', 'PO awaiting approval', 'PO raised (with supplier)', 'Partly received', 'In quality check', 'Received, short'];

export function inbox(ds, f = {}) {
  const rows = ds.inbox.map((r, i) => ({
    id: i + 1, customer: r.customer, soId: r.so_id, soDueDate: r.so_due_date, soValue: num(r.so_value), fgCode: r.fg_code, fgName: r.fg_name, buildDate: r.build_date, plannedQty: num(r.planned_qty),
    valueAtRisk: num(r.value_at_risk), rmCode: r.rm_code, rmName: r.rm_name, qtyNeeded: num(r.qty_needed), qtyUsable: num(r.qty_usable), stage: r.stage, owner: r.owner,
    daysInStage: num(r.days_in_stage), rootCause: r.root_cause, severity: r.severity, vendor: r.vendor || null, poId: r.po_id || null,
  }));
  const q = (f.q || '').toLowerCase();
  let out = rows.filter((r) => (!f.customer || r.customer === f.customer) && (!f.vendor || r.vendor === f.vendor) && (!f.severity || r.severity === f.severity)
    && (!f.owner || r.owner === f.owner) && (!f.stage || r.stage === f.stage)
    && (!q || [r.customer, r.soId, r.fgCode, r.fgName, r.rmCode, r.rmName, r.owner, r.vendor, r.poId, r.rootCause].some((x) => (x || '').toLowerCase().includes(q))));
  const dir = f.sortDir === 'asc' ? 1 : -1;
  if (f.sort === 'daysInStage') out = [...out].sort((a, b) => dir * ((a.daysInStage ?? 0) - (b.daysInStage ?? 0)));
  else out = [...out].sort((a, b) => STAGE_ORDER.indexOf(a.stage) - STAGE_ORDER.indexOf(b.stage) || b.daysInStage - a.daysInStage);
  const count = (key) => { const m = new Map(); for (const r of out) m.set(r[key], (m.get(r[key]) || 0) + 1); return [...m.entries()].map(([k, n]) => ({ key: k, count: n })); };
  const distinct = (key) => [...new Set(rows.map((r) => r[key]).filter(Boolean))].sort();
  const bySo = new Map(), byFg = new Map();
  for (const r of out) { if (!bySo.has(r.soId)) bySo.set(r.soId, r.soValue); const k = `${r.soId}|${r.fgCode}|${r.buildDate}`; if (!byFg.has(k)) byFg.set(k, r.valueAtRisk); }
  return {
    rows: out,
    totals: {
      rows: out.length, orders: bySo.size,
      orderValueDeduplicated: [...bySo.values()].reduce((s, v) => s + (v ?? 0), 0),
      valueAtRiskDeduplicated: [...byFg.values()].reduce((s, v) => s + (v ?? 0), 0),
      rowsWithUnknownValueAtRisk: [...byFg.values()].filter((v) => v === null).length,
      naiveSumWouldOverstateBy: rows.reduce((s, r) => s + (r.valueAtRisk ?? 0), 0) - [...new Map(rows.map((r) => [`${r.soId}|${r.fgCode}|${r.buildDate}`, r.valueAtRisk ?? 0])).values()].reduce((s, v) => s + v, 0),
    },
    stageCounts: STAGE_ORDER.map((s) => ({ key: s, count: out.filter((r) => r.stage === s).length })),
    ownerCounts: count('owner').sort((a, b) => b.count - a.count),
    facets: { customers: distinct('customer'), vendors: distinct('vendor'), severities: distinct('severity'), owners: distinct('owner'), stages: STAGE_ORDER },
    stageOrder: STAGE_ORDER,
  };
}
const num = (v) => (v === '' || v === undefined ? null : Number(v));
