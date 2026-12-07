import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, ExternalLink, Ban } from 'lucide-react';
import { decimalStringToMinor, type CurrencyCode } from '@ledgerpay/shared-types';
import {
  PageHeader,
  StatusBadge,
  CurrencyAmount,
  CopyButton,
  LoadingSkeleton,
  ErrorState,
  EmptyState,
  ConfirmationDialog,
  DetailDrawer,
  PermissionGuard,
} from '@ledgerpay/ui';
import { FilterToolbar } from '../../components/FilterToolbar.js';
import { apiRequest, newIdempotencyKey } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.js';
import { useToast } from '../../components/ToastProvider.js';

interface OrderItem {
  id: string;
  receipt: string;
  amountMinor: string;
  currency: CurrencyCode;
  status: string;
  customerName: string | null;
  expiresAt: string;
  createdAt: string;
}

interface PaymentLinkItem {
  id: string;
  slug: string;
  description: string;
  amountMinor: string;
  currency: CurrencyCode;
  allowPartial: boolean;
  status: string;
  customerName: string | null;
  paymentCount: number;
  expiresAt: string;
  createdAt: string;
}

interface CustomerItem {
  id: string;
  name: string;
  email: string;
  phone: string;
  totalVolumeMinor: string;
  totalRefundedMinor: string;
  paymentCount: number;
  currency: CurrencyCode;
  createdAt: string;
}

