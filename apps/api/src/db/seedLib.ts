import crypto from 'node:crypto';
import { ROLE_LABELS, ROLE_PERMISSIONS, type RoleName } from '@ledgerpay/shared-types';
import { dbQuery, execRawSql, withTransaction } from './client.js';
import { hashApiKeySecret, hashPassword } from '../lib/security.js';
import { logger } from '../lib/logger.js';
import { ensureMerchantChartOfAccounts } from '../services/ledgerService.js';

function deterministicUuid(seed: string): string {
  const h = crypto.createHash('sha256').update(seed).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

class SeedRng {
  private state: number;
  constructor(seed = 20261207) {
    this.state = seed;
  }
  next(): number {
    this.state = (this.state * 1664525 + 1013904223) % 4294967296;
    return this.state / 4294967296;
  }
  int(min: number, max: number): number {
    return Math.floor(this.next() * (max - min + 1)) + min;
  }
  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)]!;
  }
}

const MERCHANTS = [
  { name: 'Kaveri Retail Pvt Ltd', legal: 'Kaveri Retail Private Limited', cat: 'E-Commerce & Retail', curr: 'INR' },
  { name: 'Sahyadri Logistics Pvt Ltd', legal: 'Sahyadri Logistics Private Limited', cat: 'Logistics & Supply Chain', curr: 'INR' },
  { name: 'Narmada EdTech Solutions', legal: 'Narmada EdTech Solutions LLP', cat: 'Education & EdTech', curr: 'INR' },
  { name: 'Deccan Cloud Systems', legal: 'Deccan Cloud Systems Pvt Ltd', cat: 'SaaS & Enterprise', curr: 'INR' },
  { name: 'Indus Health Diagnostics', legal: 'Indus Health Diagnostics Pvt Ltd', cat: 'Healthcare', curr: 'INR' },
  { name: 'Malabar Spices Direct', legal: 'Malabar Spices Direct Pvt Ltd', cat: 'Food & D2C', curr: 'INR' },
  { name: 'Vindhya FinOps Cloud', legal: 'Vindhya FinOps Technologies Pvt Ltd', cat: 'B2B SaaS', curr: 'USD' },
  { name: 'Godavari Agro Market', legal: 'Godavari Agro Market Pvt Ltd', cat: 'AgriTech Marketplace', curr: 'INR' },
  { name: 'Konkan Mobility Fleet', legal: 'Konkan Mobility Services Pvt Ltd', cat: 'Mobility', curr: 'INR' },
  { name: 'Chola Textiles Export', legal: 'Chola Textiles Export Pvt Ltd', cat: 'Manufacturing', curr: 'INR' },
  { name: 'Aravalli Solar Grid', legal: 'Aravalli Renewable Energy Pvt Ltd', cat: 'CleanTech Utilities', curr: 'INR' },
  { name: 'Cauvery Digital Media', legal: 'Cauvery Digital Media Pvt Ltd', cat: 'Media & Subscriptions', curr: 'INR' },
] as const;

const FIRST_NAMES = [
  'Aarav', 'Ananya', 'Rohan', 'Priya', 'Vikram', 'Meera', 'Karthik', 'Divya', 'Siddharth', 'Neha',
  'Arjun', 'Kavya', 'Rahul', 'Sneha', 'Aditya', 'Pooja', 'Nikhil', 'Riya', 'Pranav', 'Ishita',
];
const LAST_NAMES = [
  'Sharma', 'Patel', 'Nair', 'Iyer', 'Kulkarni', 'Reddy', 'Deshmukh', 'Verma', 'Menon', 'Joshi',
  'Gupta', 'Bhat', 'Rao', 'Chopra', 'Banerjee', 'Kaur', 'Mehta', 'Pillai', 'Subramanian', 'Desai',
];

async function batchInsert(table: string, cols: string[], rows: unknown[][], chunkSize = 500) {
  if (rows.length === 0) return;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const params: unknown[] = [];
    const valuesSql = chunk
      .map((row) => {
        const placeholders = row.map((val) => {
          params.push(val);
          return `$${params.length}`;
        });
        return `(${placeholders.join(',')})`;
      })
      .join(',');
    await dbQuery(`INSERT INTO ${table} (${cols.join(',')}) VALUES ${valuesSql}`, params);
  }
}

export async function seedIfEmpty(): Promise<void> {
  const res = await dbQuery<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM merchants');
  if (Number(res.rows[0]?.cnt ?? 0) > 0) return;
  await seedDatabase({ forceReset: false });
}

