import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { env } from './config/env.js';
import { checkDbHealth } from './db/client.js';
import { register } from './lib/metrics.js';
import { errorHandler } from './lib/errors.js';
import { telemetryMiddleware } from './middleware/telemetry.js';
import { authRouter } from './routes/authRoutes.js';
import { paymentsRouter } from './routes/paymentsRoutes.js';
import {
  customersRouter,
  ordersRouter,
  paymentLinksRouter,
  publicRouter,
  refundsRouter,
} from './routes/commerceRoutes.js';
import {
  ledgerRouter,
  payoutsRouter,
  settlementsRouter,
  walletsRouter,
} from './routes/finopsRoutes.js';
import {
  developersRouter,
  miscRouter,
  reconciliationRouter,
  reportsRouter,
  riskRouter,
} from './routes/opsRoutes.js';

export function createApp() {
  const app = express();
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cors({ origin: env.corsOrigin, credentials: true }));
  app.use(express.json({ limit: '5mb' }));
  app.use(telemetryMiddleware);

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 600,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api', apiLimiter);

  app.get('/health', async (_req, res) => {
    const db = await checkDbHealth();
    res.status(db.ok ? 200 : 503).json({
      status: db.ok ? 'healthy' : 'degraded',
      environment: env.appEnv,
      database: db,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/ready', async (_req, res) => {
    const db = await checkDbHealth();
    res.status(db.ok ? 200 : 503).json({ ready: db.ok });
  });

  app.get('/metrics', async (_req, res) => {
    res.set('Content-Type', register.contentType);
    res.end(await register.metrics());
  });

  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/public', publicRouter);
  app.use('/api/v1/payments', paymentsRouter);
  app.use('/api/v1/orders', ordersRouter);
  app.use('/api/v1/payment-links', paymentLinksRouter);
  app.use('/api/v1/customers', customersRouter);
  app.use('/api/v1/refunds', refundsRouter);
  app.use('/api/v1/wallets', walletsRouter);
  app.use('/api/v1/ledger', ledgerRouter);
  app.use('/api/v1/settlements', settlementsRouter);
  app.use('/api/v1/payouts', payoutsRouter);
  app.use('/api/v1/reconciliation', reconciliationRouter);
  app.use('/api/v1/risk', riskRouter);
  app.use('/api/v1/reports', reportsRouter);
  app.use('/api/v1/developers', developersRouter);
  app.use('/api/v1', miscRouter);

  app.use(errorHandler);
  return app;
}
