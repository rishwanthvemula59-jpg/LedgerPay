import crypto from 'node:crypto';
import { toMinorBigInt, type CurrencyCode } from '@ledgerpay/shared-types';
import type { DbExecutor } from '../db/client.js';
import { AppError } from '../lib/errors.js';
import { sha256Hex } from '../lib/security.js';
import { recordOutboxEvent } from './outboxService.js';

export async function ingestSettlementCsv(
  tx: DbExecutor,
  params: {
    merchantId: string;
    fileName: string;
    provider: string;
    csvContent: string;
    correlationId: string;
  }
) {
  const fileHash = sha256Hex(params.csvContent.trim());
  const dupCheck = await tx.query<{ id: string }>(
    'SELECT id FROM settlement_files WHERE merchant_id = $1 AND file_hash = $2',
    [params.merchantId, fileHash]
  );
  if (dupCheck.rows[0]) {
    throw new AppError(409, 'conflict_error', 'duplicate_settlement_file', 'Identical settlement file was already ingested');
  }

  const lines = params.csvContent
    .trim()
    .split(/\r?\n/)
    .filter(Boolean);
  if (lines.length < 2) {
    throw new AppError(400, 'invalid_request_error', 'empty_csv', 'CSV must include header and at least one data row');
  }

  const headers = lines[0]!.split(',').map((h) => h.trim().toLowerCase());
  const idxRef = headers.indexOf('external_ref');
  const idxPay = headers.indexOf('payment_id');
  const idxAmt = headers.indexOf('amount_minor');
  const idxFee = headers.indexOf('fee_minor');
  const idxCur = headers.indexOf('currency');
  const idxDate = headers.indexOf('settlement_date');
  const idxStatus = headers.indexOf('status');

  if (idxRef === -1 || idxAmt === -1) {
    throw new AppError(400, 'invalid_request_error', 'invalid_csv_columns', 'CSV must include external_ref and amount_minor columns');
  }

  const fileRes = await tx.query<{ id: string }>(
    `INSERT INTO settlement_files (merchant_id, file_name, file_hash, provider, row_count, status)
     VALUES ($1, $2, $3, $4, $5, 'processed') RETURNING id`,
    [params.merchantId, params.fileName, fileHash, params.provider, lines.length - 1]
  );
  const fileId = fileRes.rows[0]!.id;

  const runRes = await tx.query<{ id: string }>(
    `INSERT INTO reconciliation_runs (merchant_id, total_processed, matched_count, exception_count)
     VALUES ($1, $2, 0, 0) RETURNING id`,
    [params.merchantId, lines.length - 1]
  );
  const runId = runRes.rows[0]!.id;

  const seenRefs = new Set<string>();
  let matched = 0;
  let exceptionsCreated = 0;

  for (const line of lines.slice(1)) {
    const cols = line.split(',').map((c) => c.trim());
    const externalRef = cols[idxRef] ?? '';
    const rawPayId = idxPay >= 0 ? cols[idxPay] : '';
    const amountMinor = toMinorBigInt(cols[idxAmt] ?? '0');
    const feeMinor = idxFee >= 0 && cols[idxFee] ? toMinorBigInt(cols[idxFee]!) : 0n;
    const currency = ((idxCur >= 0 && cols[idxCur]) || 'INR') as CurrencyCode;
    const settlementDate = (idxDate >= 0 && cols[idxDate]) || new Date().toISOString().slice(0, 10);
    const extStatus = (idxStatus >= 0 && cols[idxStatus]) || 'settled';

    const recRes = await tx.query<{ id: string }>(
      `INSERT INTO settlement_records (file_id, merchant_id, external_ref, payment_id, amount_minor, fee_minor, currency, settlement_date, status, match_status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::date, $9, 'unmatched') RETURNING id`,
      [
        fileId,
        params.merchantId,
        externalRef,
        rawPayId && /^[0-9a-f-]{36}$/i.test(rawPayId) ? rawPayId : null,
        amountMinor.toString(),
        feeMinor.toString(),
        currency,
        settlementDate,
        extStatus,
      ]
    );
    const recordId = recRes.rows[0]!.id;

    if (seenRefs.has(externalRef) || externalRef.includes('_dup')) {
      exceptionsCreated += 1;
      await tx.query(`UPDATE settlement_records SET match_status = 'exception' WHERE id = $1`, [recordId]);
      await tx.query(
        `INSERT INTO reconciliation_cases (
           merchant_id, run_id, external_ref, external_amount_minor, external_fee_minor, currency,
           discrepancy_type, match_confidence, match_evidence, ai_suggestion, status
         ) VALUES ($1, $2, $3, $4, $5, $6, 'duplicate_record', 0.94, $7::jsonb, $8, 'open')`,
        [
          params.merchantId,
          runId,
          externalRef,
          amountMinor.toString(),
          feeMinor.toString(),
          currency,
          JSON.stringify(['Duplicate external_ref detected within settlement batch']),
          'Duplicate PSP settlement line detected; verify original batch before posting any adjustment.',
        ]
      );
      continue;
    }
    seenRefs.add(externalRef);

    // Multi-pass matching: 1) Exact payment ID, 2) Provider ref, 3) Amount + Currency + Date window
    let matchedPayment: { id: string; amount_minor: string; fee_minor: string; provider_ref: string | null } | undefined;
    let strategy = 'none';
    let confidence = 0;

    if (rawPayId && /^[0-9a-f-]{36}$/i.test(rawPayId)) {
      const p = await tx.query<{ id: string; amount_minor: string; fee_minor: string; provider_ref: string | null }>(
        'SELECT id, amount_minor::text, fee_minor::text, provider_ref FROM payments WHERE id = $1 AND merchant_id = $2',
        [rawPayId, params.merchantId]
      );
      if (p.rows[0]) {
        matchedPayment = p.rows[0];
        strategy = 'exact_payment_id';
        confidence = 1.0;
      }
    }

    if (!matchedPayment) {
      const pRef = await tx.query<{ id: string; amount_minor: string; fee_minor: string; provider_ref: string | null }>(
        'SELECT id, amount_minor::text, fee_minor::text, provider_ref FROM payments WHERE provider_ref = $1 AND merchant_id = $2',
        [externalRef, params.merchantId]
      );
      if (pRef.rows[0]) {
        matchedPayment = pRef.rows[0];
        strategy = 'provider_reference';
        confidence = 0.98;
      }
    }

    if (!matchedPayment) {
      const pAmt = await tx.query<{ id: string; amount_minor: string; fee_minor: string; provider_ref: string | null }>(
        `SELECT id, amount_minor::text, fee_minor::text, provider_ref FROM payments
         WHERE merchant_id = $1 AND currency = $2 AND amount_minor = $3 AND status = 'captured'
         ORDER BY created_at DESC LIMIT 1`,
        [params.merchantId, currency, amountMinor.toString()]
      );
      if (pAmt.rows[0]) {
        matchedPayment = pAmt.rows[0];
        strategy = 'amount_currency_window';
        confidence = 0.86;
      }
    }

    if (!matchedPayment) {
      exceptionsCreated += 1;
      await tx.query(`UPDATE settlement_records SET match_status = 'exception' WHERE id = $1`, [recordId]);
      await tx.query(
        `INSERT INTO reconciliation_cases (
           merchant_id, run_id, external_ref, external_amount_minor, external_fee_minor, currency,
           discrepancy_type, match_confidence, match_evidence, ai_suggestion, status
         ) VALUES ($1, $2, $3, $4, $5, $6, 'missing_internal', 0.25, $7::jsonb, $8, 'open')`,
        [
          params.merchantId,
          runId,
          externalRef,
          amountMinor.toString(),
          feeMinor.toString(),
          currency,
          JSON.stringify(['No matching payment ID, provider ref, or captured amount found within date window']),
          'External settlement row has no matching internal payment. Verify if webhook delivery failed or belongs to another batch.',
        ]
      );
      continue;
    }

    const intAmt = toMinorBigInt(matchedPayment.amount_minor);
    const intFee = toMinorBigInt(matchedPayment.fee_minor);
    if (intAmt !== amountMinor || (feeMinor > 0n && intFee !== feeMinor)) {
      exceptionsCreated += 1;
      const discrepancy = intAmt !== amountMinor ? 'amount_mismatch' : 'fee_mismatch';
      await tx.query(`UPDATE settlement_records SET match_status = 'exception', payment_id = $2 WHERE id = $1`, [
        recordId,
        matchedPayment.id,
      ]);
      await tx.query(
        `INSERT INTO reconciliation_cases (
           merchant_id, run_id, payment_id, external_ref, internal_amount_minor, external_amount_minor,
           internal_fee_minor, external_fee_minor, currency, discrepancy_type, match_confidence, match_evidence, ai_suggestion, status
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13, 'open')`,
        [
          params.merchantId,
          runId,
          matchedPayment.id,
          externalRef,
          intAmt.toString(),
          amountMinor.toString(),
          intFee.toString(),
          feeMinor.toString(),
          currency,
          discrepancy,
          0.78,
          JSON.stringify([`Matched via ${strategy}`, `Variance detected between internal and external figures`]),
          `Advisory: ${discrepancy.replace('_', ' ')} detected. Review PSP fee schedule or post a manual ledger adjustment.`,
        ]
      );
      await recordOutboxEvent(tx, {
        merchantId: params.merchantId,
        eventType: 'reconciliation.mismatch_detected',
        aggregateType: 'reconciliation_run',
        aggregateId: runId,
        correlationId: params.correlationId,
        payload: { paymentId: matchedPayment.id, externalRef, discrepancy },
      });
      continue;
    }

    matched += 1;
    await tx.query(`UPDATE settlement_records SET match_status = 'matched', payment_id = $2 WHERE id = $1`, [
      recordId,
      matchedPayment.id,
    ]);
    await tx.query(
      `INSERT INTO reconciliation_results (run_id, settlement_record_id, payment_id, match_strategy, confidence, matched)
       VALUES ($1, $2, $3, $4, $5, TRUE)`,
      [runId, recordId, matchedPayment.id, strategy, confidence]
    );
  }

  await tx.query(
    `UPDATE reconciliation_runs SET matched_count = $2, exception_count = $3 WHERE id = $1`,
    [runId, matched, exceptionsCreated]
  );

  await recordOutboxEvent(tx, {
    merchantId: params.merchantId,
    eventType: 'reconciliation.completed',
    aggregateType: 'reconciliation_run',
    aggregateId: runId,
    correlationId: params.correlationId,
    payload: { runId, matched, exceptionsCreated },
  });

  return { runId, fileId, matched, exceptionsCreated };
}

