import { z } from 'zod';
import { isIsoDate } from '../utils/date.js';
const isoDate=z.string().refine(isIsoDate,'use a valid YYYY-MM-DD date');
const change = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ADD_INVENTORY'), rmCode: z.string().max(40), quantity: z.number().positive().max(1e9), availableDate: isoDate, soId: z.string().max(40).optional() }),
  z.object({ type: z.literal('MOVE_PO_DATE'), poLineId: z.string().max(40), newPromisedDate: isoDate }),
  z.object({ type: z.literal('APPROVE_PO'), poId: z.string().max(40), approvalDate: isoDate }),
  z.object({ type: z.literal('CLEAR_QUALITY'), receiptId: z.string().max(40), passedQuantity: z.number().min(0).max(1e9), usableDate: isoDate }),
  z.object({type:z.literal('EXPEDITE_PO'),poLineIds:z.array(z.string().max(40)).min(1).max(100),expectedUsableDate:isoDate}),
  z.object({type:z.literal('REALLOCATE_STOCK'),fromSoId:z.string().max(40),toSoId:z.string().max(40),rmCode:z.string().max(40),quantity:z.number().finite().positive().max(1e9),transferDate:isoDate}),
  z.object({type:z.literal('RAISE_PO'),rmCode:z.string().max(40),soId:z.string().max(40).optional(),quantity:z.number().finite().positive().max(1e9),expectedUsableDate:isoDate}),
  z.object({ type: z.literal('APPROVE_BOM'), fgCode: z.string().max(40), bomVersion: z.string().max(20) }),
]);
export const scenarioBody = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(), asOfDate: isoDate.optional(), cutoffMode: z.enum(['before','opening','endOfDay']).optional(),
  planVersion:z.string().max(40).optional(),
  changes: z.array(change).max(20),
});
