import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRightLeft, Download, Lock, Plus, Unlock } from 'lucide-react';
import { decimalStringToMinor, type JournalEntryRecord, type WalletRecord } from '@ledgerpay/shared-types';
import {
  PageHeader,
  StatusBadge,
  CurrencyAmount,
  LoadingSkeleton,
  ErrorState,
  EmptyState,
  ConfirmationDialog,
  DetailDrawer,
  PermissionGuard,
} from '@ledgerpay/ui';
import { apiRequest, newIdempotencyKey } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.js';
import { useToast } from '../../components/ToastProvider.js';

interface WalletTransferItem {
  id: string;
  sourceWalletId: string;
  sourceWalletName: string;
  destinationWalletId: string;
  destinationWalletName: string;
  amountMinor: string;
  currency: 'INR' | 'USD';
  reference: string;
  status: string;
  ledgerTransactionId: string;
  createdAt: string;
}

export function WalletsPage() {
  const { activeMerchant, activeRole } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const [createOpen, setCreateOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [freezeTarget, setFreezeTarget] = useState<WalletRecord | null>(null);
  const [selectedTransfer, setSelectedTransfer] = useState<WalletTransferItem | null>(null);
  const [saving, setSaving] = useState(false);

  const [newWalletName, setNewWalletName] = useState('Escrow Settlement Wallet');
  const [newWalletType, setNewWalletType] = useState<'operating' | 'reserve' | 'escrow'>('escrow');

  const [transferForm, setTransferForm] = useState({
    sourceWalletId: '',
    destinationWalletId: '',
    amountMajor: '5000.00',
    reference: `XFER-${Date.now().toString().slice(-6)}`,
  });

  const walletsQuery = useQuery({
    queryKey: ['wallets', activeMerchant?.id],
    queryFn: () => apiRequest<{ data: WalletRecord[]; transfers: WalletTransferItem[] }>('/wallets'),
    enabled: Boolean(activeMerchant?.id),
  });

  const transferEntriesQuery = useQuery({
    queryKey: ['transfer-entries', selectedTransfer?.ledgerTransactionId],
    queryFn: () =>
      apiRequest<{ data: { entries: JournalEntryRecord[] } }>(
        `/ledger/transactions/${selectedTransfer?.ledgerTransactionId}`
      ),
    enabled: Boolean(selectedTransfer?.ledgerTransactionId),
  });

  const wallets = walletsQuery.data?.data ?? [];
  const transfers = walletsQuery.data?.transfers ?? [];

  async function handleCreateWallet() {
    setSaving(true);
    try {
      await apiRequest('/wallets', {
        method: 'POST',
        body: {
          name: newWalletName,
          walletType: newWalletType,
          currency: activeMerchant?.defaultCurrency ?? 'INR',
        },
      });
      setCreateOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['wallets'] });
      pushToast({ title: 'Wallet provisioned with linked ledger account', tone: 'success' });
    } catch (err) {
      pushToast({ title: 'Failed to create wallet', description: err instanceof Error ? err.message : 'Error', tone: 'error' });
    } finally {
      setSaving(false);
    }
  }

  async function handleTransfer() {
    const src = transferForm.sourceWalletId || wallets[0]?.id;
    const dst = transferForm.destinationWalletId || wallets[1]?.id;
    if (!src || !dst) return;
    setSaving(true);
    try {
      await apiRequest('/wallets/transfer', {
        method: 'POST',
        idempotencyKey: newIdempotencyKey('xfer'),
        body: {
          sourceWalletId: src,
          destinationWalletId: dst,
          amountMinor: decimalStringToMinor(transferForm.amountMajor).toString(),
          currency: activeMerchant?.defaultCurrency ?? 'INR',
          reference: transferForm.reference,
        },
      });
      setTransferOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['wallets'] });
      await queryClient.invalidateQueries({ queryKey: ['ledger-overview'] });
      pushToast({ title: 'Internal wallet transfer posted atomically', tone: 'success' });
    } catch (err) {
      pushToast({ title: 'Transfer failed', description: err instanceof Error ? err.message : 'Error', tone: 'error' });
    } finally {
      setSaving(false);
    }
  }

  async function handleFreezeToggle() {
    if (!freezeTarget) return;
    setSaving(true);
    try {
      const action = freezeTarget.status === 'frozen' ? 'unfreeze' : 'freeze';
      await apiRequest(`/wallets/${freezeTarget.id}/${action}`, { method: 'POST' });
      setFreezeTarget(null);
      await queryClient.invalidateQueries({ queryKey: ['wallets'] });
      pushToast({ title: `Wallet ${action}d`, tone: 'info' });
    } catch (err) {
      pushToast({ title: 'Authorization failed', description: err instanceof Error ? err.message : 'Error', tone: 'error' });
    } finally {
      setSaving(false);
    }
  }

  function exportStatement() {
    const rows = [
      ['Transfer ID', 'Source', 'Destination', 'Amount Minor', 'Currency', 'Reference', 'Status', 'Timestamp'],
      ...transfers.map((t) => [
        t.id,
        `"${t.sourceWalletName}"`,
        `"${t.destinationWalletName}"`,
        t.amountMinor,
        t.currency,
        t.reference,
        t.status,
        t.createdAt,
      ]),
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ledgerpay-wallet-statement.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Wallets"
        description="Every wallet balance is strictly derived from immutable double-entry ledger postings."
        actions={
          <>
            <button
              type="button"
              onClick={exportStatement}
              className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-[#CBD5E1] bg-[#FFFFFF] px-3 text-[13px] font-medium text-[#172B4D] hover:bg-[#F8FAFC]"
            >
              <Download className="h-3.5 w-3.5" /> Export Statement
            </button>
            <PermissionGuard role={activeRole} permission="wallets:transfer">
              <button
                type="button"
                disabled={wallets.length < 2}
                onClick={() => {
                  setTransferForm((f) => ({
                    ...f,
                    sourceWalletId: wallets[0]?.id ?? '',
                    destinationWalletId: wallets[1]?.id ?? '',
                  }));
                  setTransferOpen(true);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-[#CBD5E1] bg-[#FFFFFF] px-3 text-[13px] font-medium text-[#172B4D] hover:bg-[#F8FAFC] disabled:opacity-40"
              >
                <ArrowRightLeft className="h-3.5 w-3.5" /> Internal Transfer
              </button>
            </PermissionGuard>
            <PermissionGuard role={activeRole} permission="wallets:transfer">
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-[6px] bg-[#2563EB] px-3.5 text-[13px] font-medium text-white hover:bg-[#1D4ED8]"
              >
                <Plus className="h-4 w-4" /> Create Wallet
              </button>
            </PermissionGuard>
          </>
        }
      />

      {walletsQuery.isLoading ? (
        <LoadingSkeleton rows={6} />
      ) : walletsQuery.isError ? (
        <ErrorState message="We couldn't load wallets." onRetry={() => void walletsQuery.refetch()} />
      ) : wallets.length === 0 ? (
        <EmptyState title="No wallets configured" description="Create a ledger-backed wallet to manage merchant funds." />
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {wallets.map((w) => (
              <div key={w.id} className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-[15px] font-semibold text-[#172B4D]">{w.name}</h2>
                    <p className="text-[11px] uppercase tracking-wider text-[#64748B]">
                      {w.walletType} · {w.currency}
                    </p>
                  </div>
                  <StatusBadge status={w.status} />
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-[6px] border border-[#F1F5F9] bg-[#F8FAFC] p-3 text-[12px]">
                  <div>
                    <p className="text-[#64748B]">Available</p>
                    <p className="mt-0.5 font-semibold text-[#172B4D]">
                      <CurrencyAmount minorAmount={w.availableMinor} currency={w.currency} />
                    </p>
                  </div>
                  <div>
                    <p className="text-[#64748B]">Pending</p>
                    <p className="mt-0.5 font-medium text-[#D97706]">
                      <CurrencyAmount minorAmount={w.pendingMinor} currency={w.currency} />
                    </p>
                  </div>
                  <div>
                    <p className="text-[#64748B]">Reserved</p>
                    <p className="mt-0.5 font-medium text-[#475569]">
                      <CurrencyAmount minorAmount={w.reservedMinor} currency={w.currency} />
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                  <span>Updated {new Date(w.updatedAt).toLocaleDateString('en-IN')}</span>
                  <PermissionGuard role={activeRole} permission="wallets:freeze">
                    <button
                      type="button"
                      onClick={() => setFreezeTarget(w)}
                      className="inline-flex items-center gap-1 font-medium text-[#475569] hover:text-[#172B4D]"
                    >
                      {w.status === 'frozen' ? (
                        <>
                          <Unlock className="h-3.5 w-3.5" /> Unfreeze
                        </>
                      ) : (
                        <>
                          <Lock className="h-3.5 w-3.5" /> Freeze
                        </>
                      )}
                    </button>
                  </PermissionGuard>
                </div>
              </div>
            ))}
          </div>

          {/* Transfer History */}
          <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] overflow-hidden">
            <div className="border-b border-[#E2E8F0] px-4 py-3">
              <h2 className="text-[15px] font-semibold text-[#172B4D]">Internal Wallet Transfers</h2>
            </div>
            {transfers.length === 0 ? (
              <p className="p-6 text-[13px] text-[#64748B]">No internal wallet transfers posted yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] text-[#64748B]">
                    <tr>
                      <th className="px-4 py-2.5">Transfer ID</th>
                      <th className="px-4 py-2.5">Source</th>
                      <th className="px-4 py-2.5">Destination</th>
                      <th className="px-4 py-2.5 text-right">Amount</th>
                      <th className="px-4 py-2.5">Reference</th>
                      <th className="px-4 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {transfers.map((t) => (
                      <tr
                        key={t.id}
                        onClick={() => setSelectedTransfer(t)}
                        className="h-[46px] cursor-pointer hover:bg-[#F8FAFC]"
                      >
                        <td className="px-4 py-2 font-mono text-[12px] text-[#2563EB]">{t.id.slice(0, 14)}…</td>
                        <td className="px-4 py-2">{t.sourceWalletName}</td>
                        <td className="px-4 py-2">{t.destinationWalletName}</td>
                        <td className="px-4 py-2 text-right">
                          <CurrencyAmount minorAmount={t.amountMinor} currency={t.currency} />
                        </td>
                        <td className="px-4 py-2 font-mono text-[12px] text-[#64748B]">{t.reference}</td>
                        <td className="px-4 py-2"><StatusBadge status={t.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* Create Wallet */}
      <ConfirmationDialog
        open={createOpen}
        title="Create Ledger-Backed Wallet"
        description="Automatically provisions a linked double-entry ledger account with non-negative balance invariants."
        confirmLabel="Create Wallet"
        loading={saving}
        onCancel={() => setCreateOpen(false)}
        onConfirm={() => void handleCreateWallet()}
      >
        <div className="space-y-3">
          <div>
            <label className="block text-[12px] font-medium">Wallet Name</label>
            <input
              value={newWalletName}
              onChange={(e) => setNewWalletName(e.target.value)}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium">Wallet Type</label>
            <select
              value={newWalletType}
              onChange={(e) => setNewWalletType(e.target.value as 'operating' | 'reserve' | 'escrow')}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-2 text-[13px]"
            >
              <option value="operating">Operating</option>
              <option value="reserve">Reserve</option>
              <option value="escrow">Escrow</option>
            </select>
          </div>
        </div>
      </ConfirmationDialog>

      {/* Internal Transfer */}
      <ConfirmationDialog
        open={transferOpen}
        title="Internal Wallet Transfer"
        description="Acquires deterministic ordered PostgreSQL locks to guarantee zero overdrafts."
        confirmLabel="Execute Transfer"
        loading={saving}
        onCancel={() => setTransferOpen(false)}
        onConfirm={() => void handleTransfer()}
      >
        <div className="space-y-3">
          <div>
            <label className="block text-[12px] font-medium">Source Wallet</label>
            <select
              value={transferForm.sourceWalletId}
              onChange={(e) => setTransferForm({ ...transferForm, sourceWalletId: e.target.value })}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-2 text-[13px]"
            >
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[12px] font-medium">Destination Wallet</label>
            <select
              value={transferForm.destinationWalletId}
              onChange={(e) => setTransferForm({ ...transferForm, destinationWalletId: e.target.value })}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-2 text-[13px]"
            >
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[12px] font-medium">Amount ({activeMerchant?.defaultCurrency ?? 'INR'})</label>
            <input
              value={transferForm.amountMajor}
              onChange={(e) => setTransferForm({ ...transferForm, amountMajor: e.target.value })}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium">Reference</label>
            <input
              value={transferForm.reference}
              onChange={(e) => setTransferForm({ ...transferForm, reference: e.target.value })}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 font-mono text-[12px]"
            />
          </div>
        </div>
      </ConfirmationDialog>

      {/* Freeze Dialog */}
      <ConfirmationDialog
        open={Boolean(freezeTarget)}
        title={freezeTarget?.status === 'frozen' ? 'Unfreeze Wallet' : 'Freeze Wallet'}
        description={`Confirm ${freezeTarget?.status === 'frozen' ? 'unfreezing' : 'freezing'} ${freezeTarget?.name}. Frozen wallets reject all outgoing transfers and payouts.`}
        confirmLabel={freezeTarget?.status === 'frozen' ? 'Unfreeze' : 'Freeze Wallet'}
        tone="danger"
        loading={saving}
        onCancel={() => setFreezeTarget(null)}
        onConfirm={() => void handleFreezeToggle()}
      />

      {/* Transfer Drawer */}
      <DetailDrawer
        open={Boolean(selectedTransfer)}
        title="Wallet Transfer Details"
        subtitle={selectedTransfer?.id}
        onClose={() => setSelectedTransfer(null)}
      >
        {selectedTransfer && (
          <div className="space-y-4 text-[13px]">
            <dl className="space-y-2 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <div className="flex justify-between">
                <dt className="text-[#64748B]">Source</dt>
                <dd className="font-medium">{selectedTransfer.sourceWalletName}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#64748B]">Destination</dt>
                <dd className="font-medium">{selectedTransfer.destinationWalletName}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#64748B]">Amount</dt>
                <dd><CurrencyAmount minorAmount={selectedTransfer.amountMinor} currency={selectedTransfer.currency} /></dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#64748B]">Reference</dt>
                <dd className="font-mono text-[12px]">{selectedTransfer.reference}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#64748B]">Status</dt>
                <dd><StatusBadge status={selectedTransfer.status} /></dd>
              </div>
            </dl>

            <h3 className="font-semibold">Linked Journal Entries</h3>
            {transferEntriesQuery.isLoading ? (
              <LoadingSkeleton rows={3} />
            ) : (
              <table className="w-full text-left text-[12px] border border-[#E2E8F0]">
                <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="px-3 py-2">Account</th>
                    <th className="px-3 py-2 text-right">Debit</th>
                    <th className="px-3 py-2 text-right">Credit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {transferEntriesQuery.data?.data.entries.map((e) => (
                    <tr key={e.id}>
                      <td className="px-3 py-2">{e.accountName}</td>
                      <td className="px-3 py-2 text-right">
                        {e.direction === 'debit' ? <CurrencyAmount minorAmount={e.amountMinor} currency={e.currency} /> : '—'}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {e.direction === 'credit' ? <CurrencyAmount minorAmount={e.amountMinor} currency={e.currency} /> : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </DetailDrawer>
    </div>
  );
}
