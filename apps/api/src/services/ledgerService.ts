import type { CurrencyCode } from '@ledgerpay/shared-types';
import type { DbExecutor } from '../db/client.js';
import { ledgerPostingsTotal } from '../lib/metrics.js';

export interface LedgerEntrySpec {
  accountId: string;
  direction: 'debit' | 'credit';
  amountMinor: string;
}

const DEFAULT_ACCOUNTS = [
  { code: 'psp:clearing', name: 'PSP Acquirer Clearing', category: 'asset', normalBalance: 'debit', disallowNegative: false },
  { code: 'merchant:available', name: 'Merchant Operating Available', category: 'liability', normalBalance: 'credit', disallowNegative: true },
  { code: 'merchant:pending', name: 'Merchant Pending Settlement', category: 'liability', normalBalance: 'credit', disallowNegative: false },
  { code: 'merchant:reserved', name: 'Merchant Payout Reserve', category: 'liability', normalBalance: 'credit', disallowNegative: true },
  { code: 'platform:fees:revenue', name: 'Platform Processing Fees', category: 'revenue', normalBalance: 'credit', disallowNegative: false },
  { code: 'merchant:refunds:expense', name: 'Refunds & Reversals', category: 'expense', normalBalance: 'debit', disallowNegative: false },
] as const;

export async function ensureMerchantChartOfAccounts(
  tx: DbExecutor,
  merchantId: string,
  currency: CurrencyCode
): Promise<Record<string, string>> {
  const map: Record<string, string> = {};

  for (const spec of DEFAULT_ACCOUNTS) {
    const existing = await tx.query<{ id: string }>(
      'SELECT id FROM accounts WHERE merchant_id = $1 AND code = $2 AND currency = $3',
      [merchantId, spec.code, currency]
    );
    let accountId = existing.rows[0]?.id;
    if (!accountId) {
      const inserted = await tx.query<{ id: string }>(
        `INSERT INTO accounts (merchant_id, code, name, category, normal_balance, currency, disallow_negative)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [merchantId, spec.code, spec.name, spec.category, spec.normalBalance, currency, spec.disallowNegative]
      );
      accountId = inserted.rows[0]!.id;
      await tx.query(
        `INSERT INTO account_balances (account_id, merchant_id, currency, posted_minor, pending_minor, reserved_minor)
         VALUES ($1, $2, $3, 0, 0, 0)
         ON CONFLICT (account_id) DO NOTHING`,
        [accountId, merchantId, currency]
      );
    }
    map[spec.code] = accountId;
  }

  return map;
}

export async function postLedgerTransaction(
  tx: DbExecutor,
  input: {
    merchantId: string;
    postingRef: string;
    idempotencyKey?: string | null;
    reference: string;
    description: string;
    currency: CurrencyCode;
    entries: LedgerEntrySpec[];
    reversesTransactionId?: string | null;
  }
): Promise<string> {
  const res = await tx.query<{ tx_id: string }>(
    `SELECT post_ledger_transaction($1::uuid, $2::text, $3::text, $4::text, $5::text, $6::text, $7::jsonb, $8::uuid) AS tx_id`,
    [
      input.merchantId,
      input.postingRef,
      input.idempotencyKey ?? null,
      input.reference,
      input.description,
      input.currency,
      JSON.stringify(input.entries),
      input.reversesTransactionId ?? null,
    ]
  );
  ledgerPostingsTotal.inc({ currency: input.currency, status: 'posted' });
  return res.rows[0]!.tx_id;
}

export async function reconstructBalances(tx: DbExecutor, merchantId: string) {
  const res = await tx.query<{
    account_id: string;
    stored_minor: string;
    reconstructed_minor: string;
    matched: boolean;
  }>('SELECT * FROM reconstruct_merchant_balances($1::uuid)', [merchantId]);

  let mismatched = 0;
  for (const row of res.rows) {
    if (!row.matched) {
      mismatched += 1;
      await tx.query(
        'UPDATE account_balances SET posted_minor = $1, updated_at = NOW() WHERE account_id = $2',
        [row.reconstructed_minor, row.account_id]
      );
    }
  }
  return {
    verifiedAccounts: res.rows.length,
    mismatchedAccounts: mismatched,
  };
}
