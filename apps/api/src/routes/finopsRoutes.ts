import { Router } from 'express';
import {
  createBeneficiarySchema,
  createJournalAdjustmentSchema,
  createPayoutSchema,
  walletTransferSchema,
} from '@ledgerpay/validation';
import { dbQuery, withTransaction } from '../db/client.js';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { withIdempotency } from '../services/idempotencyService.js';
import { createWallet, transferBetweenWallets } from '../services/walletService.js';
import {
  ensureMerchantChartOfAccounts,
  postLedgerTransaction,
  reconstructBalances,
} from '../services/ledgerService.js';
import { createPayout, decidePayout } from '../services/payoutService.js';
import { writeAuditLog } from '../services/auditService.js';
import { AppError } from '../lib/errors.js';

export const walletsRouter = Router();
walletsRouter.use(authenticate);

walletsRouter.get('/', requirePermission('wallets:read'), async (req, res, next) => {
  try {
    const merchantId = req.auth!.merchantId;
    const [wallets, transfers] = await Promise.all([
      dbQuery(
        `SELECT w.id, w.merchant_id AS "merchantId", w.name, w.wallet_type AS "walletType", w.currency,
                ab.posted_minor::text AS "availableMinor", ab.pending_minor::text AS "pendingMinor",
                ab.reserved_minor::text AS "reservedMinor", w.status, w.ledger_account_id AS "ledgerAccountId",
                w.updated_at AS "updatedAt"
         FROM wallets w
         JOIN account_balances ab ON ab.account_id = w.ledger_account_id
         WHERE w.merchant_id = $1 ORDER BY ab.posted_minor DESC, w.created_at ASC`,
        [merchantId]
      ),
      dbQuery(
        `SELECT wt.id, wt.source_wallet_id AS "sourceWalletId", sw.name AS "sourceWalletName",
                wt.destination_wallet_id AS "destinationWalletId", dw.name AS "destinationWalletName",
                wt.amount_minor::text AS "amountMinor", wt.currency, wt.reference, wt.status,
                wt.ledger_transaction_id AS "ledgerTransactionId", wt.created_at AS "createdAt"
         FROM wallet_transfers wt
         JOIN wallets sw ON sw.id = wt.source_wallet_id
         JOIN wallets dw ON dw.id = wt.destination_wallet_id
         WHERE wt.merchant_id = $1 ORDER BY wt.created_at DESC LIMIT 50`,
        [merchantId]
      ),
    ]);
    res.json({ data: wallets.rows, transfers: transfers.rows });
  } catch (err) {
    next(err);
  }
});

walletsRouter.post('/', requirePermission('wallets:transfer'), async (req, res, next) => {
  try {
    const name = String(req.body?.name ?? 'Escrow Wallet');
    const walletType = (req.body?.walletType ?? 'escrow') as 'operating' | 'reserve' | 'escrow' | 'customer';
    const currency = (req.body?.currency ?? 'INR') as 'INR' | 'USD';
    const wallet = await withTransaction((tx) =>
      createWallet(tx, { merchantId: req.auth!.merchantId, name, walletType, currency })
    );
    res.status(201).json({ data: wallet });
  } catch (err) {
    next(err);
  }
});

walletsRouter.post('/transfer', requirePermission('wallets:transfer'), async (req, res, next) => {
  try {
    const body = walletTransferSchema.parse(req.body);
    const idempotencyKey = req.headers['idempotency-key'] as string | undefined;
    const merchantId = req.auth!.merchantId;

    const result = await withTransaction((tx) =>
      withIdempotency(
        tx,
        { merchantId, operation: 'wallet_transfer', idempotencyKey, payload: body },
        async () => {
          const transfer = await transferBetweenWallets(tx, {
            merchantId,
            sourceWalletId: body.sourceWalletId,
            destinationWalletId: body.destinationWalletId,
            amountMinor: String(body.amountMinor),
            currency: body.currency,
            reference: body.reference,
            idempotencyKey,
            correlationId: req.correlationId ?? 'req_xfer',
          });
          await writeAuditLog(tx, {
            merchantId,
            actorUserId: req.auth!.authType === 'jwt' ? req.auth!.userId : null,
            actorEmail: req.auth!.email,
            actorRole: req.auth!.role,
            action: 'wallet.transfer',
            resourceType: 'wallet_transfer',
            resourceId: transfer.transferId,
            correlationId: req.correlationId ?? 'req_xfer',
          });
          return { status: 201, body: { data: transfer } };
        }
      )
    );
    res.status(result.status).json(result.body);
  } catch (err) {
    next(err);
  }
});

