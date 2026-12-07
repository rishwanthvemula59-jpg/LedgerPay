import crypto from 'node:crypto';
import { toMinorBigInt, type CurrencyCode, type WalletRecord } from '@ledgerpay/shared-types';
import type { DbExecutor } from '../db/client.js';
import { AppError } from '../lib/errors.js';
import { postLedgerTransaction } from './ledgerService.js';
import { recordOutboxEvent } from './outboxService.js';

export async function createWallet(
  tx: DbExecutor,
  params: {
    merchantId: string;
    name: string;
    walletType: 'operating' | 'reserve' | 'escrow' | 'customer';
    currency: CurrencyCode;
    initialBalanceMinor?: string;
  }
): Promise<WalletRecord> {
  const code = `wallet:${params.walletType}:${crypto.randomBytes(3).toString('hex')}`;
  const accRes = await tx.query<{ id: string }>(
    `INSERT INTO accounts (merchant_id, code, name, category, normal_balance, currency, disallow_negative)
     VALUES ($1, $2, $3, 'liability', 'credit', $4, TRUE)
     RETURNING id`,
    [params.merchantId, code, params.name, params.currency]
  );
  const accountId = accRes.rows[0]!.id;

  await tx.query(
    `INSERT INTO account_balances (account_id, merchant_id, currency, posted_minor, pending_minor, reserved_minor)
     VALUES ($1, $2, $3, 0, 0, 0)`,
    [accountId, params.merchantId, params.currency]
  );

  const walletRes = await tx.query<{ id: string; updated_at: string }>(
    `INSERT INTO wallets (merchant_id, ledger_account_id, name, wallet_type, currency, status)
     VALUES ($1, $2, $3, $4, $5, 'active')
     RETURNING id, updated_at`,
    [params.merchantId, accountId, params.name, params.walletType, params.currency]
  );
  const walletId = walletRes.rows[0]!.id;

  return {
    id: walletId,
    merchantId: params.merchantId,
    name: params.name,
    walletType: params.walletType,
    currency: params.currency,
    availableMinor: '0',
    pendingMinor: '0',
    reservedMinor: '0',
    status: 'active',
    ledgerAccountId: accountId,
    updatedAt: new Date(walletRes.rows[0]!.updated_at).toISOString(),
  };
}

export async function transferBetweenWallets(
  tx: DbExecutor,
  params: {
    merchantId: string;
    sourceWalletId: string;
    destinationWalletId: string;
    amountMinor: string;
    currency: CurrencyCode;
    reference: string;
    idempotencyKey?: string;
    correlationId: string;
  }
) {
  if (params.sourceWalletId === params.destinationWalletId) {
    throw new AppError(400, 'invalid_request_error', 'same_wallet', 'Source and destination wallets must differ');
  }
  const amountBig = toMinorBigInt(params.amountMinor);
  if (amountBig <= 0n) {
    throw new AppError(400, 'invalid_request_error', 'invalid_amount', 'Transfer amount must be positive');
  }

  // Lock wallets in deterministic ascending UUID order to eliminate deadlocks
  const orderedIds = [params.sourceWalletId, params.destinationWalletId].sort();
  const wRes = await tx.query<{
    id: string;
    ledger_account_id: string;
    currency: CurrencyCode;
    status: string;
    posted_minor: string;
  }>(
    `SELECT w.id, w.ledger_account_id, w.currency, w.status, ab.posted_minor::text
     FROM wallets w
     JOIN account_balances ab ON ab.account_id = w.ledger_account_id
     WHERE w.merchant_id = $1 AND w.id = ANY($2::uuid[])
     ORDER BY w.id ASC
     FOR UPDATE`,
    [params.merchantId, orderedIds]
  );

  const src = wRes.rows.find((w) => w.id === params.sourceWalletId);
  const dst = wRes.rows.find((w) => w.id === params.destinationWalletId);
  if (!src || !dst) {
    throw new AppError(404, 'not_found_error', 'wallet_not_found', 'Source or destination wallet not found');
  }
  if (src.status === 'frozen' || dst.status === 'frozen') {
    throw new AppError(409, 'conflict_error', 'wallet_frozen', 'Cannot transfer involving a frozen wallet');
  }
  if (src.currency !== params.currency || dst.currency !== params.currency) {
    throw new AppError(400, 'invalid_request_error', 'currency_mismatch', 'Wallet currencies must match transfer currency');
  }

  const transferId = crypto.randomUUID();
  const ledgerTxId = await postLedgerTransaction(tx, {
    merchantId: params.merchantId,
    postingRef: `wallet_transfer:${transferId}`,
    idempotencyKey: params.idempotencyKey ?? null,
    reference: params.reference,
    description: `Internal wallet transfer (${params.reference})`,
    currency: params.currency,
    entries: [
      { accountId: src.ledger_account_id, direction: 'debit', amountMinor: amountBig.toString() },
      { accountId: dst.ledger_account_id, direction: 'credit', amountMinor: amountBig.toString() },
    ],
  });

  await tx.query(
    `INSERT INTO wallet_transfers (id, merchant_id, source_wallet_id, destination_wallet_id, amount_minor, currency, reference, status, ledger_transaction_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'completed', $8)`,
    [
      transferId,
      params.merchantId,
      src.id,
      dst.id,
      amountBig.toString(),
      params.currency,
      params.reference,
      ledgerTxId,
    ]
  );

  await recordOutboxEvent(tx, {
    merchantId: params.merchantId,
    eventType: 'wallet.balance_changed',
    aggregateType: 'wallet',
    aggregateId: src.id,
    correlationId: params.correlationId,
    payload: { transferId, sourceWalletId: src.id, destinationWalletId: dst.id, amountMinor: amountBig.toString() },
  });

  return { transferId, ledgerTransactionId: ledgerTxId, status: 'completed' };
}
