import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  BarChart,
  Bar,
} from 'recharts';
import { Download, Plus, AlertTriangle, ArrowRight } from 'lucide-react';
import {
  formatMinorCurrency,
  decimalStringToMinor,
  type CurrencyCode,
  type PaymentMethodType,
  type PaymentRecord,
  type ProviderCode,
} from '@ledgerpay/shared-types';
import {
  PageHeader,
  MetricCard,
  CurrencyAmount,
  StatusBadge,
  LoadingSkeleton,
  ErrorState,
  EmptyState,
  CopyButton,
  ConfirmationDialog,
  PermissionGuard,
} from '@ledgerpay/ui';
import { apiRequest, newIdempotencyKey } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.js';
import { useToast } from '../../components/ToastProvider.js';

interface DashboardOverview {
  currency: CurrencyCode;
  kpis: {
    totalVolumeMinor: string;
    previousVolumeMinor: string;
    successfulCount: number;
    previousSuccessfulCount: number;
    successRatePct: number;
    previousSuccessRatePct: number;
    availableBalanceMinor: string;
    pendingSettlementMinor: string;
    totalRefundsMinor: string;
  };
  series: Array<{
    bucket: string;
    grossVolume: number;
    netVolume: number;
    previousVolume: number;
    successfulCount: number;
    failedCount: number;
  }>;
  paymentMethods: Array<{
    method: string;
    count: number;
    volumeMinor: string;
    sharePct: number;
  }>;
  settlementSummary: {
    availableForSettlementMinor: string;
    pendingSettlementMinor: string;
    nextExpectedDate: string;
    completedSettlementsMinor: string;
  };
  attention: {
    failedPayouts: number;
    reconExceptions: number;
    highRiskPayments: number;
    failedWebhooks: number;
  };
  recentTransactions: PaymentRecord[];
}

