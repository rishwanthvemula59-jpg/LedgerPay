import crypto from 'node:crypto';
import { toMinorBigInt, type CurrencyCode } from '@ledgerpay/shared-types';
import type { DbExecutor } from '../db/client.js';
import { AppError } from '../lib/errors.js';
import { ensureMerchantChartOfAccounts, postLedgerTransaction } from './ledgerService.js';
import { recordOutboxEvent } from './outboxService.js';

export async function createPayout(
  tx: DbExecutor,
  params: {
    merchantId: string;
    beneficiaryId: string;
    amountMinor: string;
    currency: CurrencyCode;
    purpose: string;
    makerUserId: string;
  }
) {
  const amountBig = toMinorBigInt(params.amountMinor);
  if (amountBig <= 0n) {
    throw new AppError(400, 'invalid_request_error', 'invalid_amount', 'Payout amount must be positive');
  }

  const benRes = await tx.query<{ id: string }>(
    'SELECT id FROM beneficiaries WHERE id = $1 AND merchant_id = $2',
    [params.beneficiaryId, params.merchantId]
  );
  if (!benRes.rows[0]) {
    throw new AppError(404, 'not_found_error', 'beneficiary_not_found', 'Beneficiary not found');
  }

  const accounts = await ensureMerchantChartOfAccounts(tx, params.merchantId, params.currency);
  const payoutId = crypto.randomUUID();

  // Maker step reserves funds from merchant:available to merchant:reserved atomically
  const ledgerTxId = await postLedgerTransaction(tx, {
    merchantId: params.merchantId,
    postingRef: `payout_reserve:${payoutId}`,
    reference: `POUT-RES-${payoutId.slice(0, 6).toUpperCase()}`,
    description: `Reserve payout funds: ${params.purpose}`,
    currency: params.currency,
    entries: [
      { accountId: accounts['merchant:available']!, direction: 'debit', amountMinor: amountBig.toString() },
      { accountId: accounts['merchant:reserved']!, direction: 'credit', amountMinor: amountBig.toString() },
    ],
  });

  await tx.query(
    `INSERT INTO payouts (id, merchant_id, beneficiary_id, amount_minor, currency, purpose, status, maker_user_id, ledger_transaction_id)
     VALUES ($1, $2, $3, $4, $5, $6, 'pending_approval', $7, $8)`,
    [
      payoutId,
      params.merchantId,
      params.beneficiaryId,
      amountBig.toString(),
      params.currency,
      params.purpose,
      params.makerUserId,
      ledgerTxId,
    ]
  );

  return { id: payoutId, status: 'pending_approval', ledgerTransactionId: ledgerTxId };
}

export async function decidePayout(
  tx: DbExecutor,
  params: {
    merchantId: string;
    payoutId: string;
    checkerUserId: string;
    action: 'approve' | 'reject';
    correlationId: string;
  }
) {
  const res = await tx.query<{
    id: string;
    amount_minor: string;
    currency: CurrencyCode;
    status: string;
    maker_user_id: string;
  }>(
    `SELECT id, amount_minor::text, currency, status, maker_user_id
     FROM payouts WHERE id = $1 AND merchant_id = $2 FOR UPDATE`,
    [params.payoutId, params.merchantId]
  );
  const po = res.rows[0];
  if (!po) throw new AppError(404, 'not_found_error', 'payout_not_found', 'Payout not found');
  if (po.status !== 'pending_approval') {
    throw new AppError(409, 'conflict_error', 'invalid_payout_state', `Payout is already '${po.status}'`);
  }

  const accounts = await ensureMerchantChartOfAccounts(tx, params.merchantId, po.currency);

  if (params.action === 'reject') {
    // Release reserved funds back to merchant:available
    await postLedgerTransaction(tx, {
      merchantId: params.merchantId,
      postingRef: `payout_release:${po.id}`,
      reference: `POUT-REL-${po.id.slice(0, 6).toUpperCase()}`,
      description: 'Release reserved funds for rejected payout',
      currency: po.currency,
      entries: [
        { accountId: accounts['merchant:reserved']!, direction: 'debit', amountMinor: po.amount_minor },
        { accountId: accounts['merchant:available']!, direction: 'credit', amountMinor: po.amount_minor },
      ],
    });
    await tx.query(
      `UPDATE payouts SET status = 'rejected', checker_user_id = $2 WHERE id = $1`,
      [po.id, params.checkerUserId]
    );
    return { id: po.id, status: 'rejected' };
  }

  // Approve & complete sandbox settlement against clearing
  const utr = `UTR${Date.now().toString().slice(-10)}`;
  await postLedgerTransaction(tx, {
    merchantId: params.merchantId,
    postingRef: `payout_settle:${po.id}`,
    reference: utr,
    description: `Sandbox payout settled (${utr})`,
    currency: po.currency,
    entries: [
      { accountId: accounts['merchant:reserved']!, direction: 'debit', amountMinor: po.amount_minor },
      { accountId: accounts['psp:clearing']!, direction: 'credit', amountMinor: po.amount_minor },
    ],
  });

  await tx.query(
    `UPDATE payouts SET status = 'completed', checker_user_id = $2, utr_reference = $3, completed_at = NOW() WHERE id = $1`,
    [po.id, params.checkerUserId, utr]
  );

  await recordOutboxEvent(tx, {
    merchantId: params.merchantId,
    eventType: 'payout.completed',
    aggregateType: 'payout',
    aggregateId: po.id,
    correlationId: params.correlationId,
    payload: { payoutId: po.id, utrReference: utr, amountMinor: po.amount_minor },
  });

  return { id: po.id, status: 'completed', utrReference: utr };
}