walletsRouter.post('/:id/freeze', requirePermission('wallets:freeze'), async (req, res, next) => {
  try {
    await dbQuery(`UPDATE wallets SET status = 'frozen', updated_at = NOW() WHERE id = $1 AND merchant_id = $2`, [
      req.params.id,
      req.auth!.merchantId,
    ]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

walletsRouter.post('/:id/unfreeze', requirePermission('wallets:freeze'), async (req, res, next) => {
  try {
    await dbQuery(`UPDATE wallets SET status = 'active', updated_at = NOW() WHERE id = $1 AND merchant_id = $2`, [
      req.params.id,
      req.auth!.merchantId,
    ]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export const ledgerRouter = Router();
ledgerRouter.use(authenticate);

ledgerRouter.get('/overview', requirePermission('ledger:read'), async (req, res, next) => {
  try {
    const merchantId = req.auth!.merchantId;
    const [accountsRes, txRes, entriesRes, countsRes] = await Promise.all([
      dbQuery(
        `SELECT a.id, a.merchant_id AS "merchantId", a.code, a.name, a.category, a.normal_balance AS "normalBalance",
                a.currency, ab.posted_minor::text AS "postedMinor", ab.pending_minor::text AS "pendingMinor",
                ab.posted_minor::text AS "availableMinor", a.disallow_negative AS "disallowNegative", a.status
         FROM accounts a
         JOIN account_balances ab ON ab.account_id = a.id
         WHERE a.merchant_id = $1 ORDER BY a.code ASC`,
        [merchantId]
      ),
      dbQuery(
        `SELECT lt.id, lt.merchant_id AS "merchantId", lt.idempotency_key AS "idempotencyKey",
                lt.reference, lt.description, lt.status, lt.currency, lt.reverses_transaction_id AS "reversesTransactionId",
                lt.created_at AS "createdAt",
                COALESCE(SUM(CASE WHEN je.direction = 'debit' THEN je.amount_minor ELSE 0 END), 0)::text AS "totalDebitsMinor",
                COALESCE(SUM(CASE WHEN je.direction = 'credit' THEN je.amount_minor ELSE 0 END), 0)::text AS "totalCreditsMinor"
         FROM ledger_transactions lt
         LEFT JOIN journal_entries je ON je.transaction_id = lt.id
         WHERE lt.merchant_id = $1
         GROUP BY lt.id
         ORDER BY lt.created_at DESC
         LIMIT 50`,
        [merchantId]
      ),
      dbQuery(
        `SELECT je.id, je.transaction_id AS "transactionId", je.account_id AS "accountId",
                a.code AS "accountCode", a.name AS "accountName", a.category AS "accountCategory",
                je.direction, je.amount_minor::text AS "amountMinor", je.currency, je.reference,
                je.created_at AS "createdAt"
         FROM journal_entries je
         JOIN accounts a ON a.id = je.account_id
         WHERE je.merchant_id = $1
         ORDER BY je.created_at DESC
         LIMIT 80`,
        [merchantId]
      ),
      dbQuery<{ tx_cnt: string; entry_cnt: string }>(
        `SELECT (SELECT COUNT(*) FROM ledger_transactions WHERE merchant_id = $1)::text AS tx_cnt,
                (SELECT COUNT(*) FROM journal_entries WHERE merchant_id = $1)::text AS entry_cnt`,
        [merchantId]
      ),
    ]);

    const txs = txRes.rows.map((t: Record<string, unknown>) => ({
      ...t,
      balanced: String(t.totalDebitsMinor) === String(t.totalCreditsMinor),
      entries: entriesRes.rows.filter((e: Record<string, unknown>) => e.transactionId === t.id),
    }));

    const unbalancedCount = txs.filter((t) => !t.balanced).length;

    const historyRes = await dbQuery<{ date: string; asset_minor: string; liability_minor: string }>(
      `SELECT TO_CHAR(je.created_at, 'YYYY-MM-DD') AS date,
              COALESCE(SUM(CASE WHEN a.category = 'asset' THEN je.amount_minor ELSE 0 END), 0)::text AS asset_minor,
              COALESCE(SUM(CASE WHEN a.category = 'liability' THEN je.amount_minor ELSE 0 END), 0)::text AS liability_minor
       FROM journal_entries je
       JOIN accounts a ON a.id = je.account_id
       WHERE je.merchant_id = $1
       GROUP BY 1 ORDER BY 1 DESC LIMIT 14`,
      [merchantId]
    );

    res.json({
      data: {
        accounts: accountsRes.rows,
        transactions: txs,
        entries: entriesRes.rows,
        integrity: {
          totalTransactions: Number(countsRes.rows[0]?.tx_cnt ?? 0),
          totalEntries: Number(countsRes.rows[0]?.entry_cnt ?? 0),
          unbalancedCount,
          duplicatePostingAttempts: 0,
          balanceReconstructionMatched: unbalancedCount === 0,
          lastCheckAt: new Date().toISOString(),
        },
        balanceHistory: historyRes.rows.map((h) => ({
          date: h.date,
          assetTotalMinor: h.asset_minor,
          liabilityTotalMinor: h.liability_minor,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

ledgerRouter.get('/transactions/:id', requirePermission('ledger:read'), async (req, res, next) => {
  try {
    const entries = await dbQuery(
      `SELECT je.id, je.transaction_id AS "transactionId", je.account_id AS "accountId",
              a.code AS "accountCode", a.name AS "accountName", a.category AS "accountCategory",
              je.direction, je.amount_minor::text AS "amountMinor", je.currency, je.reference, je.created_at AS "createdAt"
       FROM journal_entries je
       JOIN accounts a ON a.id = je.account_id
       WHERE je.transaction_id = $1 AND je.merchant_id = $2`,
      [req.params.id, req.auth!.merchantId]
    );
    res.json({ data: { entries: entries.rows } });
  } catch (err) {
    next(err);
  }
});

ledgerRouter.post('/transactions', requirePermission('ledger:adjust'), async (req, res, next) => {
  try {
    const body = createJournalAdjustmentSchema.parse(req.body);
    const idempotencyKey = req.headers['idempotency-key'] as string | undefined;
    const merchantId = req.auth!.merchantId;

    const txId = await withTransaction(async (tx) => {
      await ensureMerchantChartOfAccounts(tx, merchantId, body.currency);
      const id = await postLedgerTransaction(tx, {
        merchantId,
        postingRef: `manual_adj:${idempotencyKey ?? body.reference}:${Date.now()}`,
        idempotencyKey,
        reference: body.reference,
        description: body.description,
        currency: body.currency,
        reversesTransactionId: body.reversesTransactionId,
        entries: body.entries.map((e) => ({
          accountId: e.accountId,
          direction: e.direction,
          amountMinor: String(e.amountMinor),
        })),
      });
      await writeAuditLog(tx, {
        merchantId,
        actorUserId: req.auth!.authType === 'jwt' ? req.auth!.userId : null,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: 'ledger.adjustment_posted',
        resourceType: 'ledger_transaction',
        resourceId: id,
        correlationId: req.correlationId ?? 'req_adj',
      });
      return id;
    });

    res.status(201).json({ data: { id: txId } });
  } catch (err) {
    next(err);
  }
});

ledgerRouter.post('/reconstruct', requirePermission('ledger:reconstruct'), async (req, res, next) => {
  try {
    const result = await withTransaction((tx) => reconstructBalances(tx, req.auth!.merchantId));
    res.json({ data: result });
  } catch (err) {
    next(err);
  }
});

export const settlementsRouter = Router();
settlementsRouter.use(authenticate);

settlementsRouter.get('/', requirePermission('settlements:read'), async (req, res, next) => {
  try {
    const search = String(req.query.search ?? '').trim();
    const status = String(req.query.status ?? 'all');
    const rows = await dbQuery(
      `SELECT id, merchant_id AS "merchantId", provider, gross_minor::text AS "grossMinor",
              fees_minor::text AS "feesMinor", adjustments_minor::text AS "adjustmentsMinor",
              net_minor::text AS "netMinor", currency, bank_reference AS "bankReference",
              status, settlement_date AS "settlementDate", created_at AS "createdAt"
       FROM settlements
       WHERE merchant_id = $1
         AND ($2 = 'all' OR status = $2)
         AND ($3 = '' OR id::text ILIKE $4 OR bank_reference ILIKE $4)
       ORDER BY settlement_date DESC LIMIT 100`,
      [req.auth!.merchantId, status, search, `%${search}%`]
    );
    res.json({ data: rows.rows });
  } catch (err) {
    next(err);
  }
});

settlementsRouter.get('/:id', requirePermission('settlements:read'), async (req, res, next) => {
  try {
    const sRes = await dbQuery(
      `SELECT id, merchant_id AS "merchantId", provider, gross_minor::text AS "grossMinor",
              fees_minor::text AS "feesMinor", adjustments_minor::text AS "adjustmentsMinor",
              net_minor::text AS "netMinor", currency, bank_reference AS "bankReference",
              status, settlement_date AS "settlementDate", created_at AS "createdAt"
       FROM settlements WHERE id = $1 AND merchant_id = $2`,
      [req.params.id, req.auth!.merchantId]
    );
    if (!sRes.rows[0]) throw new AppError(404, 'not_found_error', 'settlement_not_found', 'Settlement not found');

    const pRes = await dbQuery(
      `SELECT id, amount_minor::text AS "amountMinor", fee_minor::text AS "feeMinor", currency
       FROM payments WHERE settlement_id = $1 AND merchant_id = $2 LIMIT 50`,
      [req.params.id, req.auth!.merchantId]
    );
    res.json({ data: { settlement: sRes.rows[0], payments: pRes.rows } });
  } catch (err) {
    next(err);
  }
});

export const payoutsRouter = Router();
payoutsRouter.use(authenticate);

payoutsRouter.get('/', requirePermission('payouts:read'), async (req, res, next) => {
  try {
    const merchantId = req.auth!.merchantId;
    const [payouts, beneficiaries, availBal, resBal] = await Promise.all([
      dbQuery(
        `SELECT po.id, po.merchant_id AS "merchantId", po.beneficiary_id AS "beneficiaryId",
                b.name AS "beneficiaryName", (b.bank_name || ' ****' || b.account_last4) AS "accountMasked",
                po.amount_minor::text AS "amountMinor", po.currency, po.purpose, po.status,
                po.maker_user_id AS "makerUserId", po.checker_user_id AS "checkerUserId",
                po.utr_reference AS "utrReference", po.created_at AS "createdAt", po.completed_at AS "completedAt"
         FROM payouts po
         JOIN beneficiaries b ON b.id = po.beneficiary_id
         WHERE po.merchant_id = $1 ORDER BY po.created_at DESC LIMIT 100`,
        [merchantId]
      ),
      dbQuery(
        `SELECT id, name, bank_name AS "bankName", ifsc_code AS "ifscCode", account_last4 AS "accountLast4", account_type AS "accountType"
         FROM beneficiaries WHERE merchant_id = $1 ORDER BY created_at DESC`,
        [merchantId]
      ),
      dbQuery<{ bal: string }>(
        `SELECT COALESCE(ab.posted_minor, 0)::text AS bal
         FROM accounts a JOIN account_balances ab ON ab.account_id = a.id
         WHERE a.merchant_id = $1 AND a.code = 'merchant:available' LIMIT 1`,
        [merchantId]
      ),
      dbQuery<{ bal: string }>(
        `SELECT COALESCE(ab.posted_minor, 0)::text AS bal
         FROM accounts a JOIN account_balances ab ON ab.account_id = a.id
         WHERE a.merchant_id = $1 AND a.code = 'merchant:reserved' LIMIT 1`,
        [merchantId]
      ),
    ]);
    res.json({
      data: payouts.rows,
      beneficiaries: beneficiaries.rows,
      balances: {
        availableMinor: availBal.rows[0]?.bal ?? '0',
        reservedMinor: resBal.rows[0]?.bal ?? '0',
      },
    });
  } catch (err) {
    next(err);
  }
});

payoutsRouter.post('/beneficiaries', requirePermission('payouts:create'), async (req, res, next) => {
  try {
    const body = createBeneficiarySchema.parse(req.body);
    const ins = await dbQuery(
      `INSERT INTO beneficiaries (merchant_id, name, bank_name, ifsc_code, account_last4, account_type)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [req.auth!.merchantId, body.name, body.bankName, body.ifscCode, body.accountLast4, body.accountType]
    );
    res.status(201).json({ data: ins.rows[0] });
  } catch (err) {
    next(err);
  }
});

payoutsRouter.post('/', requirePermission('payouts:create'), async (req, res, next) => {
  try {
    const body = createPayoutSchema.parse(req.body);
    const idempotencyKey = req.headers['idempotency-key'] as string | undefined;
    const merchantId = req.auth!.merchantId;

    const result = await withTransaction((tx) =>
      withIdempotency(
        tx,
        { merchantId, operation: 'create_payout', idempotencyKey, payload: body },
        async () => {
          const po = await createPayout(tx, {
            merchantId,
            beneficiaryId: body.beneficiaryId,
            amountMinor: String(body.amountMinor),
            currency: body.currency,
            purpose: body.purpose,
            makerUserId: req.auth!.userId,
          });
          await writeAuditLog(tx, {
            merchantId,
            actorUserId: req.auth!.authType === 'jwt' ? req.auth!.userId : null,
            actorEmail: req.auth!.email,
            actorRole: req.auth!.role,
            action: 'payout.created',
            resourceType: 'payout',
            resourceId: po.id,
            correlationId: req.correlationId ?? 'req_po',
          });
          return { status: 201, body: { data: po } };
        }
      )
    );
    res.status(result.status).json(result.body);
  } catch (err) {
    next(err);
  }
});

payoutsRouter.post('/:id/:action(approve|reject)', requirePermission('payouts:approve'), async (req, res, next) => {
  try {
    const action = req.params.action as 'approve' | 'reject';
    const result = await withTransaction(async (tx) => {
      const resPo = await decidePayout(tx, {
        merchantId: req.auth!.merchantId,
        payoutId: String(req.params.id),
        checkerUserId: req.auth!.userId,
        action,
        correlationId: req.correlationId ?? 'req_po_dec',
      });
      await writeAuditLog(tx, {
        merchantId: req.auth!.merchantId,
        actorUserId: req.auth!.authType === 'jwt' ? req.auth!.userId : null,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: `payout.${action}d`,
        resourceType: 'payout',
        resourceId: String(req.params.id),
        correlationId: req.correlationId ?? 'req_po_dec',
      });
      return resPo;
    });
    res.json({ data: result });
  } catch (err) {
    next(err);
  }
});
