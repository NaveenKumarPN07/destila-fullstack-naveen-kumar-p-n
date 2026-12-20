// Per-line bottleneck analysis and month-level ranking of limiting materials.
export function analyseLine(materials, remainingQty) {
  // materials: [{rm, qtyPerFg, available}]
  const rows = materials.map((m) => ({
    ...m,
    required: remainingQty * m.qtyPerFg,
    capacity: Math.floor(m.available / m.qtyPerFg + 1e-9),
    shortage: Math.max(0, remainingQty * m.qtyPerFg - m.available),
  }));
  // No tracked material constraint (e.g. only replenished common parts): the whole remaining quantity is buildable.
  const buildable = rows.length ? Math.max(0, Math.min(remainingQty, ...rows.map((r) => r.capacity))) : remainingQty;
  const limiting = rows.filter((r) => r.capacity < remainingQty).sort((a, b) => a.capacity - b.capacity || (a.rm < b.rm ? -1 : 1));
  return { rows, buildable, primary: limiting[0] || null, secondary: limiting.slice(1) };
}

export function rankBottlenecks(lineResults, supplies, ds, limit = 5) {
  const agg = new Map();
  for (const l of lineResults) {
    if (!(l.qtyAtRisk > 0) || !l.bottleneck?.primary) continue;
    const p = l.bottleneck.primary;
    const e = agg.get(p.rm) || { rm: p.rm, name: ds.products.get(p.rm)?.name || p.rm, unitsAtRisk: 0, shortageQty: 0, lines: 0, orders: new Set(), secondaryHits: 0 };
    e.unitsAtRisk += l.qtyAtRisk; e.shortageQty += p.shortage; e.lines += 1; e.orders.add(l.soId);
    agg.set(p.rm, e);
    for (const s of l.bottleneck.secondary) { const f = agg.get(s.rm); if (f) f.secondaryHits += 1; }
  }
  const out = [...agg.values()].sort((a, b) => b.unitsAtRisk - a.unitsAtRisk || (a.rm < b.rm ? -1 : 1)).slice(0, limit);
  return out.map((e) => {
    const rel = supplies.filter((s) => s.rm === e.rm && s.kind === 'PO_LINE' && e.orders.has(s.soId)).sort((a, b) => b.outQty - a.outQty);
    const top = rel[0];
    return {
      rm: e.rm, name: e.name, unitsAtRisk: e.unitsAtRisk, shortageQty: e.shortageQty, planLinesAffected: e.lines,
      ordersAffected: [...e.orders].sort(), relatedPurchaseOrders: [...new Set(rel.map((s) => s.poId))].slice(0, 5),
      supplierName: top?.vendorName ?? null, ownerName: top ? ds.people.get(top.buyerId)?.name ?? null : null,
      status: rel.length ? 'Open purchase orders exist' : 'No open purchase order for the affected orders',
    };
  });
}
