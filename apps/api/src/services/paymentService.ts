import crypto from 'node:crypto';
import {
  canTransitionPayment,
  toMinorBigInt,
  type CurrencyCode,
  type PaymentMethodType,
  type PaymentRecord,
  type PaymentStatus,
  type ProviderCode,
} from '@ledgerpay/shared-types';
import type { DbExecutor } from '../db/client.js';
import { AppError } from '../lib/errors.js';
import { paymentTransitionsTotal } from '../lib/metrics.js';
import { getProviderAdapter } from '../providers/registry.js';
import { ensureMerchantChartOfAccounts, postLedgerTransaction } from './ledgerService.js';
import { recordOutboxEvent } from './outboxService.js';
import { evaluatePaymentRisk } from './riskService.js';

export interface CreatePaymentParams {
  merchantId: string;
  orderId?: string;
  customerId: string;
  paymentLinkId?: string;
  amountMinor: string;
  currency: CurrencyCode;
  paymentMethod: PaymentMethodType;
  provider: ProviderCode;
  captureMode: 'automatic' | 'manual';
  description?: string;
  simulateBehavior?: 'success' | 'failure' | 'timeout' | 'delayed' | 'high_risk';
  metadata?: Record<string, unknown>;
  idempotencyKey?: string;
  correlationId: string;
}

