import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ROLE_LABELS, ROLE_PERMISSIONS, type RoleName } from '@ledgerpay/shared-types';
import {
  PageHeader,
  StatusBadge,
  LoadingSkeleton,
  ErrorState,
  ConfirmationDialog,
  PermissionGuard,
} from '@ledgerpay/ui';
import { apiRequest } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.js';
import { useToast } from '../../components/ToastProvider.js';

export function BusinessProfilePage() {
  const { activeMerchant, activeRole, refreshUser } = useAuth();
  const { pushToast } = useToast();
  const [name, setName] = useState(activeMerchant?.name ?? '');
  const [category, setCategory] = useState(activeMerchant?.businessCategory ?? '');
  const [saving, setSaving] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/merchants/current', {
        method: 'PATCH',
        body: { name, businessCategory: category },
      });
      await refreshUser();
      pushToast({ title: 'Business profile updated', tone: 'success' });
    } catch (err) {
      pushToast({ title: 'Update rejected', description: err instanceof Error ? err.message : 'Error', tone: 'error' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5 max-w-2xl">
      <PageHeader title="Business Profile" description="Merchant identity and sandbox settlement configuration." />
      <form onSubmit={save} className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-5 space-y-4">
        <div>
          <label className="block text-[12px] font-medium">Business Display Name</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
          />
        </div>
        <div>
          <label className="block text-[12px] font-medium">Business Category</label>
          <input
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
          />
        </div>
        <PermissionGuard role={activeRole} permission="settings:write" showDeniedNotice>
          <button
            type="submit"
            disabled={saving}
            className="rounded-[6px] bg-[#2563EB] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#1D4ED8]"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </PermissionGuard>
      </form>
    </div>
  );
}

export function TeamManagementPage() {
  const { activeMerchant, activeRole } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['team-members', activeMerchant?.id],
    queryFn: () =>
      apiRequest<{ data: Array<{ id: string; fullName: string; email: string; role: RoleName; createdAt: string }> }>(
        '/merchants/current/members'
      ),
    enabled: Boolean(activeMerchant?.id),
  });

  async function updateRole(memberId: string, role: RoleName) {
    try {
      await apiRequest(`/merchants/current/members/${memberId}`, { method: 'PATCH', body: { role } });
      await queryClient.invalidateQueries({ queryKey: ['team-members'] });
      pushToast({ title: 'Member role updated', tone: 'success' });
    } catch (err) {
      pushToast({ title: 'Update rejected', description: err instanceof Error ? err.message : 'Error', tone: 'error' });
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Team Management" description="Manage role-based workspace access enforced by the backend RBAC guard." />
      {query.isLoading ? (
        <LoadingSkeleton rows={5} />
      ) : query.isError ? (
        <ErrorState message="We couldn't load team members." onRetry={() => void query.refetch()} />
      ) : (
        <div className="overflow-x-auto rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF]">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] text-[#64748B]">
              <tr>
                <th className="px-4 py-2.5">Name</th>
                <th className="px-4 py-2.5">Email</th>
                <th className="px-4 py-2.5">Assigned Role</th>
                <th className="px-4 py-2.5">Added</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {query.data?.data.map((m) => (
                <tr key={m.id} className="h-[46px]">
                  <td className="px-4 py-2 font-medium">{m.fullName}</td>
                  <td className="px-4 py-2 text-[#64748B]">{m.email}</td>
                  <td className="px-4 py-2">
                    <PermissionGuard
                      role={activeRole}
                      permission="team:manage"
                      fallback={<StatusBadge status="active" label={ROLE_LABELS[m.role]} />}
                    >
                      <select
                        value={m.role}
                        onChange={(e) => void updateRole(m.id, e.target.value as RoleName)}
                        className="h-8 rounded-[6px] border border-[#CBD5E1] bg-[#FFFFFF] px-2 text-[12px]"
                      >
                        {Object.entries(ROLE_LABELS).map(([k, label]) => (
                          <option key={k} value={k}>{label}</option>
                        ))}
                      </select>
                    </PermissionGuard>
                  </td>
                  <td className="px-4 py-2 text-[12px] text-[#64748B]">{new Date(m.createdAt).toLocaleDateString('en-IN')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function RolesPermissionsPage() {
  const roles = Object.keys(ROLE_PERMISSIONS) as RoleName[];
  return (
    <div className="space-y-5">
      <PageHeader title="Roles & Permissions" description="Backend-enforced capability matrix across all six operational roles." />
      <div className="grid gap-4 md:grid-cols-2">
        {roles.map((r) => (
          <div key={r} className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-4 space-y-2">
            <h2 className="text-[15px] font-semibold text-[#172B4D]">{ROLE_LABELS[r]}</h2>
            <div className="flex flex-wrap gap-1.5">
              {ROLE_PERMISSIONS[r].map((perm) => (
                <span key={perm} className="rounded bg-[#F8FAFC] border border-[#E2E8F0] px-2 py-0.5 font-mono text-[11px] text-[#475569]">
                  {perm}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PaymentProvidersPage() {
  const providers = [
    {
      code: 'mock_psp',
      name: 'LedgerPay Mock PSP',
      mode: 'Sandbox Fault Simulator',
      capabilities: 'Auth, Manual Capture, Partial Refund, Timeout/Mismatch Simulation',
      status: 'active',
    },
    {
      code: 'razorpay_test',
      name: 'Razorpay Test Mode Adapter',
      mode: 'Test Credentials Optional',
      capabilities: 'INR Orders, UPI/Cards/NetBanking, Refunds, HMAC Webhooks',
      status: 'active',
    },
    {
      code: 'stripe_sandbox',
      name: 'Stripe Sandbox Adapter',
      mode: 'Sandbox Mode Only',
      capabilities: 'PaymentIntents, Manual Capture, Refunds, Cursor Sync',
      status: 'active',
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Payment Providers"
        description="Unified provider connector abstraction. Live production credentials are disabled by default."
      />
      <div className="grid gap-4 md:grid-cols-3">
        {providers.map((p) => (
          <div key={p.code} className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-4 space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold">{p.name}</h2>
              <StatusBadge status={p.status} />
            </div>
            <p className="font-mono text-[11px] text-[#2563EB]">{p.code} · {p.mode}</p>
            <p className="text-[12px] text-[#64748B]">{p.capabilities}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PreferencesPage() {
  const { activeRole } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);

  async function handleReset() {
    setResetting(true);
    try {
      await apiRequest('/sandbox/reset', { method: 'POST' });
      setConfirmReset(false);
      await queryClient.invalidateQueries();
      pushToast({ title: 'Sandbox dataset reset cleanly', tone: 'success' });
    } catch (err) {
      pushToast({ title: 'Reset rejected', description: err instanceof Error ? err.message : 'Error', tone: 'error' });
    } finally {
      setResetting(false);
    }
  }

  return (
    <div className="space-y-5 max-w-2xl">
      <PageHeader title="Preferences & Sandbox Controls" description="Security notice and safe sandbox reset controls." />
      <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-5 space-y-3 text-[13px]">
        <h2 className="text-[15px] font-semibold">Sandbox Compliance Notice</h2>
        <p className="text-[#64748B]">
          LedgerPay runs strictly in Sandbox Mode. It does not claim PCI DSS certification, RBI authorization, or
          production banking readiness.
        </p>
      </div>

      <PermissionGuard role={activeRole} permission="settings:write" showDeniedNotice>
        <div className="rounded-[8px] border border-[#FECACA] bg-[#FEF2F2] p-5 space-y-3">
          <h2 className="text-[15px] font-semibold text-[#DC2626]">Reset Sandbox Demo Data</h2>
          <p className="text-[12px] text-[#64748B]">
            Restores the deterministic synthetic dataset for testing repeatable workflows.
          </p>
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="rounded-[6px] bg-[#DC2626] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#B91C1C]"
          >
            Reset Sandbox Dataset
          </button>
        </div>
      </PermissionGuard>

      <ConfirmationDialog
        open={confirmReset}
        title="Confirm Sandbox Reset"
        description="Re-seeds synthetic demo transactions, ledger postings, and reconciliation cases."
        confirmLabel="Confirm Reset"
        tone="danger"
        loading={resetting}
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => void handleReset()}
      />
    </div>
  );
}
