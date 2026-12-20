import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import pinoHttp from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { openApi } from './config/swagger.js';
import routes from './routes/index.js';
import { errorHandler, notFound } from './middleware/error-handler.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: false }));          // API only; the SPA is served by nginx
  app.use(cors({ origin: env.corsOrigin.split(','), methods: ['GET', 'POST'] }));
  app.use(express.json({ limit: '100kb' }));
  app.use(pinoHttp({ logger }));
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApi));
  app.use('/api', routes);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
