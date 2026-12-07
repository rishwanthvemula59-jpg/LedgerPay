import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Printer } from 'lucide-react';
import { formatMinorCurrency, type CurrencyCode } from '@ledgerpay/shared-types';
import {
  PageHeader,
  MetricCard,
  CurrencyAmount,
  LoadingSkeleton,
  ErrorState,
  StatusBadge,
} from '@ledgerpay/ui';
import { apiRequest } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.js';

const REPORT_TYPES = [
  { id: 'payment_performance', label: 'Payment Performance' },
  { id: 'method_distribution', label: 'Payment Method Distribution' },
  { id: 'revenue_fees', label: 'Revenue & Fees' },
  { id: 'refund_analysis', label: 'Refund Analysis' },
  { id: 'settlement_report', label: 'Settlement Reports' },
  { id: 'payout_report', label: 'Payout Reports' },
  { id: 'wallet_statement', label: 'Wallet Statements' },
  { id: 'ledger_report', label: 'Ledger Summary' },
  { id: 'reconciliation_report', label: 'Reconciliation Report' },
  { id: 'risk_report', label: 'Risk Intelligence Report' },
  { id: 'provider_performance', label: 'Provider Performance' },
] as const;

interface ReportPayload {
  reportType: string;
  currency: CurrencyCode;
  currencyNote: string;
  summary: Array<{ label: string; value: string; isMinor?: boolean }>;
  rows: Array<Record<string, string | number>>;
}

