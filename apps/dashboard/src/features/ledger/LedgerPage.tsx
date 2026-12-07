import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, RefreshCw, Plus, ShieldCheck } from 'lucide-react';
import {
  decimalStringToMinor,
  type JournalEntryRecord,
  type LedgerAccountRecord,
  type LedgerTransactionRecord,
} from '@ledgerpay/shared-types';
import {
  PageHeader,
  MetricCard,
  StatusBadge,
  CurrencyAmount,
  LoadingSkeleton,
  ErrorState,
  ConfirmationDialog,
  DetailDrawer,
  PermissionGuard,
} from '@ledgerpay/ui';
import { apiRequest, newIdempotencyKey } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.js';
import { useToast } from '../../components/ToastProvider.js';

const LEDGER_TABS = [
  'Overview',
  'Accounts',
  'Journal Transactions',
  'Journal Entries',
  'Balance History',
  'Integrity Checks',
] as const;

interface LedgerOverviewData {
  accounts: LedgerAccountRecord[];
  transactions: LedgerTransactionRecord[];
  entries: JournalEntryRecord[];
  integrity: {
    totalTransactions: number;
    totalEntries: number;
    unbalancedCount: number;
    duplicatePostingAttempts: number;
    balanceReconstructionMatched: boolean;
    lastCheckAt: string;
  };
  balanceHistory: Array<{ date: string; assetTotalMinor: string; liabilityTotalMinor: string }>;
}

