// Chronological shared-inventory allocator (the heart of the score).
// Lines are processed by build date, then SO due date, then plan_line_id. Each line:
//  1. adds only the INCREMENTAL expected supply since the previous date (never re-adds cumulative supply),
//  2. computes buildable = min(remaining, floor(available/qtyPerFg) for every BOM material),
//  3. consumes the order's own reserved stock first, then free stock, never another order's reservation,
//  4. carries what is left to the next line.
import { analyseLine } from './bottleneck.service.js';
import { cloneInventory, availableFor, addStock, consumeFrom, transferReservedStock } from './inventory.service.js';
import { resolveBom } from './bom.service.js';

export function allocate({ ds, openLines, inventory, supplies, mods = {}, cfg, commonParts = new Set() }) {
  const skip = cfg?.commonPartsPolicy === 'replenished' ? commonParts : new Set();
  const inv = cloneInventory(inventory);
  for (const t of mods.realloc || []) { // hypothetical stock transfer between orders
    transferReservedStock(inv, t);
  }
  const byRm = new Map();
  for (const s of supplies) { if (!byRm.has(s.rm)) byRm.set(s.rm, []); byRm.get(s.rm).push(s); }
  const credited = new Map();
  const results = new Map();

  for (const line of openLines) {
    const bom = resolveBom(ds, line.fg, mods);
    if (bom.missing || !bom.approved || !bom.lines.length) {
      results.set(line.id, {
        buildable: 0, blocked: true,
        blockReason: bom.missing ? 'No bill of materials exists for this product' : bom.invalid ? 'Invalid bill of materials; correct material quantities before building' : `Bill of materials (version ${bom.version}) is not approved: ${bom.pendingCount} part line(s) pending`,
        blockType: bom.missing ? 'BOM_MISSING' : bom.invalid ? 'BOM_INVALID' : 'BOM_PENDING', bottleneck: null, materials: [],
      });
      continue;
    }
    const lines = bom.lines.filter((m) => !skip.has(m.rm));
    for (const m of lines) {
      for (const s of byRm.get(m.rm) || []) {
        const c = Math.max(0,Math.min(s.outQty,s.cum(line.buildDate)));
        const inc = c - (credited.get(s.key) || 0);
        if (inc > 1e-9) { addStock(inv, s.soId, s.rm, inc); credited.set(s.key, c); }
      }
    }
    const materials = lines.map((m) => ({ rm: m.rm, qtyPerFg: m.qty, available: availableFor(inv, line.soId, m.rm), reservedStock: inv.reserved.get(line.soId)?.get(m.rm) || 0, freeStock: inv.free.get(m.rm) || 0, hasStockRecord: inv.hasRecord.has(m.rm) }));
    const a = analyseLine(materials, line.remaining);
    for (const m of lines) consumeFrom(inv, line.soId, m.rm, a.buildable * m.qty);
    results.set(line.id, { buildable: a.buildable, blocked: false, bottleneck: a.buildable < line.remaining ? { primary: a.primary, secondary: a.secondary } : null, materials: [...a.rows, ...bom.lines.filter(m=>skip.has(m.rm)).map(m=>({rm:m.rm, qtyPerFg:m.qty, required:line.remaining*m.qty, available:null, capacity:null, shortage:0, assumedReplenished:true, hasStockRecord:inv.hasRecord.has(m.rm)}))] });
  }
  return { results, leftover: inv, credited };
}
