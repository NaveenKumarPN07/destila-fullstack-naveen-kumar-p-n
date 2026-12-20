import { ZodError } from 'zod';
export const validate = (schema, where = 'query') => (req, _res, next) => {
  try { req.valid = { ...(req.valid || {}), [where]: schema.parse(req[where]) }; next(); }
  catch (e) { if (e instanceof ZodError) { const err = new Error('Invalid request'); err.status = 400; err.details = e.issues.map((i) => ({ path: i.path.join('.'), message: i.message })); return next(err); } next(e); }
};
