// Minimal RFC-4180 CSV reader (quotes, escaped quotes, CRLF). Dependency-free so the engine
// and its tests run anywhere. Every row keeps its 1-based source line number.
import fs from 'node:fs';
import path from 'node:path';

export function parseCsv(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows = [];
  let row = [], field = '', inQ = false, line = 1, rowLine = 1;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
      else { if (c === '\n') line++; field += c; }
    } else if (c === '"') inQ = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (!(row.length === 1 && row[0] === '')) rows.push({ cells: row, line: rowLine });
      row = []; line++; rowLine = line;
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push({ cells: row, line: rowLine }); }
  const [head, ...body] = rows;
  const headers = head.cells.map((h) => h.trim());
  return { headers, rows: body.map((r) => { const o = { __line: r.line }; headers.forEach((h, i) => { o[h] = (r.cells[i] ?? '').trim(); }); return o; }) };
}

export function readCsvFile(file) { return parseCsv(fs.readFileSync(file, 'utf8')); }

export function readAllTables(dataDir) {
  const out = {};
  for (const m of MANIFEST) {
    const f = path.join(dataDir, m.dir, `${m.name}.csv`);
    if (!fs.existsSync(f)) throw new Error(`Dataset file missing: ${f}. Copy the original assignment data/ directory beside docker-compose.yml (including tables/ and bonus/) before starting.`);
    const { headers, rows } = readCsvFile(f);
    const missing = m.headers.filter((h) => !headers.includes(h));
    if (missing.length) throw new Error(`${m.name}.csv is missing required columns: ${missing.join(', ')}`);
    out[m.name] = rows;
  }
  return out;
}

// Import order = dependency order (see import-all.js). Headers are validated against the assignment.
export const MANIFEST = [
  { name: 'customers', dir: 'tables', headers: ['customer_id', 'name', 'segment'] },
  { name: 'vendors', dir: 'tables', headers: ['vendor_id', 'name', 'country', 'lane'] },
  { name: 'people', dir: 'tables', headers: ['person_id', 'name', 'department', 'role'] },
  { name: 'products', dir: 'tables', headers: ['product_code', 'name', 'type', 'category', 'uom'] },
  { name: 'sales_orders', dir: 'tables', headers: ['so_id', 'customer_id', 'created_at', 'due_date', 'salesperson_id', 'status'] },
  { name: 'sales_order_lines', dir: 'tables', headers: ['so_line_id', 'so_id', 'fg_code', 'qty', 'unit_price'] },
  { name: 'bom', dir: 'tables', headers: ['fg_code', 'rm_code', 'qty_per_fg', 'bom_version', 'bom_status'] },
  { name: 'production_plan', dir: 'tables', headers: ['plan_line_id', 'plan_version', 'plan_status', 'build_date', 'so_id', 'fg_code', 'planned_qty'] },
  { name: 'production_actuals', dir: 'tables', headers: ['build_date', 'so_id', 'fg_code', 'built_qty'] },
  { name: 'purchase_orders', dir: 'tables', headers: ['po_id', 'vendor_id', 'buyer_id', 'so_id', 'created_at', 'approved_at', 'currency', 'status'] },
  { name: 'purchase_order_lines', dir: 'tables', headers: ['po_line_id', 'po_id', 'rm_code', 'qty', 'unit_price', 'promised_date', 'qty_received'] },
  { name: 'receipts', dir: 'tables', headers: ['receipt_id', 'po_line_id', 'gate_date', 'grn_date', 'qty'] },
  { name: 'quality_checks', dir: 'tables', headers: ['receipt_id', 'checked_at', 'qty_passed', 'qty_rejected', 'checked_by'] },
  { name: 'inventory_snapshots', dir: 'tables', headers: ['snapshot_date', 'rm_code', 'so_id', 'qty_usable'] },
  { name: 'value_chain_inbox', dir: 'bonus', headers: ['customer', 'so_id', 'so_due_date', 'so_value', 'fg_code', 'fg_name', 'build_date', 'planned_qty', 'value_at_risk', 'rm_code', 'rm_name', 'qty_needed', 'qty_usable', 'stage', 'owner', 'days_in_stage', 'root_cause', 'severity', 'vendor', 'po_id'] },
];