export function HomeDashboardPage() {
  const { activeMerchant, activeRole } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [range, setRange] = useState<'7d' | '30d' | '90d'>('30d');
  const [granularity, setGranularity] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [chartMetric, setChartMetric] = useState<'grossVolume' | 'netVolume' | 'successfulCount' | 'failedCount'>('grossVolume');
  const [comparePrev, setComparePrev] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);

  const [newPayment, setNewPayment] = useState({
    amountMajor: '1499.00',
    paymentMethod: 'upi' as PaymentMethodType,
    provider: 'mock_psp' as ProviderCode,
    captureMode: 'automatic' as 'automatic' | 'manual',
    simulateBehavior: 'success' as 'success' | 'failure' | 'timeout' | 'high_risk',
    description: 'Sandbox order checkout',
  });
  const [creating, setCreating] = useState(false);

  const overviewQuery = useQuery({
    queryKey: ['dashboard-overview', activeMerchant?.id, range, granularity],
    queryFn: () =>
      apiRequest<{ data: DashboardOverview }>(
        `/reports/overview?range=${range}&granularity=${granularity}`
      ),
    enabled: Boolean(activeMerchant?.id),
  });

  const customersQuery = useQuery({
    queryKey: ['customers-lite', activeMerchant?.id],
    queryFn: () => apiRequest<{ data: Array<{ id: string; name: string; email: string }> }>('/customers?limit=5'),
    enabled: Boolean(activeMerchant?.id) && createOpen,
  });

  const data = overviewQuery.data?.data;

  const volumeDelta = useMemo(() => {
    if (!data) return { text: '0%', dir: 'neutral' as const };
    const curr = Number(data.kpis.totalVolumeMinor);
    const prev = Number(data.kpis.previousVolumeMinor);
    if (prev <= 0) return { text: '—', dir: 'neutral' as const };
    const pct = ((curr - prev) / prev) * 100;
    return {
      text: `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`,
      dir: pct >= 0 ? ('up' as const) : ('down' as const),
    };
  }, [data]);

  async function handleCreatePayment() {
    const firstCustomer = customersQuery.data?.data[0];
    if (!firstCustomer) {
      pushToast({ title: 'No customer available', description: 'Create a customer first.', tone: 'error' });
      return;
    }
    setCreating(true);
    try {
      const amountMinor = decimalStringToMinor(newPayment.amountMajor).toString();
      const res = await apiRequest<{ data: PaymentRecord }>('/payments', {
        method: 'POST',
        idempotencyKey: newIdempotencyKey('pay'),
        body: {
          customerId: firstCustomer.id,
          amountMinor,
          currency: activeMerchant?.defaultCurrency ?? 'INR',
          paymentMethod: newPayment.paymentMethod,
          provider: newPayment.provider,
          captureMode: newPayment.captureMode,
          simulateBehavior: newPayment.simulateBehavior,
          description: newPayment.description,
        },
      });
      setCreateOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
      await queryClient.invalidateQueries({ queryKey: ['payments'] });
      pushToast({
        title: `Payment ${res.data.status}`,
        description: `Reference ${res.data.id}`,
        tone: res.data.status === 'failed' ? 'error' : 'success',
      });
      navigate(`/app/transactions/${res.data.id}`);
    } catch (err) {
      pushToast({ title: 'Payment creation failed', description: err instanceof Error ? err.message : 'Error', tone: 'error' });
    } finally {
      setCreating(false);
    }
  }

  function handleExportSummary() {
    if (!data) return;
    const rows = [
      ['Bucket', 'Gross Volume', 'Net Volume', 'Previous Volume', 'Successful Count', 'Failed Count'],
      ...data.series.map((s) => [s.bucket, s.grossVolume, s.netVolume, s.previousVolume, s.successfulCount, s.failedCount]),
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ledgerpay-overview-${range}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title={activeMerchant?.name ?? 'Merchant Overview'}
        description="Real-time payment throughput, ledger balances, settlement pipeline, and operational health."
        badges={
          <span className="rounded-[6px] border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-0.5 text-[11px] font-medium text-[#2563EB]">
            {activeMerchant?.environment === 'live' ? 'Live' : 'Sandbox Environment'} · {activeMerchant?.defaultCurrency ?? 'INR'}
          </span>
        }
        actions={
          <>
            <select
              aria-label="Dashboard date range"
              value={range}
              onChange={(e) => setRange(e.target.value as '7d' | '30d' | '90d')}
              className="h-9 rounded-[6px] border border-[#CBD5E1] bg-[#FFFFFF] px-2.5 text-[13px] text-[#172B4D]"
            >
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
              <option value="90d">Last 90 days</option>
            </select>
            <button
              type="button"
              onClick={() => setComparePrev((c) => !c)}
              className={`h-9 rounded-[6px] border px-3 text-[13px] font-medium ${
                comparePrev
                  ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1E40AF]'
                  : 'border-[#CBD5E1] bg-[#FFFFFF] text-[#172B4D]'
              }`}
            >
              Compare prior period
            </button>
            <button
              type="button"
              onClick={handleExportSummary}
              className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-[#CBD5E1] bg-[#FFFFFF] px-3 text-[13px] font-medium text-[#172B4D] hover:bg-[#F8FAFC]"
            >
              <Download className="h-3.5 w-3.5 text-[#64748B]" />
              Export Report
            </button>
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
          </>
        }
      />

      {overviewQuery.isLoading ? (
        <LoadingSkeleton rows={6} />
      ) : overviewQuery.isError || !data ? (
        <ErrorState message="We couldn't load your merchant overview metrics. Try again." onRetry={() => void overviewQuery.refetch()} />
      ) : (
        <>
          {/* 6 Compact KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <MetricCard
              label="Total Payment Volume"
              value={<CurrencyAmount minorAmount={data.kpis.totalVolumeMinor} currency={data.currency} compact />}
              delta={volumeDelta.text}
              deltaDirection={volumeDelta.dir}
              tooltip="Gross captured and authorized volume in the selected window"
              footer={`Full total: ${formatMinorCurrency(data.kpis.totalVolumeMinor, data.currency)}`}
              onClick={() => navigate('/app/transactions')}
            />
            <MetricCard
              label="Successful Payments"
              value={data.kpis.successfulCount.toLocaleString('en-IN')}
              delta={`Prior: ${data.kpis.previousSuccessfulCount.toLocaleString('en-IN')}`}
              deltaDirection="neutral"
              tooltip="Payments reaching captured or settled states"
              footer="View captured & settled payments"
              onClick={() => navigate('/app/transactions?status=captured')}
            />
            <MetricCard
              label="Payment Success Rate"
              value={`${data.kpis.successRatePct.toFixed(1)}%`}
              delta={`${(data.kpis.successRatePct - data.kpis.previousSuccessRatePct).toFixed(1)} pp`}
              deltaDirection={data.kpis.successRatePct >= data.kpis.previousSuccessRatePct ? 'up' : 'down'}
              tooltip="Captured payments divided by total attempted payments"
              footer="Across UPI, Cards, NetBanking & Wallets"
              onClick={() => navigate('/app/reports')}
            />
            <MetricCard
              label="Available Ledger Balance"
              value={<CurrencyAmount minorAmount={data.kpis.availableBalanceMinor} currency={data.currency} />}
              tooltip="Settled merchant funds eligible for payout, derived from immutable journal entries"
              footer="Derived from double-entry ledger"
              onClick={() => navigate('/app/wallets')}
            />
            <MetricCard
              label="Pending Settlements"
              value={<CurrencyAmount minorAmount={data.kpis.pendingSettlementMinor} currency={data.currency} />}
              tooltip="Captured funds awaiting PSP clearing & settlement cycle"
              footer="Next batch scheduled T+1"
              onClick={() => navigate('/app/settlements')}
            />
            <MetricCard
              label="Total Refunds"
              value={<CurrencyAmount minorAmount={data.kpis.totalRefundsMinor} currency={data.currency} />}
              tooltip="Completed & processing customer refunds in selected period"
              footer="Inspect partial & full refunds"
              onClick={() => navigate('/app/refunds')}
            />
          </div>

          {/* Analytics + Payment Methods */}
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-4 lg:col-span-8">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[16px] font-semibold text-[#172B4D]">Payment Volume & Outcomes</h2>
                  <p className="text-[12px] text-[#64748B]">
                    Calculated directly from PostgreSQL payment and ledger records
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Chart metric"
                    value={chartMetric}
                    onChange={(e) =>
                      setChartMetric(
                        e.target.value as 'grossVolume' | 'netVolume' | 'successfulCount' | 'failedCount'
                      )
                    }
                    className="h-8 rounded-[6px] border border-[#CBD5E1] bg-[#FFFFFF] px-2 text-[12px]"
                  >
                    <option value="grossVolume">Gross Payment Volume ({data.currency})</option>
                    <option value="netVolume">Net Payment Volume ({data.currency})</option>
                    <option value="successfulCount">Successful Payments</option>
                    <option value="failedCount">Failed Payments</option>
                  </select>
                  <div className="inline-flex rounded-[6px] border border-[#CBD5E1] bg-[#F8FAFC] p-0.5 text-[12px]">
                    {(['daily', 'weekly', 'monthly'] as const).map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setGranularity(g)}
                        className={`rounded-[4px] px-2 py-1 capitalize ${
                          granularity === g ? 'bg-[#FFFFFF] font-medium text-[#2563EB] shadow-xs' : 'text-[#64748B]'
                        }`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="h-[260px] w-full" aria-label="Payment analytics chart">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.series} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="bucket" tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} width={56} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: '#E2E8F0',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    {comparePrev && (chartMetric === 'grossVolume' || chartMetric === 'netVolume') && (
                      <Area
                        type="monotone"
                        dataKey="previousVolume"
                        name="Prior Period"
                        stroke="#94A3B8"
                        strokeDasharray="4 4"
                        fill="transparent"
                        strokeWidth={1.5}
                        isAnimationActive={false}
                      />
                    )}
                    <Area
                      type="monotone"
                      dataKey={chartMetric}
                      name={chartMetric === 'failedCount' ? 'Failed' : 'Current Period'}
                      stroke={chartMetric === 'failedCount' ? '#DC2626' : '#2563EB'}
                      fill={chartMetric === 'failedCount' ? '#FEF2F2' : '#EFF6FF'}
                      strokeWidth={2}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Payment Methods Distribution */}
            <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-4 lg:col-span-4 flex flex-col justify-between">
              <div>
                <h2 className="text-[16px] font-semibold text-[#172B4D]">Payment Methods</h2>
                <p className="text-[12px] text-[#64748B]">Share of captured volume by rail</p>
                <div className="mt-3 h-[160px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.paymentMethods} layout="vertical" margin={{ left: 0, right: 12 }}>
                      <XAxis type="number" hide />
                      <YAxis
                        type="category"
                        dataKey="method"
                        width={84}
                        tick={{ fontSize: 11, fill: '#172B4D' }}
                        tickLine={false}
                        axisLine={false}
                      />
                      <Tooltip />
                      <Bar dataKey="sharePct" name="Share %" fill="#2563EB" radius={[0, 4, 4, 0]} barSize={14} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="mt-3 space-y-1.5 border-t border-[#F1F5F9] pt-3 text-[12px]">
                {data.paymentMethods.map((pm) => (
                  <div key={pm.method} className="flex items-center justify-between">
                    <span className="text-[#64748B]">{pm.method}</span>
                    <span className="font-medium text-[#172B4D] tabular-nums">
                      {pm.sharePct.toFixed(1)}% · <CurrencyAmount minorAmount={pm.volumeMinor} currency={data.currency} compact />
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Settlement Summary + Operational Attention */}
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-4 lg:col-span-6">
              <div className="flex items-center justify-between">
                <h2 className="text-[16px] font-semibold text-[#172B4D]">Settlement Summary</h2>
                <button
                  type="button"
                  onClick={() => navigate('/app/settlements')}
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-[#2563EB] hover:underline"
                >
                  Open Settlements <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 text-[13px]">
                <div className="rounded-[6px] border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                  <p className="text-[11px] text-[#64748B]">Available for Settlement</p>
                  <p className="mt-1 text-[16px] font-semibold text-[#172B4D]">
                    <CurrencyAmount minorAmount={data.settlementSummary.availableForSettlementMinor} currency={data.currency} />
                  </p>
                </div>
                <div className="rounded-[6px] border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                  <p className="text-[11px] text-[#64748B]">Pending Settlement</p>
                  <p className="mt-1 text-[16px] font-semibold text-[#172B4D]">
                    <CurrencyAmount minorAmount={data.settlementSummary.pendingSettlementMinor} currency={data.currency} />
                  </p>
                </div>
                <div className="rounded-[6px] border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                  <p className="text-[11px] text-[#64748B]">Next Expected Settlement</p>
                  <p className="mt-1 font-medium text-[#172B4D]">{data.settlementSummary.nextExpectedDate}</p>
                </div>
                <div className="rounded-[6px] border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                  <p className="text-[11px] text-[#64748B]">Completed Settlements</p>
                  <p className="mt-1 text-[16px] font-semibold text-[#16865C]">
                    <CurrencyAmount minorAmount={data.settlementSummary.completedSettlementsMinor} currency={data.currency} />
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-4 lg:col-span-6">
              <div className="flex items-center justify-between">
                <h2 className="text-[16px] font-semibold text-[#172B4D]">Operational Attention</h2>
                <span className="text-[12px] text-[#64748B]">Actionable queues</span>
              </div>
              <div className="mt-3 divide-y divide-[#F1F5F9] text-[13px]">
                {[
                  {
                    label: 'Unresolved reconciliation exceptions',
                    count: data.attention.reconExceptions,
                    route: '/app/reconciliation',
                    tone: data.attention.reconExceptions > 0 ? 'text-[#D97706]' : 'text-[#16865C]',
                  },
                  {
                    label: 'High-risk payments awaiting review',
                    count: data.attention.highRiskPayments,
                    route: '/app/risk/queue',
                    tone: data.attention.highRiskPayments > 0 ? 'text-[#DC2626]' : 'text-[#16865C]',
                  },
                  {
                    label: 'Failed or pending payouts',
                    count: data.attention.failedPayouts,
                    route: '/app/payouts',
                    tone: data.attention.failedPayouts > 0 ? 'text-[#D97706]' : 'text-[#16865C]',
                  },
                  {
                    label: 'Failed webhook deliveries',
                    count: data.attention.failedWebhooks,
                    route: '/app/developers/webhooks',
                    tone: data.attention.failedWebhooks > 0 ? 'text-[#DC2626]' : 'text-[#16865C]',
                  },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => navigate(item.route)}
                    className="flex w-full items-center justify-between py-2.5 text-left hover:bg-[#F8FAFC] px-1 rounded"
                  >
                    <span className="flex items-center gap-2 text-[#172B4D]">
                      <AlertTriangle className={`h-4 w-4 ${item.tone}`} />
                      {item.label}
                    </span>
                    <span className={`font-mono text-[13px] font-semibold ${item.tone}`}>{item.count}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Recent Transactions */}
          <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-3">
              <h2 className="text-[16px] font-semibold text-[#172B4D]">Recent Transactions</h2>
              <button
                type="button"
                onClick={() => navigate('/app/transactions')}
                className="text-[12px] font-medium text-[#2563EB] hover:underline"
              >
                View all payments
              </button>
            </div>
            {data.recentTransactions.length === 0 ? (
              <EmptyState
                title="No recent payments"
                description="Create a sandbox payment to inspect real-time ledger and payment flows."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <thead className="bg-[#F8FAFC] text-[12px] font-medium text-[#64748B] border-b border-[#E2E8F0]">
                    <tr>
                      <th className="px-4 py-2.5">Payment ID</th>
                      <th className="px-4 py-2.5">Customer</th>
                      <th className="px-4 py-2.5">Method</th>
                      <th className="px-4 py-2.5 text-right">Amount</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Created</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {data.recentTransactions.map((tx) => (
                      <tr
                        key={tx.id}
                        onClick={() => navigate(`/app/transactions/${tx.id}`)}
                        className="h-[46px] cursor-pointer hover:bg-[#F8FAFC]"
                      >
                        <td className="px-4 py-2 font-mono text-[12px] text-[#2563EB]">
                          <span className="inline-flex items-center gap-1">
                            {tx.id.slice(0, 14)}...
                            <CopyButton value={tx.id} />
                          </span>
                        </td>
                        <td className="px-4 py-2">{tx.customerName}</td>
                        <td className="px-4 py-2 uppercase text-[12px] text-[#64748B]">{tx.paymentMethod.replace('_', ' ')}</td>
                        <td className="px-4 py-2 text-right">
                          <CurrencyAmount minorAmount={tx.amountMinor} currency={tx.currency} />
                        </td>
                        <td className="px-4 py-2">
                          <StatusBadge status={tx.status} />
                        </td>
                        <td className="px-4 py-2 text-[12px] text-[#64748B]">
                          {new Date(tx.createdAt).toLocaleString('en-IN')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* Create Sandbox Payment Modal */}
      <ConfirmationDialog
        open={createOpen}
        title="Create Sandbox Payment"
        description="Executes a real payment workflow through the selected PSP adapter, double-entry ledger, and risk engine."
        confirmLabel="Execute Payment"
        loading={creating}
        onCancel={() => setCreateOpen(false)}
        onConfirm={() => void handleCreatePayment()}
      >
        <div className="space-y-3">
          <div>
            <label className="block text-[12px] font-medium">Amount ({activeMerchant?.defaultCurrency ?? 'INR'})</label>
            <input
              type="text"
              value={newPayment.amountMajor}
              onChange={(e) => setNewPayment({ ...newPayment, amountMajor: e.target.value })}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[12px] font-medium">Method</label>
              <select
                value={newPayment.paymentMethod}
                onChange={(e) => setNewPayment({ ...newPayment, paymentMethod: e.target.value as PaymentMethodType })}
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
                value={newPayment.provider}
                onChange={(e) => setNewPayment({ ...newPayment, provider: e.target.value as ProviderCode })}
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
                value={newPayment.captureMode}
                onChange={(e) => setNewPayment({ ...newPayment, captureMode: e.target.value as 'automatic' | 'manual' })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-2 text-[13px]"
              >
                <option value="automatic">Automatic</option>
                <option value="manual">Manual Capture</option>
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-medium">Simulation Outcome</label>
              <select
                value={newPayment.simulateBehavior}
                onChange={(e) =>
                  setNewPayment({
                    ...newPayment,
                    simulateBehavior: e.target.value as 'success' | 'failure' | 'timeout' | 'high_risk',
                  })
                }
                className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-2 text-[13px]"
              >
                <option value="success">Success</option>
                <option value="failure">Failure</option>
                <option value="timeout">Provider Timeout (Unknown)</option>
                <option value="high_risk">High-Risk Signal</option>
              </select>
            </div>
          </div>
        </div>
      </ConfirmationDialog>
    </div>
  );
}
