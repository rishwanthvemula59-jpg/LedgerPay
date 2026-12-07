import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type ColumnDef } from '@tanstack/react-table';
import { Plus, ExternalLink } from 'lucide-react';
import {
  decimalStringToMinor,
  formatMinorCurrency,
  type PaymentMethodType,
  type PaymentRecord,
  type ProviderCode,
} from '@ledgerpay/shared-types';
import {
  PageHeader,
  StatusBadge,
  CurrencyAmount,
  RiskIndicator,
  CopyButton,
  LoadingSkeleton,
  ErrorState,
  EmptyState,
  ConfirmationDialog,
  PermissionGuard,
} from '@ledgerpay/ui';
import { DataTable } from '../../components/DataTable.js';
import { FilterToolbar } from '../../components/FilterToolbar.js';
import { apiRequest, newIdempotencyKey } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.js';
import { useToast } from '../../components/ToastProvider.js';

const STATUS_TABS = [
  { id: 'all', label: 'All payments' },
  { id: 'authorized', label: 'Authorized' },
  { id: 'captured', label: 'Captured' },
  { id: 'failed', label: 'Failed' },
  { id: 'refunded', label: 'Refunded' },
  { id: 'pending', label: 'Pending / Unknown' },
];

export function TransactionsPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { activeMerchant, activeRole } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState(searchParams.get('status') ?? 'all');
  const [search, setSearch] = useState('');
  const [method, setMethod] = useState('all');
  const [provider, setProvider] = useState('all');
  const [dateRange, setDateRange] = useState('90d');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [selected, setSelected] = useState<PaymentRecord[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    amountMajor: '2450.00',
    paymentMethod: 'upi' as PaymentMethodType,
    provider: 'mock_psp' as ProviderCode,
    captureMode: 'automatic' as 'automatic' | 'manual',
    simulateBehavior: 'success' as 'success' | 'failure' | 'timeout' | 'high_risk',
    description: 'Merchant payment transaction',
  });

  const paymentsQuery = useQuery({
    queryKey: ['payments', activeMerchant?.id, tab, search, method, provider, dateRange, page, pageSize],
    queryFn: () => {
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        dateRange,
      });
      if (tab !== 'all') qs.set('status', tab);
      if (search.trim()) qs.set('search', search.trim());
      if (method !== 'all') qs.set('method', method);
      if (provider !== 'all') qs.set('provider', provider);
      return apiRequest<{ data: PaymentRecord[]; total: number }>(`/payments?${qs.toString()}`);
    },
    enabled: Boolean(activeMerchant?.id),
  });

  const customersQuery = useQuery({
    queryKey: ['customers-for-payment', activeMerchant?.id],
    queryFn: () => apiRequest<{ data: Array<{ id: string; name: string }> }>('/customers?limit=5'),
    enabled: Boolean(activeMerchant?.id) && createOpen,
  });

  const columns = useMemo<ColumnDef<PaymentRecord, unknown>[]>(
    () => [
      {
        accessorKey: 'id',
        header: 'Payment ID',
        cell: ({ row }) => (
          <div className="inline-flex items-center gap-1 font-mono text-[12px] text-[#2563EB]">
            <span>{row.original.id.slice(0, 14)}…</span>
            <CopyButton value={row.original.id} />
          </div>
        ),
      },
      {
        accessorKey: 'orderId',
        header: 'Order ID',
        cell: ({ row }) => <span className="font-mono text-[12px] text-[#64748B]">{row.original.orderId.slice(0, 12)}…</span>,
      },
      {
        accessorKey: 'customerName',
        header: 'Customer',
        cell: ({ row }) => (
          <div>
            <p className="font-medium text-[#172B4D]">{row.original.customerName}</p>
            <p className="text-[11px] text-[#64748B]">{row.original.customerEmail}</p>
          </div>
        ),
      },
      {
        accessorKey: 'amountMinor',
        header: 'Amount',
        meta: { align: 'right' },
        cell: ({ row }) => <CurrencyAmount minorAmount={row.original.amountMinor} currency={row.original.currency} />,
      },
      {
        accessorKey: 'paymentMethod',
        header: 'Method',
        cell: ({ row }) => (
          <span className="text-[12px] uppercase text-[#475569]">{row.original.paymentMethod.replace('_', ' ')}</span>
        ),
      },
      {
        accessorKey: 'provider',
        header: 'Provider',
        cell: ({ row }) => <span className="text-[12px] text-[#475569]">{row.original.provider}</span>,
      },
      {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      {
        accessorKey: 'riskLevel',
        header: 'Risk',
        cell: ({ row }) => <RiskIndicator score={row.original.riskScore} level={row.original.riskLevel} />,
      },
      {
        accessorKey: 'createdAt',
        header: 'Created At',
        cell: ({ row }) => (
          <span className="text-[12px] text-[#64748B]">
            {new Date(row.original.createdAt).toLocaleString('en-IN')}
          </span>
        ),
      },
      {
        id: 'actions',
        header: 'Actions',
        enableSorting: false,
        cell: ({ row }) => (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              navigate(`/app/transactions/${row.original.id}`);
            }}
            className="inline-flex items-center gap-1 rounded-[6px] border border-[#E2E8F0] px-2 py-1 text-[12px] font-medium text-[#172B4D] hover:bg-[#F1F5F9]"
          >
            Inspect <ExternalLink className="h-3 w-3" />
          </button>
        ),
      },
    ],
    [navigate]
  );

  function exportCsv(rowsToExport: PaymentRecord[]) {
    const header = ['Payment ID', 'Order ID', 'Customer', 'Amount', 'Currency', 'Method', 'Provider', 'Status', 'Risk Score', 'Created At'];
    const lines = rowsToExport.map((r) => [
      r.id,
      r.orderId,
      `"${r.customerName}"`,
      formatMinorCurrency(r.amountMinor, r.currency, { includeSymbol: false }),
      r.currency,
      r.paymentMethod,
      r.provider,
      r.status,
      r.riskScore,
      r.createdAt,
    ]);
    const csv = [header.join(','), ...lines.map((l) => l.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ledgerpay-transactions.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleCreate() {
    const customer = customersQuery.data?.data[0];
    if (!customer) return;
    setCreating(true);
    try {
      const res = await apiRequest<{ data: PaymentRecord }>('/payments', {
        method: 'POST',
        idempotencyKey: newIdempotencyKey('pay'),
        body: {
          customerId: customer.id,
          amountMinor: decimalStringToMinor(form.amountMajor).toString(),
          currency: activeMerchant?.defaultCurrency ?? 'INR',
          paymentMethod: form.paymentMethod,
          provider: form.provider,
          captureMode: form.captureMode,
          simulateBehavior: form.simulateBehavior,
          description: form.description,
        },
      });
      setCreateOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['payments'] });
      pushToast({ title: `Payment created (${res.data.status})`, tone: 'success' });
      navigate(`/app/transactions/${res.data.id}`);
    } catch (err) {
      pushToast({ title: 'Failed to create payment', description: err instanceof Error ? err.message : 'Error', tone: 'error' });
    } finally {
      setCreating(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Transactions"
        description="Inspect payment authorizations, captures, failures, uncertain provider timeouts, and linked ledger entries."
        actions={
          <PermissionGuard role={activeRole} permission="payments:write">
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-[6px] bg-[#2563EB] px-3.5 text-[13px] font-medium text-white hover:bg-[#1D4ED8]"
            >
              <Plus className="h-4 w-4" />
              Create Payment
            </button>
          </PermissionGuard>
        }
      />

      {/* Tabs */}
      <div className="mb-4 flex flex-wrap gap-1 border-b border-[#E2E8F0]">
        {STATUS_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setTab(t.id);
              setPage(1);
            }}
            className={`border-b-2 px-3 py-2 text-[13px] font-medium transition-colors ${
              tab === t.id
                ? 'border-[#2563EB] text-[#2563EB]'
                : 'border-transparent text-[#64748B] hover:text-[#172B4D]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <FilterToolbar
        search={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        datePreset={dateRange}
        onDatePresetChange={(val) => {
          setDateRange(val);
          setPage(1);
        }}
        filters={[
          {
            key: 'method',
            label: 'Method',
            value: method,
            onChange: (val) => {
              setMethod(val);
              setPage(1);
            },
            options: [
              { label: 'UPI', value: 'upi' },
              { label: 'Credit Card', value: 'card_credit' },
              { label: 'Debit Card', value: 'card_debit' },
              { label: 'NetBanking', value: 'netbanking' },
              { label: 'Wallet', value: 'wallet' },
            ],
          },
          {
            key: 'provider',
            label: 'Provider',
            value: provider,
            onChange: (val) => {
              setProvider(val);
              setPage(1);
            },
            options: [
              { label: 'Mock PSP', value: 'mock_psp' },
              { label: 'Razorpay Test', value: 'razorpay_test' },
              { label: 'Stripe Sandbox', value: 'stripe_sandbox' },
            ],
          },
        ]}
        onClear={() => {
          setSearch('');
          setMethod('all');
          setProvider('all');
          setPage(1);
        }}
        onExport={() => exportCsv(selected.length > 0 ? selected : (paymentsQuery.data?.data ?? []))}
        extra={
          selected.length > 0 ? (
            <span className="rounded-[6px] bg-[#EFF6FF] px-2.5 py-1 text-[12px] font-medium text-[#2563EB]">
              {selected.length} selected
            </span>
          ) : undefined
        }
      />

      {paymentsQuery.isLoading ? (
        <LoadingSkeleton rows={8} />
      ) : paymentsQuery.isError ? (
        <ErrorState
          message="We couldn't load your transactions. Try again."
          onRetry={() => void paymentsQuery.refetch()}
        />
      ) : (
        <DataTable
          data={paymentsQuery.data?.data ?? []}
          columns={columns}
          totalCount={paymentsQuery.data?.total ?? 0}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(s) => {
            setPageSize(s);
            setPage(1);
          }}
          enableRowSelection
          onSelectionChange={setSelected}
          onRowClick={(row) => navigate(`/app/transactions/${row.id}`)}
          emptySlot={
            <EmptyState
              title="No payments found for the selected filters."
              description="Try adjusting your date range, payment method, or status tab."
            />
          }
        />
      )}

      <ConfirmationDialog
        open={createOpen}
        title="Create Sandbox Payment"
        description="Creates an order-backed payment through the active connector and posts immutable ledger entries."
        confirmLabel="Execute Payment"
        loading={creating}
        onCancel={() => setCreateOpen(false)}
        onConfirm={() => void handleCreate()}
      >
        <div className="space-y-3">
          <div>
            <label className="block text-[12px] font-medium">Amount ({activeMerchant?.defaultCurrency ?? 'INR'})</label>
            <input
              value={form.amountMajor}
              onChange={(e) => setForm({ ...form, amountMajor: e.target.value })}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[12px] font-medium">Method</label>
              <select
                value={form.paymentMethod}
                onChange={(e) => setForm({ ...form, paymentMethod: e.target.value as PaymentMethodType })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-2 text-[13px]"
              >
                <option value="upi">UPI</option>
                <option value="card_credit">Credit Card</option>
                <option value="card_debit">Debit Card</option>
                <option value="netbanking">NetBanking</option>
                <option value="wallet">Wallet</option>
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-medium">Provider</label>
              <select
                value={form.provider}
                onChange={(e) => setForm({ ...form, provider: e.target.value as ProviderCode })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-2 text-[13px]"
              >
                <option value="mock_psp">Mock PSP</option>
                <option value="razorpay_test">Razorpay Test</option>
                <option value="stripe_sandbox">Stripe Sandbox</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[12px] font-medium">Capture Mode</label>
              <select
                value={form.captureMode}
                onChange={(e) => setForm({ ...form, captureMode: e.target.value as 'automatic' | 'manual' })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-2 text-[13px]"
              >
                <option value="automatic">Automatic</option>
                <option value="manual">Manual</option>
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-medium">Simulated Behavior</label>
              <select
                value={form.simulateBehavior}
                onChange={(e) =>
                  setForm({
                    ...form,
                    simulateBehavior: e.target.value as 'success' | 'failure' | 'timeout' | 'high_risk',
                  })
                }
                className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-2 text-[13px]"
              >
                <option value="success">Success</option>
                <option value="failure">Failure</option>
                <option value="timeout">Timeout (Unknown)</option>
                <option value="high_risk">High Risk</option>
              </select>
            </div>
          </div>
        </div>
      </ConfirmationDialog>
    </div>
  );
}