export function LedgerPage() {
  const { activeMerchant, activeRole } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<(typeof LEDGER_TABS)[number]>('Overview');
  const [selectedTx, setSelectedTx] = useState<LedgerTransactionRecord | null>(null);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [reconstructing, setReconstructing] = useState(false);

  const [adjForm, setAdjForm] = useState({
    debitAccountId: '',
    creditAccountId: '',
    amountMajor: '500.00',
    reference: `ADJ-${Date.now().toString().slice(-6)}`,
    description: 'Manual sandbox reconciliation adjustment entry',
  });

  const ledgerQuery = useQuery({
    queryKey: ['ledger-overview', activeMerchant?.id],
    queryFn: () => apiRequest<{ data: LedgerOverviewData }>('/ledger/overview'),
    enabled: Boolean(activeMerchant?.id),
  });

  const data = ledgerQuery.data?.data;

  async function handleReconstruct() {
    setReconstructing(true);
    try {
      const res = await apiRequest<{ data: { verifiedAccounts: number; mismatchedAccounts: number } }>(
        '/ledger/reconstruct',
        { method: 'POST' }
      );
      await queryClient.invalidateQueries({ queryKey: ['ledger-overview'] });
      pushToast({
        title: 'Balance reconstruction verified',
        description: `Verified ${res.data.verifiedAccounts} accounts (${res.data.mismatchedAccounts} mismatches).`,
        tone: res.data.mismatchedAccounts === 0 ? 'success' : 'error',
      });
    } catch (err) {
      pushToast({ title: 'Reconstruction failed', description: err instanceof Error ? err.message : 'Error', tone: 'error' });
    } finally {
      setReconstructing(false);
    }
  }

  async function handlePostAdjustment() {
    const debitAcc = adjForm.debitAccountId || data?.accounts[0]?.id;
    const creditAcc = adjForm.creditAccountId || data?.accounts[1]?.id;
    if (!debitAcc || !creditAcc) return;
    setReconstructing(true);
    try {
      const minor = decimalStringToMinor(adjForm.amountMajor).toString();
      await apiRequest('/ledger/transactions', {
        method: 'POST',
        idempotencyKey: newIdempotencyKey('adj'),
        body: {
          reference: adjForm.reference,
          description: adjForm.description,
          currency: activeMerchant?.defaultCurrency ?? 'INR',
          entries: [
            { accountId: debitAcc, direction: 'debit', amountMinor: minor },
            { accountId: creditAcc, direction: 'credit', amountMinor: minor },
          ],
        },
      });
      setAdjustOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['ledger-overview'] });
      pushToast({ title: 'Balanced adjustment transaction posted', tone: 'success' });
    } catch (err) {
      pushToast({ title: 'Posting rejected', description: err instanceof Error ? err.message : 'Error', tone: 'error' });
    } finally {
      setReconstructing(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Financial Ledger"
        description="Immutable double-entry accounting system. Corrections require reversal or adjustment postings."
        actions={
          <>
            <PermissionGuard role={activeRole} permission="ledger:reconstruct">
              <button
                type="button"
                disabled={reconstructing}
                onClick={() => void handleReconstruct()}
                className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-[#CBD5E1] bg-[#FFFFFF] px-3 text-[13px] font-medium text-[#172B4D] hover:bg-[#F8FAFC]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${reconstructing ? 'animate-spin' : ''}`} />
                Reconstruct Balances
              </button>
            </PermissionGuard>
            <PermissionGuard role={activeRole} permission="ledger:adjust">
              <button
                type="button"
                onClick={() => {
                  setAdjForm((f) => ({
                    ...f,
                    debitAccountId: data?.accounts[0]?.id ?? '',
                    creditAccountId: data?.accounts[1]?.id ?? '',
                  }));
                  setAdjustOpen(true);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-[6px] bg-[#2563EB] px-3.5 text-[13px] font-medium text-white hover:bg-[#1D4ED8]"
              >
                <Plus className="h-4 w-4" /> Post Adjustment
              </button>
            </PermissionGuard>
          </>
        }
      />

      <div className="flex flex-wrap gap-1 border-b border-[#E2E8F0]">
        {LEDGER_TABS.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`border-b-2 px-3 py-2 text-[13px] font-medium ${
              tab === t ? 'border-[#2563EB] text-[#2563EB]' : 'border-transparent text-[#64748B] hover:text-[#172B4D]'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {ledgerQuery.isLoading ? (
        <LoadingSkeleton rows={7} />
      ) : ledgerQuery.isError || !data ? (
        <ErrorState message="We couldn't load ledger records." onRetry={() => void ledgerQuery.refetch()} />
      ) : (
        <>
          {tab === 'Overview' && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <MetricCard label="Journal Transactions" value={data.integrity.totalTransactions.toLocaleString('en-IN')} />
                <MetricCard label="Immutable Journal Entries" value={data.integrity.totalEntries.toLocaleString('en-IN')} />
                <MetricCard
                  label="Unbalanced Postings"
                  value={data.integrity.unbalancedCount}
                  footer={data.integrity.unbalancedCount === 0 ? 'Debits == Credits verified' : 'Attention required'}
                />
                <MetricCard
                  label="Balance Reconstruction"
                  value={data.integrity.balanceReconstructionMatched ? 'Matched' : 'Drift'}
                  footer={`Last checked ${new Date(data.integrity.lastCheckAt).toLocaleTimeString('en-IN')}`}
                />
              </div>

              <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] overflow-hidden">
                <div className="border-b border-[#E2E8F0] px-4 py-3 flex items-center justify-between">
                  <h2 className="text-[15px] font-semibold">Recent Journal Transactions</h2>
                  <span className="inline-flex items-center gap-1.5 text-[12px] text-[#16865C]">
                    <ShieldCheck className="h-4 w-4" /> Immutable Append-Only Log
                  </span>
                </div>
                <table className="w-full text-left text-[13px]">
                  <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] text-[#64748B]">
                    <tr>
                      <th className="px-4 py-2.5">Reference</th>
                      <th className="px-4 py-2.5">Description</th>
                      <th className="px-4 py-2.5 text-right">Total Debits</th>
                      <th className="px-4 py-2.5 text-right">Total Credits</th>
                      <th className="px-4 py-2.5">Integrity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {data.transactions.slice(0, 12).map((tx) => (
                      <tr
                        key={tx.id}
                        onClick={() => setSelectedTx(tx)}
                        className="h-[44px] cursor-pointer hover:bg-[#F8FAFC]"
                      >
                        <td className="px-4 py-2 font-mono text-[12px] text-[#2563EB]">{tx.reference}</td>
                        <td className="px-4 py-2 max-w-xs truncate">{tx.description}</td>
                        <td className="px-4 py-2 text-right">
                          <CurrencyAmount minorAmount={tx.totalDebitsMinor} currency={tx.currency} />
                        </td>
                        <td className="px-4 py-2 text-right">
                          <CurrencyAmount minorAmount={tx.totalCreditsMinor} currency={tx.currency} />
                        </td>
                        <td className="px-4 py-2">
                          <StatusBadge status={tx.balanced ? 'posted' : 'failed'} label={tx.balanced ? 'Balanced' : 'Unbalanced'} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'Accounts' && (
            <div className="overflow-x-auto rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF]">
              <table className="w-full text-left text-[13px]">
                <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] text-[#64748B]">
                  <tr>
                    <th className="px-4 py-2.5">Account Code</th>
                    <th className="px-4 py-2.5">Account Name</th>
                    <th className="px-4 py-2.5">Category</th>
                    <th className="px-4 py-2.5">Normal Balance</th>
                    <th className="px-4 py-2.5 text-right">Posted Balance</th>
                    <th className="px-4 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {data.accounts.map((acc) => (
                    <tr key={acc.id} className="h-[44px] hover:bg-[#F8FAFC]">
                      <td className="px-4 py-2 font-mono text-[12px]">{acc.code}</td>
                      <td className="px-4 py-2 font-medium">{acc.name}</td>
                      <td className="px-4 py-2 capitalize text-[#64748B]">{acc.category}</td>
                      <td className="px-4 py-2 capitalize text-[#64748B]">{acc.normalBalance}</td>
                      <td className="px-4 py-2 text-right">
                        <CurrencyAmount minorAmount={acc.postedMinor} currency={acc.currency} />
                      </td>
                      <td className="px-4 py-2"><StatusBadge status={acc.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'Journal Transactions' && (
            <div className="overflow-x-auto rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF]">
              <table className="w-full text-left text-[13px]">
                <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] text-[#64748B]">
                  <tr>
                    <th className="px-4 py-2.5">Transaction ID</th>
                    <th className="px-4 py-2.5">Reference</th>
                    <th className="px-4 py-2.5">Description</th>
                    <th className="px-4 py-2.5 text-right">Debits</th>
                    <th className="px-4 py-2.5 text-right">Credits</th>
                    <th className="px-4 py-2.5">Balanced</th>
                    <th className="px-4 py-2.5">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {data.transactions.map((tx) => (
                    <tr key={tx.id} onClick={() => setSelectedTx(tx)} className="h-[46px] cursor-pointer hover:bg-[#F8FAFC]">
                      <td className="px-4 py-2 font-mono text-[12px] text-[#2563EB]">{tx.id.slice(0, 14)}…</td>
                      <td className="px-4 py-2 font-mono text-[12px]">{tx.reference}</td>
                      <td className="px-4 py-2 max-w-xs truncate">{tx.description}</td>
                      <td className="px-4 py-2 text-right"><CurrencyAmount minorAmount={tx.totalDebitsMinor} currency={tx.currency} /></td>
                      <td className="px-4 py-2 text-right"><CurrencyAmount minorAmount={tx.totalCreditsMinor} currency={tx.currency} /></td>
                      <td className="px-4 py-2">
                        <StatusBadge status={tx.balanced ? 'posted' : 'failed'} label={tx.balanced ? 'Balanced' : 'Unbalanced'} />
                      </td>
                      <td className="px-4 py-2 text-[12px] text-[#64748B]">{new Date(tx.createdAt).toLocaleString('en-IN')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'Journal Entries' && (
            <div className="overflow-x-auto rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF]">
              <table className="w-full text-left text-[13px]">
                <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] text-[#64748B]">
                  <tr>
                    <th className="px-4 py-2.5">Account</th>
                    <th className="px-4 py-2.5">Type</th>
                    <th className="px-4 py-2.5 text-right">Debit</th>
                    <th className="px-4 py-2.5 text-right">Credit</th>
                    <th className="px-4 py-2.5">Currency</th>
                    <th className="px-4 py-2.5">Reference</th>
                    <th className="px-4 py-2.5">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {data.entries.map((e) => (
                    <tr key={e.id} className="h-[44px] hover:bg-[#F8FAFC]">
                      <td className="px-4 py-2">
                        <p className="font-medium">{e.accountName}</p>
                        <p className="font-mono text-[11px] text-[#64748B]">{e.accountCode}</p>
                      </td>
                      <td className="px-4 py-2 capitalize text-[#64748B]">{e.accountCategory}</td>
                      <td className="px-4 py-2 text-right">
                        {e.direction === 'debit' ? <CurrencyAmount minorAmount={e.amountMinor} currency={e.currency} /> : '—'}
                      </td>
                      <td className="px-4 py-2 text-right">
                        {e.direction === 'credit' ? <CurrencyAmount minorAmount={e.amountMinor} currency={e.currency} /> : '—'}
                      </td>
                      <td className="px-4 py-2 text-[12px]">{e.currency}</td>
                      <td className="px-4 py-2 font-mono text-[12px] text-[#64748B]">{e.reference}</td>
                      <td className="px-4 py-2 text-[12px] text-[#64748B]">{new Date(e.createdAt).toLocaleString('en-IN')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'Balance History' && (
            <div className="overflow-x-auto rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF]">
              <table className="w-full text-left text-[13px]">
                <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] text-[#64748B]">
                  <tr>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5 text-right">Cumulative Asset Movement</th>
                    <th className="px-4 py-2.5 text-right">Cumulative Liability Movement</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {data.balanceHistory.map((b) => (
                    <tr key={b.date} className="h-[44px]">
                      <td className="px-4 py-2 font-mono text-[12px]">{b.date}</td>
                      <td className="px-4 py-2 text-right">
                        <CurrencyAmount minorAmount={b.assetTotalMinor} currency={activeMerchant?.defaultCurrency ?? 'INR'} />
                      </td>
                      <td className="px-4 py-2 text-right">
                        <CurrencyAmount minorAmount={b.liabilityTotalMinor} currency={activeMerchant?.defaultCurrency ?? 'INR'} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'Integrity Checks' && (
            <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-5 space-y-4">
              <div className="flex items-center gap-2.5 text-[#16865C]">
                <CheckCircle2 className="h-5 w-5" />
                <h2 className="text-[16px] font-semibold">Double-Entry & Reconstruction Verification</h2>
              </div>
              <dl className="grid gap-3 sm:grid-cols-2 text-[13px]">
                <div className="rounded-[6px] border border-[#E2E8F0] p-3">
                  <dt className="text-[#64748B]">Total Journal Transactions</dt>
                  <dd className="mt-1 text-[18px] font-semibold">{data.integrity.totalTransactions}</dd>
                </div>
                <div className="rounded-[6px] border border-[#E2E8F0] p-3">
                  <dt className="text-[#64748B]">Total Journal Entries</dt>
                  <dd className="mt-1 text-[18px] font-semibold">{data.integrity.totalEntries}</dd>
                </div>
                <div className="rounded-[6px] border border-[#E2E8F0] p-3">
                  <dt className="text-[#64748B]">Unbalanced Currency Totals</dt>
                  <dd className="mt-1 text-[18px] font-semibold text-[#16865C]">{data.integrity.unbalancedCount}</dd>
                </div>
                <div className="rounded-[6px] border border-[#E2E8F0] p-3">
                  <dt className="text-[#64748B]">Duplicate Posting Attempts Blocked</dt>
                  <dd className="mt-1 text-[18px] font-semibold">{data.integrity.duplicatePostingAttempts}</dd>
                </div>
              </dl>
            </div>
          )}
        </>
      )}

      {/* Journal Transaction Detail Drawer */}
      <DetailDrawer
        open={Boolean(selectedTx)}
        title={`Journal Transaction · ${selectedTx?.reference ?? ''}`}
        subtitle={selectedTx?.id}
        onClose={() => setSelectedTx(null)}
      >
        {selectedTx && (
          <div className="space-y-4 text-[13px]">
            <p className="text-[#64748B]">{selectedTx.description}</p>
            <table className="w-full text-left text-[12px] border border-[#E2E8F0]">
              <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
                <tr>
                  <th className="px-3 py-2">Account</th>
                  <th className="px-3 py-2 text-right">Debit</th>
                  <th className="px-3 py-2 text-right">Credit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {selectedTx.entries.map((e) => (
                  <tr key={e.id}>
                    <td className="px-3 py-2">
                      <p className="font-medium">{e.accountName}</p>
                      <p className="font-mono text-[11px] text-[#64748B]">{e.accountCode}</p>
                    </td>
                    <td className="px-3 py-2 text-right">
                      {e.direction === 'debit' ? <CurrencyAmount minorAmount={e.amountMinor} currency={e.currency} /> : '—'}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {e.direction === 'credit' ? <CurrencyAmount minorAmount={e.amountMinor} currency={e.currency} /> : '—'}
                    </td>
                  </tr>
                ))}
                <tr className="bg-[#F8FAFC] font-semibold">
                  <td className="px-3 py-2">Totals</td>
                  <td className="px-3 py-2 text-right"><CurrencyAmount minorAmount={selectedTx.totalDebitsMinor} currency={selectedTx.currency} /></td>
                  <td className="px-3 py-2 text-right"><CurrencyAmount minorAmount={selectedTx.totalCreditsMinor} currency={selectedTx.currency} /></td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </DetailDrawer>

      {/* Post Adjustment Modal */}
      <ConfirmationDialog
        open={adjustOpen}
        title="Post Double-Entry Adjustment"
        description="Creates a new balanced ledger transaction. Existing journal entries are immutable and never overwritten."
        confirmLabel="Post Journal Transaction"
        loading={reconstructing}
        onCancel={() => setAdjustOpen(false)}
        onConfirm={() => void handlePostAdjustment()}
      >
        <div className="space-y-3">
          <div>
            <label className="block text-[12px] font-medium">Debit Account</label>
            <select
              value={adjForm.debitAccountId}
              onChange={(e) => setAdjForm({ ...adjForm, debitAccountId: e.target.value })}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-2 text-[13px]"
            >
              {data?.accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.name} ({a.code})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[12px] font-medium">Credit Account</label>
            <select
              value={adjForm.creditAccountId}
              onChange={(e) => setAdjForm({ ...adjForm, creditAccountId: e.target.value })}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-2 text-[13px]"
            >
              {data?.accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.name} ({a.code})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[12px] font-medium">Amount ({activeMerchant?.defaultCurrency ?? 'INR'})</label>
            <input
              value={adjForm.amountMajor}
              onChange={(e) => setAdjForm({ ...adjForm, amountMajor: e.target.value })}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium">Description</label>
            <input
              value={adjForm.description}
              onChange={(e) => setAdjForm({ ...adjForm, description: e.target.value })}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
            />
          </div>
        </div>
      </ConfirmationDialog>
    </div>
  );
}
