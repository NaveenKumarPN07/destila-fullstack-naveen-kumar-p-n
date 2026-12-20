// Estimated ORDER value at risk = quantity at risk x quantity-weighted selling price (rupees, before tax).
// Not lost profit, not confirmed lost revenue. Missing price => null (never silently zero).
export function unitPriceFor(ds, soId, fg) {
  const e = ds.priceByKey.get(`${soId}|${fg}`);
  return e && e.unitPrice != null ? e.unitPrice : null;
}
export const valueAtRisk = (qtyAtRisk, unitPrice) => (unitPrice == null ? null : qtyAtRisk * unitPrice);
