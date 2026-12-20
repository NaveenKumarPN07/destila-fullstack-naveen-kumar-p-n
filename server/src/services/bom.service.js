// BOM lookup. RequiredRM = PlannedFG x QtyPerFG. A BOM with any non-approved line is "not approved"
// and blocks the plan line (it is never silently treated as ready), unless a scenario approves it.
export function resolveBom(ds, fg, mods) {
  const b = ds.bomByFg.get(fg);
  if (!b) return { fg, missing: true, approved: false, lines: [], version: null, pendingCount: 0 };
  return { ...b, missing: false, approved: !b.invalid && (b.approved || !!mods?.approveBom?.has(fg)) };
}
export const requiredQty = (plannedQty, qtyPerFg) => plannedQty * qtyPerFg;
