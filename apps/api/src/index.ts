import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { runMigrations } from './db/client.js';
import { seedIfEmpty } from './db/seedLib.js';
import { createApp } from './app.js';

async function bootstrap() {
  await runMigrations();
  await seedIfEmpty();

  const app = createApp();
  app.listen(env.apiPort, () => {
    logger.info({ port: env.apiPort, env: env.appEnv }, 'LedgerPay API server listening');
  });
}

bootstrap().catch((err) => {
  logger.error({ err }, 'Fatal startup failure');
  process.exit(1);
});
