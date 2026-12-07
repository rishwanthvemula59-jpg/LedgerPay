import crypto from 'node:crypto';
import { Router } from 'express';
import {
  createOrderSchema,
  createPaymentLinkSchema,
  createRefundSchema,
} from '@ledgerpay/validation';
import { dbQuery, withTransaction } from '../db/client.js';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { withIdempotency } from '../services/idempotencyService.js';
import { createRefund } from '../services/refundService.js';
import { createAndProcessPayment } from '../services/paymentService.js';
import { writeAuditLog } from '../services/auditService.js';
import { AppError } from '../lib/errors.js';

export const publicRouter = Router();

publicRouter.get('/payment-links/:slug', async (req, res, next) => {
  try {
    const r = await dbQuery<{
      id: string;
      slug: string;
      merchant_name: string;
      description: string;
      amount_minor: string;
      currency: string;
      allow_partial: boolean;
      status: string;
    }>(
      `SELECT pl.id, pl.slug, m.name AS merchant_name, pl.description, pl.amount_minor::text,
              pl.currency, pl.allow_partial, pl.status
       FROM payment_links pl
       JOIN merchants m ON m.id = pl.merchant_id
       WHERE pl.slug = $1`,
      [req.params.slug]
    );
    const link = r.rows[0];
    if (!link || link.status === 'disabled' || link.status === 'expired') {
      throw new AppError(404, 'not_found_error', 'payment_link_unavailable', 'Payment link is unavailable or disabled');
    }
    res.json({
      data: {
        id: link.id,
        slug: link.slug,
        merchantName: link.merchant_name,
        description: link.description,
        amountMinor: link.amount_minor,
        currency: link.currency,
        allowPartial: link.allow_partial,
        status: link.status,
      },
    });
  } catch (err) {
    next(err);
  }
});

publicRouter.post('/payment-links/:slug/pay', async (req, res, next) => {
  try {
    const linkRes = await dbQuery<{
      id: string;
      merchant_id: string;
      amount_minor: string;
      currency: 'INR' | 'USD';
      allow_partial: boolean;
      status: string;
    }>(
      'SELECT id, merchant_id, amount_minor::text, currency, allow_partial, status FROM payment_links WHERE slug = $1',
      [req.params.slug]
    );
    const link = linkRes.rows[0];
    if (!link || link.status !== 'active') {
      throw new AppError(404, 'not_found_error', 'payment_link_unavailable', 'Payment link is inactive');
    }

    const customerName = String(req.body?.customerName ?? 'Sandbox Guest');
    const customerEmail = String(req.body?.customerEmail ?? 'guest@example.in');
    const amountMinor = link.allow_partial && req.body?.amountMinor ? String(req.body.amountMinor) : link.amount_minor;
    const paymentMethod = (req.body?.paymentMethod ?? 'upi') as 'upi' | 'card_credit' | 'netbanking' | 'wallet';
    const simulateBehavior = (req.body?.simulateBehavior ?? 'success') as 'success' | 'failure' | 'timeout';

    const payment = await withTransaction(async (tx) => {
      const custIns = await tx.query<{ id: string }>(
        `INSERT INTO customers (merchant_id, name, email, phone)
         VALUES ($1, $2, $3, '+91-90000-00000') RETURNING id`,
        [link.merchant_id, customerName, customerEmail]
      );
      const p = await createAndProcessPayment(tx, {
        merchantId: link.merchant_id,
        customerId: custIns.rows[0]!.id,
        paymentLinkId: link.id,
        amountMinor,
        currency: link.currency,
        paymentMethod,
        provider: 'mock_psp',
        captureMode: 'automatic',
        simulateBehavior,
        description: `Hosted checkout /pay/${req.params.slug}`,
        correlationId: req.correlationId ?? 'hosted_pay',
      });
      if (p.status === 'captured') {
        await tx.query(
          `UPDATE payment_links SET status = $2 WHERE id = $1`,
          [link.id, BigInt(amountMinor) < BigInt(link.amount_minor) ? 'partially_paid' : 'paid']
        );
      }
      return p;
    });

    res.status(201).json({ data: { id: payment.id, status: payment.status, amountMinor: payment.amountMinor } });
  } catch (err) {
    next(err);
  }
});

export const ordersRouter = Router();
ordersRouter.use(authenticate);

