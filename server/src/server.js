import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { loadDataset } from './data-store.js';

const app = createApp();
const server = app.listen(env.port, () => logger.info({ port: env.port, source: env.dataSource }, 'server listening'));
loadDataset().catch((e) => { logger.error(e, 'could not load dataset'); process.exit(1); });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => server.close(() => process.exit(0)));
