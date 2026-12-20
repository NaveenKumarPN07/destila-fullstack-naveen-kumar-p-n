import { logger } from '../config/logger.js';
// Centralised handler: known errors keep their status/message; anything else is logged and returned without a stack trace.
export const notFound = (req, res) => res.status(404).json({ error: { message: `No route for ${req.method} ${req.path}` } });
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  const status = Number.isInteger(err.status) ? err.status : 500;
  if (status >= 500) logger.error({ err }, 'request failed');
  res.status(status).json({ error: { message: status >= 500 ? 'Internal server error' : err.message, details: err.details } });
}
export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
