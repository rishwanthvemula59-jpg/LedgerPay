import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '../../../..');

const rootEnvPath = path.join(REPO_ROOT, '.env');
if (fs.existsSync(rootEnvPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(rootEnvPath);
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  appEnv: process.env.APP_ENV ?? 'sandbox',
  apiPort: Number(process.env.API_PORT ?? 4000),
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://ledgerpay:ledgerpay_local_dev@localhost:5432/ledgerpay',
  usePglite: process.env.USE_PGLITE === 'true',
  pgliteDataDir: process.env.PGLITE_DATA_DIR ?? path.join(REPO_ROOT, '.ledgerpay-pgdata'),
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET ?? 'dev_only_sandbox_access_secret_change_me_32bytes',
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET ?? 'dev_only_sandbox_refresh_secret_change_me_32bytes',
  jwtAccessTtlSeconds: Number(process.env.JWT_ACCESS_TTL_SECONDS ?? 900),
  jwtRefreshTtlSeconds: Number(process.env.JWT_REFRESH_TTL_SECONDS ?? 604800),
  apiKeyPepper: process.env.API_KEY_PEPPER ?? 'dev_only_sandbox_pepper_change_me',
  webhookMasterKey: process.env.WEBHOOK_SIGNING_MASTER_KEY ?? 'dev_only_sandbox_webhook_master_key',
  enableLiveProviders: process.env.ENABLE_LIVE_PROVIDERS === 'true',
  riskEngineUrl: process.env.RISK_ENGINE_URL ?? 'http://localhost:8000',
  logLevel: process.env.LOG_LEVEL ?? 'info',
};
