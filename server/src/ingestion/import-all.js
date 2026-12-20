// Idempotent importer: validates headers, normalises nulls, checks foreign keys, tracks source rows, imports in dependency
// order inside ONE transaction, and skips entirely when the dataset checksum matches the last successful import.
// Usage: node src/ingestion/import-all.js [--force]
import { fileURLToPath } from 'node:url';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { prisma, disconnect } from '../config/database.js';
import { readAllTables } from './csv-reader.js';
import { datasetChecksum } from './checksum.js';
import { computeQualityReport } from './quality-report.js';
import { buildDataset } from '../services/dataset.service.js';

const N = (v) => (v === '' ? null : Number(v));
const S = (v) => (v === '' ? null : v);
const D = (v) => (v === '' ? null : new Date(`${v.slice(0, 10)}T00:00:00.000Z`));
// Source timestamps are IST wall-clock times.
const T = (v) => (v === '' ? null : new Date(v.length > 10 ? `${v.replace(' ', 'T')}${v.length === 16 ? ':00' : ''}+05:30` : `${v}T00:00:00+05:30`));

async function chunked(model, rows, size = 4000) { for (let i = 0; i < rows.length; i += size) await model.createMany({ data: rows.slice(i, i + size) }); }

export async function importAll({ force = false } = {}) {
  const raw = readAllTables(env.dataDir);
  const checksum = datasetChecksum(env.dataDir);
  const db = await prisma();
  const last = await db.importRun.findFirst({ where: { status: 'success' }, orderBy: { id: 'desc' } });
  if (!force && last?.checksum === checksum && (await db.customer.count()) > 0) {
    logger.info({ checksum }, 'Dataset unchanged since last successful import; nothing to do.');
    return { skipped: true, checksum };
  }
  const ds = buildDataset(raw);
  const report = computeQualityReport(raw, ds);
  const run = await db.importRun.create({ data: { checksum, status: 'running' } });
  const dupLines = new Set(ds.issues.duplicatePoLines);
  const seenLine = new Set();
  const counts = {};
  try {
    await db.$transaction(async (tx) => {
      for (const m of ['valueChainInbox', 'inventorySnapshot', 'qualityCheck', 'receipt', 'purchaseOrderLine', 'purchaseOrder', 'productionActual', 'productionPlan', 'bom', 'salesOrderLine', 'salesOrder', 'product', 'person', 'vendor', 'customer']) await tx[m].deleteMany();
      const step = async (name, model, rows) => { await chunked(model, rows); counts[name] = rows.length; };
      await step('customers', tx.customer, raw.customers.map((r) => ({ customerId: r.customer_id, name: r.name, segment: r.segment })));
      await step('vendors', tx.vendor, raw.vendors.map((r) => ({ vendorId: r.vendor_id, name: r.name, country: r.country, lane: r.lane })));
      await step('people', tx.person, raw.people.map((r) => ({ personId: r.person_id, name: r.name, department: r.department, role: r.role })));
      await step('products', tx.product, raw.products.map((r) => ({ productCode: r.product_code, name: r.name, type: r.type, category: r.category, uom: r.uom })));
      await step('sales_orders', tx.salesOrder, raw.sales_orders.map((r) => ({ soId: r.so_id, customerId: r.customer_id, createdAt: T(r.created_at), dueDate: D(r.due_date), salespersonId: r.salesperson_id, status: r.status })));
      await step('sales_order_lines', tx.salesOrderLine, raw.sales_order_lines.map((r) => ({ soLineId: r.so_line_id, soId: r.so_id, fgCode: r.fg_code, qty: N(r.qty), unitPrice: N(r.unit_price) })));
      await step('bom', tx.bom, raw.bom.map((r) => ({ fgCode: r.fg_code, rmCode: r.rm_code, qtyPerFg: N(r.qty_per_fg), bomVersion: r.bom_version, bomStatus: r.bom_status })));
      await step('production_plan', tx.productionPlan, raw.production_plan.map((r) => ({ planLineId: r.plan_line_id, planVersion: r.plan_version, planStatus: r.plan_status, buildDate: D(r.build_date), soId: r.so_id, fgCode: r.fg_code, plannedQty: N(r.planned_qty) })));
      await step('production_actuals', tx.productionActual, raw.production_actuals.map((r) => ({ sourceRow: r.__line, buildDate: D(r.build_date), soId: r.so_id, fgCode: r.fg_code, builtQty: N(r.built_qty) })));
      await step('purchase_orders', tx.purchaseOrder, raw.purchase_orders.map((r) => ({ poId: r.po_id, vendorId: r.vendor_id, buyerId: r.buyer_id, soId: S(r.so_id), createdAt: T(r.created_at), approvedAt: T(r.approved_at), currency: r.currency, status: r.status })));
      // Exact duplicate PO lines: keep the first occurrence (decision recorded in the data-quality report).
      const lines = raw.purchase_order_lines.filter((r) => { if (seenLine.has(r.po_line_id)) return false; seenLine.add(r.po_line_id); return true; });
      await step('purchase_order_lines', tx.purchaseOrderLine, lines.map((r) => ({ poLineId: r.po_line_id, poId: r.po_id, rmCode: r.rm_code, qty: N(r.qty), unitPrice: N(r.unit_price), promisedDate: D(r.promised_date), qtyReceived: N(r.qty_received) })));
      await step('receipts', tx.receipt, raw.receipts.map((r) => ({ receiptId: r.receipt_id, poLineId: r.po_line_id, gateDate: D(r.gate_date), grnDate: D(r.grn_date), qty: N(r.qty) })));
      await step('quality_checks', tx.qualityCheck, raw.quality_checks.map((r) => ({ receiptId: r.receipt_id, checkedAt: T(r.checked_at), qtyPassed: N(r.qty_passed), qtyRejected: N(r.qty_rejected), checkedBy: r.checked_by })));
      await step('inventory_snapshots', tx.inventorySnapshot, raw.inventory_snapshots.map((r) => ({ snapshotDate: D(r.snapshot_date), rmCode: r.rm_code, soId: S(r.so_id), qtyUsable: N(r.qty_usable) })));
      await step('value_chain_inbox', tx.valueChainInbox, raw.value_chain_inbox.map((r) => ({ sourceRow: r.__line, customer: r.customer, soId: r.so_id, soDueDate: D(r.so_due_date), soValue: N(r.so_value), fgCode: r.fg_code, fgName: r.fg_name, buildDate: D(r.build_date), plannedQty: N(r.planned_qty), valueAtRisk: N(r.value_at_risk), rmCode: r.rm_code, rmName: r.rm_name, qtyNeeded: N(r.qty_needed), qtyUsable: N(r.qty_usable), stage: r.stage, owner: r.owner, daysInStage: N(r.days_in_stage), rootCause: r.root_cause, severity: r.severity, vendor: S(r.vendor), poId: S(r.po_id) })));
    }, { timeout: 600000, maxWait: 60000 });
    await db.importRun.update({ where: { id: run.id }, data: { status: 'success', finishedAt: new Date(), rowCounts: counts, report } });
    await db.dataQualityIssue.createMany({ data: report.checks.map((c) => ({ importRunId: run.id, checkId: c.id, title: c.title, count: c.count, severity: c.severity, decision: c.decision })) });
    logger.info({ counts, duplicatePoLinesDropped: dupLines.size }, 'Import finished');
    return { skipped: false, checksum, counts };
  } catch (e) {
    await db.importRun.update({ where: { id: run.id }, data: { status: 'failed', finishedAt: new Date(), report: { error: String(e.message) } } });
    throw e;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  importAll({ force: process.argv.includes('--force') })
    .then((r) => { logger.info(r, 'done'); return disconnect(); })
    .catch(async (e) => { logger.error(e, 'import failed'); await disconnect(); process.exit(1); });
}
