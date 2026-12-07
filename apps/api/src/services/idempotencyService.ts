import type { DbExecutor } from '../db/client.js';
import { AppError } from '../lib/errors.js';
import { sha256Hex } from '../lib/security.js';

export async function withIdempotency<T>(
  tx: DbExecutor,
  params: {
    merchantId: string;
    operation: string;
    idempotencyKey: string | undefined;
    payload: unknown;
  },
  fn: () => Promise<{ status: number; body: T }>
): Promise<{ status: number; body: T; replayed: boolean }> {
  if (!params.idempotencyKey) {
    const res = await fn();
    return { ...res, replayed: false };
  }

  const key = params.idempotencyKey.trim();
  if (key.length > 255 || key.length === 0) {
    throw new AppError(400, 'invalid_request_error', 'invalid_idempotency_key', 'Idempotency-Key must be 1..255 characters');
  }

  const requestHash = sha256Hex(JSON.stringify(params.payload ?? {}));

  // Atomic claim: exactly one concurrent transaction wins the INSERT
  const claim = await tx.query<{ id: string }>(
    `INSERT INTO processed_requests (merchant_id, operation, idempotency_key, request_hash, status)
     VALUES ($1, $2, $3, $4, 'processing')
     ON CONFLICT (merchant_id, operation, idempotency_key) DO NOTHING
     RETURNING id`,
    [params.merchantId, params.operation, key, requestHash]
  );

  if (claim.rows.length === 0) {
    for (let attempt = 0; attempt < 20; attempt++) {
      const existing = await tx.query<{
        request_hash: string;
        status: string;
        response_status: number | null;
        response_body: T | null;
      }>(
        `SELECT request_hash, status, response_status, response_body
         FROM processed_requests
         WHERE merchant_id = $1 AND operation = $2 AND idempotency_key = $3
         FOR SHARE`,
        [params.merchantId, params.operation, key]
      );

      const row = existing.rows[0];
      if (row) {
        if (row.request_hash !== requestHash) {
          throw new AppError(
            409,
            'idempotency_error',
            'idempotency_key_mismatch',
            'Idempotency-Key was previously used with different request parameters.'
          );
        }
        if (row.status === 'completed' && row.response_body) {
          return {
            status: row.response_status ?? 200,
            body: row.response_body,
            replayed: true,
          };
        }
      }
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new AppError(
      409,
      'idempotency_error',
      'request_in_progress',
      'An identical request with this Idempotency-Key is currently in progress.'
    );
  }

  const res = await fn();

  await tx.query(
    `UPDATE processed_requests
     SET status = 'completed', response_status = $1, response_body = $2::jsonb
     WHERE merchant_id = $3 AND operation = $4 AND idempotency_key = $5`,
    [res.status, JSON.stringify(res.body), params.merchantId, params.operation, key]
  );

  return { ...res, replayed: false };
}