export function ReportsPage() {
  const { activeMerchant } = useAuth();
  const [reportType, setReportType] = useState<string>('payment_performance');
  const [currency, setCurrency] = useState<CurrencyCode>(activeMerchant?.defaultCurrency ?? 'INR');
  const [provider, setProvider] = useState('all');
  const [range, setRange] = useState('90d');

  const query = useQuery({
    queryKey: ['reports-detail', activeMerchant?.id, reportType, currency, provider, range],
    queryFn: () =>
      apiRequest<{ data: ReportPayload }>(
        `/reports/generate?type=${reportType}&currency=${currency}&provider=${provider}&range=${range}`
      ),
    enabled: Boolean(activeMerchant?.id),
  });

  const data = query.data?.data;

  function exportCsv() {
    if (!data || data.rows.length === 0) return;
    const headers = Object.keys(data.rows[0]!);
    const lines = data.rows.map((r) => headers.map((h) => `"${String(r[h] ?? '')}"`).join(','));
    const csv = [headers.join(','), ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ledgerpay-${reportType}-${currency}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reports & Analytics"
        description="Reconciled financial reporting. Currencies are strictly isolated unless an explicit FX rule is applied."
        actions={
          <>
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-[#CBD5E1] bg-[#FFFFFF] px-3 text-[13px] font-medium text-[#172B4D]"
            >
              <Printer className="h-3.5 w-3.5" /> Print
            </button>
            <button
              type="button"
              onClick={exportCsv}
              className="no-print inline-flex h-9 items-center gap-1.5 rounded-[6px] bg-[#2563EB] px-3.5 text-[13px] font-medium text-white"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </button>
          </>
        }
      />

      <div className="no-print flex flex-wrap gap-2.5 rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-3">
        <select
          aria-label="Report type"
          value={reportType}
          onChange={(e) => setReportType(e.target.value)}
          className="h-9 rounded-[6px] border border-[#CBD5E1] bg-[#FFFFFF] px-2.5 text-[13px]"
        >
          {REPORT_TYPES.map((rt) => (
            <option key={rt.id} value={rt.id}>{rt.label}</option>
          ))}
        </select>
        <select
          aria-label="Report currency"
          value={currency}
          onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
          className="h-9 rounded-[6px] border border-[#CBD5E1] bg-[#FFFFFF] px-2.5 text-[13px]"
        >
          <option value="INR">Currency: INR</option>
          <option value="USD">Currency: USD</option>
        </select>
        <select
          aria-label="Provider filter"
          value={provider}
          onChange={(e) => setProvider(e.target.value)}
          className="h-9 rounded-[6px] border border-[#CBD5E1] bg-[#FFFFFF] px-2.5 text-[13px]"
        >
          <option value="all">Provider: All</option>
          <option value="mock_psp">Mock PSP</option>
          <option value="razorpay_test">Razorpay Test</option>
          <option value="stripe_sandbox">Stripe Sandbox</option>
        </select>
        <select
          aria-label="Date window"
          value={range}
          onChange={(e) => setRange(e.target.value)}
          className="h-9 rounded-[6px] border border-[#CBD5E1] bg-[#FFFFFF] px-2.5 text-[13px]"
        >
          <option value="7d">Last 7 days</option>
          <option value="30d">Last 30 days</option>
          <option value="90d">Last 90 days</option>
        </select>
      </div>

      {query.isLoading ? (
        <LoadingSkeleton rows={6} />
      ) : query.isError || !data ? (
        <ErrorState message="We couldn't generate this report." onRetry={() => void query.refetch()} />
      ) : (
        <>
          <p className="text-[12px] text-[#64748B]">{data.currencyNote}</p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {data.summary.map((item) => (
              <MetricCard
                key={item.label}
                label={item.label}
                value={
                  item.isMinor ? (
                    <CurrencyAmount minorAmount={item.value} currency={data.currency} />
                  ) : (
                    item.value
                  )
                }
              />
            ))}
          </div>

          <div className="overflow-x-auto rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF]">
            {data.rows.length === 0 ? (
              <p className="p-6 text-[13px] text-[#64748B]">No records found for {currency} in this period.</p>
            ) : (
              <table className="w-full text-left text-[13px]">
                <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] text-[#64748B]">
                  <tr>
                    {Object.keys(data.rows[0]!).map((h) => (
                      <th key={h} className="px-4 py-2.5 capitalize">{h.replace(/_/g, ' ')}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {data.rows.map((row, i) => (
                    <tr key={i} className="h-[44px]">
                      {Object.entries(row).map(([k, v]) => (
                        <td key={k} className="px-4 py-2 font-mono text-[12px]">
                          {k.endsWith('_minor') ? formatMinorCurrency(String(v), data.currency) : String(v)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export function AuditLogsPage() {
  const { activeMerchant } = useAuth();
  const [search, setSearch] = useState('');

  const query = useQuery({
    queryKey: ['audit-logs', activeMerchant?.id, search],
    queryFn: () =>
      apiRequest<{
        data: Array<{
          id: string;
          actorEmail: string;
          actorRole: string;
          action: string;
          resourceType: string;
          resourceId: string;
          correlationId: string;
          createdAt: string;
        }>;
      }>(`/audit-logs?search=${encodeURIComponent(search)}`),
    enabled: Boolean(activeMerchant?.id),
  });

  return (
    <div className="space-y-5">
      <PageHeader title="Audit Logs" description="Immutable security and financial governance trail across all sensitive operations." />
      <input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Filter by actor email, action, or resource..."
        className="h-9 w-full max-w-md rounded-[6px] border border-[#CBD5E1] bg-[#FFFFFF] px-3 text-[13px]"
      />
      {query.isLoading ? (
        <LoadingSkeleton rows={6} />
      ) : query.isError ? (
        <ErrorState message="We couldn't load audit logs." onRetry={() => void query.refetch()} />
      ) : (
        <div className="overflow-x-auto rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF]">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] text-[#64748B]">
              <tr>
                <th className="px-4 py-2.5">Timestamp</th>
                <th className="px-4 py-2.5">Actor</th>
                <th className="px-4 py-2.5">Role</th>
                <th className="px-4 py-2.5">Action</th>
                <th className="px-4 py-2.5">Resource</th>
                <th className="px-4 py-2.5">Correlation ID</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {query.data?.data.map((log) => (
                <tr key={log.id} className="h-[44px]">
                  <td className="px-4 py-2 text-[12px] text-[#64748B]">{new Date(log.createdAt).toLocaleString('en-IN')}</td>
                  <td className="px-4 py-2 font-medium">{log.actorEmail}</td>
                  <td className="px-4 py-2"><StatusBadge status="active" label={log.actorRole} /></td>
                  <td className="px-4 py-2 font-mono text-[12px] text-[#2563EB]">{log.action}</td>
                  <td className="px-4 py-2 font-mono text-[12px]">{log.resourceType}:{log.resourceId.slice(0, 10)}…</td>
                  <td className="px-4 py-2 font-mono text-[11px] text-[#64748B]">{log.correlationId}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