ordersRouter.get('/', requirePermission('orders:read'), async (req, res, next) => {
  try {
    const search = String(req.query.search ?? '').trim();
    const rows = await dbQuery(
      `SELECT o.id, o.receipt, o.amount_minor::text AS "amountMinor", o.currency, o.status,
              c.name AS "customerName", o.expires_at AS "expiresAt", o.created_at AS "createdAt"
       FROM orders o
       LEFT JOIN customers c ON c.id = o.customer_id
       WHERE o.merchant_id = $1 AND ($2 = '' OR o.receipt ILIKE $3 OR o.id::text ILIKE $3)
       ORDER BY o.created_at DESC LIMIT 100`,
      [req.auth!.merchantId, search, `%${search}%`]
    );
    res.json({ data: rows.rows });
  } catch (err) {
    next(err);
  }
});

ordersRouter.post('/', requirePermission('orders:write'), async (req, res, next) => {
  try {
    const body = createOrderSchema.parse(req.body);
    const ins = await dbQuery(
      `INSERT INTO orders (merchant_id, customer_id, receipt, amount_minor, currency, status, notes)
       VALUES ($1, $2, $3, $4, $5, 'created', $6::jsonb)
       RETURNING id, receipt, amount_minor::text AS "amountMinor", currency, status, expires_at AS "expiresAt", created_at AS "createdAt"`,
      [
        req.auth!.merchantId,
        body.customerId ?? null,
        body.receipt,
        String(body.amountMinor),
        body.currency,
        JSON.stringify(body.notes ?? {}),
      ]
    );
    res.status(201).json({ data: ins.rows[0] });
  } catch (err) {
    next(err);
  }
});

export const paymentLinksRouter = Router();
paymentLinksRouter.use(authenticate);

paymentLinksRouter.get('/', requirePermission('payment_links:read'), async (req, res, next) => {
  try {
    const search = String(req.query.search ?? '').trim();
    const rows = await dbQuery(
      `SELECT pl.id, pl.slug, pl.description, pl.amount_minor::text AS "amountMinor", pl.currency,
              pl.allow_partial AS "allowPartial", pl.status, pl.expires_at AS "expiresAt", pl.created_at AS "createdAt"
       FROM payment_links pl
       WHERE pl.merchant_id = $1 AND ($2 = '' OR pl.slug ILIKE $3 OR pl.description ILIKE $3)
       ORDER BY pl.created_at DESC LIMIT 100`,
      [req.auth!.merchantId, search, `%${search}%`]
    );
    res.json({ data: rows.rows });
  } catch (err) {
    next(err);
  }
});

paymentLinksRouter.post('/', requirePermission('payment_links:write'), async (req, res, next) => {
  try {
    const body = createPaymentLinkSchema.parse(req.body);
    const slug = `lp_${crypto.randomBytes(4).toString('hex')}`;
    const ins = await dbQuery(
      `INSERT INTO payment_links (merchant_id, customer_id, slug, description, amount_minor, currency, allow_partial)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, slug, description, amount_minor::text AS "amountMinor", currency, allow_partial AS "allowPartial", status, expires_at AS "expiresAt", created_at AS "createdAt"`,
      [
        req.auth!.merchantId,
        body.customerId ?? null,
        slug,
        body.description,
        String(body.amountMinor),
        body.currency,
        body.allowPartial,
      ]
    );
    res.status(201).json({ data: ins.rows[0] });
  } catch (err) {
    next(err);
  }
});

