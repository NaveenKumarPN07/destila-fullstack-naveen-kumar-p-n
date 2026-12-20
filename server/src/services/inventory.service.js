// Starting stock. A snapshot dated D is the state at the START of D (verified: it equals passed+booked receipts
// minus BOM-based consumption for events strictly before D). We take the latest snapshot known at the cutoff
// (never summing snapshots) and roll it forward over [snapshotDate, cutoff) using usable receipts and actual builds.
import { diffDays, addDays } from '../utils/date.js';
import { knownReceipts } from './historical-state.service.js';

const getMap = (m, k) => { let v = m.get(k); if (!v) { v = new Map(); m.set(k, v); } return v; };
const add = (map, k, q) => map.set(k, (map.get(k) || 0) + q);

export function consumeFrom(inv, soId, rm, qty) {
  // reserved stock of the order first, then free stock. Never touches another order's reservation. Never negative.
  let need = qty;
  const res = soId ? inv.reserved.get(soId) : null;
  if (res && need > 0) { const t = Math.min(need, res.get(rm) || 0); if (t > 0) { res.set(rm, res.get(rm) - t); need -= t; } }
  if (need > 0) { const t = Math.min(need, inv.free.get(rm) || 0); if (t > 0) { inv.free.set(rm, inv.free.get(rm) - t); need -= t; } }
  return qty - need;
}

export function buildInitialInventory(ds, cutoff) {
  const eligible = ds.snapshotDates.filter((d) => cutoff.knownSnapshot(d));
  const snapshotDate = eligible.length ? eligible[eligible.length - 1] : null;
  const inv = { free: new Map(), reserved: new Map(), snapshotDate, warnings: [] };
  const hasRecord = new Set();
  for (const r of snapshotDate ? ds.inventoryByDate.get(snapshotDate) : []) {
    hasRecord.add(r.rm);
    if (r.soId) add(getMap(inv.reserved, r.soId), r.rm, r.qty); else add(inv.free, r.rm, r.qty);
  }
  if (!snapshotDate) inv.warnings.push('No inventory snapshot is known at this cutoff; stock is rebuilt from receipts and builds only.');
  const from = snapshotDate || '0000-01-01';
  // Parts used in a BOM that never appear in ANY snapshot known at the cutoff have an unknown stock level, not zero
  // (they are received and consumed like any other part). Their stock is rebuilt from the whole receipt/consumption ledger.
  const everRecorded = new Set();
  for (const d of eligible) for (const r of ds.inventoryByDate.get(d)) everRecorded.add(r.rm);
  const reconstructed = new Set();
  for (const b of ds.bomByFg.values()) for (const l of b.lines) if (!everRecorded.has(l.rm)) reconstructed.add(l.rm);
  const fromFor = (rm) => (reconstructed.has(rm) ? '0000-01-01' : from);
  let receiptsAdded = 0, consumed = 0, unmetConsumption = 0;
  const events = [];
  for (const x of knownReceipts(ds, cutoff).list) {
    if (x.usableDate && x.usableDate >= fromFor(x.line.rm) && x.usableDate < cutoff.limit) {
      events.push({date:x.usableDate, order:0, so:x.po.soId, rm:x.line.rm, qty:Math.max(0,Math.min(x.r.qty,x.qc.passed))});
    }
  }
  for (const a of ds.actuals) {
    if (!cutoff.known(a.buildDate)) continue;
    const bom = ds.bomByFg.get(a.fg);
    if (!bom || bom.invalid) continue;
    for (const l of bom.lines) if (a.buildDate >= fromFor(l.rm))
      events.push({date:a.buildDate, order:1, so:a.soId, rm:l.rm, qty:a.qty*l.qty});
  }
  // Source timestamps are only date-level: book usable receipts before consumption on the same date.
  events.sort((a,b)=>a.date.localeCompare(b.date)||a.order-b.order);
  for (const e of events) {
    if (e.order === 0) { addStock(inv,e.so,e.rm,e.qty); receiptsAdded += e.qty; }
    else { const took = consumeFrom(inv,e.so,e.rm,e.qty); consumed += took; unmetConsumption += e.qty-took; }
  }
  inv.reconciliation = { fromDate: from, receiptsAdded, consumed, unmetConsumption };
  if (unmetConsumption > 0) inv.warnings.push(`Inventory history cannot explain ${Math.round(unmetConsumption)} units of material consumption; missing movements are not invented and balances are floored at zero.`);
  inv.snapshotAgeDays = snapshotDate ? Math.max(0,diffDays(addDays(cutoff.limit,-1),snapshotDate)) : null;
  inv.hasRecord = hasRecord;
  inv.reconstructed = reconstructed;
  if (reconstructed.size) inv.warnings.push(`No stock record exists for ${[...reconstructed].sort().join(', ')}; stock was rebuilt from receipts minus builds (lower confidence), not assumed zero.`);
  return inv;
}

export function cloneInventory(inv) {
  const reserved = new Map();
  for (const [so, m] of inv.reserved) reserved.set(so, new Map(m));
  return { free: new Map(inv.free), reserved, snapshotDate: inv.snapshotDate, hasRecord: inv.hasRecord, reconstructed: inv.reconstructed };
}
export const availableFor = (inv, soId, rm) => (inv.reserved.get(soId)?.get(rm) || 0) + (inv.free.get(rm) || 0);
export const addStock = (inv, soId, rm, qty) => { if (soId) add(getMap(inv.reserved, soId), rm, qty); else add(inv.free, rm, qty); };

/** Immediate reserved-to-reserved transfer. Never touches free stock. */
export function transferReservedStock(inv, {fromSo,toSo,rm,qty}) {
  const fail = msg => {const e=new Error(msg);e.status=400;throw e;};
  if (!fromSo || !toSo || fromSo === toSo || !rm || !Number.isFinite(qty) || qty <= 0) fail('Invalid reserved-stock transfer');
  const donor = inv.reserved.get(fromSo);
  const available = donor?.get(rm) || 0;
  if (qty > available + 1e-9) fail(`Insufficient reserved stock: ${fromSo} has ${available} of ${rm}`);
  const moved = Math.min(qty,available);
  donor.set(rm,available-moved);
  addStock(inv,toSo,rm,moved);
  return moved;
}
