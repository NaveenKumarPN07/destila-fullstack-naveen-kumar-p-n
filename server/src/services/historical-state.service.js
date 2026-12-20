// Historical cutoff policy. The caller MUST choose the convention explicitly:
//   mode 'before'   : an event is known only if its calendar date  <  asOfDate   (mandatory back-test, 1 Nov)
//   mode 'opening'  : events before asOfDate; opening snapshot on asOfDate is known (default live dashboard)
//   mode 'endOfDay' : events through asOfDate; forecast starts next day
// Dates are IST calendar dates as ISO strings, so string comparison is date comparison.
import { addDays, isIsoDate } from '../utils/date.js';

export function makeCutoff({ asOfDate, mode }) {
  if (!['before','opening','endOfDay'].includes(mode)) throw new Error(`invalid cutoff mode: ${mode}`);
  if (!isIsoDate(asOfDate || '')) throw new Error(`asOfDate must be YYYY-MM-DD, got '${asOfDate}'`);
  const limit = mode === 'endOfDay' ? addDays(asOfDate, 1) : asOfDate; // first calendar day that is NOT known
  return {
    asOfDate, mode, limit, forecastStart: limit,
    knownSnapshot: (d) => !!d && (mode === 'opening' ? d <= asOfDate : d < limit),
    known: (d) => d !== null && d !== undefined && d < limit,
    label: mode !== 'endOfDay' ? `events dated before ${asOfDate}${mode === 'opening' ? '; opening stock snapshot may be dated today' : ''}` : `events dated up to and including ${asOfDate}`,
  };
}

/** Arrival date of a receipt: gate date, or GRN date as a flagged lower-confidence proxy. */
export const arrivalOf = (r) => ({ date: r.gate || r.grn, proxy: !r.gate });

/** Receipts the business could have known about at the cutoff, with their PO line, PO and received quantity per line. */
export function knownReceipts(ds, cutoff) {
  const list = [];
  const receivedByLine = new Map();
  for (const r of ds.receipts) {
    const line = ds.poLines.get(r.lineId);
    if (!line) continue;
    const po = ds.pos.get(line.poId);
    if (!po || !cutoff.known(po.createdDate)) continue;
    const a = arrivalOf(r);
    if (!a.date || !cutoff.known(a.date)) continue;
    const qc = (ds.qcHistory?.get(r.id) || [ds.qc.get(r.id)]).filter(q => q && cutoff.known(q.checkedDate)).sort((a,b)=>b.checkedDate.localeCompare(a.checkedDate))[0];
    const qcKnown = !!qc && cutoff.known(qc.checkedDate);
    const grnKnown = cutoff.known(r.grn);
    const usableDate = qcKnown && grnKnown ? (qc.checkedDate > r.grn ? qc.checkedDate : r.grn) : null;
    list.push({ r, line, po, arrival: a.date, proxy: a.proxy, qc: qcKnown ? qc : null, usableDate });
    // Historical received quantity is rebuilt from receipts, never from the cumulative qty_received column.
    receivedByLine.set(line.id, (receivedByLine.get(line.id) || 0) + r.qty);
  }
  return { list, receivedByLine };
}

// The absence of a PO is historical evidence only within the eligible observation window.
export function classifyCommonMaterials(ds, cutoff) {
  const free = new Set(), reserved = new Set(), purchased = new Set();
  for (const row of ds.inventory) if (cutoff.knownSnapshot(row.date)) {
    (row.soId ? reserved : free).add(row.rm);
  }
  for (const line of ds.poLines.values()) {
    if (cutoff.known(ds.pos.get(line.poId)?.createdDate)) purchased.add(line.rm);
  }
  return new Set([...free].filter(rm => !reserved.has(rm) && !purchased.has(rm)));
}
