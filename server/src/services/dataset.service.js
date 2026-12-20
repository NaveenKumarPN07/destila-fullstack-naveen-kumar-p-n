// Turns raw table rows (from CSV or from PostgreSQL) into the indexed in-memory dataset the
// engine works on. This is the single normalisation point, so CSV mode and DB mode behave identically.
import { dateOf, monthOf } from '../utils/date.js';

const num = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
const nul = (v) => (v === '' || v === undefined ? null : v);

export function buildDataset(raw) {
  const ds = { issues: { duplicatePoLines: [], plan: [] } };
  ds.products = new Map(raw.products.map((r) => [r.product_code, { code: r.product_code, name: r.name, type: r.type, category: r.category, uom: r.uom }]));
  ds.customers = new Map(raw.customers.map((r) => [r.customer_id, { id: r.customer_id, name: r.name, segment: r.segment }]));
  ds.vendors = new Map(raw.vendors.map((r) => [r.vendor_id, { id: r.vendor_id, name: r.name, country: r.country, lane: r.lane }]));
  ds.people = new Map(raw.people.map((r) => [r.person_id, { id: r.person_id, name: r.name, department: r.department, role: r.role }]));
  ds.salesOrders = new Map(raw.sales_orders.map((r) => [r.so_id, { id: r.so_id, customerId: r.customer_id, createdDate: dateOf(r.created_at), dueDate: dateOf(r.due_date), salespersonId: r.salesperson_id, status: r.status }]));

  // Sales order lines -> quantity-weighted selling price per (SO, FG).
  ds.soLines = raw.sales_order_lines.map((r) => ({ id: r.so_line_id, soId: r.so_id, fg: r.fg_code, qty: num(r.qty), unitPrice: num(r.unit_price) }));
  ds.priceByKey = new Map();
  for (const l of ds.soLines) {
    const k = `${l.soId}|${l.fg}`;
    const e = ds.priceByKey.get(k) || { qty: 0, value: 0, pricedQty: 0 };
    e.qty += l.qty || 0;
    if (l.unitPrice != null && l.unitPrice > 0) { e.value += l.qty * l.unitPrice; e.pricedQty += l.qty; }
    ds.priceByKey.set(k, e);
  }
  for (const e of ds.priceByKey.values()) e.unitPrice = e.pricedQty > 0 ? e.value / e.pricedQty : null;

  // BOM: never merge versions. Pick the highest version whose lines are ALL approved; otherwise the highest
  // version (flagged not approved, so the plan line is blocked rather than silently 100% ready).
  const bomRaw = new Map();
  for (const r of raw.bom) {
    const q = num(r.qty_per_fg);
    if (!(q > 0) || !Number.isFinite(q) || ds.products.get(r.rm_code)?.type !== 'RM') { ds.issues.plan.push(`Invalid BOM requirement: ${r.fg_code}/${r.rm_code}`); }
    if (!bomRaw.has(r.fg_code)) bomRaw.set(r.fg_code, new Map());
    const vers = bomRaw.get(r.fg_code);
    if (!vers.has(r.bom_version)) vers.set(r.bom_version, []);
    vers.get(r.bom_version).push({ rm: r.rm_code, qty: q, status: r.bom_status });
  }
  ds.bomByFg = new Map();
  for (const [fg, vers] of bomRaw) {
    const ordered = [...vers.entries()].sort((a, b) => Number(b[0]) - Number(a[0]) || (a[0] < b[0] ? 1 : -1));
    const approved = ordered.find(([, ls]) => ls.every((l) => l.status === 'approved' && Number.isFinite(l.qty) && l.qty > 0 && ds.products.get(l.rm)?.type === 'RM'));
    const [version, lines] = approved || ordered[0];
    const grouped = new Map();
    const invalid = lines.some(l => !(l.qty > 0) || !Number.isFinite(l.qty) || ds.products.get(l.rm)?.type !== 'RM');
    for (const line of lines) { const prev = grouped.get(line.rm); grouped.set(line.rm, prev ? {...prev, qty: prev.qty + line.qty, status: prev.status === 'approved' && line.status === 'approved' ? 'approved' : 'pending'} : {...line}); }
    ds.bomByFg.set(fg, { fg, version, approved: !!approved && !invalid, invalid, lines: [...grouped.values()], pendingCount: lines.filter((l) => l.status !== 'approved').length });
  }

  ds.plan = raw.production_plan.map((r) => ({ id: r.plan_line_id, version: r.plan_version, status: r.plan_status, buildDate: r.build_date, month: monthOf(r.build_date), soId: r.so_id, fg: r.fg_code, qty: num(r.planned_qty) }));
  ds.actuals = raw.production_actuals.map((r, i) => ({ internalId: i + 1, srcRow: r.__line ?? i + 2, buildDate: r.build_date, soId: r.so_id, fg: r.fg_code, qty: num(r.built_qty) }));

  ds.pos = new Map(raw.purchase_orders.map((r) => [r.po_id, { id: r.po_id, vendorId: r.vendor_id, buyerId: r.buyer_id, soId: nul(r.so_id), createdDate: dateOf(r.created_at), approvedDate: dateOf(r.approved_at), currency: r.currency, status: r.status }]));
  ds.poLines = new Map();
  for (const r of raw.purchase_order_lines) {
    if (ds.poLines.has(r.po_line_id)) { ds.issues.duplicatePoLines.push(r.po_line_id); continue; } // exact duplicates: keep first
    ds.poLines.set(r.po_line_id, { id: r.po_line_id, poId: r.po_id, rm: r.rm_code, qty: num(r.qty), unitPrice: num(r.unit_price), promised: r.promised_date, qtyReceivedLatest: num(r.qty_received) });
  }
  ds.linesByPo = new Map();
  for (const l of ds.poLines.values()) { if (!ds.linesByPo.has(l.poId)) ds.linesByPo.set(l.poId, []); ds.linesByPo.get(l.poId).push(l); }

  ds.receipts = raw.receipts.map((r) => ({ id: r.receipt_id, lineId: r.po_line_id, gate: nul(r.gate_date), grn: nul(r.grn_date), qty: num(r.qty) }));
  ds.receiptsByLine = new Map();
  for (const r of ds.receipts) { if (!ds.receiptsByLine.has(r.lineId)) ds.receiptsByLine.set(r.lineId, []); ds.receiptsByLine.get(r.lineId).push(r); }
  // One QC row per receipt in the supplied data (verified); if several ever exist the latest check wins.
  ds.qc = new Map();
  ds.qcHistory = new Map();
  for (const r of raw.quality_checks) {
    const q = { receiptId: r.receipt_id, checkedDate: dateOf(r.checked_at), passed: num(r.qty_passed), rejected: num(r.qty_rejected), by: r.checked_by };
    if (!ds.qcHistory.has(q.receiptId)) ds.qcHistory.set(q.receiptId, []);
    ds.qcHistory.get(q.receiptId).push(q);
    const prev = ds.qc.get(q.receiptId);
    if (!prev || q.checkedDate >= prev.checkedDate) ds.qc.set(q.receiptId, q);
  }

  ds.inventory = raw.inventory_snapshots.map((r) => ({ date: r.snapshot_date, rm: r.rm_code, soId: nul(r.so_id), qty: num(r.qty_usable) }));
  ds.snapshotDates = [...new Set(ds.inventory.map((r) => r.date))].sort();
  ds.inventoryByDate = new Map();
  for (const r of ds.inventory) { if (!ds.inventoryByDate.has(r.date)) ds.inventoryByDate.set(r.date, []); ds.inventoryByDate.get(r.date).push(r); }
  // Common stores parts: appear ONLY as free stock (empty so_id) in snapshots and have no purchase orders at all.
  const freeRms = new Set(ds.inventory.filter((r) => !r.soId).map((r) => r.rm));
  const purchased = new Set([...ds.poLines.values()].map((l) => l.rm));
  ds.commonParts = new Set([...freeRms].filter((rm) => !purchased.has(rm)));
  ds.inbox = raw.value_chain_inbox || [];
  ds.raw = raw;
  return ds;
}
