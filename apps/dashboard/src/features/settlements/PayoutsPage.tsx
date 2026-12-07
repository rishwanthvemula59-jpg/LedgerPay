import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Info, Plus, Send, X } from 'lucide-react';
import { decimalStringToMinor, type PayoutRecord } from '@ledgerpay/shared-types';
import {
  PageHeader,
  MetricCard,
  StatusBadge,
  CurrencyAmount,
  LoadingSkeleton,
  ErrorState,
  EmptyState,
  ConfirmationDialog,
  PermissionGuard,
} from '@ledgerpay/ui';
import { apiRequest, newIdempotencyKey } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.js';
import { useToast } from '../../components/ToastProvider.js';

interface BeneficiaryItem {
  id: string;
  name: string;
  bankName: string;
  ifscCode: string;
  accountLast4: string;
  accountType: string;
}

export function PayoutsPage() {
  const { activeMerchant, activeRole } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const [payoutOpen, setPayoutOpen] = useState(false);
  const [benOpen, setBenOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [payoutForm, setPayoutForm] = useState({
    beneficiaryId: '',
    amountMajor: '15000.00',
    purpose: 'Vendor invoice settlement',
  });
  const [benForm, setBenForm] = useState({
    name: 'Sahyadri Logistics LLP',
    bankName: 'HDFC Bank (Synthetic)',
    ifscCode: 'HDFC0001234',
    accountLast4: '7821',
  });

  const query = useQuery({
    queryKey: ['payouts', activeMerchant?.id],
    queryFn: () =>
      apiRequest<{
        data: PayoutRecord[];
        beneficiaries: BeneficiaryItem[];
        balances: { availableMinor: string; reservedMinor: string };
      }>('/payouts'),
    enabled: Boolean(activeMerchant?.id),
  });

  const payouts = query.data?.data ?? [];
  const beneficiaries = query.data?.beneficiaries ?? [];

  async function handleCreatePayout() {
    const benId = payoutForm.beneficiaryId || beneficiaries[0]?.id;
    if (!benId) return;
    setSaving(true);
    try {
      await apiRequest('/payouts', {
        method: 'POST',
        idempotencyKey: newIdempotencyKey('pout'),
        body: {
          beneficiaryId: benId,
          amountMinor: decimalStringToMinor(payoutForm.amountMajor).toString(),
          currency: activeMerchant?.defaultCurrency ?? 'INR',
          purpose: payoutForm.purpose,
        },
      });
      setPayoutOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['payouts'] });
      pushToast({ title: 'Payout queued for maker-checker approval & funds reserved', tone: 'success' });
    } catch (err) {
      pushToast({ title: 'Payout rejected', description: err instanceof Error ? err.message : 'Error', tone: 'error' });
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateBeneficiary() {
    setSaving(true);
    try {
      await apiRequest('/payouts/beneficiaries', { method: 'POST', body: benForm });
      setBenOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['payouts'] });
      pushToast({ title: 'Synthetic beneficiary added', tone: 'success' });
    } catch (err) {
      pushToast({ title: 'Failed to add beneficiary', description: err instanceof Error ? err.message : 'Error', tone: 'error' });
    } finally {
      setSaving(false);
    }
  }

  async function handleDecision(id: string, action: 'approve' | 'reject') {
    try {
      await apiRequest(`/payouts/${id}/${action}`, { method: 'POST' });
      await queryClient.invalidateQueries({ queryKey: ['payouts'] });
      pushToast({ title: `Payout ${action}d`, tone: action === 'approve' ? 'success' : 'info' });
    } catch (err) {
      pushToast({ title: 'Decision rejected', description: err instanceof Error ? err.message : 'Error', tone: 'error' });
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Payouts"
        description="Maker-checker payout approvals with atomic ledger balance reservation."
        actions={
          <>
            <PermissionGuard role={activeRole} permission="payouts:create">
              <button
                type="button"
                onClick={() => setBenOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-[#CBD5E1] bg-[#FFFFFF] px-3 text-[13px] font-medium text-[#172B4D] hover:bg-[#F8FAFC]"
              >
                <Plus className="h-4 w-4" /> Add Beneficiary
              </button>
            </PermissionGuard>
            <PermissionGuard role={activeRole} permission="payouts:create">
              <button
                type="button"
                disabled={beneficiaries.length === 0}
                onClick={() => {
                  setPayoutForm((f) => ({ ...f, beneficiaryId: beneficiaries[0]?.id ?? '' }));
                  setPayoutOpen(true);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-[6px] bg-[#2563EB] px-3.5 text-[13px] font-medium text-white hover:bg-[#1D4ED8]"
              >
                <Send className="h-4 w-4" /> Create Payout
              </button>
            </PermissionGuard>
          </>
        }
      />

      <div className="flex items-center gap-2 rounded-[8px] border border-[#BFDBFE] bg-[#EFF6FF] p-3 text-[12px] text-[#1E40AF]">
        <Info className="h-4 w-4 shrink-0" />
        <span>
          Live bank rails (IMPS/NEFT/RTGS) are disabled in Sandbox Mode. Approved payouts settle against internal
          ledger clearing accounts.
        </span>
      </div>

      {query.data && (
        <div className="grid gap-4 sm:grid-cols-2">
          <MetricCard
            label="Available Operating Balance"
            value={<CurrencyAmount minorAmount={query.data.balances.availableMinor} currency={activeMerchant?.defaultCurrency ?? 'INR'} />}
          />
          <MetricCard
            label="Reserved for Pending Payouts"
            value={<CurrencyAmount minorAmount={query.data.balances.reservedMinor} currency={activeMerchant?.defaultCurrency ?? 'INR'} />}
          />
        </div>
      )}

      {query.isLoading ? (
        <LoadingSkeleton rows={6} />
      ) : query.isError ? (
        <ErrorState message="We couldn't load payouts." onRetry={() => void query.refetch()} />
      ) : payouts.length === 0 ? (
        <EmptyState title="No payouts yet" description="Create a payout to reserve funds and test maker-checker approval." />
      ) : (
        <div className="overflow-x-auto rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF]">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] text-[#64748B]">
              <tr>
                <th className="px-4 py-2.5">Payout ID</th>
                <th className="px-4 py-2.5">Beneficiary</th>
                <th className="px-4 py-2.5">Purpose</th>
                <th className="px-4 py-2.5 text-right">Amount</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">UTR Ref</th>
                <th className="px-4 py-2.5">Checker Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {payouts.map((po) => (
                <tr key={po.id} className="h-[48px] hover:bg-[#F8FAFC]">
                  <td className="px-4 py-2 font-mono text-[12px] text-[#2563EB]">{po.id.slice(0, 14)}…</td>
                  <td className="px-4 py-2">
                    <p className="font-medium">{po.beneficiaryName}</p>
                    <p className="font-mono text-[11px] text-[#64748B]">{po.accountMasked}</p>
                  </td>
                  <td className="px-4 py-2">{po.purpose}</td>
                  <td className="px-4 py-2 text-right"><CurrencyAmount minorAmount={po.amountMinor} currency={po.currency} /></td>
                  <td className="px-4 py-2"><StatusBadge status={po.status} /></td>
                  <td className="px-4 py-2 font-mono text-[12px] text-[#64748B]">{po.utrReference ?? '—'}</td>
                  <td className="px-4 py-2">
                    {po.status === 'pending_approval' && (
                      <PermissionGuard role={activeRole} permission="payouts:approve">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleDecision(po.id, 'approve')}
                            className="inline-flex items-center gap-1 rounded-[6px] bg-[#16865C] px-2 py-1 text-[11px] font-medium text-white hover:bg-[#15734E]"
                          >
                            <Check className="h-3 w-3" /> Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDecision(po.id, 'reject')}
                            className="inline-flex items-center gap-1 rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] px-2 py-1 text-[11px] font-medium text-[#DC2626]"
                          >
                            <X className="h-3 w-3" /> Reject
                          </button>
                        </div>
                      </PermissionGuard>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmationDialog
        open={payoutOpen}
        title="Create Payout (Maker Step)"
        description="Atomically moves requested amount from Available to Reserved balance pending checker approval."
        confirmLabel="Submit Payout"
        loading={saving}
        onCancel={() => setPayoutOpen(false)}
        onConfirm={() => void handleCreatePayout()}
      >
        <div className="space-y-3">
          <div>
            <label className="block text-[12px] font-medium">Beneficiary</label>
            <select
              value={payoutForm.beneficiaryId}
              onChange={(e) => setPayoutForm({ ...payoutForm, beneficiaryId: e.target.value })}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-2 text-[13px]"
            >
              {beneficiaries.map((b) => (
                <option key={b.id} value={b.id}>{b.name} (****{b.accountLast4})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[12px] font-medium">Amount ({activeMerchant?.defaultCurrency ?? 'INR'})</label>
            <input
              value={payoutForm.amountMajor}
              onChange={(e) => setPayoutForm({ ...payoutForm, amountMajor: e.target.value })}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium">Purpose</label>
            <input
              value={payoutForm.purpose}
              onChange={(e) => setPayoutForm({ ...payoutForm, purpose: e.target.value })}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
            />
          </div>
        </div>
      </ConfirmationDialog>

      <ConfirmationDialog
        open={benOpen}
        title="Add Synthetic Beneficiary"
        description="Stores masked synthetic payout coordinates only."
        confirmLabel="Save Beneficiary"
        loading={saving}
        onCancel={() => setBenOpen(false)}
        onConfirm={() => void handleCreateBeneficiary()}
      >
        <div className="space-y-3">
          <div>
            <label className="block text-[12px] font-medium">Beneficiary Name</label>
            <input
              value={benForm.name}
              onChange={(e) => setBenForm({ ...benForm, name: e.target.value })}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium">Bank Name</label>
            <input
              value={benForm.bankName}
              onChange={(e) => setBenForm({ ...benForm, bankName: e.target.value })}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[12px] font-medium">Synthetic IFSC</label>
              <input
                value={benForm.ifscCode}
                onChange={(e) => setBenForm({ ...benForm, ifscCode: e.target.value.toUpperCase() })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 font-mono text-[12px]"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium">Last 4 Digits</label>
              <input
                maxLength={4}
                value={benForm.accountLast4}
                onChange={(e) => setBenForm({ ...benForm, accountLast4: e.target.value })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 font-mono text-[12px]"
              />
            </div>
          </div>
        </div>
      </ConfirmationDialog>
    </div>
  );
}
