// Tiny synthetic datasets with known answers. Everything goes through the real buildDataset().
import { buildDataset } from '../../src/services/dataset.service.js';
import { scoringConfig } from '../../src/config/scoring.config.js';

// 'snapshot' policy: fixtures test the allocation mechanics, so free stock must constrain builds.
export const cfg = { ...scoringConfig, useExecutionYield: false, commonPartsPolicy: 'snapshot' };

export function mini(o = {}) {
  const plan = o.plan || [];
  const bom = o.bom || [];
  const fgs = new Set([...plan.map((p) => p.fg), ...bom.map((b) => b.fg), ...(o.fgs || [])]);
  const rms = new Set([...bom.map((b) => b.rm), ...(o.inv || []).map((i) => i.rm), ...(o.pols || []).map((l) => l.rm), ...(o.rms || [])]);
  const sos = new Set([...plan.map((p) => p.so), ...(o.inv || []).map((i) => i.so).filter(Boolean), ...(o.sos || [])]);
  const raw = {
    customers: [{ customer_id: 'C1', name: 'Cust', segment: 'x' }],
    vendors: [{ vendor_id: 'V1', name: 'Vendor One', country: 'India', lane: 'Domestic' }],
    people: [{ person_id: 'P1', name: 'Buyer One', department: 'Procurement', role: 'Buyer' }, { person_id: 'P2', name: 'Inspector', department: 'Quality', role: 'IQC inspector' }],
    products: [...fgs].map((c) => ({ product_code: c, name: c, type: 'FG', category: 'x', uom: 'pcs' })).concat([...rms].map((c) => ({ product_code: c, name: c, type: 'RM', category: 'x', uom: 'pcs' }))),
    sales_orders: [...sos].map((id) => ({ so_id: id, customer_id: 'C1', created_at: '2026-10-01 09:00', due_date: '2026-12-31', salesperson_id: 'P1', status: (o.cancelled || []).includes(id) ? 'cancelled' : 'confirmed' })),
    sales_order_lines: o.soLines || plan.map((p, i) => ({ so_line_id: `SL-${i}`, so_id: p.so, fg_code: p.fg, qty: String(p.qty), unit_price: String(o.price ?? 8000) })),
    bom: bom.map((b) => ({ fg_code: b.fg, rm_code: b.rm, qty_per_fg: String(b.q), bom_version: b.version || '1', bom_status: b.status || 'approved' })),
    production_plan: plan.map((p) => ({ plan_line_id: p.id, plan_version: p.version || '2026-12 final', plan_status: 'final', build_date: p.date, so_id: p.so, fg_code: p.fg, planned_qty: String(p.qty) })),
    production_actuals: (o.actuals || []).map((a) => ({ build_date: a.date, so_id: a.so, fg_code: a.fg, built_qty: String(a.qty) })),
    purchase_orders: (o.pos || []).map((p) => ({ po_id: p.id, vendor_id: 'V1', buyer_id: 'P1', so_id: p.so || '', created_at: p.created || '2026-10-01 10:00', approved_at: p.approved ?? '2026-10-02 10:00', currency: 'INR', status: p.approved === '' ? 'draft' : 'approved' })),
    purchase_order_lines: (o.pols || []).map((l) => ({ po_line_id: l.id, po_id: l.po, rm_code: l.rm, qty: String(l.qty), unit_price: '10', promised_date: l.promised, qty_received: '0' })),
    receipts: (o.receipts || []).map((r) => ({ receipt_id: r.id, po_line_id: r.line, gate_date: r.gate ?? '', grn_date: r.grn, qty: String(r.qty) })),
    quality_checks: (o.qc || []).map((q) => ({ receipt_id: q.receipt, checked_at: q.at, qty_passed: String(q.passed), qty_rejected: String(q.rejected), checked_by: 'P2' })),
    inventory_snapshots: (o.inv || []).map((i) => ({ snapshot_date: i.date || '2026-12-15', rm_code: i.rm, so_id: i.so || '', qty_usable: String(i.qty) })),
    value_chain_inbox: [],
  };
  return buildDataset(raw);
}
export const dec = { month: '2026-12', asOfDate: '2026-12-15', cutoffMode: 'endOfDay' };
