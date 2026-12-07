import { beforeAll, describe, expect, it } from 'vitest';

process.env.USE_PGLITE = 'true';
process.env.PGLITE_DATA_DIR = ':memory:';

import { dbQuery, runMigrations, withTransaction } from '../../apps/api/src/db/client.js';
import { seedDatabase } from '../../apps/api/src/db/seedLib.js';
import { createWallet, transferBetweenWallets } from '../../apps/api/src/services/walletService.js';
import { ensureMerchantChartOfAccounts, postLedgerTransaction } from '../../apps/api/src/services/ledgerService.js';

let merchantId = '';

beforeAll(async () => {
  await runMigrations();
  await seedDatabase({ forceReset: true });
  const m = await dbQuery<{ id: string }>('SELECT id FROM merchants LIMIT 1');
  merchantId = m.rows[0]!.id;
});

describe('Concurrent Wallet Transfer Safety', () => {
  it('prevents negative balances when 6 parallel withdrawals race against ₹1,000.00', async () => {
    const setup = await withTransaction(async (tx) => {
      const src = await createWallet(tx, {
        merchantId,
        name: 'Concurrency Source',
        walletType: 'operating',
        currency: 'INR',
      });
      const dst = await createWallet(tx, {
        merchantId,
        name: 'Concurrency Dest',
        walletType: 'escrow',
        currency: 'INR',
      });
      const coa = await ensureMerchantChartOfAccounts(tx, merchantId, 'INR');
      await postLedgerTransaction(tx, {
        merchantId,
        postingRef: `conc_fund:${src.id}`,
        reference: 'CONC-FUND',
        description: 'Fund wallet with 100000 minor units',
        currency: 'INR',
        entries: [
          { accountId: coa['psp:clearing']!, direction: 'debit', amountMinor: '100000' },
          { accountId: src.ledgerAccountId, direction: 'credit', amountMinor: '100000' },
        ],
      });
      return { src, dst };
    });

    const results = await Promise.allSettled(
      Array.from({ length: 6 }).map((_, idx) =>
        withTransaction((tx) =>
          transferBetweenWallets(tx, {
            merchantId,
            sourceWalletId: setup.src.id,
            destinationWalletId: setup.dst.id,
            amountMinor: '60000',
            currency: 'INR',
            reference: `RACE-${idx}`,
            correlationId: `conc_${idx}`,
          })
        )
      )
    );

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(5);

    const bal = await dbQuery<{ posted_minor: string }>(
      'SELECT posted_minor::text FROM account_balances WHERE account_id = $1',
      [setup.src.ledgerAccountId]
    );
    expect(BigInt(bal.rows[0]!.posted_minor)).toBe(40000n);
  });
});