export async function createAndProcessPayment(
  tx: DbExecutor,
  params: CreatePaymentParams
): Promise<PaymentRecord> {
  const amountBig = toMinorBigInt(params.amountMinor);
  if (amountBig <= 0n) {
    throw new AppError(400, 'invalid_request_error', 'invalid_amount', 'Amount must be greater than zero');
  }

  let orderId = params.orderId;
  if (!orderId) {
    const orderRes = await tx.query<{ id: string }>(
      `INSERT INTO orders (merchant_id, customer_id, receipt, amount_minor, currency, status)
       VALUES ($1, $2, $3, $4, $5, 'attempted')
       RETURNING id`,
      [
        params.merchantId,
        params.customerId,
        `ORD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
        amountBig.toString(),
        params.currency,
      ]
    );
    orderId = orderRes.rows[0]!.id;
  } else {
    const orderCheck = await tx.query<{ amount_minor: string; currency: string }>(
      'SELECT amount_minor::text, currency FROM orders WHERE id = $1 AND merchant_id = $2',
      [orderId, params.merchantId]
    );
    const ord = orderCheck.rows[0];
    if (!ord) {
      throw new AppError(404, 'not_found_error', 'order_not_found', 'Referenced order does not exist');
    }
    if (ord.currency !== params.currency) {
      throw new AppError(400, 'invalid_request_error', 'currency_mismatch', 'Payment currency must match order currency');
    }
  }

  const custRes = await tx.query<{ name: string; email: string }>(
    'SELECT name, email FROM customers WHERE id = $1 AND merchant_id = $2',
    [params.customerId, params.merchantId]
  );
  const cust = custRes.rows[0];
  if (!cust) {
    throw new AppError(404, 'not_found_error', 'customer_not_found', 'Customer not found in merchant workspace');
  }

  const paymentId = crypto.randomUUID();
  const adapter = getProviderAdapter(params.provider);
  const feeBps = BigInt(adapter.capabilities.feeBasisPoints);
  const feeMinor = (amountBig * feeBps) / 10000n;
  const netMinor = amountBig - feeMinor;

  await tx.query(
    `INSERT INTO payments (
       id, merchant_id, order_id, customer_id, payment_link_id, amount_minor, captured_minor, refunded_minor,
       fee_minor, net_minor, currency, payment_method, provider, status, capture_mode, description, metadata
     ) VALUES ($1, $2, $3, $4, $5, $6, 0, 0, $7, $8, $9, $10, $11, 'created', $12, $13, $14::jsonb)`,
    [
      paymentId,
      params.merchantId,
      orderId,
      params.customerId,
      params.paymentLinkId ?? null,
      amountBig.toString(),
      feeMinor.toString(),
      netMinor.toString(),
      params.currency,
      params.paymentMethod,
      params.provider,
      params.captureMode,
      params.description ?? null,
      JSON.stringify(params.metadata ?? {}),
    ]
  );

  await tx.query(
    `INSERT INTO payment_status_history (payment_id, from_status, to_status, reason)
     VALUES ($1, NULL, 'created', 'Payment record initialized')`,
    [paymentId]
  );

  await recordOutboxEvent(tx, {
    merchantId: params.merchantId,
    eventType: 'payment.created',
    aggregateType: 'payment',
    aggregateId: paymentId,
    correlationId: params.correlationId,
    payload: { paymentId, amountMinor: amountBig.toString(), currency: params.currency },
  });

  // Evaluate deterministic + ML risk signals
  const risk = await evaluatePaymentRisk(tx, {
    merchantId: params.merchantId,
    paymentId,
    customerId: params.customerId,
    amountMinor: amountBig,
    paymentMethod: params.paymentMethod,
    simulateBehavior: params.simulateBehavior,
    correlationId: params.correlationId,
  });

  if (risk.blockRecommended) {
    await tx.query(
      `UPDATE payments
       SET status = 'failed', risk_score = $2, risk_level = $3, failure_code = 'risk_blocked',
           failure_message = 'Blocked by merchant risk rule cascade', updated_at = NOW()
       WHERE id = $1`,
      [paymentId, risk.score, risk.level]
    );
    await tx.query(
      `INSERT INTO payment_status_history (payment_id, from_status, to_status, reason)
       VALUES ($1, 'created', 'failed', 'Blocked by risk rule engine')`,
      [paymentId]
    );
    await recordOutboxEvent(tx, {
      merchantId: params.merchantId,
      eventType: 'payment.failed',
      aggregateType: 'payment',
      aggregateId: paymentId,
      correlationId: params.correlationId,
      payload: { paymentId, reason: 'risk_blocked' },
    });
    paymentTransitionsTotal.inc({ to_status: 'failed', provider: params.provider });
    return getPaymentById(tx, params.merchantId, paymentId);
  }

  // Call PSP adapter
  const pspRes = await adapter.createPayment({
    paymentId,
    amountMinor: amountBig.toString(),
    currency: params.currency,
    method: params.paymentMethod,
    captureMode: params.captureMode,
    idempotencyKey: params.idempotencyKey ?? paymentId,
    simulateBehavior: params.simulateBehavior,
  });

  await tx.query(
    `INSERT INTO payment_attempts (payment_id, merchant_id, provider, attempt_number, status, provider_ref, latency_ms, response_payload)
     VALUES ($1, $2, $3, 1, $4, $5, $6, $7::jsonb)`,
    [
      paymentId,
      params.merchantId,
      params.provider,
      pspRes.outcome,
      pspRes.providerRef,
      pspRes.latencyMs,
      JSON.stringify(pspRes.rawResponse),
    ]
  );

  let ledgerTxId: string | null = null;
  let capturedMinor = '0';

  if (pspRes.outcome === 'captured') {
    capturedMinor = amountBig.toString();
    const accounts = await ensureMerchantChartOfAccounts(tx, params.merchantId, params.currency);
    ledgerTxId = await postLedgerTransaction(tx, {
      merchantId: params.merchantId,
      postingRef: `payment_capture:${paymentId}`,
      idempotencyKey: params.idempotencyKey ?? null,
      reference: `PAY-${paymentId.slice(0, 8).toUpperCase()}`,
      description: `Captured ${params.paymentMethod.toUpperCase()} payment via ${params.provider}`,
      currency: params.currency,
      entries: [
        { accountId: accounts['psp:clearing']!, direction: 'debit', amountMinor: amountBig.toString() },
        { accountId: accounts['merchant:available']!, direction: 'credit', amountMinor: netMinor.toString() },
        { accountId: accounts['platform:fees:revenue']!, direction: 'credit', amountMinor: feeMinor.toString() },
      ],
    });
    await tx.query(`UPDATE orders SET status = 'paid' WHERE id = $1`, [orderId]);
  }

  await tx.query(
    `UPDATE payments
     SET status = $2, captured_minor = $3, provider_ref = $4, risk_score = $5, risk_level = $6,
         ledger_transaction_id = $7, failure_code = $8, failure_message = $9, updated_at = NOW()
     WHERE id = $1`,
    [
      paymentId,
      pspRes.outcome,
      capturedMinor,
      pspRes.providerRef,
      risk.score,
      risk.level,
      ledgerTxId,
      pspRes.failureCode ?? null,
      pspRes.failureMessage ?? null,
    ]
  );

  await tx.query(
    `INSERT INTO payment_status_history (payment_id, from_status, to_status, reason)
     VALUES ($1, 'created', $2, $3)`,
    [
      paymentId,
      pspRes.outcome,
      pspRes.outcome === 'unknown'
        ? 'Provider timeout — final status pending verification'
        : `Provider ${params.provider} returned ${pspRes.outcome}`,
    ]
  );

  const eventMap: Record<typeof pspRes.outcome, 'payment.captured' | 'payment.authorized' | 'payment.failed' | 'payment.status_unknown'> = {
    captured: 'payment.captured',
    authorized: 'payment.authorized',
    failed: 'payment.failed',
    unknown: 'payment.status_unknown',
  };

  await recordOutboxEvent(tx, {
    merchantId: params.merchantId,
    eventType: eventMap[pspRes.outcome],
    aggregateType: 'payment',
    aggregateId: paymentId,
    correlationId: params.correlationId,
    payload: {
      paymentId,
      providerRef: pspRes.providerRef,
      amountMinor: amountBig.toString(),
      status: pspRes.outcome,
    },
  });

  paymentTransitionsTotal.inc({ to_status: pspRes.outcome, provider: params.provider });
  return getPaymentById(tx, params.merchantId, paymentId);
}

export async function captureAuthorizedPayment(
  tx: DbExecutor,
  merchantId: string,
  paymentId: string,
  correlationId: string
): Promise<PaymentRecord> {
  const res = await tx.query<{
    id: string;
    order_id: string;
    status: PaymentStatus;
    amount_minor: string;
    fee_minor: string;
    net_minor: string;
    currency: CurrencyCode;
    provider: ProviderCode;
    provider_ref: string | null;
  }>(
    `SELECT id, order_id, status, amount_minor::text, fee_minor::text, net_minor::text, currency, provider, provider_ref
     FROM payments WHERE id = $1 AND merchant_id = $2 FOR UPDATE`,
    [paymentId, merchantId]
  );
  const p = res.rows[0];
  if (!p) throw new AppError(404, 'not_found_error', 'payment_not_found', 'Payment not found');
  if (!canTransitionPayment(p.status, 'captured') || p.status !== 'authorized') {
    throw new AppError(
      409,
      'conflict_error',
      'invalid_payment_state',
      `Cannot capture payment in '${p.status}' state`
    );
  }

  const adapter = getProviderAdapter(p.provider);
  await adapter.capturePayment(p.provider_ref ?? p.id, p.amount_minor, p.currency);

  const accounts = await ensureMerchantChartOfAccounts(tx, merchantId, p.currency);
  const ledgerTxId = await postLedgerTransaction(tx, {
    merchantId,
    postingRef: `payment_capture:${p.id}`,
    reference: `CAP-${p.id.slice(0, 8).toUpperCase()}`,
    description: `Manual capture for authorized payment via ${p.provider}`,
    currency: p.currency,
    entries: [
      { accountId: accounts['psp:clearing']!, direction: 'debit', amountMinor: p.amount_minor },
      { accountId: accounts['merchant:available']!, direction: 'credit', amountMinor: p.net_minor },
      { accountId: accounts['platform:fees:revenue']!, direction: 'credit', amountMinor: p.fee_minor },
    ],
  });

  await tx.query(
    `UPDATE payments SET status = 'captured', captured_minor = amount_minor, ledger_transaction_id = $2, updated_at = NOW()
     WHERE id = $1`,
    [p.id, ledgerTxId]
  );
  await tx.query(`UPDATE orders SET status = 'paid' WHERE id = $1`, [p.order_id]);
  await tx.query(
    `INSERT INTO payment_status_history (payment_id, from_status, to_status, reason)
     VALUES ($1, 'authorized', 'captured', 'Manual capture confirmed by operator')`,
    [p.id]
  );
  await recordOutboxEvent(tx, {
    merchantId,
    eventType: 'payment.captured',
    aggregateType: 'payment',
    aggregateId: p.id,
    correlationId,
    payload: { paymentId: p.id, capturedMinor: p.amount_minor },
  });

  paymentTransitionsTotal.inc({ to_status: 'captured', provider: p.provider });
  return getPaymentById(tx, merchantId, p.id);
}

export async function cancelPayment(
  tx: DbExecutor,
  merchantId: string,
  paymentId: string
): Promise<PaymentRecord> {
  const res = await tx.query<{ id: string; status: PaymentStatus }>(
    'SELECT id, status FROM payments WHERE id = $1 AND merchant_id = $2 FOR UPDATE',
    [paymentId, merchantId]
  );
  const p = res.rows[0];
  if (!p) throw new AppError(404, 'not_found_error', 'payment_not_found', 'Payment not found');
  if (!canTransitionPayment(p.status, 'cancelled')) {
    throw new AppError(409, 'conflict_error', 'invalid_payment_state', `Cannot void/cancel payment in '${p.status}' state`);
  }
  await tx.query(`UPDATE payments SET status = 'cancelled', updated_at = NOW() WHERE id = $1`, [p.id]);
  await tx.query(
    `INSERT INTO payment_status_history (payment_id, from_status, to_status, reason)
     VALUES ($1, $2, 'cancelled', 'Authorization voided prior to capture')`,
    [p.id, p.status]
  );
  return getPaymentById(tx, merchantId, p.id);
}

export async function resolveUnknownPayment(
  tx: DbExecutor,
  merchantId: string,
  paymentId: string,
  correlationId: string
): Promise<PaymentRecord> {
  const res = await tx.query<{
    id: string;
    order_id: string;
    status: PaymentStatus;
    amount_minor: string;
    fee_minor: string;
    net_minor: string;
    currency: CurrencyCode;
    provider: ProviderCode;
    provider_ref: string | null;
  }>(
    `SELECT id, order_id, status, amount_minor::text, fee_minor::text, net_minor::text, currency, provider, provider_ref
     FROM payments WHERE id = $1 AND merchant_id = $2 FOR UPDATE`,
    [paymentId, merchantId]
  );
  const p = res.rows[0];
  if (!p) throw new AppError(404, 'not_found_error', 'payment_not_found', 'Payment not found');
  if (p.status !== 'unknown') {
    throw new AppError(409, 'conflict_error', 'not_unknown', 'Payment status is already finalized');
  }

  const adapter = getProviderAdapter(p.provider);
  const statusCheck = await adapter.queryPaymentStatus(p.provider_ref ?? p.id);
  const accounts = await ensureMerchantChartOfAccounts(tx, merchantId, p.currency);
  const ledgerTxId = await postLedgerTransaction(tx, {
    merchantId,
    postingRef: `payment_capture:${p.id}`,
    reference: `RES-${p.id.slice(0, 8).toUpperCase()}`,
    description: `Resolved unknown payment status via ${p.provider} query`,
    currency: p.currency,
    entries: [
      { accountId: accounts['psp:clearing']!, direction: 'debit', amountMinor: p.amount_minor },
      { accountId: accounts['merchant:available']!, direction: 'credit', amountMinor: p.net_minor },
      { accountId: accounts['platform:fees:revenue']!, direction: 'credit', amountMinor: p.fee_minor },
    ],
  });

  await tx.query(
    `UPDATE payments SET status = $2, captured_minor = amount_minor, ledger_transaction_id = $3,
     failure_code = NULL, failure_message = NULL, updated_at = NOW() WHERE id = $1`,
    [p.id, statusCheck.outcome, ledgerTxId]
  );
  await tx.query(`UPDATE orders SET status = 'paid' WHERE id = $1`, [p.order_id]);
  await tx.query(
    `INSERT INTO payment_status_history (payment_id, from_status, to_status, reason)
     VALUES ($1, 'unknown', $2, 'Resolved via upstream provider status query')`,
    [p.id, statusCheck.outcome]
  );
  await recordOutboxEvent(tx, {
    merchantId,
    eventType: 'payment.captured',
    aggregateType: 'payment',
    aggregateId: p.id,
    correlationId,
    payload: { paymentId: p.id, resolvedFrom: 'unknown' },
  });

  return getPaymentById(tx, merchantId, p.id);
}

export async function getPaymentById(tx: DbExecutor, merchantId: string, paymentId: string): Promise<PaymentRecord> {
  const res = await tx.query<{
    id: string;
    merchant_id: string;
    order_id: string;
    customer_id: string;
    customer_name: string;
    customer_email: string;
    amount_minor: string;
    captured_minor: string;
    refunded_minor: string;
    fee_minor: string;
    net_minor: string;
    currency: CurrencyCode;
    payment_method: PaymentMethodType;
    provider: ProviderCode;
    provider_ref: string | null;
    status: PaymentStatus;
    capture_mode: 'automatic' | 'manual';
    risk_score: number;
    risk_level: 'normal' | 'elevated' | 'highest';
    ledger_transaction_id: string | null;
    description: string | null;
    failure_code: string | null;
    failure_message: string | null;
    metadata: Record<string, unknown>;
    created_at: string;
    updated_at: string;
  }>(
    `SELECT p.*, c.name AS customer_name, c.email AS customer_email,
            p.amount_minor::text, p.captured_minor::text, p.refunded_minor::text, p.fee_minor::text, p.net_minor::text
     FROM payments p
     JOIN customers c ON c.id = p.customer_id
     WHERE p.id = $1 AND p.merchant_id = $2`,
    [paymentId, merchantId]
  );
  const row = res.rows[0];
  if (!row) throw new AppError(404, 'not_found_error', 'payment_not_found', 'Payment not found');
  return {
    id: row.id,
    merchantId: row.merchant_id,
    orderId: row.order_id,
    customerId: row.customer_id,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    amountMinor: row.amount_minor,
    capturedMinor: row.captured_minor,
    refundedMinor: row.refunded_minor,
    feeMinor: row.fee_minor,
    netMinor: row.net_minor,
    currency: row.currency,
    paymentMethod: row.payment_method,
    provider: row.provider,
    providerRef: row.provider_ref,
    status: row.status,
    captureMode: row.capture_mode,
    riskScore: row.risk_score,
    riskLevel: row.risk_level,
    ledgerTransactionId: row.ledger_transaction_id,
    description: row.description,
    failureCode: row.failure_code,
    failureMessage: row.failure_message,
    metadata: row.metadata ?? {},
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}
