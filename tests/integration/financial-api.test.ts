import crypto from 'node:crypto';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';

process.env.USE_PGLITE = 'true';
process.env.PGLITE_DATA_DIR = ':memory:';

import { runMigrations, dbQuery } from '../../apps/api/src/db/client.js';
import { seedDatabase } from '../../apps/api/src/db/seedLib.js';
import { createApp } from '../../apps/api/src/app.js';
import { signWebhookPayload, verifyWebhookSignature } from '../../apps/api/src/lib/security.js';

const app = createApp();
let ownerToken = '';
let auditorToken = '';
let customerId = '';
let merchantId = '';

beforeAll(async () => {
  await runMigrations();
  await seedDatabase({ forceReset: true });

  const ownerLogin = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'owner@kaverimerchant.in', password: 'LedgerPay#2026' });
  expect(ownerLogin.status).toBe(200);
  ownerToken = ownerLogin.body.accessToken;
  merchantId = ownerLogin.body.user.merchants[0].id;

  const auditorLogin = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'auditor@kaverimerchant.in', password: 'LedgerPay#2026' });
  expect(auditorLogin.status).toBe(200);
  auditorToken = auditorLogin.body.accessToken;

  const custRes = await dbQuery<{ id: string }>('SELECT id FROM customers WHERE merchant_id = $1 LIMIT 1', [merchantId]);
  customerId = custRes.rows[0]!.id;
});

describe('LedgerPay Financial Acceptance & Security Tests', () => {
  it('enforces RBAC on backend endpoints regardless of UI', async () => {
    const res = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${auditorToken}`)
      .set('X-Merchant-Id', merchantId)
      .send({
        customerId,
        amountMinor: '50000',
        currency: 'INR',
        paymentMethod: 'upi',
      });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('forbidden');
  });

  it('enforces strict tenant isolation across merchant workspaces', async () => {
    const otherMerchant = await dbQuery<{ id: string }>(
      'SELECT id FROM merchants WHERE id <> $1 LIMIT 1',
      [merchantId]
    );
    const res = await request(app)
      .get('/api/v1/payments')
      .set('Authorization', `Bearer ${auditorToken}`)
      .set('X-Merchant-Id', otherMerchant.rows[0]!.id);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('tenant_access_denied');
  });

  it('enforces idempotency replay and rejects mismatched parameter reuse with 409', async () => {
    const idemKey = `test_idem_${crypto.randomUUID()}`;
    const payload = {
      customerId,
      amountMinor: '125000',
      currency: 'INR',
      paymentMethod: 'upi',
      provider: 'mock_psp',
      captureMode: 'automatic',
    };

    const first = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('X-Merchant-Id', merchantId)
      .set('Idempotency-Key', idemKey)
      .send(payload);
    expect(first.status).toBe(201);

    const replay = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('X-Merchant-Id', merchantId)
      .set('Idempotency-Key', idemKey)
      .send(payload);
    expect(replay.status).toBe(201);
    expect(replay.body.data.id).toBe(first.body.data.id);

    const conflict = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('X-Merchant-Id', merchantId)
      .set('Idempotency-Key', idemKey)
      .send({ ...payload, amountMinor: '999900' });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('idempotency_key_mismatch');
  });

  it('prevents refunds exceeding captured amounts and enforces payment state machine', async () => {
    const payRes = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('X-Merchant-Id', merchantId)
      .send({
        customerId,
        amountMinor: '200000',
        currency: 'INR',
        paymentMethod: 'upi',
        captureMode: 'automatic',
      });
    const payId = payRes.body.data.id;

    const overRefund = await request(app)
      .post('/api/v1/refunds')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('X-Merchant-Id', merchantId)
      .send({ paymentId: payId, amountMinor: '250000', reason: 'Over refund test' });
    expect(overRefund.status).toBe(400);
    expect(overRefund.body.error.code).toBe('refund_exceeds_captured');

    const partial = await request(app)
      .post('/api/v1/refunds')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('X-Merchant-Id', merchantId)
      .send({ paymentId: payId, amountMinor: '120000', reason: 'Partial return' });
    expect(partial.status).toBe(201);

    const secondOver = await request(app)
      .post('/api/v1/refunds')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('X-Merchant-Id', merchantId)
      .send({ paymentId: payId, amountMinor: '100000', reason: 'Exceeds remaining 80000' });
    expect(secondOver.status).toBe(400);
  });

  it('preserves provider timeouts as unknown and resolves cleanly without double-charging', async () => {
    const res = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('X-Merchant-Id', merchantId)
      .send({
        customerId,
        amountMinor: '95000',
        currency: 'INR',
        paymentMethod: 'upi',
        simulateBehavior: 'timeout',
      });
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('unknown');

    const resolved = await request(app)
      .post(`/api/v1/payments/${res.body.data.id}/resolve-status`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('X-Merchant-Id', merchantId);
    expect(resolved.status).toBe(200);
    expect(resolved.body.data.status).toBe('captured');
  });

  it('rejects unbalanced journal entries and verifies reconstructed balances match stored balances', async () => {
    const accountsRes = await dbQuery<{ id: string }>('SELECT id FROM accounts WHERE merchant_id = $1 LIMIT 2', [merchantId]);
    const a1 = accountsRes.rows[0]!.id;
    const a2 = accountsRes.rows[1]!.id;

    const badTx = await request(app)
      .post('/api/v1/ledger/transactions')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('X-Merchant-Id', merchantId)
      .send({
        reference: 'BAD-UNBALANCED',
        description: 'Should fail cross-row balance check',
        currency: 'INR',
        entries: [
          { accountId: a1, direction: 'debit', amountMinor: '10000' },
          { accountId: a2, direction: 'credit', amountMinor: '9000' },
        ],
      });
    expect(badTx.status).toBeGreaterThanOrEqual(400);

    const recon = await request(app)
      .post('/api/v1/ledger/reconstruct')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('X-Merchant-Id', merchantId);
    expect(recon.status).toBe(200);
    expect(recon.body.data.mismatchedAccounts).toBe(0);
  });

  it('blocks SSRF webhook endpoints and verifies HMAC webhook signatures with replay protection', async () => {
    const ssrf = await request(app)
      .post('/api/v1/developers/webhooks')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('X-Merchant-Id', merchantId)
      .send({
        url: 'http://169.254.169.254/latest/meta-data',
        events: ['payment.captured'],
      });
    expect(ssrf.status).toBe(400);
    expect(ssrf.body.error.code).toBe('ssrf_blocked');

    const secret = 'whsec_test_secret_123';
    const body = JSON.stringify({ event: 'payment.captured' });
    const nowSec = Math.floor(Date.now() / 1000);
    const sig = signWebhookPayload(secret, nowSec, body);
    expect(verifyWebhookSignature(secret, sig, body)).toBe(true);
    const staleSig = signWebhookPayload(secret, nowSec - 900, body);
    expect(verifyWebhookSignature(secret, staleSig, body)).toBe(false);
  });

  it('supports reconciliation CSV ingestion and mismatch exception surfacing', async () => {
    const csv = [
      'external_ref,payment_id,amount_minor,fee_minor,currency,settlement_date,status',
      'ext_unmatched_9911,,45000,900,INR,2026-12-06,settled',
    ].join('\n');

    const res = await request(app)
      .post('/api/v1/reconciliation/ingest')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('X-Merchant-Id', merchantId)
      .send({ fileName: `test_${Date.now()}.csv`, provider: 'mock_psp', csvContent: csv });
    expect(res.status).toBe(201);
    expect(res.body.data.exceptionsCreated).toBe(1);
  });
});
