import { Router } from 'express';
import { createPaymentSchema } from '@ledgerpay/validation';
import { dbQuery, withTransaction } from '../db/client.js';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { withIdempotency } from '../services/idempotencyService.js';
import {
  cancelPayment,
  captureAuthorizedPayment,
  createAndProcessPayment,
  resolveUnknownPayment,
} from '../services/paymentService.js';
import { writeAuditLog } from '../services/auditService.js';
import { AppError } from '../lib/errors.js';

export const paymentsRouter = Router();
paymentsRouter.use(authenticate);

paymentsRouter.get('/', requirePermission('payments:read'), async (req, res, next) => {
  try {
    const merchantId = req.auth!.merchantId;
    const page = Math.max(1, Number(req.query.page ?? 1));
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize ?? req.query.limit ?? 20)));
    const status = String(req.query.status ?? 'all');
    const method = String(req.query.method ?? 'all');
    const provider = String(req.query.provider ?? 'all');
    const search = String(req.query.search ?? '').trim();
    const dateRange = String(req.query.dateRange ?? '90d');

    const conditions: string[] = ['p.merchant_id = $1'];
    const params: unknown[] = [merchantId];

    if (status !== 'all') {
      if (status === 'pending') {
        conditions.push(`p.status IN ('created', 'processing', 'unknown')`);
      } else if (status === 'refunded') {
        conditions.push(`p.status IN ('refunded', 'partially_refunded')`);
      } else {
        params.push(status);
        conditions.push(`p.status = $${params.length}`);
      }
    }
    if (method !== 'all') {
      params.push(method);
      conditions.push(`p.payment_method = $${params.length}`);
    }
    if (provider !== 'all') {
      params.push(provider);
      conditions.push(`p.provider = $${params.length}`);
    }
    if (dateRange === '7d' || dateRange === '30d' || dateRange === '90d') {
      const days = dateRange === '7d' ? 7 : dateRange === '30d' ? 30 : 90;
      conditions.push(`p.created_at >= NOW() - INTERVAL '${days} days'`);
    }
    if (search) {
      params.push(`%${search}%`);
      conditions.push(
        `(p.id::text ILIKE $${params.length} OR p.order_id::text ILIKE $${params.length} OR COALESCE(p.provider_ref, '') ILIKE $${params.length} OR c.name ILIKE $${params.length} OR c.email ILIKE $${params.length})`
      );
    }

    const where = conditions.join(' AND ');
    const countRes = await dbQuery<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM payments p JOIN customers c ON c.id = p.customer_id WHERE ${where}`,
      params
    );
    const total = Number(countRes.rows[0]?.cnt ?? 0);

    const offset = (page - 1) * pageSize;
    const listRes = await dbQuery(
      `SELECT p.id, p.merchant_id AS "merchantId", p.order_id AS "orderId", p.customer_id AS "customerId",
              c.name AS "customerName", c.email AS "customerEmail",
              p.amount_minor::text AS "amountMinor", p.captured_minor::text AS "capturedMinor",
              p.refunded_minor::text AS "refundedMinor", p.fee_minor::text AS "feeMinor", p.net_minor::text AS "netMinor",
              p.currency, p.payment_method AS "paymentMethod", p.provider, p.provider_ref AS "providerRef",
              p.status, p.capture_mode AS "captureMode", p.risk_score AS "riskScore", p.risk_level AS "riskLevel",
              p.ledger_transaction_id AS "ledgerTransactionId", p.description, p.failure_code AS "failureCode",
              p.failure_message AS "failureMessage", p.metadata, p.created_at AS "createdAt", p.updated_at AS "updatedAt"
       FROM payments p
       JOIN customers c ON c.id = p.customer_id
       WHERE ${where}
       ORDER BY p.created_at DESC
       LIMIT ${pageSize} OFFSET ${offset}`,
      params
    );

    res.json({ data: listRes.rows, total, page, pageSize, hasMore: offset + listRes.rows.length < total });
  } catch (err) {
    next(err);
  }
});

paymentsRouter.post('/', requirePermission('payments:write'), async (req, res, next) => {
  try {
    const body = createPaymentSchema.parse(req.body);
    const idempotencyKey = req.headers['idempotency-key'] as string | undefined;
    const merchantId = req.auth!.merchantId;

    const result = await withTransaction((tx) =>
      withIdempotency(
        tx,
        { merchantId, operation: 'create_payment', idempotencyKey, payload: body },
        async () => {
          const payment = await createAndProcessPayment(tx, {
            merchantId,
            orderId: body.orderId,
            customerId: body.customerId,
            amountMinor: String(body.amountMinor),
            currency: body.currency,
            paymentMethod: body.paymentMethod,
            provider: body.provider,
            captureMode: body.captureMode,
            description: body.description,
            simulateBehavior: body.simulateBehavior,
            metadata: body.metadata,
            idempotencyKey,
            correlationId: req.correlationId ?? 'req_pay',
          });
          await writeAuditLog(tx, {
            merchantId,
            actorUserId: req.auth!.authType === 'jwt' ? req.auth!.userId : null,
            actorEmail: req.auth!.email,
            actorRole: req.auth!.role,
            action: 'payment.created',
            resourceType: 'payment',
            resourceId: payment.id,
            correlationId: req.correlationId ?? 'req_pay',
            details: { amountMinor: payment.amountMinor, status: payment.status },
          });
          return { status: 201, body: { data: payment } };
        }
      )
    );

    res.status(result.status).json(result.body);
  } catch (err) {
    next(err);
  }
});

paymentsRouter.get('/:id', requirePermission('payments:read'), async (req, res, next) => {
  try {
    const merchantId = req.auth!.merchantId;
    const id = req.params.id!;

    const pRes = await dbQuery(
      `SELECT p.id, p.merchant_id AS "merchantId", p.order_id AS "orderId", p.customer_id AS "customerId",
              c.name AS "customerName", c.email AS "customerEmail",
              p.amount_minor::text AS "amountMinor", p.captured_minor::text AS "capturedMinor",
              p.refunded_minor::text AS "refundedMinor", p.fee_minor::text AS "feeMinor", p.net_minor::text AS "netMinor",
              p.currency, p.payment_method AS "paymentMethod", p.provider, p.provider_ref AS "providerRef",
              p.status, p.capture_mode AS "captureMode", p.risk_score AS "riskScore", p.risk_level AS "riskLevel",
              p.ledger_transaction_id AS "ledgerTransactionId", p.description, p.failure_code AS "failureCode",
              p.failure_message AS "failureMessage", p.metadata, p.created_at AS "createdAt", p.updated_at AS "updatedAt"
       FROM payments p
       JOIN customers c ON c.id = p.customer_id
       WHERE p.id = $1 AND p.merchant_id = $2`,
      [id, merchantId]
    );
    const payment = pRes.rows[0] as { ledgerTransactionId?: string | null } | undefined;
    if (!payment) {
      throw new AppError(404, 'not_found_error', 'payment_not_found', 'Payment not found');
    }

    const [timeline, refunds, attempts, events, webhooks, ledgerEntries] = await Promise.all([
      dbQuery(
        `SELECT id, from_status AS "fromStatus", to_status AS "toStatus", reason, created_at AS "createdAt"
         FROM payment_status_history WHERE payment_id = $1 ORDER BY created_at ASC`,
        [id]
      ),
      dbQuery(
        `SELECT id, merchant_id AS "merchantId", payment_id AS "paymentId", amount_minor::text AS "amountMinor",
                currency, reason, provider, provider_ref AS "providerRef", status,
                requested_at AS "requestedAt", completed_at AS "completedAt"
         FROM refunds WHERE payment_id = $1 AND merchant_id = $2 ORDER BY requested_at DESC`,
        [id, merchantId]
      ),
      dbQuery(
        `SELECT id, provider, attempt_number AS "attemptNumber", status, provider_ref AS "providerRef",
                latency_ms AS "latencyMs", response_payload AS "responsePayload", created_at AS "createdAt"
         FROM payment_attempts WHERE payment_id = $1 ORDER BY attempt_number ASC`,
        [id]
      ),
      dbQuery(
        `SELECT id, event_type AS "eventType", sequence_number AS "sequenceNumber", status, created_at AS "createdAt"
         FROM outbox_events WHERE aggregate_id = $1 AND merchant_id = $2 ORDER BY sequence_number ASC`,
        [id, merchantId]
      ),
      dbQuery(
        `SELECT wd.id, we.url, wd.event_type AS "eventType", wd.response_status AS "responseStatus",
                wd.status, wd.created_at AS "createdAt"
         FROM webhook_deliveries wd
         JOIN webhook_endpoints we ON we.id = wd.endpoint_id
         JOIN outbox_events oe ON oe.id = wd.event_id
         WHERE oe.aggregate_id = $1 AND wd.merchant_id = $2`,
        [id, merchantId]
      ),
      payment.ledgerTransactionId
        ? dbQuery(
            `SELECT je.id, je.transaction_id AS "transactionId", je.account_id AS "accountId",
                    a.code AS "accountCode", a.name AS "accountName", a.category AS "accountCategory",
                    je.direction, je.amount_minor::text AS "amountMinor", je.currency, je.reference,
                    je.created_at AS "createdAt"
             FROM journal_entries je
             JOIN accounts a ON a.id = je.account_id
             WHERE je.transaction_id = $1 AND je.merchant_id = $2
             ORDER BY je.direction DESC`,
            [payment.ledgerTransactionId, merchantId]
          )
        : Promise.resolve({ rows: [] }),
    ]);

    res.json({
      data: {
        payment,
        timeline: timeline.rows,
        refunds: refunds.rows,
        attempts: attempts.rows,
        events: events.rows,
        webhooks: webhooks.rows,
        ledgerEntries: ledgerEntries.rows,
      },
    });
  } catch (err) {
    next(err);
  }
});

paymentsRouter.post('/:id/capture', requirePermission('payments:capture'), async (req, res, next) => {
  try {
    const merchantId = req.auth!.merchantId;
    const idempotencyKey = req.headers['idempotency-key'] as string | undefined;

    const result = await withTransaction((tx) =>
      withIdempotency(
        tx,
        { merchantId, operation: `capture_${req.params.id}`, idempotencyKey, payload: req.params.id },
        async () => {
          const payment = await captureAuthorizedPayment(tx, merchantId, String(req.params.id), req.correlationId ?? 'req_cap');
          await writeAuditLog(tx, {
            merchantId,
            actorUserId: req.auth!.authType === 'jwt' ? req.auth!.userId : null,
            actorEmail: req.auth!.email,
            actorRole: req.auth!.role,
            action: 'payment.captured',
            resourceType: 'payment',
            resourceId: payment.id,
            correlationId: req.correlationId ?? 'req_cap',
          });
          return { status: 200, body: { data: payment } };
        }
      )
    );
    res.status(result.status).json(result.body);
  } catch (err) {
    next(err);
  }
});

paymentsRouter.post('/:id/cancel', requirePermission('payments:capture'), async (req, res, next) => {
  try {
    const merchantId = req.auth!.merchantId;
    const payment = await withTransaction(async (tx) => {
      const p = await cancelPayment(tx, merchantId, String(req.params.id));
      await writeAuditLog(tx, {
        merchantId,
        actorUserId: req.auth!.authType === 'jwt' ? req.auth!.userId : null,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: 'payment.cancelled',
        resourceType: 'payment',
        resourceId: p.id,
        correlationId: req.correlationId ?? 'req_can',
      });
      return p;
    });
    res.json({ data: payment });
  } catch (err) {
    next(err);
  }
});

paymentsRouter.post('/:id/resolve-status', requirePermission('payments:capture'), async (req, res, next) => {
  try {
    const merchantId = req.auth!.merchantId;
    const payment = await withTransaction((tx) =>
      resolveUnknownPayment(tx, merchantId, String(req.params.id), req.correlationId ?? 'req_res')
    );
    res.json({ data: payment });
  } catch (err) {
    next(err);
  }
});
