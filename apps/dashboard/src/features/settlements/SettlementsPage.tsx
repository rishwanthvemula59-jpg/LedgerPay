import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { type SettlementRecordSummary } from '@ledgerpay/shared-types';
import {
  PageHeader,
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

export function SettlementsPage() {
  const { activeMerchant } = useAuth();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['settlements', activeMerchant?.id, search, status],
    queryFn: () =>
      apiRequest<{ data: SettlementRecordSummary[] }>(
        `/settlements?search=${encodeURIComponent(search)}&status=${status}`
      ),
    enabled: Boolean(activeMerchant?.id),
  });

  const detailQuery = useQuery({
    queryKey: ['settlement-detail', selectedId],
    queryFn: () =>
      apiRequest<{
        data: {
          settlement: SettlementRecordSummary;
          payments: Array<{ id: string; amountMinor: string; feeMinor: string; currency: 'INR' | 'USD' }>;
        };
      }>(`/settlements/${selectedId}`),
    enabled: Boolean(selectedId),
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Settlements"
        description="Track batch settlements from acquirers and PSPs including gross volume, fees, adjustments, and net bank payouts."
      />

      <FilterToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search settlement ID or UTR reference..."
        filters={[
          {
            key: 'status',
            label: 'Status',
            value: status,
            onChange: setStatus,
            options: [
              { label: 'Settled', value: 'settled' },
              { label: 'Processing', value: 'processing' },
              { label: 'Pending', value: 'pending' },
            ],
          },
        ]}
      />

      {query.isLoading ? (
        <LoadingSkeleton rows={6} />
      ) : query.isError ? (
        <ErrorState message="We couldn't load settlements." onRetry={() => void query.refetch()} />
      ) : (query.data?.data.length ?? 0) === 0 ? (
        <EmptyState title="No settlements found" description="Try another status or search filter." />
      ) : (
        <div className="overflow-x-auto rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF]">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] text-[#64748B]">
              <tr>
                <th className="px-4 py-2.5">Settlement ID</th>
                <th className="px-4 py-2.5">Provider</th>
                <th className="px-4 py-2.5 text-right">Gross</th>
                <th className="px-4 py-2.5 text-right">Fees</th>
                <th className="px-4 py-2.5 text-right">Adjustments</th>
                <th className="px-4 py-2.5 text-right">Net Settled</th>
                <th className="px-4 py-2.5">Bank Ref</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {query.data?.data.map((s) => (
                <tr key={s.id} onClick={() => setSelectedId(s.id)} className="h-[46px] cursor-pointer hover:bg-[#F8FAFC]">
                  <td className="px-4 py-2 font-mono text-[12px] text-[#2563EB]">{s.id.slice(0, 14)}…</td>
                  <td className="px-4 py-2 text-[12px] text-[#64748B]">{s.provider}</td>
                  <td className="px-4 py-2 text-right"><CurrencyAmount minorAmount={s.grossMinor} currency={s.currency} /></td>
                  <td className="px-4 py-2 text-right"><CurrencyAmount minorAmount={s.feesMinor} currency={s.currency} /></td>
                  <td className="px-4 py-2 text-right"><CurrencyAmount minorAmount={s.adjustmentsMinor} currency={s.currency} /></td>
                  <td className="px-4 py-2 text-right font-semibold"><CurrencyAmount minorAmount={s.netMinor} currency={s.currency} /></td>
                  <td className="px-4 py-2 font-mono text-[12px]">{s.bankReference}</td>
                  <td className="px-4 py-2"><StatusBadge status={s.status} /></td>
                  <td className="px-4 py-2 text-[12px] text-[#64748B]">{new Date(s.settlementDate).toLocaleDateString('en-IN')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <DetailDrawer
        open={Boolean(selectedId)}
        title="Settlement Breakdown"
        subtitle={selectedId ?? undefined}
        onClose={() => setSelectedId(null)}
      >
        {detailQuery.isLoading ? (
          <LoadingSkeleton rows={4} />
        ) : detailQuery.data ? (
          <div className="space-y-4 text-[13px]">
            <dl className="grid grid-cols-2 gap-2 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <dt className="text-[#64748B]">Gross Amount</dt>
              <dd className="text-right"><CurrencyAmount minorAmount={detailQuery.data.data.settlement.grossMinor} currency={detailQuery.data.data.settlement.currency} /></dd>
              <dt className="text-[#64748B]">Fees & Taxes</dt>
              <dd className="text-right"><CurrencyAmount minorAmount={detailQuery.data.data.settlement.feesMinor} currency={detailQuery.data.data.settlement.currency} /></dd>
              <dt className="text-[#64748B]">Adjustments</dt>
              <dd className="text-right"><CurrencyAmount minorAmount={detailQuery.data.data.settlement.adjustmentsMinor} currency={detailQuery.data.data.settlement.currency} /></dd>
              <dt className="font-semibold">Net Settlement</dt>
              <dd className="text-right font-semibold text-[#16865C]"><CurrencyAmount minorAmount={detailQuery.data.data.settlement.netMinor} currency={detailQuery.data.data.settlement.currency} /></dd>
            </dl>

            <h3 className="font-semibold">Included Payments</h3>
            <ul className="divide-y divide-[#E2E8F0] rounded-[8px] border border-[#E2E8F0]">
              {detailQuery.data.data.payments.map((p) => (
                <li key={p.id} className="flex items-center justify-between px-3 py-2 text-[12px]">
                  <span className="font-mono text-[#2563EB]">{p.id.slice(0, 16)}…</span>
                  <CurrencyAmount minorAmount={p.amountMinor} currency={p.currency} />
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </DetailDrawer>
    </div>
  );
}