paymentLinksRouter.post('/:id/disable', requirePermission('payment_links:write'), async (req, res, next) => {
  try {
    await dbQuery(`UPDATE payment_links SET status = 'disabled' WHERE id = $1 AND merchant_id = $2`, [
      req.params.id,
      req.auth!.merchantId,
    ]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export const customersRouter = Router();
customersRouter.use(authenticate);

customersRouter.get('/', requirePermission('customers:read'), async (req, res, next) => {
  try {
    const search = String(req.query.search ?? '').trim();
    const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 50)));
    const rows = await dbQuery(
      `SELECT c.id, c.name, c.email, c.phone,
              COALESCE(SUM(p.captured_minor), 0)::text AS "totalVolumeMinor",
              COALESCE(SUM(p.refunded_minor), 0)::text AS "totalRefundedMinor",
              COUNT(p.id)::int AS "paymentCount",
              m.default_currency AS currency,
              c.created_at AS "createdAt"
       FROM customers c
       JOIN merchants m ON m.id = c.merchant_id
       LEFT JOIN payments p ON p.customer_id = c.id
       WHERE c.merchant_id = $1 AND ($2 = '' OR c.name ILIKE $3 OR c.email ILIKE $3)
       GROUP BY c.id, m.default_currency
       ORDER BY c.created_at DESC
       LIMIT ${limit}`,
      [req.auth!.merchantId, search, `%${search}%`]
    );
    res.json({ data: rows.rows });
  } catch (err) {
    next(err);
  }
});

customersRouter.get('/:id', requirePermission('customers:read'), async (req, res, next) => {
  try {
    const cRes = await dbQuery(
      `SELECT c.id, c.name, c.email, c.phone, m.default_currency AS currency, c.created_at AS "createdAt",
              COALESCE(SUM(p.captured_minor), 0)::text AS "totalVolumeMinor",
              COALESCE(SUM(p.refunded_minor), 0)::text AS "totalRefundedMinor",
              COUNT(p.id)::int AS "paymentCount"
       FROM customers c
       JOIN merchants m ON m.id = c.merchant_id
       LEFT JOIN payments p ON p.customer_id = c.id
       WHERE c.id = $1 AND c.merchant_id = $2
       GROUP BY c.id, m.default_currency`,
      [req.params.id, req.auth!.merchantId]
    );
    if (!cRes.rows[0]) throw new AppError(404, 'not_found_error', 'customer_not_found', 'Customer not found');

    const pRes = await dbQuery(
      `SELECT id, amount_minor::text AS "amountMinor", currency, status, created_at AS "createdAt"
       FROM payments WHERE customer_id = $1 AND merchant_id = $2 ORDER BY created_at DESC LIMIT 20`,
      [req.params.id, req.auth!.merchantId]
    );
    res.json({ data: { customer: cRes.rows[0], payments: pRes.rows } });
  } catch (err) {
    next(err);
  }
});

export const refundsRouter = Router();
refundsRouter.use(authenticate);

refundsRouter.get('/', requirePermission('refunds:read'), async (req, res, next) => {
  try {
    const merchantId = req.auth!.merchantId;
    const search = String(req.query.search ?? '').trim();
    const status = String(req.query.status ?? 'all');

    const [rows, sum] = await Promise.all([
      dbQuery(
        `SELECT id, merchant_id AS "merchantId", payment_id AS "paymentId", amount_minor::text AS "amountMinor",
                currency, reason, provider, provider_ref AS "providerRef", status,
                requested_at AS "requestedAt", completed_at AS "completedAt"
         FROM refunds
         WHERE merchant_id = $1
           AND ($2 = 'all' OR status = $2)
           AND ($3 = '' OR id::text ILIKE $4 OR payment_id::text ILIKE $4)
         ORDER BY requested_at DESC LIMIT 100`,
        [merchantId, status, search, `%${search}%`]
      ),
      dbQuery<{ total_minor: string; completed_count: string; pending_count: string; failed_count: string }>(
        `SELECT COALESCE(SUM(amount_minor), 0)::text AS total_minor,
                COUNT(*) FILTER (WHERE status = 'completed')::text AS completed_count,
                COUNT(*) FILTER (WHERE status IN ('pending_provider', 'processing'))::text AS pending_count,
                COUNT(*) FILTER (WHERE status = 'failed')::text AS failed_count
         FROM refunds WHERE merchant_id = $1`,
        [merchantId]
      ),
    ]);

    const s = sum.rows[0]!;
    res.json({
      data: rows.rows,
      summary: {
        totalMinor: s.total_minor,
        completedCount: Number(s.completed_count),
        pendingCount: Number(s.pending_count),
        failedCount: Number(s.failed_count),
      },
    });
  } catch (err) {
    next(err);
  }
});

refundsRouter.post('/', requirePermission('refunds:write'), async (req, res, next) => {
  try {
    const body = createRefundSchema.parse(req.body);
    const idempotencyKey = req.headers['idempotency-key'] as string | undefined;
    const merchantId = req.auth!.merchantId;

    const result = await withTransaction((tx) =>
      withIdempotency(
        tx,
        { merchantId, operation: 'create_refund', idempotencyKey, payload: body },
        async () => {
          const refund = await createRefund(tx, {
            merchantId,
            paymentId: body.paymentId,
            amountMinor: String(body.amountMinor),
            reason: body.reason,
            simulateOutcome: body.simulateOutcome,
            correlationId: req.correlationId ?? 'req_ref',
          });
          await writeAuditLog(tx, {
            merchantId,
            actorUserId: req.auth!.authType === 'jwt' ? req.auth!.userId : null,
            actorEmail: req.auth!.email,
            actorRole: req.auth!.role,
            action: 'refund.requested',
            resourceType: 'refund',
            resourceId: refund.id,
            correlationId: req.correlationId ?? 'req_ref',
            details: { paymentId: body.paymentId, amountMinor: refund.amountMinor, status: refund.status },
          });
          return { status: 201, body: { data: refund } };
        }
      )
    );
    res.status(result.status).json(result.body);
  } catch (err) {
    next(err);
  }
});
