// Reads the imported tables back into the raw row shape (strings) so buildDataset() treats DB and CSV identically.
import { env } from '../config/env.js';
import { readAllTables } from '../ingestion/csv-reader.js';
import { prisma } from '../config/database.js';
import { istDate } from '../utils/date.js';

const s = (v) => (v === null || v === undefined ? '' : String(v));
const d = (v) => (v ? v.toISOString().slice(0, 10) : '');          // @db.Date columns
const ts = (v) => (v ? istDate(v) : '');                            // timestamps -> IST calendar date

export async function loadRawTables() {
  if (env.dataSource === 'csv') return readAllTables(env.dataDir);
  const p = await prisma();
  const [customers, vendors, people, products, so, sol, bom, plan, act, po, pol, rc, qc, inv, inbox, importRun] = await Promise.all([
    p.customer.findMany(), p.vendor.findMany(), p.person.findMany(), p.product.findMany(), p.salesOrder.findMany(), p.salesOrderLine.findMany(),
    p.bom.findMany({ orderBy: { id: 'asc' } }), p.productionPlan.findMany(), p.productionActual.findMany({ orderBy: { id: 'asc' } }), p.purchaseOrder.findMany(),
    p.purchaseOrderLine.findMany(), p.receipt.findMany(), p.qualityCheck.findMany(), p.inventorySnapshot.findMany(), p.valueChainInbox.findMany({ orderBy: { id: 'asc' } }),
    p.importRun.findFirst({ where: { status: 'success' }, orderBy: { id: 'desc' }, select: { report: true, rowCounts: true } }),
  ]);
  return {
    importMetadata: importRun, // persisted pre-deduplication evidence; never used by scoring
    customers: customers.map((r) => ({ customer_id: r.customerId, name: r.name, segment: r.segment })),
    vendors: vendors.map((r) => ({ vendor_id: r.vendorId, name: r.name, country: r.country, lane: r.lane })),
    people: people.map((r) => ({ person_id: r.personId, name: r.name, department: r.department, role: r.role })),
    products: products.map((r) => ({ product_code: r.productCode, name: r.name, type: r.type, category: r.category, uom: r.uom })),
    sales_orders: so.map((r) => ({ so_id: r.soId, customer_id: r.customerId, created_at: ts(r.createdAt), due_date: d(r.dueDate), salesperson_id: r.salespersonId, status: r.status })),
    sales_order_lines: sol.map((r) => ({ so_line_id: r.soLineId, so_id: r.soId, fg_code: r.fgCode, qty: s(r.qty), unit_price: s(r.unitPrice) })),
    bom: bom.map((r) => ({ fg_code: r.fgCode, rm_code: r.rmCode, qty_per_fg: s(r.qtyPerFg), bom_version: r.bomVersion, bom_status: r.bomStatus })),
    production_plan: plan.map((r) => ({ plan_line_id: r.planLineId, plan_version: r.planVersion, plan_status: r.planStatus, build_date: d(r.buildDate), so_id: r.soId, fg_code: r.fgCode, planned_qty: s(r.plannedQty) })),
    production_actuals: act.map((r) => ({ __line: r.sourceRow, build_date: d(r.buildDate), so_id: r.soId, fg_code: r.fgCode, built_qty: s(r.builtQty) })),
    purchase_orders: po.map((r) => ({ po_id: r.poId, vendor_id: r.vendorId, buyer_id: r.buyerId, so_id: s(r.soId), created_at: ts(r.createdAt), approved_at: ts(r.approvedAt), currency: r.currency, status: r.status })),
    purchase_order_lines: pol.map((r) => ({ po_line_id: r.poLineId, po_id: r.poId, rm_code: r.rmCode, qty: s(r.qty), unit_price: s(r.unitPrice), promised_date: d(r.promisedDate), qty_received: s(r.qtyReceived) })),
    receipts: rc.map((r) => ({ receipt_id: r.receiptId, po_line_id: r.poLineId, gate_date: d(r.gateDate), grn_date: d(r.grnDate), qty: s(r.qty) })),
    quality_checks: qc.map((r) => ({ receipt_id: r.receiptId, checked_at: ts(r.checkedAt), qty_passed: s(r.qtyPassed), qty_rejected: s(r.qtyRejected), checked_by: r.checkedBy })),
    inventory_snapshots: inv.map((r) => ({ snapshot_date: d(r.snapshotDate), rm_code: r.rmCode, so_id: s(r.soId), qty_usable: s(r.qtyUsable) })),
    value_chain_inbox: inbox.map((r) => ({ customer: r.customer, so_id: r.soId, so_due_date: d(r.soDueDate), so_value: s(r.soValue), fg_code: r.fgCode, fg_name: r.fgName, build_date: d(r.buildDate), planned_qty: s(r.plannedQty), value_at_risk: s(r.valueAtRisk), rm_code: r.rmCode, rm_name: r.rmName, qty_needed: s(r.qtyNeeded), qty_usable: s(r.qtyUsable), stage: r.stage, owner: r.owner, days_in_stage: s(r.daysInStage), root_cause: r.rootCause, severity: r.severity, vendor: s(r.vendor), po_id: s(r.poId) })),
  };
}
