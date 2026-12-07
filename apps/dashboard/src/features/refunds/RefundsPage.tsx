import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { type RefundRecord } from '@ledgerpay/shared-types';
import {
  PageHeader,
  MetricCard,
  StatusBadge,
  CurrencyAmount,
  LoadingSkeleton,
  ErrorState,
  EmptyState,
  DetailDrawer,
} from '@ledgerpay/ui';
import { FilterToolbar } from '../../components/FilterToolbar.js';
import { apiRequest } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.js';

export function RefundsPage() {
  const { activeMerchant } = useAuth();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [selected, setSelected] = useState<RefundRecord | null>(null);

  const query = useQuery({
    queryKey: ['refunds', activeMerchant?.id, search, status],
    queryFn: () =>
      apiRequest<{
        data: RefundRecord[];
        summary: { totalMinor: string; completedCount: number; pendingCount: number; failedCount: number };
      }>(`/refunds?search=${encodeURIComponent(search)}&status=${status}`),
    enabled: Boolean(activeMerchant?.id),
  });

  const summary = query.data?.summary;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Refunds"
        description="Track full and partial refunds. Pending provider outcomes never show optimistic completion."
      />

      {summary && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Total Refund Volume"
            value={<CurrencyAmount minorAmount={summary.totalMinor} currency={activeMerchant?.defaultCurrency ?? 'INR'} compact />}
          />
          <MetricCard label="Completed Refunds" value={summary.completedCount} />
          <MetricCard label="Pending Provider" value={summary.pendingCount} />
          <MetricCard label="Failed Refunds" value={summary.failedCount} />
        </div>
      )}

      <FilterToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search refund ID or payment ID..."
        filters={[
          {
            key: 'status',
            label: 'Status',
            value: status,
            onChange: setStatus,
            options: [
              { label: 'Completed', value: 'completed' },
              { label: 'Pending Provider', value: 'pending_provider' },
              { label: 'Failed', value: 'failed' },
            ],
          },
        ]}
      />

      {query.isLoading ? (
        <LoadingSkeleton rows={6} />
      ) : query.isError ? (
        <ErrorState message="We couldn't load refunds." onRetry={() => void query.refetch()} />
      ) : (query.data?.data.length ?? 0) === 0 ? (
        <EmptyState title="No refunds found" description="Refunds issued from payment detail screens appear here." />
      ) : (
        <div className="overflow-x-auto rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF]">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] text-[#64748B]">
              <tr>
                <th className="px-4 py-2.5">Refund ID</th>
                <th className="px-4 py-2.5">Original Payment</th>
                <th className="px-4 py-2.5 text-right">Amount</th>
                <th className="px-4 py-2.5">Reason</th>
                <th className="px-4 py-2.5">Provider</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Requested</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {query.data?.data.map((r) => (
                <tr key={r.id} onClick={() => setSelected(r)} className="h-[46px] cursor-pointer hover:bg-[#F8FAFC]">
                  <td className="px-4 py-2 font-mono text-[12px] text-[#2563EB]">{r.id.slice(0, 14)}…</td>
                  <td className="px-4 py-2 font-mono text-[12px]">
                    <Link
                      to={`/app/transactions/${r.paymentId}`}
                      onClick={(e) => e.stopPropagation()}
                      className="text-[#2563EB] hover:underline"
                    >
                      {r.paymentId.slice(0, 14)}…
                    </Link>
                  </td>
                  <td className="px-4 py-2 text-right">
                    <CurrencyAmount minorAmount={r.amountMinor} currency={r.currency} />
                  </td>
                  <td className="px-4 py-2 max-w-[240px] truncate">{r.reason}</td>
                  <td className="px-4 py-2 text-[12px] text-[#64748B]">{r.provider}</td>
                  <td className="px-4 py-2"><StatusBadge status={r.status} /></td>
                  <td className="px-4 py-2 text-[12px] text-[#64748B]">
                    {new Date(r.requestedAt).toLocaleString('en-IN')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <DetailDrawer
        open={Boolean(selected)}
        title="Refund Details"
        subtitle={selected?.id}
        onClose={() => setSelected(null)}
      >
        {selected && (
          <dl className="space-y-3 text-[13px]">
            <div className="flex justify-between">
              <dt className="text-[#64748B]">Status</dt>
              <dd><StatusBadge status={selected.status} /></dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#64748B]">Refund Amount</dt>
              <dd><CurrencyAmount minorAmount={selected.amountMinor} currency={selected.currency} /></dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#64748B]">Original Payment</dt>
              <dd className="font-mono text-[12px]">{selected.paymentId}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#64748B]">Provider Reference</dt>
              <dd className="font-mono text-[12px]">{selected.providerRef ?? 'Pending'}</dd>
            </div>
            <div>
              <dt className="text-[#64748B]">Reason</dt>
              <dd className="mt-1 rounded-[6px] border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">{selected.reason}</dd>
            </div>
          </dl>
        )}
      </DetailDrawer>
    </div>
  );
}