export function OrdersPage() {
  const { activeMerchant, activeRole } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [receipt, setReceipt] = useState(`RCPT-${Math.floor(1000 + Math.random() * 9000)}`);
  const [amountMajor, setAmountMajor] = useState('4500.00');
  const [saving, setSaving] = useState(false);

  const query = useQuery({
    queryKey: ['orders', activeMerchant?.id, search],
    queryFn: () => apiRequest<{ data: OrderItem[] }>(`/orders?search=${encodeURIComponent(search)}`),
    enabled: Boolean(activeMerchant?.id),
  });

  async function handleCreate() {
    setSaving(true);
    try {
      await apiRequest('/orders', {
        method: 'POST',
        idempotencyKey: newIdempotencyKey('ord'),
        body: {
          amountMinor: decimalStringToMinor(amountMajor).toString(),
          currency: activeMerchant?.defaultCurrency ?? 'INR',
          receipt,
        },
      });
      setOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['orders'] });
      pushToast({ title: 'Order created', tone: 'success' });
    } catch (err) {
      pushToast({ title: 'Failed to create order', description: err instanceof Error ? err.message : 'Error', tone: 'error' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Orders"
        description="Server-created payment orders prevent amount tampering prior to checkout."
        actions={
          <PermissionGuard role={activeRole} permission="orders:write">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-[6px] bg-[#2563EB] px-3.5 text-[13px] font-medium text-white hover:bg-[#1D4ED8]"
            >
              <Plus className="h-4 w-4" /> Create Order
            </button>
          </PermissionGuard>
        }
      />

      <FilterToolbar search={search} onSearchChange={setSearch} searchPlaceholder="Search order ID or receipt..." />

      {query.isLoading ? (
        <LoadingSkeleton rows={6} />
      ) : query.isError ? (
        <ErrorState message="We couldn't load orders." onRetry={() => void query.refetch()} />
      ) : (query.data?.data.length ?? 0) === 0 ? (
        <EmptyState title="No orders found" description="Create an order to bind an expected payment amount." />
      ) : (
        <div className="overflow-x-auto rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF]">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] text-[#64748B]">
              <tr>
                <th className="px-4 py-2.5">Order ID</th>
                <th className="px-4 py-2.5">Merchant Receipt</th>
                <th className="px-4 py-2.5 text-right">Amount</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Expires</th>
                <th className="px-4 py-2.5">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {query.data?.data.map((o) => (
                <tr key={o.id} className="h-[46px] hover:bg-[#F8FAFC]">
                  <td className="px-4 py-2 font-mono text-[12px]">
                    {o.id.slice(0, 14)}… <CopyButton value={o.id} />
                  </td>
                  <td className="px-4 py-2 font-mono text-[12px]">{o.receipt}</td>
                  <td className="px-4 py-2 text-right">
                    <CurrencyAmount minorAmount={o.amountMinor} currency={o.currency} />
                  </td>
                  <td className="px-4 py-2"><StatusBadge status={o.status} /></td>
                  <td className="px-4 py-2 text-[12px] text-[#64748B]">{new Date(o.expiresAt).toLocaleDateString('en-IN')}</td>
                  <td className="px-4 py-2 text-[12px] text-[#64748B]">{new Date(o.createdAt).toLocaleString('en-IN')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmationDialog
        open={open}
        title="Create Order"
        description="Locks order amount and receipt prior to initiating checkout."
        confirmLabel="Create Order"
        loading={saving}
        onCancel={() => setOpen(false)}
        onConfirm={() => void handleCreate()}
      >
        <div className="space-y-3">
          <div>
            <label className="block text-[12px] font-medium">Receipt Reference</label>
            <input
              value={receipt}
              onChange={(e) => setReceipt(e.target.value)}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 font-mono text-[12px]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium">Amount ({activeMerchant?.defaultCurrency ?? 'INR'})</label>
            <input
              value={amountMajor}
              onChange={(e) => setAmountMajor(e.target.value)}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
            />
          </div>
        </div>
      </ConfirmationDialog>
    </div>
  );
}

export function PaymentLinksPage({ pagesMode = false }: { pagesMode?: boolean }) {
  const { activeMerchant, activeRole } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [description, setDescription] = useState('Annual Enterprise Plan Subscription');
  const [amountMajor, setAmountMajor] = useState('12500.00');
  const [allowPartial, setAllowPartial] = useState(pagesMode);
  const [saving, setSaving] = useState(false);

  const query = useQuery({
    queryKey: ['payment-links', activeMerchant?.id, search],
    queryFn: () => apiRequest<{ data: PaymentLinkItem[] }>(`/payment-links?search=${encodeURIComponent(search)}`),
    enabled: Boolean(activeMerchant?.id),
  });

  async function handleCreate() {
    setSaving(true);
    try {
      await apiRequest('/payment-links', {
        method: 'POST',
        body: {
          amountMinor: decimalStringToMinor(amountMajor).toString(),
          currency: activeMerchant?.defaultCurrency ?? 'INR',
          description,
          allowPartial,
        },
      });
      setOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['payment-links'] });
      pushToast({ title: 'Payment link created', tone: 'success' });
    } catch (err) {
      pushToast({ title: 'Failed to create payment link', description: err instanceof Error ? err.message : 'Error', tone: 'error' });
    } finally {
      setSaving(false);
    }
  }

  async function disableLink(id: string) {
    try {
      await apiRequest(`/payment-links/${id}/disable`, { method: 'POST' });
      await queryClient.invalidateQueries({ queryKey: ['payment-links'] });
      pushToast({ title: 'Payment link disabled', tone: 'info' });
    } catch (err) {
      pushToast({ title: 'Action failed', description: err instanceof Error ? err.message : 'Error', tone: 'error' });
    }
  }

  return (
    <div>
      <PageHeader
        title={pagesMode ? 'Hosted Payment Pages' : 'Payment Links'}
        description={
          pagesMode
            ? 'Configurable simulated hosted checkout pages with merchant branding and safe test rails.'
            : 'Generate shareable sandbox checkout URLs with optional partial payments and expiry.'
        }
        actions={
          <PermissionGuard role={activeRole} permission="payment_links:write">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-[6px] bg-[#2563EB] px-3.5 text-[13px] font-medium text-white hover:bg-[#1D4ED8]"
            >
              <Plus className="h-4 w-4" /> Create {pagesMode ? 'Payment Page' : 'Payment Link'}
            </button>
          </PermissionGuard>
        }
      />

      <FilterToolbar search={search} onSearchChange={setSearch} searchPlaceholder="Search slug or description..." />

      {query.isLoading ? (
        <LoadingSkeleton rows={5} />
      ) : query.isError ? (
        <ErrorState message="We couldn't load payment links." onRetry={() => void query.refetch()} />
      ) : (query.data?.data.length ?? 0) === 0 ? (
        <EmptyState title="No payment links yet" description="Create a sandbox payment link to test hosted checkout." />
      ) : (
        <div className="overflow-x-auto rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF]">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] text-[#64748B]">
              <tr>
                <th className="px-4 py-2.5">Description</th>
                <th className="px-4 py-2.5">Hosted URL</th>
                <th className="px-4 py-2.5 text-right">Amount</th>
                <th className="px-4 py-2.5">Partial</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {query.data?.data.map((link) => {
                const shareUrl = `${window.location.origin}/pay/${link.slug}`;
                return (
                  <tr key={link.id} className="h-[48px] hover:bg-[#F8FAFC]">
                    <td className="px-4 py-2 font-medium">{link.description}</td>
                    <td className="px-4 py-2 font-mono text-[12px] text-[#2563EB]">
                      <div className="flex items-center gap-1.5">
                        <Link to={`/pay/${link.slug}`} className="hover:underline inline-flex items-center gap-1">
                          /pay/{link.slug}
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                        <CopyButton value={shareUrl} label="Copy URL" />
                      </div>
                    </td>
                    <td className="px-4 py-2 text-right">
                      <CurrencyAmount minorAmount={link.amountMinor} currency={link.currency} />
                    </td>
                    <td className="px-4 py-2 text-[12px] text-[#64748B]">{link.allowPartial ? 'Enabled' : 'Fixed'}</td>
                    <td className="px-4 py-2"><StatusBadge status={link.status} /></td>
                    <td className="px-4 py-2">
                      {link.status === 'active' && (
                        <button
                          type="button"
                          onClick={() => void disableLink(link.id)}
                          className="inline-flex items-center gap-1 rounded-[6px] border border-[#E2E8F0] px-2 py-1 text-[12px] text-[#64748B] hover:text-[#DC2626]"
                        >
                          <Ban className="h-3 w-3" /> Disable
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmationDialog
        open={open}
        title={pagesMode ? 'Create Hosted Payment Page' : 'Create Payment Link'}
        description="Generates a simulated sandbox checkout URL. Never collects real card numbers or UPI PINs."
        confirmLabel="Create"
        loading={saving}
        onCancel={() => setOpen(false)}
        onConfirm={() => void handleCreate()}
      >
        <div className="space-y-3">
          <div>
            <label className="block text-[12px] font-medium">Description</label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium">Amount ({activeMerchant?.defaultCurrency ?? 'INR'})</label>
            <input
              value={amountMajor}
              onChange={(e) => setAmountMajor(e.target.value)}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
            />
          </div>
          <label className="flex items-center gap-2 text-[12px]">
            <input
              type="checkbox"
              checked={allowPartial}
              onChange={(e) => setAllowPartial(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-[#CBD5E1]"
            />
            Allow customer-entered / partial payment amounts
          </label>
        </div>
      </ConfirmationDialog>
    </div>
  );
}

export function CustomersPage() {
  const { activeMerchant } = useAuth();
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['customers', activeMerchant?.id, search],
    queryFn: () => apiRequest<{ data: CustomerItem[] }>(`/customers?search=${encodeURIComponent(search)}`),
    enabled: Boolean(activeMerchant?.id),
  });

  const detailQuery = useQuery({
    queryKey: ['customer-detail', selectedId],
    queryFn: () =>
      apiRequest<{
        data: {
          customer: CustomerItem;
          payments: Array<{ id: string; amountMinor: string; currency: CurrencyCode; status: string; createdAt: string }>;
        };
      }>(`/customers/${selectedId}`),
    enabled: Boolean(selectedId),
  });

  return (
    <div>
      <PageHeader
        title="Customers"
        description="Synthetic customer directory with payment volume, refund exposure, and transaction history."
      />
      <FilterToolbar search={search} onSearchChange={setSearch} searchPlaceholder="Search customer name or email..." />

      {query.isLoading ? (
        <LoadingSkeleton rows={6} />
      ) : query.isError ? (
        <ErrorState message="We couldn't load customers." onRetry={() => void query.refetch()} />
      ) : (query.data?.data.length ?? 0) === 0 ? (
        <EmptyState title="No customers matched" description="Try another search query." />
      ) : (
        <div className="overflow-x-auto rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF]">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] text-[#64748B]">
              <tr>
                <th className="px-4 py-2.5">Customer</th>
                <th className="px-4 py-2.5">Phone</th>
                <th className="px-4 py-2.5 text-right">Payments</th>
                <th className="px-4 py-2.5 text-right">Total Volume</th>
                <th className="px-4 py-2.5 text-right">Refunded</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {query.data?.data.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => setSelectedId(c.id)}
                  className="h-[46px] cursor-pointer hover:bg-[#F8FAFC]"
                >
                  <td className="px-4 py-2">
                    <p className="font-medium text-[#172B4D]">{c.name}</p>
                    <p className="text-[11px] text-[#64748B]">{c.email}</p>
                  </td>
                  <td className="px-4 py-2 font-mono text-[12px] text-[#64748B]">{c.phone}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{c.paymentCount}</td>
                  <td className="px-4 py-2 text-right">
                    <CurrencyAmount minorAmount={c.totalVolumeMinor} currency={c.currency} />
                  </td>
                  <td className="px-4 py-2 text-right">
                    <CurrencyAmount minorAmount={c.totalRefundedMinor} currency={c.currency} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <DetailDrawer
        open={Boolean(selectedId)}
        title={detailQuery.data?.data.customer.name ?? 'Customer Profile'}
        subtitle={detailQuery.data?.data.customer.email}
        onClose={() => setSelectedId(null)}
      >
        {detailQuery.isLoading ? (
          <LoadingSkeleton rows={4} />
        ) : detailQuery.data ? (
          <div className="space-y-4 text-[13px]">
            <div className="grid grid-cols-2 gap-3 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <div>
                <p className="text-[11px] text-[#64748B]">Lifetime Volume</p>
                <p className="font-semibold">
                  <CurrencyAmount
                    minorAmount={detailQuery.data.data.customer.totalVolumeMinor}
                    currency={detailQuery.data.data.customer.currency}
                  />
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#64748B]">Total Refunded</p>
                <p className="font-semibold">
                  <CurrencyAmount
                    minorAmount={detailQuery.data.data.customer.totalRefundedMinor}
                    currency={detailQuery.data.data.customer.currency}
                  />
                </p>
              </div>
            </div>
            <h3 className="font-semibold text-[#172B4D]">Recent Customer Payments</h3>
            <ul className="divide-y divide-[#E2E8F0] rounded-[8px] border border-[#E2E8F0]">
              {detailQuery.data.data.payments.map((p) => (
                <li key={p.id} className="flex items-center justify-between px-3 py-2">
                  <div>
                    <Link to={`/app/transactions/${p.id}`} className="font-mono text-[12px] text-[#2563EB] hover:underline">
                      {p.id.slice(0, 14)}…
                    </Link>
                    <p className="text-[11px] text-[#64748B]">{new Date(p.createdAt).toLocaleString('en-IN')}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <CurrencyAmount minorAmount={p.amountMinor} currency={p.currency} />
                    <StatusBadge status={p.status} />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </DetailDrawer>
    </div>
  );
}
