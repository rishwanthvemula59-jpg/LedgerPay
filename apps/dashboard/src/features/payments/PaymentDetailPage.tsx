import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, Check, Download, RefreshCw, RotateCcw, XCircle } from 'lucide-react';
import {
  decimalStringToMinor,
  formatMinorCurrency,
  toMinorBigInt,
  type JournalEntryRecord,
  type PaymentRecord,
  type RefundRecord,
} from '@ledgerpay/shared-types';
import {
  PageHeader,
  StatusBadge,
  CurrencyAmount,
  RiskIndicator,
  CopyButton,
  TransactionTimeline,
  LoadingSkeleton,
  ErrorState,
  ConfirmationDialog,
  CodeViewer,
  PermissionGuard,
  type TimelineItem,
} from '@ledgerpay/ui';
import { apiRequest, newIdempotencyKey } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.js';
import { useToast } from '../../components/ToastProvider.js';

interface PaymentDetailResponse {
  payment: PaymentRecord;
  timeline: Array<{ id: string; fromStatus: string | null; toStatus: string; reason: string; createdAt: string }>;
  refunds: RefundRecord[];
  ledgerEntries: JournalEntryRecord[];
  attempts: Array<{
    id: string;
    provider: string;
    attemptNumber: number;
    status: string;
    providerRef: string | null;
    latencyMs: number;
    responsePayload: Record<string, unknown>;
    createdAt: string;
  }>;
  events: Array<{ id: string; eventType: string; sequenceNumber: number; status: string; createdAt: string }>;
  webhooks: Array<{ id: string; url: string; eventType: string; responseStatus: number | null; status: string; createdAt: string }>;
}

const DETAIL_TABS = [
  'Overview',
  'Timeline',
  'Refunds',
  'Ledger Entries',
  'Provider Attempts',
  'Events',
  'Webhooks',
  'Metadata',
] as const;