export async function seedDatabase(options: { forceReset?: boolean } = {}): Promise<void> {
  if (options.forceReset) {
    logger.warn('Resetting sandbox database tables for deterministic re-seed...');
    await execRawSql(`
      TRUNCATE TABLE
        api_logs, audit_logs, risk_cases, risk_scores, risk_rules,
        reconciliation_cases, reconciliation_results, reconciliation_runs, settlement_records, settlement_files,
        webhook_deliveries, webhook_endpoints, provider_events, processed_events, outbox_events, processed_requests,
        payouts, beneficiaries, settlements, refunds, payment_status_history, payment_attempts, payments,
        wallet_transfers, journal_entries, ledger_transactions, wallets, account_balances, accounts,
        payment_links, orders, customers, api_keys, merchant_members, refresh_tokens, merchants, users
      CASCADE;
    `);
  }

  const rng = new SeedRng(20261207);
  const now = Date.now();
  const demoPassHash = await hashPassword('LedgerPay#2026');

  // 1. Roles & Permissions
  const roleEntries = Object.entries(ROLE_LABELS) as Array<[RoleName, string]>;
  for (const [role, desc] of roleEntries) {
    await dbQuery(`INSERT INTO roles (name, description) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING`, [role, desc]);
    for (const perm of ROLE_PERMISSIONS[role]) {
      await dbQuery(`INSERT INTO permissions (name, description) VALUES ($1, $1) ON CONFLICT (name) DO NOTHING`, [perm]);
      await dbQuery(
        `INSERT INTO role_permissions (role_name, permission_name) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [role, perm]
      );
    }
  }

  // 2. Demo Users
  const usersSpec = [
    { email: 'owner@kaverimerchant.in', name: 'Ananya Sharma', role: 'merchant_owner' as RoleName },
    { email: 'finance@kaverimerchant.in', name: 'Vikram Kulkarni', role: 'finance_officer' as RoleName },
    { email: 'risk@kaverimerchant.in', name: 'Meera Nair', role: 'risk_analyst' as RoleName },
    { email: 'dev@kaverimerchant.in', name: 'Karthik Iyer', role: 'developer' as RoleName },
    { email: 'auditor@kaverimerchant.in', name: 'Priya Deshmukh', role: 'auditor' as RoleName },
    { email: 'admin@ledgerpay.in', name: 'Siddharth Rao', role: 'platform_admin' as RoleName },
  ];

  const userIds: Record<string, string> = {};
  for (const u of usersSpec) {
    const uid = deterministicUuid(`user:${u.email}`);
    userIds[u.email] = uid;
    await dbQuery(
      `INSERT INTO users (id, email, full_name, password_hash, email_verified)
       VALUES ($1, $2, $3, $4, TRUE) ON CONFLICT (email) DO NOTHING`,
      [uid, u.email, u.name, demoPassHash]
    );
  }

  // 3. 12 Merchants + Chart of Accounts + Wallets + Beneficiaries + Risk Rules + API Keys + Webhooks
  const merchantIds: string[] = [];
  const merchantCoa: Record<string, Record<string, string>> = {};
  const merchantWallets: Record<string, { operating: string; reserve: string }> = {};
  const merchantBeneficiaries: Record<string, string[]> = {};
  const merchantWebhooks: Record<string, string> = {};

  for (let mIdx = 0; mIdx < MERCHANTS.length; mIdx++) {
    const m = MERCHANTS[mIdx]!;
    const mid = deterministicUuid(`merchant:${mIdx}`);
    merchantIds.push(mid);
    await dbQuery(
      `INSERT INTO merchants (id, name, legal_name, business_category, default_currency, environment, status)
       VALUES ($1, $2, $3, $4, $5, 'sandbox', 'active') ON CONFLICT (id) DO NOTHING`,
      [mid, m.name, m.legal, m.cat, m.curr]
    );

    // Assign all 6 demo roles to Merchant 0 (Kaveri Retail), plus owner/admin across others
    if (mIdx === 0) {
      for (const u of usersSpec) {
        await dbQuery(
          `INSERT INTO merchant_members (merchant_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
          [mid, userIds[u.email], u.role]
        );
      }
    } else {
      await dbQuery(
        `INSERT INTO merchant_members (merchant_id, user_id, role) VALUES ($1, $2, 'merchant_owner') ON CONFLICT DO NOTHING`,
        [mid, userIds['owner@kaverimerchant.in']]
      );
      await dbQuery(
        `INSERT INTO merchant_members (merchant_id, user_id, role) VALUES ($1, $2, 'platform_admin') ON CONFLICT DO NOTHING`,
        [mid, userIds['admin@ledgerpay.in']]
      );
    }

    const coa = await withTransaction((tx) => ensureMerchantChartOfAccounts(tx, mid, m.curr));
    merchantCoa[mid] = coa;

    // Create Operating & Reserve wallets backed by ledger accounts
    const opWalletId = deterministicUuid(`wallet:op:${mid}`);
    const resWalletId = deterministicUuid(`wallet:res:${mid}`);
    merchantWallets[mid] = { operating: opWalletId, reserve: resWalletId };

    await dbQuery(
      `INSERT INTO wallets (id, merchant_id, ledger_account_id, name, wallet_type, currency, status)
       VALUES ($1, $2, $3, 'Operating Settlement Wallet', 'operating', $4, 'active'),
              ($5, $2, $6, 'Payout Reserve Wallet', 'reserve', $4, 'active')
       ON CONFLICT (id) DO NOTHING`,
      [opWalletId, mid, coa['merchant:available'], m.curr, resWalletId, coa['merchant:reserved']]
    );

    // Beneficiaries
    const ben1 = deterministicUuid(`ben:1:${mid}`);
    const ben2 = deterministicUuid(`ben:2:${mid}`);
    merchantBeneficiaries[mid] = [ben1, ben2];
    await dbQuery(
      `INSERT INTO beneficiaries (id, merchant_id, name, bank_name, ifsc_code, account_last4, account_type)
       VALUES ($1, $2, 'Primary Corporate Account', 'HDFC Bank (Synthetic)', 'HDFC0000240', '4821', 'current'),
              ($3, $2, 'Cloud & Logistics Vendor', 'ICICI Bank (Synthetic)', 'ICIC0000104', '9312', 'current')
       ON CONFLICT (id) DO NOTHING`,
      [ben1, mid, ben2]
    );

    // Risk rules
    await dbQuery(
      `INSERT INTO risk_rules (id, merchant_id, name, field, operator, threshold, action, priority, enabled)
       VALUES ($1, $2, 'Block extreme ticket size (> ₹2,50,000)', 'amount_minor', 'gt', '25000000', 'block', 10, TRUE),
              ($3, $2, 'Review high ticket (> ₹50,000)', 'amount_minor', 'gt', '5000000', 'review', 20, TRUE),
              ($4, $2, 'Review burst velocity (>= 5/hr)', 'velocity_1h', 'gte', '5', 'review', 30, TRUE)
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`rr:1:${mid}`),
        mid,
        deterministicUuid(`rr:2:${mid}`),
        deterministicUuid(`rr:3:${mid}`),
      ]
    );

    // API Key & Webhook Endpoint
    const keySecret = `lp_test_demo_${mid.slice(0, 8)}_${mIdx}`;
    await dbQuery(
      `INSERT INTO api_keys (id, merchant_id, name, prefix, secret_hash, environment, scopes, status)
       VALUES ($1, $2, 'Default Sandbox Key', $3, $4, 'sandbox', '["payments:read","payments:write","refunds:write"]'::jsonb, 'active')
       ON CONFLICT (id) DO NOTHING`,
      [deterministicUuid(`key:${mid}`), mid, keySecret.slice(0, 14), hashApiKeySecret(keySecret)]
    );

    const whId = deterministicUuid(`wh:${mid}`);
    merchantWebhooks[mid] = whId;
    await dbQuery(
      `INSERT INTO webhook_endpoints (id, merchant_id, url, description, signing_secret, events, status)
       VALUES ($1, $2, 'https://hooks.example.in/ledgerpay-events', 'Primary Sandbox Webhook', $3,
               '["payment.captured","payment.failed","refund.completed","payout.completed","risk.transaction_flagged"]'::jsonb, 'active')
       ON CONFLICT (id) DO NOTHING`,
      [whId, mid, `whsec_demo_${mid.slice(0, 12)}`]
    );

    // Payment Links
    await dbQuery(
      `INSERT INTO payment_links (id, merchant_id, slug, description, amount_minor, currency, allow_partial, status)
       VALUES ($1, $2, $3, 'Annual Platform Subscription', 249900, $4, FALSE, 'active'),
              ($5, $2, $6, 'Custom Invoice Settlement', 500000, $4, TRUE, 'active')
       ON CONFLICT (id) DO NOTHING`,
      [
        deterministicUuid(`pl:1:${mid}`),
        mid,
        `demo-${mIdx}-sub`,
        m.curr,
        deterministicUuid(`pl:2:${mid}`),
        `demo-${mIdx}-inv`,
      ]
    );
  }

  // 4. 500 Customers (weighted toward merchant 0 for rich UI exploration)
  const customerRows: unknown[][] = [];
  const customersByMerchant: Record<string, string[]> = {};
  for (const mid of merchantIds) customersByMerchant[mid] = [];

  for (let i = 0; i < 500; i++) {
    const mid = i < 160 ? merchantIds[0]! : merchantIds[i % merchantIds.length]!;
    const cid = deterministicUuid(`cust:${i}`);
    const fname = FIRST_NAMES[i % FIRST_NAMES.length]!;
    const lname = LAST_NAMES[(i * 7) % LAST_NAMES.length]!;
    customersByMerchant[mid]!.push(cid);
    customerRows.push([
      cid,
      mid,
      `${fname} ${lname}`,
      `${fname.toLowerCase()}.${lname.toLowerCase()}.${i}@example.in`,
      `+91-98${String(10000000 + i * 173).slice(0, 8)}`,
      JSON.stringify({ segment: i % 3 === 0 ? 'enterprise' : 'retail' }),
      new Date(now - rng.int(5, 90) * 86400000).toISOString(),
    ]);
  }
  await batchInsert('customers', ['id', 'merchant_id', 'name', 'email', 'phone', 'metadata', 'created_at'], customerRows);

  // 5. 250 Settlements
  const settlementRows: unknown[][] = [];
  const settlementsByMerchant: Record<string, string[]> = {};
  for (const mid of merchantIds) settlementsByMerchant[mid] = [];

  for (let s = 0; s < 250; s++) {
    const mid = s < 75 ? merchantIds[0]! : merchantIds[s % merchantIds.length]!;
    const sid = deterministicUuid(`settle:${s}`);
    settlementsByMerchant[mid]!.push(sid);
    const curr = MERCHANTS[merchantIds.indexOf(mid)]!.curr;
    const gross = BigInt(rng.int(45000, 950000)) * 100n;
    const fees = (gross * 2n) / 100n;
    const adj = s % 15 === 0 ? -50000n : 0n;
    const net = gross - fees + adj;
    const dt = new Date(now - (s % 88) * 86400000).toISOString();
    const st = s < 12 ? 'pending' : s < 20 ? 'processing' : 'settled';
    settlementRows.push([
      sid,
      mid,
      rng.pick(['mock_psp', 'razorpay_test', 'stripe_sandbox']),
      gross.toString(),
      fees.toString(),
      adj.toString(),
      net.toString(),
      curr,
      `HDFC${String(90000000 + s)}`,
      st,
      dt,
      dt,
    ]);
  }
  await batchInsert(
    'settlements',
    ['id', 'merchant_id', 'provider', 'gross_minor', 'fees_minor', 'adjustments_minor', 'net_minor', 'currency', 'bank_reference', 'status', 'settlement_date', 'created_at'],
    settlementRows
  );

  // 6. 10,000 Orders + 10,000 Payments + Ledger Transactions + >= 25,000 Journal Entries
  const orderRows: unknown[][] = [];
  const paymentRows: unknown[][] = [];
  const ledgerTxRows: unknown[][] = [];
  const journalRows: unknown[][] = [];
  const balanceAccum: Record<string, bigint> = {};
  const addBalance = (accId: string, delta: bigint) => {
    balanceAccum[accId] = (balanceAccum[accId] ?? 0n) + delta;
  };

  const capturedPayments: Array<{ id: string; mid: string; cid: string; amt: bigint; fee: bigint; curr: string; provider: string; ref: string; dt: string }> = [];
  const methods = ['upi', 'upi', 'upi', 'card_credit', 'card_debit', 'netbanking', 'wallet'] as const;
  const providers = ['mock_psp', 'razorpay_test', 'stripe_sandbox'] as const;

  for (let i = 0; i < 10000; i++) {
    // 3,200 payments on Merchant 0 so dashboard has rich 90-day curves, rest across 11 other merchants
    const mid = i < 3200 ? merchantIds[0]! : merchantIds[1 + (i % (merchantIds.length - 1))]!;
    const mIdx = merchantIds.indexOf(mid);
    const curr = MERCHANTS[mIdx]!.curr;
    const cid = rng.pick(customersByMerchant[mid]!);
    const oid = deterministicUuid(`ord:${i}`);
    const pid = deterministicUuid(`pay:${i}`);

    const daysAgo = rng.int(0, 89);
    const createdAt = new Date(now - daysAgo * 86400000 - rng.int(0, 82000000)).toISOString();
    const method = rng.pick(methods);
    const provider = rng.pick(providers);
    const amountMinor = BigInt(rng.int(150, 28000)) * 100n;
    const feeMinor = (amountMinor * 185n) / 10000n;
    const netMinor = amountMinor - feeMinor;

    const roll = i % 100;
    let status = 'captured';
    if (roll < 6) status = 'failed';
    else if (roll < 10) status = 'authorized';
    else if (roll < 12) status = 'unknown';

    const riskScore = i < 200 ? rng.int(52, 94) : rng.int(4, 34);
    const riskLevel = riskScore >= 75 ? 'highest' : riskScore >= 40 ? 'elevated' : 'normal';
    const providerRef = `${provider === 'razorpay_test' ? 'pay_test_' : provider === 'stripe_sandbox' ? 'pi_sbx_' : 'mpsp_'}${i.toString(16).padStart(8, '0')}`;

    orderRows.push([
      oid,
      mid,
      cid,
      `RCPT-${i.toString().padStart(6, '0')}`,
      amountMinor.toString(),
      curr,
      status === 'captured' ? 'paid' : 'attempted',
      createdAt,
    ]);

    let ledgerTxId: string | null = null;
    if (status === 'captured') {
      ledgerTxId = deterministicUuid(`ltx:pay:${i}`);
      const coa = merchantCoa[mid]!;
      const pspClearing = coa['psp:clearing']!;
      const merchAvail = coa['merchant:available']!;
      const feeRev = coa['platform:fees:revenue']!;

      ledgerTxRows.push([
        ledgerTxId,
        mid,
        `seed_pay:${pid}`,
        `PAY-${i.toString().padStart(6, '0')}`,
        `Payment capture (${method})`,
        'posted',
        curr,
        createdAt,
      ]);

      // 3 balanced entries per captured payment (~8,800 * 3 = 26,400 journal entries!)
      journalRows.push(
        [deterministicUuid(`je:1:${i}`), ledgerTxId, mid, pspClearing, 'debit', amountMinor.toString(), curr, `PAY-${i}`, createdAt],
        [deterministicUuid(`je:2:${i}`), ledgerTxId, mid, merchAvail, 'credit', netMinor.toString(), curr, `PAY-${i}`, createdAt],
        [deterministicUuid(`je:3:${i}`), ledgerTxId, mid, feeRev, 'credit', feeMinor.toString(), curr, `PAY-${i}`, createdAt]
      );
      addBalance(pspClearing, amountMinor);
      addBalance(merchAvail, netMinor);
      addBalance(feeRev, feeMinor);

      capturedPayments.push({ id: pid, mid, cid, amt: amountMinor, fee: feeMinor, curr, provider, ref: providerRef, dt: createdAt });
    }

    const sid = status === 'captured' && settlementsByMerchant[mid]!.length > 0 ? rng.pick(settlementsByMerchant[mid]!) : null;

    paymentRows.push([
      pid,
      mid,
      oid,
      cid,
      amountMinor.toString(),
      status === 'captured' ? amountMinor.toString() : '0',
      '0',
      feeMinor.toString(),
      netMinor.toString(),
      curr,
      method,
      provider,
      providerRef,
      status,
      status === 'authorized' ? 'manual' : 'automatic',
      riskScore,
      riskLevel,
      ledgerTxId,
      sid,
      `Order #RCPT-${i.toString().padStart(6, '0')}`,
      status === 'failed' ? 'issuer_declined' : null,
      status === 'failed' ? 'Simulated issuer decline' : null,
      createdAt,
      createdAt,
    ]);
  }

  await batchInsert('orders', ['id', 'merchant_id', 'customer_id', 'receipt', 'amount_minor', 'currency', 'status', 'created_at'], orderRows);
  await batchInsert('ledger_transactions', ['id', 'merchant_id', 'posting_ref', 'reference', 'description', 'status', 'currency', 'created_at'], ledgerTxRows);
  await batchInsert('journal_entries', ['id', 'transaction_id', 'merchant_id', 'account_id', 'direction', 'amount_minor', 'currency', 'reference', 'created_at'], journalRows);
  await batchInsert(
    'payments',
    [
      'id', 'merchant_id', 'order_id', 'customer_id', 'amount_minor', 'captured_minor', 'refunded_minor',
      'fee_minor', 'net_minor', 'currency', 'payment_method', 'provider', 'provider_ref', 'status',
      'capture_mode', 'risk_score', 'risk_level', 'ledger_transaction_id', 'settlement_id', 'description',
      'failure_code', 'failure_message', 'created_at', 'updated_at',
    ],
    paymentRows
  );

  // 7. 800 Refunds (updates captured payment refunded_minor + posts reversal entries)
  const refundRows: unknown[][] = [];
  const refLedgerRows: unknown[][] = [];
  const refJournalRows: unknown[][] = [];
  const paymentRefundUpdates: Array<{ id: string; refunded: string; status: string }> = [];

  for (let r = 0; r < 800 && r < capturedPayments.length; r++) {
    const p = capturedPayments[r]!;
    const rid = deterministicUuid(`ref:${r}`);
    const isFull = r % 3 === 0;
    const refAmt = isFull ? p.amt : p.amt / 2n;
    const refStatus = r % 25 === 0 ? 'pending_provider' : 'completed';
    let ltxId: string | null = null;

    if (refStatus === 'completed') {
      ltxId = deterministicUuid(`ltx:ref:${r}`);
      const coa = merchantCoa[p.mid]!;
      refLedgerRows.push([ltxId, p.mid, `seed_ref:${rid}`, `REF-${r}`, 'Customer refund reversal', 'posted', p.curr, p.dt]);
      refJournalRows.push(
        [deterministicUuid(`rje:1:${r}`), ltxId, p.mid, coa['merchant:available']!, 'debit', refAmt.toString(), p.curr, `REF-${r}`, p.dt],
        [deterministicUuid(`rje:2:${r}`), ltxId, p.mid, coa['psp:clearing']!, 'credit', refAmt.toString(), p.curr, `REF-${r}`, p.dt]
      );
      addBalance(coa['merchant:available']!, -refAmt);
      addBalance(coa['psp:clearing']!, -refAmt);
      paymentRefundUpdates.push({ id: p.id, refunded: refAmt.toString(), status: isFull ? 'refunded' : 'partially_refunded' });
    }

    refundRows.push([
      rid, p.mid, p.id, refAmt.toString(), p.curr,
      isFull ? 'Order cancelled before dispatch' : 'Partial item return',
      p.provider, `ref_${r}`, refStatus, ltxId, p.dt, refStatus === 'completed' ? p.dt : null,
    ]);
  }
  await batchInsert('ledger_transactions', ['id', 'merchant_id', 'posting_ref', 'reference', 'description', 'status', 'currency', 'created_at'], refLedgerRows);
  await batchInsert('journal_entries', ['id', 'transaction_id', 'merchant_id', 'account_id', 'direction', 'amount_minor', 'currency', 'reference', 'created_at'], refJournalRows);
  await batchInsert(
    'refunds',
    ['id', 'merchant_id', 'payment_id', 'amount_minor', 'currency', 'reason', 'provider', 'provider_ref', 'status', 'ledger_transaction_id', 'requested_at', 'completed_at'],
    refundRows
  );
  // Batch update payments refunded_minor
  for (const upd of paymentRefundUpdates) {
    await dbQuery(`UPDATE payments SET refunded_minor = $2, status = $3 WHERE id = $1`, [upd.id, upd.refunded, upd.status]);
  }

  // 8. 200 Payouts (with balanced double-entry ledger postings for completed payouts)
  const payoutRows: unknown[][] = [];
  const payoutLedgerRows: unknown[][] = [];
  const payoutJournalRows: unknown[][] = [];

  for (let po = 0; po < 200; po++) {
    const mid = po < 60 ? merchantIds[0]! : merchantIds[po % merchantIds.length]!;
    const curr = MERCHANTS[merchantIds.indexOf(mid)]!.curr;
    const benId = merchantBeneficiaries[mid]![po % 2]!;
    const amt = BigInt(rng.int(2500, 45000)) * 100n;
    const st = po < 10 ? 'pending_approval' : po < 14 ? 'failed' : 'completed';
    const dt = new Date(now - (po % 60) * 86400000).toISOString();
    const poId = deterministicUuid(`pout:${po}`);
    let ltxId: string | null = null;

    if (st === 'completed') {
      const coa = merchantCoa[mid]!;
      ltxId = deterministicUuid(`ltx:pout:${po}`);
      const utr = `UTR2026${po.toString().padStart(6, '0')}`;
      payoutLedgerRows.push([ltxId, mid, `seed_pout:${poId}`, utr, 'Settled vendor payout', 'posted', curr, dt]);
      payoutJournalRows.push(
        [deterministicUuid(`pje:1:${po}`), ltxId, mid, coa['merchant:available']!, 'debit', amt.toString(), curr, utr, dt],
        [deterministicUuid(`pje:2:${po}`), ltxId, mid, coa['psp:clearing']!, 'credit', amt.toString(), curr, utr, dt]
      );
      addBalance(coa['merchant:available']!, -amt);
      addBalance(coa['psp:clearing']!, -amt);
    }

    payoutRows.push([
      poId,
      mid,
      benId,
      amt.toString(),
      curr,
      po % 2 === 0 ? 'Vendor invoice payout' : 'Marketplace seller disbursement',
      st,
      userIds['finance@kaverimerchant.in'],
      st === 'completed' ? userIds['owner@kaverimerchant.in'] : null,
      st === 'completed' ? `UTR2026${po.toString().padStart(6, '0')}` : null,
      ltxId,
      dt,
      st === 'completed' ? dt : null,
    ]);
  }
  await batchInsert('ledger_transactions', ['id', 'merchant_id', 'posting_ref', 'reference', 'description', 'status', 'currency', 'created_at'], payoutLedgerRows);
  await batchInsert('journal_entries', ['id', 'transaction_id', 'merchant_id', 'account_id', 'direction', 'amount_minor', 'currency', 'reference', 'created_at'], payoutJournalRows);
  await batchInsert(
    'payouts',
    ['id', 'merchant_id', 'beneficiary_id', 'amount_minor', 'currency', 'purpose', 'status', 'maker_user_id', 'checker_user_id', 'utr_reference', 'ledger_transaction_id', 'created_at', 'completed_at'],
    payoutRows
  );

  // Sync materialized account_balances accurately to journal entries
  for (const [accId, bal] of Object.entries(balanceAccum)) {
    await dbQuery(`UPDATE account_balances SET posted_minor = $2, updated_at = NOW() WHERE account_id = $1`, [
      accId,
      bal.toString(),
    ]);
  }

  // 9. Settlement Files, Records, Runs & 150 Reconciliation Exceptions
  const reconCaseRows: unknown[][] = [];
  const reconFileId = deterministicUuid('recon:file:0');
  const reconRunId = deterministicUuid('recon:run:0');
  await dbQuery(
    `INSERT INTO settlement_files (id, merchant_id, file_name, file_hash, provider, row_count, status)
     VALUES ($1, $2, 'razorpay_settlement_2026_12.csv', 'seed_hash_001', 'razorpay_test', 450, 'processed') ON CONFLICT DO NOTHING`,
    [reconFileId, merchantIds[0]]
  );
  await dbQuery(
    `INSERT INTO reconciliation_runs (id, merchant_id, total_processed, matched_count, exception_count)
     VALUES ($1, $2, 450, 300, 150) ON CONFLICT DO NOTHING`,
    [reconRunId, merchantIds[0]]
  );

  const settleRecRows: unknown[][] = [];
  for (let i = 0; i < 300; i++) {
    const p = capturedPayments[i]!;
    settleRecRows.push([
      deterministicUuid(`srec:m:${i}`),
      reconFileId,
      merchantIds[0],
      p.ref,
      p.id,
      p.amt.toString(),
      p.fee.toString(),
      p.curr,
      p.dt.slice(0, 10),
      'settled',
      'matched',
    ]);
  }

  const discTypes = ['amount_mismatch', 'fee_mismatch', 'missing_internal', 'duplicate_record'] as const;
  for (let c = 0; c < 150; c++) {
    const mid = c < 50 ? merchantIds[0]! : merchantIds[c % merchantIds.length]!;
    const p = capturedPayments[300 + c]!;
    const dtype = discTypes[c % discTypes.length]!;
    const extAmt = dtype === 'amount_mismatch' ? p.amt - 2500n : p.amt;
    const extFee = dtype === 'fee_mismatch' ? p.fee + 500n : p.fee;
    const fId = mid === merchantIds[0] ? reconFileId : reconFileId;
    settleRecRows.push([
      deterministicUuid(`srec:ex:${c}`),
      fId,
      mid,
      `ext_${p.ref}`,
      dtype === 'missing_internal' ? null : p.id,
      extAmt.toString(),
      extFee.toString(),
      p.curr,
      p.dt.slice(0, 10),
      'settled',
      'exception',
    ]);
    reconCaseRows.push([
      deterministicUuid(`rcase:${c}`),
      mid,
      reconRunId,
      dtype === 'missing_internal' ? null : p.id,
      `ext_${p.ref}`,
      dtype === 'missing_internal' ? null : p.amt.toString(),
      extAmt.toString(),
      dtype === 'missing_internal' ? null : p.fee.toString(),
      extFee.toString(),
      p.curr,
      dtype,
      dtype === 'missing_internal' ? 0.35 : 0.84,
      JSON.stringify([`Matched on ${p.ref}`, `Discrepancy: ${dtype.replace('_', ' ')}`]),
      `Advisory: inspect ${dtype.replace('_', ' ')} before posting any manual adjustment.`,
      c < 90 ? 'open' : c < 120 ? 'investigating' : 'resolved',
    ]);
  }
  await batchInsert(
    'settlement_records',
    ['id', 'file_id', 'merchant_id', 'external_ref', 'payment_id', 'amount_minor', 'fee_minor', 'currency', 'settlement_date', 'status', 'match_status'],
    settleRecRows
  );
  await batchInsert(
    'reconciliation_cases',
    [
      'id', 'merchant_id', 'run_id', 'payment_id', 'external_ref', 'internal_amount_minor', 'external_amount_minor',
      'internal_fee_minor', 'external_fee_minor', 'currency', 'discrepancy_type', 'match_confidence',
      'match_evidence', 'ai_suggestion', 'status',
    ],
    reconCaseRows
  );

  // 10. 200 Risk Scores & 200 Risk Cases
  const riskScoreRows: unknown[][] = [];
  const riskCaseRows: unknown[][] = [];
  for (let rk = 0; rk < 200; rk++) {
    const pid = deterministicUuid(`pay:${rk}`);
    const mid = merchantIds[0]!;
    const cid = customersByMerchant[mid]![rk % customersByMerchant[mid]!.length]!;
    const score = 52 + (rk % 45);
    const level = score >= 75 ? 'highest' : 'elevated';
    riskScoreRows.push([
      deterministicUuid(`rscore:${rk}`),
      pid,
      mid,
      score,
      level,
      JSON.stringify(['Review high ticket (> ₹50,000)']),
      JSON.stringify({ velocity_1h: 2 + (rk % 6), failed_attempts_24h: rk % 3, new_device: rk % 2 === 0 }),
      JSON.stringify({ isolationForest: 0.74, logisticRegression: 0.81, randomForest: 0.85 }),
      'Elevated transaction velocity and ticket value compared to 30-day customer baseline.',
    ]);
    riskCaseRows.push([
      deterministicUuid(`rcase_risk:${rk}`),
      mid,
      pid,
      cid,
      score,
      level,
      rk < 80 ? 'pending_review' : rk < 130 ? 'approved' : rk < 170 ? 'declined' : 'escalated',
      rk >= 80 ? 'risk@kaverimerchant.in' : null,
    ]);
  }
  await batchInsert(
    'risk_scores',
    ['id', 'payment_id', 'merchant_id', 'score', 'risk_level', 'triggered_rules', 'signals', 'ml_scores', 'explanation'],
    riskScoreRows
  );
  await batchInsert(
    'risk_cases',
    ['id', 'merchant_id', 'payment_id', 'customer_id', 'risk_score', 'risk_level', 'review_status', 'assigned_analyst'],
    riskCaseRows
  );

  // 11. 2,000 Webhook Deliveries
  const whRows: unknown[][] = [];
  for (let w = 0; w < 2000; w++) {
    const mid = w < 700 ? merchantIds[0]! : merchantIds[w % merchantIds.length]!;
    const failed = w % 18 === 0;
    whRows.push([
      deterministicUuid(`whd:${w}`),
      mid,
      merchantWebhooks[mid]!,
      w % 4 === 0 ? 'refund.completed' : 'payment.captured',
      JSON.stringify({ 'Content-Type': 'application/json', 'X-LedgerPay-Signature': 't=1765000000,v1=[REDACTED]' }),
      JSON.stringify({ id: `evt_${w}`, sandbox: true }),
      failed ? 502 : 200,
      failed ? 'Bad Gateway' : '{"ok":true}',
      failed ? 3 : 1,
      failed ? 'failed' : 'delivered',
      new Date(now - (w % 60) * 3600000).toISOString(),
    ]);
  }
  await batchInsert(
    'webhook_deliveries',
    ['id', 'merchant_id', 'endpoint_id', 'event_type', 'request_headers', 'payload', 'response_status', 'response_body', 'attempt_count', 'status', 'created_at'],
    whRows
  );

  // 12. Initial Audit Logs
  await dbQuery(
    `INSERT INTO audit_logs (merchant_id, actor_user_id, actor_email, actor_role, action, resource_type, resource_id, correlation_id)
     VALUES ($1, $2, 'owner@kaverimerchant.in', 'merchant_owner', 'sandbox.seeded', 'merchant', $3, 'seed_init')`,
    [merchantIds[0], userIds['owner@kaverimerchant.in'], merchantIds[0]]
  );

  logger.info('Seeded deterministic dataset: 12 merchants, 500 customers, 10,000 payments, 25,000+ journal entries.');
}
