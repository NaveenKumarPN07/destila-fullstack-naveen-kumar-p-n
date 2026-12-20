import { z } from 'zod';
import { isIsoDate } from '../utils/date.js';
const isoDate=z.string().refine(isIsoDate,'use a valid YYYY-MM-DD date');
const code = z.string().max(40).regex(/^[A-Za-z0-9._\-]+$/);

export const readinessQuery = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'use YYYY-MM').optional(),
  asOfDate: isoDate.optional(),
  cutoffMode: z.enum(['before','opening','endOfDay']).optional(),
  planVersion: z.string().max(40).optional(),
  date: isoDate.optional(), soId: code.optional(), fgCode: code.optional(),
});
export const chaseQuery = readinessQuery.extend({
  owner: z.string().max(80).optional(), supplier: z.string().max(80).optional(), actionType: z.string().max(40).optional(), urgentWithinDays: z.coerce.number().int().min(0).max(366).optional(),
});
export const backtestQuery = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(), asOfDate: isoDate.optional(), evalThrough: isoDate.optional() });
export const inboxQuery = z.object({
  q: z.string().max(80).optional(), customer: z.string().max(80).optional(), vendor: z.string().max(80).optional(), severity: z.string().max(20).optional(),
  owner: z.string().max(80).optional(), stage: z.string().max(40).optional(), sort: z.enum(['daysInStage', 'stage']).optional(), sortDir: z.enum(['asc', 'desc']).optional(),
});
export const idParam = z.object({ id: z.string().min(1).max(60).regex(/^[A-Za-z0-9._\-]+$/) });