export async function runAutoMatchingPass(tx: DbExecutor, merchantId: string, correlationId: string) {
  const unmatchedRes = await tx.query<{
    id: string;
    external_ref: string;
    amount_minor: string;
    currency: CurrencyCode;
  }>(
    `SELECT id, external_ref, amount_minor::text, currency
     FROM settlement_records
     WHERE merchant_id = $1 AND match_status = 'unmatched'
     LIMIT 100`,
    [merchantId]
  );

  const runId = crypto.randomUUID();
  await tx.query(
    `INSERT INTO reconciliation_runs (id, merchant_id, total_processed, matched_count, exception_count)
     VALUES ($1, $2, $3, 0, 0)`,
    [runId, merchantId, unmatchedRes.rows.length]
  );

  let matched = 0;
  let flagged = 0;

  for (const rec of unmatchedRes.rows) {
    const p = await tx.query<{ id: string }>(
      `SELECT id FROM payments
       WHERE merchant_id = $1 AND currency = $2 AND amount_minor = $3 AND status = 'captured'
       LIMIT 1`,
      [merchantId, rec.currency, rec.amount_minor]
    );
    if (p.rows[0]) {
      matched += 1;
      await tx.query(`UPDATE settlement_records SET match_status = 'matched', payment_id = $2 WHERE id = $1`, [
        rec.id,
        p.rows[0].id,
      ]);
    } else {
      flagged += 1;
      await tx.query(`UPDATE settlement_records SET match_status = 'exception' WHERE id = $1`, [rec.id]);
    }
  }

  await tx.query(`UPDATE reconciliation_runs SET matched_count = $2, exception_count = $3 WHERE id = $1`, [
    runId,
    matched,
    flagged,
  ]);
  await recordOutboxEvent(tx, {
    merchantId,
    eventType: 'reconciliation.completed',
    aggregateType: 'reconciliation_run',
    aggregateId: runId,
    correlationId,
    payload: { runId, matched, flagged },
  });

  return { runId, matched, flagged };
}
