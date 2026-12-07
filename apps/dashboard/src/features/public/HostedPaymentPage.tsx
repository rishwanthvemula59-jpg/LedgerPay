import React, { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ShieldAlert, CheckCircle2, Smartphone, CreditCard, Building, Wallet } from 'lucide-react';
import { decimalStringToMinor, type CurrencyCode, type PaymentMethodType } from '@ledgerpay/shared-types';
import { CurrencyAmount, StatusBadge, LoadingSkeleton, ErrorState } from '@ledgerpay/ui';
import { apiRequest, newIdempotencyKey } from '../../lib/api.js';

interface HostedLinkData {
  id: string;
  slug: string;
  merchantName: string;
  description: string;
  amountMinor: string;
  currency: CurrencyCode;
  allowPartial: boolean;
  status: string;
}

export function HostedPaymentPage() {
  const { slug } = useParams<{ slug: string }>();
  const [customerName, setCustomerName] = useState('Rohan Kulkarni (Sandbox)');
  const [customerEmail, setCustomerEmail] = useState('rohan.sandbox@example.in');
  const [customAmount, setCustomAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethodType>('upi');
  const [outcome, setOutcome] = useState<'success' | 'failure' | 'timeout'>('success');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ id: string; status: string; amountMinor: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['hosted-page', slug],
    queryFn: () => apiRequest<{ data: HostedLinkData }>(`/public/payment-links/${slug}`, { skipAuth: true }),
    enabled: Boolean(slug),
  });

  async function handleCheckout(e: React.FormEvent) {
    e.preventDefault();
    if (!query.data?.data) return;
    setError(null);
    setSubmitting(true);
    try {
      const amountMinor =
        query.data.data.allowPartial && customAmount.trim()
          ? decimalStringToMinor(customAmount).toString()
          : query.data.data.amountMinor;

      const res = await apiRequest<{ data: { id: string; status: string; amountMinor: string } }>(
        `/public/payment-links/${slug}/pay`,
        {
          method: 'POST',
          skipAuth: true,
          idempotencyKey: newIdempotencyKey('hosted'),
          body: {
            customerName,
            customerEmail,
            amountMinor,
            paymentMethod: method,
            simulateBehavior: outcome,
          },
        }
      );
      setResult(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout simulation failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F5F7FA] px-4 py-10">
      <div className="mx-auto max-w-lg space-y-4">
        <div className="flex items-start gap-2.5 rounded-[8px] border border-[#FED7AA] bg-[#FFF7ED] p-3 text-[12px] text-[#9A3412]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
          <span>
            <strong>Simulated Sandbox Checkout:</strong> No real money is charged. Do not enter real card numbers,
            CVVs, or UPI PINs.
          </span>
        </div>

        {query.isLoading ? (
          <LoadingSkeleton rows={4} />
        ) : query.isError || !query.data ? (
          <ErrorState title="Payment page unavailable" message="This payment link could not be loaded or has expired." />
        ) : result ? (
          <div className="rounded-[10px] border border-[#E2E8F0] bg-[#FFFFFF] p-6 text-center space-y-3">
            <CheckCircle2 className="mx-auto h-8 w-8 text-[#16865C]" />
            <h1 className="text-[18px] font-semibold text-[#172B4D]">Simulated Payment Submitted</h1>
            <p className="font-mono text-[12px] text-[#64748B]">{result.id}</p>
            <div className="flex items-center justify-center gap-3">
              <CurrencyAmount minorAmount={result.amountMinor} currency={query.data.data.currency} className="text-[18px]" />
              <StatusBadge status={result.status} />
            </div>
            <Link to="/app/transactions" className="inline-block rounded-[6px] bg-[#2563EB] px-4 py-2 text-[13px] font-medium text-white">
              Inspect in Dashboard
            </Link>
          </div>
        ) : (
          <form onSubmit={handleCheckout} className="rounded-[10px] border border-[#E2E8F0] bg-[#FFFFFF] p-6 space-y-4">
            <div className="border-b border-[#E2E8F0] pb-4">
              <p className="text-[12px] font-medium text-[#64748B]">{query.data.data.merchantName}</p>
              <h1 className="mt-0.5 text-[18px] font-semibold text-[#172B4D]">{query.data.data.description}</h1>
              <div className="mt-2 flex items-baseline gap-2">
                <CurrencyAmount
                  minorAmount={query.data.data.amountMinor}
                  currency={query.data.data.currency}
                  className="text-[24px] font-semibold text-[#172B4D]"
                />
                {query.data.data.allowPartial && <span className="text-[12px] text-[#64748B]">(Partial allowed)</span>}
              </div>
            </div>

            {error && (
              <div className="rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] p-2.5 text-[12px] text-[#DC2626]">
                {error}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[12px] font-medium">Customer Name</label>
                <input
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium">Contact Email</label>
                <input
                  type="email"
                  required
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
                />
              </div>
            </div>

            {query.data.data.allowPartial && (
              <div>
                <label className="block text-[12px] font-medium">Custom Amount ({query.data.data.currency})</label>
                <input
                  type="text"
                  placeholder="Leave blank for full amount"
                  value={customAmount}
                  onChange={(e) => setCustomAmount(e.target.value)}
                  className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
                />
              </div>
            )}

            <div>
              <label className="block text-[12px] font-medium mb-1.5">Simulated Payment Method (Tokenized)</label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'upi', label: 'UPI Intent (Simulated)', icon: Smartphone },
                  { id: 'card_credit', label: 'Test Card Token', icon: CreditCard },
                  { id: 'netbanking', label: 'Test NetBanking', icon: Building },
                  { id: 'wallet', label: 'Test Wallet', icon: Wallet },
                ].map((opt) => {
                  const Icon = opt.icon;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setMethod(opt.id as PaymentMethodType)}
                      className={`flex items-center gap-2 rounded-[6px] border px-3 py-2 text-[12px] font-medium ${
                        method === opt.id
                          ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1E40AF]'
                          : 'border-[#E2E8F0] bg-[#FFFFFF] text-[#172B4D]'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-medium">Simulated Provider Response</label>
              <select
                value={outcome}
                onChange={(e) => setOutcome(e.target.value as 'success' | 'failure' | 'timeout')}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
              >
                <option value="success">Success (Authorize & Capture)</option>
                <option value="failure">Declined by Issuer</option>
                <option value="timeout">Provider Timeout (Status Unknown)</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="h-10 w-full rounded-[6px] bg-[#2563EB] text-[13px] font-medium text-white hover:bg-[#1D4ED8] disabled:opacity-50"
            >
              {submitting ? 'Executing simulated payment...' : 'Simulate Payment'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
