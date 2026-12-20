import { addDays } from './date.js';
import { num } from './format.js';

export const TYPES = { ADD_INVENTORY: 'Add inventory', EXPEDITE_PO: 'Expedite existing PO', REALLOCATE_STOCK: 'Transfer reserved stock', RAISE_PO: 'Raise a hypothetical PO', MOVE_PO_DATE: 'Move PO promised date', APPROVE_PO: 'Approve a pending PO', CLEAR_QUALITY: 'Clear a quality check', APPROVE_BOM: 'Approve a BOM' };

export function describe(c) {
  switch (c.type) {
    case 'ADD_INVENTORY': return `Add ${num(c.quantity, 2)} × ${c.rmCode} on ${c.availableDate}${c.soId ? ' for '+c.soId : ' (free stock)'}`;
    case 'EXPEDITE_PO': return `Expedite ${c.poLineIds.join(', ')} to usable date ${c.expectedUsableDate}`;
    case 'REALLOCATE_STOCK': return `Transfer ${num(c.quantity, 2)} × ${c.rmCode} from ${c.fromSoId} to ${c.toSoId} on ${c.transferDate}`;
    case 'RAISE_PO': return `Hypothetical PO: ${num(c.quantity, 2)} × ${c.rmCode} usable on ${c.expectedUsableDate}${c.soId ? ' for '+c.soId : ''}`;
    case 'MOVE_PO_DATE': return `Move ${c.poLineId} to ${c.newPromisedDate}`;
    case 'APPROVE_PO': return `Approve ${c.poId} on ${c.approvalDate}`;
    case 'CLEAR_QUALITY': return `Clear ${c.receiptId}: ${num(c.passedQuantity, 2)} usable on ${c.usableDate}`;
    case 'APPROVE_BOM': return `Approve BOM v${c.bomVersion} of ${c.fgCode}`;
    default: return 'Unsupported scenario change';
  }
}

export const defaultDraft = (asOfDate) => ({
  type: 'ADD_INVENTORY', rmCode: '', quantity: '', availableDate: addDays(asOfDate, 3), soId: '', poLineId: '', poLineIds: '', fromSoId: '', toSoId: '', newPromisedDate: addDays(asOfDate, 1), poId: '', approvalDate: asOfDate, receiptId: '', passedQuantity: '', usableDate: addDays(asOfDate, 1), fgCode: '', bomVersion: '1'
});

const fail = (message) => { throw new Error(message); };
const code = (value, label, optional = false) => {
  const c = String(value ?? '').trim();
  if (optional && !c) return undefined;
  if (!c || !/^[A-Za-z0-9._-]{1,40}$/.test(c)) fail(`Enter a valid ${label}.`);
  return c;
};
const quantity = (value, label, zeroAllowed = false) => {
  const n = Number(value);
  if (String(value ?? '').trim() === '' || !Number.isFinite(n) || n > 1e9 || (zeroAllowed ? n < 0 : n <= 0)) fail(`${label} must be ${zeroAllowed ? 'non-negative' : 'positive'} and at most 1 billion.`);
  return n;
};
const date = (v, asOfDate, label) => {
  const t = new Date(`${v}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v || '') || !Number.isFinite(t.getTime()) || t.toISOString().slice(0, 10) !== v || v < asOfDate) fail(`${label} must be a valid date on or after ${asOfDate}.`);
  return v;
};

// Syntax and local constraints; existence, historical eligibility, available quantity and
// cross-change conflicts are checked authoritatively by the simulation API before commit.
export function buildChange(d, asOfDate) {
  const type = d.type;
  const rm = () => code(d.rmCode, 'raw material code');
  const so = () => code(d.soId, 'sales order', true);
  const qty = () => quantity(d.quantity, 'Quantity');
  const day = (v, label) => date(v, asOfDate, label);
  const optOrder = () => so() ? { soId: so() } : {};
  switch (type) {
    case 'ADD_INVENTORY': return { type, rmCode: rm(), quantity: qty(), availableDate: day(d.availableDate, 'Usable date'), ...optOrder() };
    case 'RAISE_PO': return { type, rmCode: rm(), quantity: qty(), expectedUsableDate: day(d.availableDate, 'Usable date'), ...optOrder() };
    case 'EXPEDITE_PO': {
      const ids = String(d.poLineIds ?? '').split(',').map(x=>x.trim()).filter(Boolean).map(x=>code(x,'PO line ID'));
      if (!ids.length || ids.length > 100 || new Set(ids).size !== ids.length) fail('Enter 1–100 distinct PO line IDs.');
      return { type, poLineIds: ids, expectedUsableDate: day(d.availableDate, 'Usable date') };
    }
    case 'REALLOCATE_STOCK': {
      const fromSoId = code(d.fromSoId, 'donor order'), toSoId = code(d.toSoId, 'recipient order');
      if (fromSoId === toSoId) fail('Donor and recipient orders must be different.');
      return { type, rmCode: rm(), quantity: qty(), fromSoId, toSoId, transferDate: asOfDate };
    }
    case 'MOVE_PO_DATE': return { type, poLineId: code(d.poLineId, 'PO line ID'), newPromisedDate: day(d.newPromisedDate, 'Promised date') };
    case 'APPROVE_PO': return { type, poId: code(d.poId, 'PO ID'), approvalDate: day(d.approvalDate, 'Approval date') };
    case 'CLEAR_QUALITY': return { type, receiptId: code(d.receiptId, 'receipt ID'), passedQuantity: quantity(d.passedQuantity, 'Passed quantity', true), usableDate: day(d.usableDate, 'Usable date') };
    case 'APPROVE_BOM': return { type, fgCode: code(d.fgCode, 'finished product'), bomVersion: code(d.bomVersion,'BOM version') };
    default: fail('Choose a valid scenario type.');
  }
}