export function PaymentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { activeRole } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<(typeof DETAIL_TABS)[number]>('Overview');
  const [refundOpen, setRefundOpen] = useState(false);
  const [refundMajor, setRefundMajor] = useState('');
  const [refundReason, setRefundReason] = useState('Customer requested partial refund');
  const [refundOutcome, setRefundOutcome] = useState<'completed' | 'pending_provider'>('completed');
  const [acting, setActing] = useState(false);

  const detailQuery = useQuery({
    queryKey: ['payment-detail', id],
    queryFn: () => apiRequest<{ data: PaymentDetailResponse }>(`/payments/${id}`),
    enabled: Boolean(id),
  });

  const detail = detailQuery.data?.data;
  const p = detail?.payment;

  const refundableMinor = p ? toMinorBigInt(p.capturedMinor) - toMinorBigInt(p.refundedMinor) : 0n;
  const canCapture = p?.status === 'authorized';
  const canCancel = p?.status === 'authorized' || p?.status === 'created';
  const canRefund = (p?.status === 'captured' || p?.status === 'partially_refunded') && refundableMinor > 0n;
  const canReconcileStatus = p?.status === 'unknown';

  async function runAction(action: 'capture' | 'cancel' | 'resolve-status') {
    if (!p) return;
    setActing(true);
    try {
      await apiRequest(`/payments/${p.id}/${action}`, {
        method: 'POST',
        idempotencyKey: newIdempotencyKey(action),
      });
      await queryClient.invalidateQueries({ queryKey: ['payment-detail', id] });
      await queryClient.invalidateQueries({ queryKey: ['payments'] });
      pushToast({ title: `Payment ${action} executed`, tone: 'success' });
    } catch (err) {
      pushToast({ title: 'Action failed', description: err instanceof Error ? err.message : 'Error', tone: 'error' });
    } finally {
      setActing(false);
    }
  }

  async function submitRefund() {
    if (!p) return;
    setActing(true);
    try {
      const amountMinor = refundMajor.trim()
        ? decimalStringToMinor(refundMajor).toString()
        : refundableMinor.toString();
      const res = await apiRequest<{ data: RefundRecord }>('/refunds', {
        method: 'POST',
        idempotencyKey: newIdempotencyKey('ref'),
        body: {
          paymentId: p.id,
          amountMinor,
          reason: refundReason,
          simulateOutcome: refundOutcome,
        },
      });
      setRefundOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['payment-detail', id] });
      pushToast({
        title: `Refund ${res.data.status}`,
        description: `Refund ID: ${res.data.id}`,
        tone: res.data.status === 'pending_provider' ? 'info' : 'success',
      });
    } catch (err) {
      pushToast({ title: 'Refund rejected', description: err instanceof Error ? err.message : 'Error', tone: 'error' });
    } finally {
      setActing(false);
    }
  }

  function downloadReceipt() {
    if (!p) return;
    const text = [
      'LEDGERPAY SANDBOX PAYMENT RECEIPT',
      `Payment ID: ${p.id}`,
      `Order ID: ${p.orderId}`,
      `Customer: ${p.customerName} (${p.customerEmail})`,
      `Amount: ${formatMinorCurrency(p.amountMinor, p.currency)}`,
      `Fee: ${formatMinorCurrency(p.feeMinor, p.currency)}`,
      `Net: ${formatMinorCurrency(p.netMinor, p.currency)}`,
      `Status: ${p.status}`,
      `Provider: ${p.provider} (${p.providerRef ?? 'N/A'})`,
      `Timestamp: ${p.createdAt}`,
    ].join('\n');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `receipt-${p.id}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (detailQuery.isLoading) return <LoadingSkeleton rows={8} />;
  if (detailQuery.isError || !detail || !p) {
    return <ErrorState message="We couldn't load this payment record." onRetry={() => void detailQuery.refetch()} />;
  }

  const timelineItems: TimelineItem[] = detail.timeline.map((t) => ({
    id: t.id,
    title: `${t.fromStatus ? `${t.fromStatus} → ` : ''}${t.toStatus}`,
    description: t.reason,
    timestamp: new Date(t.createdAt).toLocaleString('en-IN'),
    tone:
      t.toStatus === 'captured'
        ? 'success'
        : t.toStatus === 'failed'
          ? 'error'
          : t.toStatus === 'unknown'
            ? 'warning'
            : 'info',
  }));

  return (
    <div className="space-y-5">
      <button
        type="button"
        onClick={() => navigate('/app/transactions')}
        className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#64748B] hover:text-[#172B4D]"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to Transactions
      </button>

      <PageHeader
        title={formatMinorCurrency(p.amountMinor, p.currency)}
        description={`Payment ${p.id} · ${p.customerName}`}
        badges={
          <div className="flex items-center gap-2">
            <StatusBadge status={p.status} />
            <RiskIndicator score={p.riskScore} level={p.riskLevel} />
          </div>
        }
        actions={
          <>
            <button
              type="button"
              onClick={downloadReceipt}
              className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-[#CBD5E1] bg-[#FFFFFF] px-3 text-[13px] font-medium text-[#172B4D] hover:bg-[#F8FAFC]"
            >
              <Download className="h-3.5 w-3.5" /> Receipt
            </button>

            {canReconcileStatus && (
              <button
                type="button"
                disabled={acting}
                onClick={() => void runAction('resolve-status')}
                className="inline-flex h-9 items-center gap-1.5 rounded-[6px] bg-[#D97706] px-3 text-[13px] font-medium text-white hover:bg-[#B45309]"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Query Provider Status
              </button>
            )}

            <PermissionGuard role={activeRole} permission="payments:capture">
              <button
                type="button"
                disabled={!canCapture || acting}
                onClick={() => void runAction('capture')}
                className="inline-flex h-9 items-center gap-1.5 rounded-[6px] bg-[#2563EB] px-3 text-[13px] font-medium text-white hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Check className="h-3.5 w-3.5" /> Capture
              </button>
            </PermissionGuard>

            <PermissionGuard role={activeRole} permission="payments:capture">
              <button
                type="button"
                disabled={!canCancel || acting}
                onClick={() => void runAction('cancel')}
                className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-[#CBD5E1] bg-[#FFFFFF] px-3 text-[13px] font-medium text-[#172B4D] hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <XCircle className="h-3.5 w-3.5" /> Void Auth
              </button>
            </PermissionGuard>

            <PermissionGuard role={activeRole} permission="refunds:write">
              <button
                type="button"
                disabled={!canRefund || acting}
                onClick={() => {
                  setRefundMajor(formatMinorCurrency(refundableMinor, p.currency, { includeSymbol: false }).replace(/,/g, ''));
                  setRefundOpen(true);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] px-3 text-[13px] font-medium text-[#DC2626] hover:bg-[#FEE2E2] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Initiate Refund
              </button>
            </PermissionGuard>
          </>
        }
      />

      {p.status === 'unknown' && (
        <div className="flex items-start gap-2.5 rounded-[8px] border border-[#FED7AA] bg-[#FFF7ED] p-3.5 text-[13px] text-[#9A3412]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
          <div>
            <strong>Uncertain Provider Outcome:</strong> The payment provider has not confirmed the final status.
            LedgerPay is checking the transaction. Do not retry this payment on a second processor until resolved.
          </div>
        </div>
      )}

      {/* Detail Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-[#E2E8F0]">
        {DETAIL_TABS.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setActiveTab(t)}
            className={`border-b-2 px-3 py-2 text-[13px] font-medium ${
              activeTab === t ? 'border-[#2563EB] text-[#2563EB]' : 'border-transparent text-[#64748B] hover:text-[#172B4D]'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {activeTab === 'Overview' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-4 space-y-3 text-[13px]">
            <h2 className="text-[15px] font-semibold">Payment Summary</h2>
            <dl className="grid grid-cols-2 gap-y-2.5 text-[13px]">
              <dt className="text-[#64748B]">Payment ID</dt>
              <dd className="font-mono text-[12px] flex items-center gap-1">{p.id}<CopyButton value={p.id} /></dd>
              <dt className="text-[#64748B]">Order ID</dt>
              <dd className="font-mono text-[12px]">{p.orderId}</dd>
              <dt className="text-[#64748B]">Customer</dt>
              <dd>{p.customerName} ({p.customerEmail})</dd>
              <dt className="text-[#64748B]">Method & Provider</dt>
              <dd className="uppercase">{p.paymentMethod} · {p.provider}</dd>
              <dt className="text-[#64748B]">Provider Reference</dt>
              <dd className="font-mono text-[12px]">{p.providerRef ?? 'Pending'}</dd>
              <dt className="text-[#64748B]">Linked Ledger Tx</dt>
              <dd className="font-mono text-[12px] text-[#2563EB]">{p.ledgerTransactionId ?? 'Not posted'}</dd>
            </dl>
          </div>

          <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-4 space-y-3 text-[13px]">
            <h2 className="text-[15px] font-semibold">Financial Breakdown</h2>
            <dl className="grid grid-cols-2 gap-y-2.5">
              <dt className="text-[#64748B]">Gross Authorized/Paid</dt>
              <dd className="text-right"><CurrencyAmount minorAmount={p.amountMinor} currency={p.currency} /></dd>
              <dt className="text-[#64748B]">Captured Amount</dt>
              <dd className="text-right"><CurrencyAmount minorAmount={p.capturedMinor} currency={p.currency} /></dd>
              <dt className="text-[#64748B]">Processing Fee + GST</dt>
              <dd className="text-right"><CurrencyAmount minorAmount={p.feeMinor} currency={p.currency} /></dd>
              <dt className="text-[#64748B]">Net Merchant Amount</dt>
              <dd className="text-right font-semibold text-[#16865C]"><CurrencyAmount minorAmount={p.netMinor} currency={p.currency} /></dd>
              <dt className="text-[#64748B]">Previously Refunded</dt>
              <dd className="text-right"><CurrencyAmount minorAmount={p.refundedMinor} currency={p.currency} /></dd>
              <dt className="text-[#64748B]">Remaining Refundable</dt>
              <dd className="text-right font-semibold"><CurrencyAmount minorAmount={refundableMinor} currency={p.currency} /></dd>
            </dl>
          </div>
        </div>
      )}

      {activeTab === 'Timeline' && (
        <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-5">
          <TransactionTimeline items={timelineItems} />
        </div>
      )}

      {activeTab === 'Refunds' && (
        <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] overflow-hidden">
          {detail.refunds.length === 0 ? (
            <p className="p-6 text-[13px] text-[#64748B]">No refunds recorded for this payment.</p>
          ) : (
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] text-[#64748B]">
                <tr>
                  <th className="px-4 py-2.5">Refund ID</th>
                  <th className="px-4 py-2.5 text-right">Amount</th>
                  <th className="px-4 py-2.5">Reason</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Requested</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {detail.refunds.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 font-mono text-[12px]">{r.id}</td>
                    <td className="px-4 py-2.5 text-right"><CurrencyAmount minorAmount={r.amountMinor} currency={r.currency} /></td>
                    <td className="px-4 py-2.5">{r.reason}</td>
                    <td className="px-4 py-2.5"><StatusBadge status={r.status} /></td>
                    <td className="px-4 py-2.5 text-[12px] text-[#64748B]">{new Date(r.requestedAt).toLocaleString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {activeTab === 'Ledger Entries' && (
        <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] overflow-hidden">
          {detail.ledgerEntries.length === 0 ? (
            <p className="p-6 text-[13px] text-[#64748B]">No posted journal entries for this payment state yet.</p>
          ) : (
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] text-[#64748B]">
                <tr>
                  <th className="px-4 py-2.5">Account</th>
                  <th className="px-4 py-2.5">Category</th>
                  <th className="px-4 py-2.5 text-right">Debit</th>
                  <th className="px-4 py-2.5 text-right">Credit</th>
                  <th className="px-4 py-2.5">Reference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {detail.ledgerEntries.map((e) => (
                  <tr key={e.id}>
                    <td className="px-4 py-2.5">
                      <p className="font-medium">{e.accountName}</p>
                      <p className="font-mono text-[11px] text-[#64748B]">{e.accountCode}</p>
                    </td>
                    <td className="px-4 py-2.5 capitalize text-[#64748B]">{e.accountCategory}</td>
                    <td className="px-4 py-2.5 text-right">
                      {e.direction === 'debit' ? <CurrencyAmount minorAmount={e.amountMinor} currency={e.currency} /> : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {e.direction === 'credit' ? <CurrencyAmount minorAmount={e.amountMinor} currency={e.currency} /> : '—'}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[12px] text-[#64748B]">{e.reference}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {activeTab === 'Provider Attempts' && (
        <div className="space-y-3">
          {detail.attempts.map((a) => (
            <div key={a.id} className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-4 space-y-2">
              <div className="flex items-center justify-between text-[13px]">
                <span className="font-medium">
                  Attempt #{a.attemptNumber} · {a.provider} ({a.latencyMs}ms)
                </span>
                <StatusBadge status={a.status} />
              </div>
              <CodeViewer title="Provider Response" code={JSON.stringify(a.responsePayload, null, 2)} />
            </div>
          ))}
        </div>
      )}

      {activeTab === 'Events' && (
        <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] overflow-hidden">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] text-[#64748B]">
              <tr>
                <th className="px-4 py-2.5">Event ID</th>
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5">Seq</th>
                <th className="px-4 py-2.5">Outbox Status</th>
                <th className="px-4 py-2.5">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {detail.events.map((ev) => (
                <tr key={ev.id}>
                  <td className="px-4 py-2.5 font-mono text-[12px]">{ev.id}</td>
                  <td className="px-4 py-2.5 font-mono text-[12px] text-[#2563EB]">{ev.eventType}</td>
                  <td className="px-4 py-2.5 font-mono text-[12px]">{ev.sequenceNumber}</td>
                  <td className="px-4 py-2.5"><StatusBadge status={ev.status} /></td>
                  <td className="px-4 py-2.5 text-[12px] text-[#64748B]">{new Date(ev.createdAt).toLocaleString('en-IN')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'Webhooks' && (
        <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] overflow-hidden">
          {detail.webhooks.length === 0 ? (
            <p className="p-6 text-[13px] text-[#64748B]">No webhook deliveries logged for this payment.</p>
          ) : (
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] text-[#64748B]">
                <tr>
                  <th className="px-4 py-2.5">Endpoint</th>
                  <th className="px-4 py-2.5">Event</th>
                  <th className="px-4 py-2.5">HTTP</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {detail.webhooks.map((w) => (
                  <tr key={w.id}>
                    <td className="px-4 py-2.5 font-mono text-[12px]">{w.url}</td>
                    <td className="px-4 py-2.5 font-mono text-[12px]">{w.eventType}</td>
                    <td className="px-4 py-2.5 font-mono text-[12px]">{w.responseStatus ?? '—'}</td>
                    <td className="px-4 py-2.5"><StatusBadge status={w.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {activeTab === 'Metadata' && (
        <CodeViewer title="Payment Metadata JSON" code={JSON.stringify(p.metadata, null, 2)} />
      )}

      {/* Refund Modal */}
      <ConfirmationDialog
        open={refundOpen}
        title="Initiate Refund"
        description="Backend validates refundable ceiling and posts immutable reversal ledger entries."
        confirmLabel="Submit Refund"
        tone="danger"
        loading={acting}
        onCancel={() => setRefundOpen(false)}
        onConfirm={() => void submitRefund()}
      >
        <div className="space-y-3 text-[13px]">
          <div className="rounded-[6px] border border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-1 text-[12px]">
            <div className="flex justify-between">
              <span className="text-[#64748B]">Captured Amount</span>
              <CurrencyAmount minorAmount={p.capturedMinor} currency={p.currency} />
            </div>
            <div className="flex justify-between">
              <span className="text-[#64748B]">Previously Refunded</span>
              <CurrencyAmount minorAmount={p.refundedMinor} currency={p.currency} />
            </div>
            <div className="flex justify-between font-semibold text-[#172B4D]">
              <span>Remaining Refundable</span>
              <CurrencyAmount minorAmount={refundableMinor} currency={p.currency} />
            </div>
          </div>
          <div>
            <label className="block text-[12px] font-medium">Refund Amount ({p.currency})</label>
            <input
              value={refundMajor}
              onChange={(e) => setRefundMajor(e.target.value)}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium">Reason</label>
            <input
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium">Provider Outcome Simulation</label>
            <select
              value={refundOutcome}
              onChange={(e) => setRefundOutcome(e.target.value as 'completed' | 'pending_provider')}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-2 text-[13px]"
            >
              <option value="completed">Immediate Confirmation (Completed)</option>
              <option value="pending_provider">Uncertain / Pending Provider Confirmation</option>
            </select>
          </div>
        </div>
      </ConfirmationDialog>
    </div>
  );
}
