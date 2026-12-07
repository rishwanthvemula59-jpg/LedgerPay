import crypto from 'node:crypto';
import { toMinorBigInt, type CurrencyCode, type ProviderCode, type RefundRecord } from '@ledgerpay/shared-types';
import type { DbExecutor } from '../db/client.js';
import { AppError } from '../lib/errors.js';
import { getProviderAdapter } from '../providers/registry.js';
import { ensureMerchantChartOfAccounts, postLedgerTransaction } from './ledgerService.js';
import { recordOutboxEvent } from './outboxService.js';

export async function createRefund(
  tx: DbExecutor,
  params: {
    merchantId: string;
    paymentId: string;
    amountMinor: string;
    reason: string;
    simulateOutcome?: 'completed' | 'pending_provider' | 'failed';
    correlationId: string;
  }
): Promise<RefundRecord> {
  const reqAmount = toMinorBigInt(params.amountMinor);
  if (reqAmount <= 0n) {
    throw new AppError(400, 'invalid_request_error', 'invalid_amount', 'Refund amount must be positive');
  }

  const pRes = await tx.query<{
    id: string;
    status: string;
    captured_minor: string;
    refunded_minor: string;
    currency: CurrencyCode;
    provider: ProviderCode;
    provider_ref: string | null;
  }>(
    `SELECT id, status, captured_minor::text, refunded_minor::text, currency, provider, provider_ref
     FROM payments WHERE id = $1 AND merchant_id = $2 FOR UPDATE`,
    [params.paymentId, params.merchantId]
  );

  const payment = pRes.rows[0];
  if (!payment) throw new AppError(404, 'not_found_error', 'payment_not_found', 'Payment not found');

  if (payment.status !== 'captured' && payment.status !== 'partially_refunded') {
    throw new AppError(
      409,
      'conflict_error',
      'payment_not_refundable',
      `Cannot refund payment in '${payment.status}' state`
    );
  }

  const captured = toMinorBigInt(payment.captured_minor);
  const alreadyRefunded = toMinorBigInt(payment.refunded_minor);
  const remaining = captured - alreadyRefunded;

  if (reqAmount > remaining) {
    throw new AppError(
      400,
      'invalid_request_error',
      'refund_exceeds_captured',
      `Requested refund (${reqAmount}) exceeds remaining refundable amount (${remaining})`
    );
  }

  const refundId = crypto.randomUUID();
  const adapter = getProviderAdapter(payment.provider);
  const pspRes = await adapter.refundPayment(
    payment.provider_ref ?? payment.id,
    reqAmount.toString(),
    payment.currency,
    params.simulateOutcome ?? 'completed'
  );

  let ledgerTxId: string | null = null;
  if (pspRes.outcome === 'completed') {
    const accounts = await ensureMerchantChartOfAccounts(tx, params.merchantId, payment.currency);
    ledgerTxId = await postLedgerTransaction(tx, {
      merchantId: params.merchantId,
      postingRef: `refund_complete:${refundId}`,
      reference: `REF-${refundId.slice(0, 8).toUpperCase()}`,
      description: `Refund for payment ${payment.id.slice(0, 8)} (${params.reason})`,
      currency: payment.currency,
      entries: [
        { accountId: accounts['merchant:available']!, direction: 'debit', amountMinor: reqAmount.toString() },
        { accountId: accounts['psp:clearing']!, direction: 'credit', amountMinor: reqAmount.toString() },
      ],
    });

    const newRefunded = alreadyRefunded + reqAmount;
    const nextPaymentStatus = newRefunded >= captured ? 'refunded' : 'partially_refunded';
    await tx.query(
      `UPDATE payments SET refunded_minor = $2, status = $3, updated_at = NOW() WHERE id = $1`,
      [payment.id, newRefunded.toString(), nextPaymentStatus]
    );
    await tx.query(
      `INSERT INTO payment_status_history (payment_id, from_status, to_status, reason)
       VALUES ($1, $2, $3, $4)`,
      [payment.id, payment.status, nextPaymentStatus, `Refund ${refundId.slice(0, 8)} completed`]
    );
    await recordOutboxEvent(tx, {
      merchantId: params.merchantId,
      eventType: 'refund.completed',
      aggregateType: 'refund',
      aggregateId: refundId,
      correlationId: params.correlationId,
      payload: { refundId, paymentId: payment.id, amountMinor: reqAmount.toString() },
    });
  }

  await tx.query(
    `INSERT INTO refunds (id, merchant_id, payment_id, amount_minor, currency, reason, provider, provider_ref, status, ledger_transaction_id, completed_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      refundId,
      params.merchantId,
      payment.id,
      reqAmount.toString(),
      payment.currency,
      params.reason,
      payment.provider,
      pspRes.providerRef,
      pspRes.outcome,
      ledgerTxId,
      pspRes.outcome === 'completed' ? new Date().toISOString() : null,
    ]
  );

  return {
    id: refundId,
    merchantId: params.merchantId,
    paymentId: payment.id,
    amountMinor: reqAmount.toString(),
    currency: payment.currency,
    reason: params.reason,
    provider: payment.provider,
    providerRef: pspRes.providerRef,
    status: pspRes.outcome,
    requestedAt: new Date().toISOString(),
    completedAt: pspRes.outcome === 'completed' ? new Date().toISOString() : null,
  };
}
