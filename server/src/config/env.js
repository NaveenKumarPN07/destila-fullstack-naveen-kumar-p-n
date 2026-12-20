import path from 'node:path';
const int = (v, d) => (v === undefined || v === '' ? d : Number(v));
export const env = {
  port: int(process.env.PORT, 8000),
  dataDir: process.env.DATA_DIR || path.resolve(process.cwd(), '../data'),
  databaseUrl: process.env.DATABASE_URL || '',
  dataSource: process.env.DATA_SOURCE || (process.env.DATABASE_URL ? 'db' : 'csv'), // 'db' | 'csv'
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:3000',
  logLevel: process.env.LOG_LEVEL || 'info',
  isTest: process.env.NODE_ENV === 'test',
};
