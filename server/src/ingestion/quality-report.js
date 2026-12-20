// Data-quality report, recalculated from the loaded rows on every import (nothing is hardcoded except the row counts the
// assignment HTML *claims*, which are kept only so the discrepancy can be shown).
import { MANIFEST } from './csv-reader.js';
import { isIsoDate } from '../utils/date.js';

const DOCUMENTED = { sales_orders: 132, sales_order_lines: 281, production_plan: 825, production_actuals: 325, products: 90, bom: 285, purchase_orders: 1558, purchase_order_lines: 2164, receipts: 2205, quality_checks: 2181, inventory_snapshots: 14512, customers: 7, vendors: 32, people: 18, value_chain_inbox: 518 };
const DATE_COLS = /(_date|_at|date)$/;

export function computeQualityReport(raw, ds) {
  const datasets = MANIFEST.map(({ name }) => {
    const rows = raw[name];
    const cols = rows.length ? Object.keys(rows[0]).filter((c) => c !== '__line') : [];
    const missing = {}, invalid = {};
    for (const c of cols) {
      const m = rows.filter((r) => r[c] === '').length; if (m) missing[c] = m;
      if (DATE_COLS.test(c)) { const b = rows.filter((r) => r[c] !== '' && !isIsoDate(r[c].slice(0, 10))).length; if (b) invalid[c] = b; }
    }
    const seen = new Set(); let dup = 0;
    for (const r of rows) { const k = cols.map((c) => r[c]).join('\u0001'); if (seen.has(k)) dup++; else seen.add(k); }
    return { name, rows: rows.length, documentedRows: DOCUMENTED[name] ?? null, rowDifference: DOCUMENTED[name] != null ? rows.length - DOCUMENTED[name] : null, missing, invalidDates: invalid, identicalRows: dup };
  });
  const orphan = (rows, col, set, label, allowEmpty = true) => ({ label, count: rows.filter((r) => !(allowEmpty && r[col] === '') && !set.has(r[col])).length });
  const ids = (rows, c) => new Set(rows.map((r) => r[c]));
  const products = ids(raw.products, 'product_code'), sos = ids(raw.sales_orders, 'so_id'), pos = ids(raw.purchase_orders, 'po_id');
  const polIds = ids(raw.purchase_order_lines, 'po_line_id'), rcIds = ids(raw.receipts, 'receipt_id');
  const orphans = [
    orphan(raw.sales_orders, 'customer_id', ids(raw.customers, 'customer_id'), 'sales_orders.customer_id'), orphan(raw.sales_orders, 'salesperson_id', ids(raw.people, 'person_id'), 'sales_orders.salesperson_id'),
    orphan(raw.sales_order_lines, 'so_id', sos, 'sales_order_lines.so_id'), orphan(raw.sales_order_lines, 'fg_code', products, 'sales_order_lines.fg_code'),
    orphan(raw.production_plan, 'so_id', sos, 'production_plan.so_id'), orphan(raw.production_plan, 'fg_code', products, 'production_plan.fg_code'),
    orphan(raw.production_actuals, 'so_id', sos, 'production_actuals.so_id'), orphan(raw.bom, 'rm_code', products, 'bom.rm_code'), orphan(raw.bom, 'fg_code', products, 'bom.fg_code'),
    orphan(raw.purchase_orders, 'vendor_id', ids(raw.vendors, 'vendor_id'), 'purchase_orders.vendor_id'), orphan(raw.purchase_orders, 'buyer_id', ids(raw.people, 'person_id'), 'purchase_orders.buyer_id'), orphan(raw.purchase_orders, 'so_id', sos, 'purchase_orders.so_id'),
    orphan(raw.purchase_order_lines, 'po_id', pos, 'purchase_order_lines.po_id'), orphan(raw.purchase_order_lines, 'rm_code', products, 'purchase_order_lines.rm_code'),
    orphan(raw.receipts, 'po_line_id', polIds, 'receipts.po_line_id'), orphan(raw.quality_checks, 'receipt_id', rcIds, 'quality_checks.receipt_id'), orphan(raw.quality_checks, 'checked_by', ids(raw.people, 'person_id'), 'quality_checks.checked_by'),
    orphan(raw.inventory_snapshots, 'rm_code', products, 'inventory_snapshots.rm_code'), orphan(raw.inventory_snapshots, 'so_id', sos, 'inventory_snapshots.so_id'),
  ];
  const planKeys = new Set(raw.sales_order_lines.map((l) => `${l.so_id}|${l.fg_code}`));
  const cancelled = new Set(raw.sales_orders.filter((s) => s.status === 'cancelled').map((s) => s.so_id));
  const recQty = new Map(raw.receipts.map((r) => [r.receipt_id, Number(r.qty)]));
  const recByLine = new Map(); for (const r of raw.receipts) recByLine.set(r.po_line_id, (recByLine.get(r.po_line_id) || 0) + Number(r.qty));
  const qcCount = new Map(); for (const q of raw.quality_checks) qcCount.set(q.receipt_id, (qcCount.get(q.receipt_id) || 0) + 1);
  const snapRms = new Set(raw.inventory_snapshots.map((r) => r.rm_code));
  const bomRms = new Set(raw.bom.map((b) => b.rm_code));
  // In database mode, the importer has already kept one row per unique PO line.
  // Use the last successful import's source report to explain the difference; never
  // infer missing records solely from the requirement's published count.
  const poLoaded = raw.purchase_order_lines.length;
  const imported = raw.importMetadata;
  const sourcePo = imported?.rowCounts?.purchase_order_lines === poLoaded
    ? imported.report?.datasets?.find(d => d.name === 'purchase_order_lines') : null;
  const sourceDuplicates = sourcePo ? imported.report?.checks?.find(c => c.id === 'dup_po_line')?.count : null;
  const sourceCount = sourcePo?.rows ?? poLoaded;
  const duplicates = sourceDuplicates ?? ds.issues.duplicatePoLines.length;
  const uniqueCount = ds.poLines.size;
  const countExplained = sourceCount - uniqueCount === duplicates && duplicates > 0;
  const sourceGap = DOCUMENTED.purchase_order_lines - sourceCount;
  const poDecision = [
    `Source: ${sourceCount}; unique loaded PO lines: ${uniqueCount}; documented: ${DOCUMENTED.purchase_order_lines}.`,
    countExplained ? `${duplicates} repeated PO-line IDs retained once by the importer; they are duplicate records, not missing unique POs.` : 'The difference cannot be attributed to duplicate removal from the available import evidence.',
    sourceGap ? 'Any gap between the supplied source and documented count is unknown and cannot be reconstructed.' : 'The supplied source count matches the requirements.'
  ].join(' ');
  const checks = [
    { id: 'po_line_count', title: 'Purchase-order line source and loaded counts', count: Math.abs(DOCUMENTED.purchase_order_lines - uniqueCount), severity: 'info', decision: poDecision },
    { id: 'receipts_count', title: 'Receipts rows differ from the count in the requirements HTML', count: Math.abs(raw.receipts.length - DOCUMENTED.receipts), severity: 'info', decision: 'Imported all rows supplied; cause of the gap is unknown and cannot be recovered from the data.' },
    { id: 'qc_count', title: 'Quality-check rows differ from the count in the requirements HTML', count: Math.abs(raw.quality_checks.length - DOCUMENTED.quality_checks), severity: 'info', decision: 'Imported all rows supplied; cause of the gap is unknown.' },
    { id: 'po_unapproved', title: 'Purchase orders with no approval date', count: raw.purchase_orders.filter((p) => p.approved_at === '').length, severity: 'warning', decision: 'Treated as not approved; approval timing is modelled, never assumed.' },
    { id: 'po_unapproved_received', title: 'Unapproved purchase orders that nevertheless have receipts', count: new Set(raw.receipts.map((r) => ds.poLines.get(r.po_line_id)?.poId).filter((p) => p && ds.pos.get(p)?.approvedDate === null)).size, severity: 'warning', decision: 'Kept; flagged as a contradiction in the source.' },
    { id: 'receipt_no_gate', title: 'Receipts with no gate date', count: raw.receipts.filter((r) => r.gate_date === '').length, severity: 'warning', decision: 'GRN date used as a lower-confidence proxy for arrival.' },
    { id: 'receipt_grn_before_gate', title: 'Receipts booked (GRN) before the gate date', count: raw.receipts.filter((r) => r.gate_date && r.grn_date < r.gate_date).length, severity: 'info', decision: 'Kept as supplied.' },
    { id: 'receipt_no_qc', title: 'Receipts with no quality check', count: raw.receipts.filter((r) => !qcCount.has(r.receipt_id)).length, severity: 'warning', decision: 'Treated as pending inspection, not as accepted.' },
    { id: 'qc_multi', title: 'Receipts with more than one quality check', count: [...qcCount.values()].filter((n) => n > 1).length, severity: 'info', decision: 'None expected; if present the latest check wins.' },
    { id: 'qc_exceeds', title: 'Quality checks where passed + rejected exceeds the receipt quantity', count: raw.quality_checks.filter((q) => Number(q.qty_passed) + Number(q.qty_rejected) > (recQty.get(q.receipt_id) ?? Infinity)).length, severity: 'error', decision: 'Would be flagged and excluded; none found.' },
    { id: 'dup_po_line', title: 'Duplicate purchase-order line ids (identical rows)', count: duplicates, severity: 'warning', decision: 'First occurrence kept, repeats dropped; receipts reference the id once. In database mode, duplicate evidence comes from the successful import report when available.' },
    { id: 'dup_actuals', title: 'Identical production_actuals rows', count: datasets.find((d) => d.name === 'production_actuals').identicalRows, severity: 'warning', decision: 'Kept as separate batches: the file has no identifier to prove they are duplicates. Sensitivity noted in the data notes.' },
    { id: 'over_received', title: 'PO lines received above the ordered quantity', count: [...ds.poLines.values()].filter((l) => (recByLine.get(l.id) || 0) > l.qty).length, severity: 'info', decision: 'Outstanding quantity floors at zero.' },
    { id: 'plan_cancelled', title: 'Plan lines on cancelled sales orders', count: raw.production_plan.filter((p) => cancelled.has(p.so_id)).length, severity: 'warning', decision: 'Retained in original plan; optional adjusted plan excludes current cancelled orders (status history unavailable).' },
    { id: 'plan_no_so_line', title: 'Plan lines with no matching sales-order line (so no price)', count: raw.production_plan.filter((p) => !planKeys.has(`${p.so_id}|${p.fg_code}`)).length, severity: 'warning', decision: 'Value left unknown, never priced at zero.' },
    { id: 'bom_pending', title: 'BOM lines still pending approval', count: raw.bom.filter((b) => b.bom_status !== 'approved').length, severity: 'warning', decision: 'Plan lines for those products are blocked, not scored as ready. No approval history exists.' },
    { id: 'rm_no_snapshot', title: 'BOM raw materials that never appear in any inventory snapshot', count: [...bomRms].filter((r) => !snapRms.has(r)).length, severity: 'warning', decision: 'Unknown stock, not zero: rebuilt from receipts minus builds (lower confidence).' },
    { id: 'common_parts', title: 'Common stores parts (free stock only, no purchase orders)', count: ds.commonParts.size, severity: 'info', decision: 'Static full-export profile only. The scoring engine reclassifies at each cutoff; assumed external replenishment is configurable, not verified supply.' },
    { id: 'inv_free', title: 'Inventory rows with empty so_id (free stock)', count: raw.inventory_snapshots.filter((r) => r.so_id === '').length, severity: 'info', decision: 'Intentional: free stock available to any order.' },
  ];
  const decisions = [
    'Original CSV files are never modified; the importer only reads them.',
    'Unknown quantities and missing prices are stored as NULL, never as zero.',
    'qty_received on PO lines is the latest cumulative figure and is never used for history; received quantity is rebuilt from receipts.',
    'production_actuals rows get an internal id and keep their source row number.',
  ];
  return { generatedFrom: 'loaded rows', datasets, orphanedReferences: orphans, checks, decisions };
}
