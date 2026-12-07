import fs from 'node:fs/promises';
import path from 'node:path';
import { Pool, type PoolClient, type QueryResultRow } from 'pg';
import { PGlite } from '@electric-sql/pglite';
import { env, REPO_ROOT } from '../config/env.js';
import { logger } from '../lib/logger.js';

export interface DbExecutor {
  query<T extends QueryResultRow = Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<{ rows: T[]; rowCount: number }>;
}

class AsyncMutex {
  private queue: Promise<void> = Promise.resolve();
  run<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(fn, fn);
    this.queue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }
}

let pgPool: Pool | null = null;
let pglite: PGlite | null = null;
let driverMode: 'pg' | 'pglite' | null = null;
const pgliteTxMutex = new AsyncMutex();

async function detectDriver(): Promise<'pg' | 'pglite'> {
  if (driverMode) return driverMode;

  if (env.usePglite) {
    driverMode = 'pglite';
    return 'pglite';
  }

  try {
    const testPool = new Pool({
      connectionString: env.databaseUrl,
      max: 20,
      connectionTimeoutMillis: 1500,
    });
    await testPool.query('SELECT 1');
    pgPool = testPool;
    driverMode = 'pg';
    logger.info('Connected to PostgreSQL primary database');
    return 'pg';
  } catch (err) {
    logger.warn(
      { err: err instanceof Error ? err.message : String(err) },
      'External PostgreSQL unavailable; activating embedded PGlite PostgreSQL engine'
    );
    driverMode = 'pglite';
    return 'pglite';
  }
}

async function getPglite(): Promise<PGlite> {
  if (!pglite) {
    const dir = env.pgliteDataDir === ':memory:' ? undefined : env.pgliteDataDir;
    if (dir) {
      await fs.mkdir(dir, { recursive: true });
    }
    pglite = dir ? new PGlite(dir) : new PGlite();
    await pglite.waitReady;
  }
  return pglite;
}

export async function resetPgliteForTests(): Promise<void> {
  if (pglite) {
    await pglite.close();
    pglite = null;
  }
  driverMode = null;
}

export async function dbQuery<T extends QueryResultRow = Record<string, unknown>>(
  sql: string,
  params: unknown[] = []
): Promise<{ rows: T[]; rowCount: number }> {
  const mode = await detectDriver();
  if (mode === 'pg' && pgPool) {
    const res = await pgPool.query<T>(sql, params);
    return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
  }
  return pgliteTxMutex.run(async () => {
    const db = await getPglite();
    const res = await db.query<T>(sql, params);
    return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
  });
}

export async function withTransaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
  const mode = await detectDriver();
  if (mode === 'pg' && pgPool) {
    const client: PoolClient = await pgPool.connect();
    try {
      await client.query('BEGIN');
      const executor: DbExecutor = {
        async query<R extends QueryResultRow = Record<string, unknown>>(sql: string, params: unknown[] = []) {
          const res = await client.query<R>(sql, params);
          return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
        },
      };
      const result = await fn(executor);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  return pgliteTxMutex.run(async () => {
    const db = await getPglite();
    await db.exec('BEGIN');
    try {
      const executor: DbExecutor = {
        async query<R extends QueryResultRow = Record<string, unknown>>(sql: string, params: unknown[] = []) {
          const res = await db.query<R>(sql, params);
          return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
        },
      };
      const result = await fn(executor);
      await db.exec('COMMIT');
      return result;
    } catch (err) {
      await db.exec('ROLLBACK');
      throw err;
    }
  });
}

export async function execRawSql(sql: string): Promise<void> {
  const mode = await detectDriver();
  if (mode === 'pg' && pgPool) {
    await pgPool.query(sql);
    return;
  }
  await pgliteTxMutex.run(async () => {
    const db = await getPglite();
    await db.exec(sql);
  });
}

export async function runMigrations(): Promise<void> {
  const schemaPath = path.join(REPO_ROOT, 'database/migrations/001_initial_schema.sql');
  const procPath = path.join(REPO_ROOT, 'database/procedures/002_ledger_procedures.sql');
  const schemaSql = await fs.readFile(schemaPath, 'utf8');
  const procSql = await fs.readFile(procPath, 'utf8');
  await execRawSql(schemaSql);
  await execRawSql(procSql);
  logger.info('Database schema and ledger procedures verified');
}

export async function checkDbHealth(): Promise<{ ok: boolean; driver: string }> {
  try {
    const mode = await detectDriver();
    await dbQuery('SELECT 1 AS ok');
    return { ok: true, driver: mode };
  } catch {
    return { ok: false, driver: driverMode ?? 'unknown' };
  }
}
