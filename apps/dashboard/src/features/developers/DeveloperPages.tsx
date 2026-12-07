import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Plus, RefreshCw, Send, Trash2 } from 'lucide-react';
import {
  PageHeader,
  StatusBadge,
  CopyButton,
  CodeViewer,
  LoadingSkeleton,
  ErrorState,
  ConfirmationDialog,
  DetailDrawer,
  PermissionGuard,
} from '@ledgerpay/ui';
import { apiRequest } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.js';
import { useToast } from '../../components/ToastProvider.js';

interface ApiKeyItem {
  id: string;
  name: string;
  prefix: string;
  environment: string;
  scopes: string[];
  status: string;
  lastUsedAt: string | null;
  createdAt: string;
}

interface WebhookEndpointItem {
  id: string;
  url: string;
  description: string | null;
  events: string[];
  status: string;
  createdAt: string;
}

interface WebhookDeliveryItem {
  id: string;
  endpointId: string;
  url: string;
  eventType: string;
  responseStatus: number | null;
  attemptCount: number;
  status: string;
  requestHeaders: Record<string, string>;
  responseBody: string | null;
  createdAt: string;
}

export function ApiKeysPage() {
  const { activeMerchant, activeRole } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('Backend Checkout Service');
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['api-keys', activeMerchant?.id],
    queryFn: () => apiRequest<{ data: ApiKeyItem[] }>('/developers/api-keys'),
    enabled: Boolean(activeMerchant?.id),
  });

  async function handleCreate() {
    try {
      const res = await apiRequest<{ data: ApiKeyItem; secretOnce: string }>('/developers/api-keys', {
        method: 'POST',
        body: { name, environment: 'sandbox', scopes: ['payments:write', 'payments:read', 'refunds:write'] },
      });
      setOpen(false);
      setRevealedSecret(res.secretOnce);
      await queryClient.invalidateQueries({ queryKey: ['api-keys'] });
      pushToast({ title: 'API key generated', description: 'Copy the secret now; it will not be shown again.', tone: 'success' });
    } catch (err) {
      pushToast({ title: 'Failed to create API key', description: err instanceof Error ? err.message : 'Error', tone: 'error' });
    }
  }

  async function revoke(id: string) {
    try {
      await apiRequest(`/developers/api-keys/${id}/revoke`, { method: 'POST' });
      await queryClient.invalidateQueries({ queryKey: ['api-keys'] });
      pushToast({ title: 'API key revoked', tone: 'info' });
    } catch (err) {
      pushToast({ title: 'Failed to revoke', description: err instanceof Error ? err.message : 'Error', tone: 'error' });
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="API Keys"
        description="Only secure salted hashes are stored in PostgreSQL. Secret keys are revealed once at creation."
        actions={
          <PermissionGuard role={activeRole} permission="developers:write">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-[6px] bg-[#2563EB] px-3.5 text-[13px] font-medium text-white"
            >
              <Plus className="h-4 w-4" /> Create API Key
            </button>
          </PermissionGuard>
        }
      />

      {revealedSecret && (
        <div className="rounded-[8px] border border-[#BBF7D0] bg-[#ECFDF3] p-4 space-y-2">
          <p className="text-[13px] font-semibold text-[#16865C]">
            Copy your new Sandbox Secret Key now (shown once only):
          </p>
          <div className="flex items-center justify-between rounded-[6px] border border-[#BBF7D0] bg-[#FFFFFF] px-3 py-2 font-mono text-[12px]">
            <span>{revealedSecret}</span>
            <CopyButton value={revealedSecret} label="Copy secret key" />
          </div>
        </div>
      )}

      {query.isLoading ? (
        <LoadingSkeleton rows={4} />
      ) : query.isError ? (
        <ErrorState message="We couldn't load API keys." onRetry={() => void query.refetch()} />
      ) : (
        <div className="overflow-x-auto rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF]">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] text-[#64748B]">
              <tr>
                <th className="px-4 py-2.5">Name</th>
                <th className="px-4 py-2.5">Prefix</th>
                <th className="px-4 py-2.5">Scopes</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Last Used</th>
                <th className="px-4 py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {query.data?.data.map((k) => (
                <tr key={k.id} className="h-[46px]">
                  <td className="px-4 py-2 font-medium flex items-center gap-2">
                    <KeyRound className="h-3.5 w-3.5 text-[#64748B]" /> {k.name}
                  </td>
                  <td className="px-4 py-2 font-mono text-[12px]">{k.prefix}••••••••</td>
                  <td className="px-4 py-2 text-[11px] text-[#64748B]">{k.scopes.join(', ')}</td>
                  <td className="px-4 py-2"><StatusBadge status={k.status} /></td>
                  <td className="px-4 py-2 text-[12px] text-[#64748B]">
                    {k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleString('en-IN') : 'Never'}
                  </td>
                  <td className="px-4 py-2">
                    {k.status === 'active' && (
                      <PermissionGuard role={activeRole} permission="developers:write">
                        <button
                          type="button"
                          onClick={() => void revoke(k.id)}
                          className="inline-flex items-center gap-1 rounded-[6px] border border-[#FECACA] px-2 py-1 text-[12px] text-[#DC2626]"
                        >
                          <Trash2 className="h-3 w-3" /> Revoke
                        </button>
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
        open={open}
        title="Create Scoped Sandbox API Key"
        description="Generates an lp_test_ prefixed key stored exclusively as an SHA-256 salted hash."
        confirmLabel="Generate Key"
        onCancel={() => setOpen(false)}
        onConfirm={() => void handleCreate()}
      >
        <div>
          <label className="block text-[12px] font-medium">Key Label</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
          />
        </div>
      </ConfirmationDialog>
    </div>
  );
}

export function WebhooksPage() {
  const { activeMerchant, activeRole } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('https://webhook.example.in/ledgerpay');
  const [selectedDelivery, setSelectedDelivery] = useState<WebhookDeliveryItem | null>(null);

  const query = useQuery({
    queryKey: ['webhooks', activeMerchant?.id],
    queryFn: () =>
      apiRequest<{ endpoints: WebhookEndpointItem[]; deliveries: WebhookDeliveryItem[] }>('/developers/webhooks'),
    enabled: Boolean(activeMerchant?.id),
  });

  async function createEndpoint() {
    try {
      await apiRequest('/developers/webhooks', {
        method: 'POST',
        body: {
          url,
          description: 'Sandbox payment & refund notifications',
          events: ['payment.captured', 'payment.failed', 'refund.completed', 'risk.transaction_flagged'],
        },
      });
      setOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['webhooks'] });
      pushToast({ title: 'Webhook endpoint registered', tone: 'success' });
    } catch (err) {
      pushToast({ title: 'Invalid webhook endpoint', description: err instanceof Error ? err.message : 'SSRF or URL error', tone: 'error' });
    }
  }

  async function sendTest(id: string) {
    try {
      await apiRequest(`/developers/webhooks/${id}/test`, { method: 'POST' });
      await queryClient.invalidateQueries({ queryKey: ['webhooks'] });
      pushToast({ title: 'Signed test webhook dispatched', tone: 'success' });
    } catch (err) {
      pushToast({ title: 'Test dispatch failed', description: err instanceof Error ? err.message : 'Error', tone: 'error' });
    }
  }

  async function retryDelivery(id: string) {
    try {
      await apiRequest(`/developers/webhook-deliveries/${id}/retry`, { method: 'POST' });
      await queryClient.invalidateQueries({ queryKey: ['webhooks'] });
      pushToast({ title: 'Delivery retry queued', tone: 'info' });
    } catch (err) {
      pushToast({ title: 'Retry failed', description: err instanceof Error ? err.message : 'Error', tone: 'error' });
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Webhooks"
        description="HMAC-SHA256 signed event notifications with SSRF host validation and replay protection."
        actions={
          <PermissionGuard role={activeRole} permission="developers:write">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-[6px] bg-[#2563EB] px-3.5 text-[13px] font-medium text-white"
            >
              <Plus className="h-4 w-4" /> Add Endpoint
            </button>
          </PermissionGuard>
        }
      />

      {query.isLoading ? (
        <LoadingSkeleton rows={6} />
      ) : query.isError ? (
        <ErrorState message="We couldn't load webhooks." onRetry={() => void query.refetch()} />
      ) : (
        <>
          <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] overflow-hidden">
            <div className="border-b border-[#E2E8F0] px-4 py-3 text-[14px] font-semibold">Registered Endpoints</div>
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] text-[#64748B]">
                <tr>
                  <th className="px-4 py-2.5">Target URL</th>
                  <th className="px-4 py-2.5">Subscribed Events</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {query.data?.endpoints.map((ep) => (
                  <tr key={ep.id} className="h-[46px]">
                    <td className="px-4 py-2 font-mono text-[12px]">{ep.url}</td>
                    <td className="px-4 py-2 text-[11px] text-[#64748B]">{ep.events.join(', ')}</td>
                    <td className="px-4 py-2"><StatusBadge status={ep.status} /></td>
                    <td className="px-4 py-2">
                      <button
                        type="button"
                        onClick={() => void sendTest(ep.id)}
                        className="inline-flex items-center gap-1 rounded-[6px] border border-[#CBD5E1] px-2.5 py-1 text-[12px] hover:bg-[#F8FAFC]"
                      >
                        <Send className="h-3 w-3" /> Send Test
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] overflow-hidden">
            <div className="border-b border-[#E2E8F0] px-4 py-3 text-[14px] font-semibold">Delivery History</div>
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] text-[#64748B]">
                <tr>
                  <th className="px-4 py-2.5">Event Type</th>
                  <th className="px-4 py-2.5">Endpoint</th>
                  <th className="px-4 py-2.5">HTTP</th>
                  <th className="px-4 py-2.5">Attempts</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Retry</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {query.data?.deliveries.slice(0, 40).map((d) => (
                  <tr key={d.id} onClick={() => setSelectedDelivery(d)} className="h-[44px] cursor-pointer hover:bg-[#F8FAFC]">
                    <td className="px-4 py-2 font-mono text-[12px] text-[#2563EB]">{d.eventType}</td>
                    <td className="px-4 py-2 font-mono text-[12px] text-[#64748B] max-w-xs truncate">{d.url}</td>
                    <td className="px-4 py-2 font-mono text-[12px]">{d.responseStatus ?? '—'}</td>
                    <td className="px-4 py-2 tabular-nums">{d.attemptCount}</td>
                    <td className="px-4 py-2"><StatusBadge status={d.status} /></td>
                    <td className="px-4 py-2">
                      {d.status === 'failed' && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void retryDelivery(d.id);
                          }}
                          className="inline-flex items-center gap-1 rounded-[6px] border border-[#CBD5E1] px-2 py-1 text-[11px]"
                        >
                          <RefreshCw className="h-3 w-3" /> Retry
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <ConfirmationDialog
        open={open}
        title="Register Webhook Endpoint"
        description="Private/loopback SSRF destinations are blocked by server validation."
        confirmLabel="Add Endpoint"
        onCancel={() => setOpen(false)}
        onConfirm={() => void createEndpoint()}
      >
        <div>
          <label className="block text-[12px] font-medium">HTTPS Endpoint URL</label>
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 font-mono text-[12px]"
          />
        </div>
      </ConfirmationDialog>

      <DetailDrawer
        open={Boolean(selectedDelivery)}
        title="Webhook Delivery Inspection"
        subtitle={selectedDelivery?.id}
        onClose={() => setSelectedDelivery(null)}
      >
        {selectedDelivery && (
          <div className="space-y-4">
            <CodeViewer title="Signed Headers (Secret Redacted)" code={JSON.stringify(selectedDelivery.requestHeaders, null, 2)} />
            <CodeViewer title="Response Body" code={selectedDelivery.responseBody ?? 'No response body captured'} />
          </div>
        )}
      </DetailDrawer>
    </div>
  );
}

export function ApiLogsPage() {
  const { activeMerchant } = useAuth();
  const [selected, setSelected] = useState<Record<string, unknown> | null>(null);

  const query = useQuery({
    queryKey: ['api-logs', activeMerchant?.id],
    queryFn: () =>
      apiRequest<{
        data: Array<{
          id: string;
          requestId: string;
          method: string;
          path: string;
          statusCode: number;
          durationMs: number;
          environment: string;
          redactedHeaders: Record<string, unknown>;
          createdAt: string;
        }>;
      }>('/developers/logs'),
    enabled: Boolean(activeMerchant?.id),
  });

  return (
    <div className="space-y-5">
      <PageHeader title="API Logs" description="Request telemetry with correlation IDs and automatic credential redaction." />
      {query.isLoading ? (
        <LoadingSkeleton rows={6} />
      ) : query.isError ? (
        <ErrorState message="We couldn't load API logs." onRetry={() => void query.refetch()} />
      ) : (
        <div className="overflow-x-auto rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF]">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] text-[#64748B]">
              <tr>
                <th className="px-4 py-2.5">Request ID</th>
                <th className="px-4 py-2.5">Method</th>
                <th className="px-4 py-2.5">Endpoint</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Duration</th>
                <th className="px-4 py-2.5">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {query.data?.data.map((log) => (
                <tr key={log.id} onClick={() => setSelected(log)} className="h-[44px] cursor-pointer hover:bg-[#F8FAFC]">
                  <td className="px-4 py-2 font-mono text-[12px] text-[#2563EB]">{log.requestId}</td>
                  <td className="px-4 py-2 font-mono text-[12px] font-semibold">{log.method}</td>
                  <td className="px-4 py-2 font-mono text-[12px]">{log.path}</td>
                  <td className="px-4 py-2">
                    <StatusBadge status={log.statusCode >= 400 ? 'failed' : 'completed'} label={String(log.statusCode)} />
                  </td>
                  <td className="px-4 py-2 text-right font-mono text-[12px]">{log.durationMs}ms</td>
                  <td className="px-4 py-2 text-[12px] text-[#64748B]">{new Date(log.createdAt).toLocaleString('en-IN')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <DetailDrawer open={Boolean(selected)} title="API Request Inspection" onClose={() => setSelected(null)}>
        {selected && <CodeViewer title="Redacted Request Trace" code={JSON.stringify(selected, null, 2)} />}
      </DetailDrawer>
    </div>
  );
}

export function EventsExplorerPage() {
  const { activeMerchant } = useAuth();
  const [search, setSearch] = useState('');

  const query = useQuery({
    queryKey: ['events-explorer', activeMerchant?.id, search],
    queryFn: () =>
      apiRequest<{
        data: Array<{
          id: string;
          eventType: string;
          aggregateType: string;
          aggregateId: string;
          sequenceNumber: number;
          status: string;
          payload: Record<string, unknown>;
          createdAt: string;
        }>;
      }>(`/developers/events?search=${encodeURIComponent(search)}`),
    enabled: Boolean(activeMerchant?.id),
  });

  return (
    <div className="space-y-5">
      <PageHeader title="Event Explorer" description="Durable transactional outbox event stream with sequence ordering." />
      <input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Filter by event type or aggregate ID..."
        className="h-9 w-full max-w-md rounded-[6px] border border-[#CBD5E1] bg-[#FFFFFF] px-3 text-[13px]"
      />
      {query.isLoading ? (
        <LoadingSkeleton rows={6} />
      ) : query.isError ? (
        <ErrorState message="We couldn't load events." onRetry={() => void query.refetch()} />
      ) : (
        <div className="overflow-x-auto rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF]">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] text-[#64748B]">
              <tr>
                <th className="px-4 py-2.5">Event ID</th>
                <th className="px-4 py-2.5">Event Type</th>
                <th className="px-4 py-2.5">Aggregate</th>
                <th className="px-4 py-2.5">Seq</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {query.data?.data.map((ev) => (
                <tr key={ev.id} className="h-[44px]">
                  <td className="px-4 py-2 font-mono text-[12px]">{ev.id.slice(0, 14)}…</td>
                  <td className="px-4 py-2 font-mono text-[12px] text-[#2563EB]">{ev.eventType}</td>
                  <td className="px-4 py-2 font-mono text-[12px] text-[#64748B]">
                    {ev.aggregateType}:{ev.aggregateId.slice(0, 10)}…
                  </td>
                  <td className="px-4 py-2 font-mono text-[12px]">{ev.sequenceNumber}</td>
                  <td className="px-4 py-2"><StatusBadge status={ev.status} /></td>
                  <td className="px-4 py-2 text-[12px] text-[#64748B]">{new Date(ev.createdAt).toLocaleString('en-IN')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const API_SECTIONS = [
  {
    id: 'Authentication',
    method: 'HEADER',
    endpoint: 'Authorization: Bearer lp_test_...',
    desc: 'Authenticate API requests using scoped API keys or short-lived JWT tokens. Live keys are disabled in Sandbox.',
    curl: `curl https://sandbox.ledgerpay.in/api/v1/payments -H "Authorization: Bearer lp_test_..."`,
    js: `const lp = new LedgerPayClient({ baseUrl: "https://sandbox.ledgerpay.in/api/v1", apiKey: process.env.LEDGERPAY_KEY });`,
    py: `headers = {"Authorization": f"Bearer {os.environ['LEDGERPAY_KEY']}"}`,
  },
  {
    id: 'Payments & Idempotency',
    method: 'POST',
    endpoint: '/api/v1/payments',
    desc: 'Executes a payment with mandatory Idempotency-Key. Retrying with identical payload replays the stored response; mismatched payload returns 409 Conflict.',
    curl: `curl -X POST https://sandbox.ledgerpay.in/api/v1/payments -H "Idempotency-Key: idem_01" -d '{"customerId":"...","amountMinor":"125000","currency":"INR","paymentMethod":"upi"}'`,
    js: `await lp.createPayment({ customerId, amountMinor: "125000", currency: "INR", paymentMethod: "upi" }, "idem_01");`,
    py: `requests.post(f"{BASE}/payments", headers={**headers, "Idempotency-Key": "idem_01"}, json=payload)`,
  },
  {
    id: 'Wallets & Transfers',
    method: 'POST',
    endpoint: '/api/v1/wallets/transfer',
    desc: 'Transfers value atomically between wallets with deterministic ordered row locks preventing negative balances.',
    curl: `curl -X POST https://sandbox.ledgerpay.in/api/v1/wallets/transfer -H "Idempotency-Key: xfer_01" -d '{"sourceWalletId":"...","destinationWalletId":"...","amountMinor":"50000"}'`,
    js: `await fetch("/api/v1/wallets/transfer", { method: "POST", headers, body: JSON.stringify(payload) });`,
    py: `requests.post(f"{BASE}/wallets/transfer", headers=headers, json=payload)`,
  },
  {
    id: 'Refunds & Payouts',
    method: 'POST',
    endpoint: '/api/v1/refunds · /api/v1/payouts',
    desc: 'Refunds validate captured ceiling minus prior refunds. Payouts enforce maker-checker approval and balance reservation.',
    curl: `curl -X POST https://sandbox.ledgerpay.in/api/v1/refunds -H "Idempotency-Key: ref_01" -d '{"paymentId":"...","amountMinor":"25000","reason":"Partial return"}'`,
    js: `await lp.createRefund({ paymentId, amountMinor: "25000", reason: "Partial return" }, "ref_01");`,
    py: `requests.post(f"{BASE}/refunds", headers=headers, json=payload)`,
  },
  {
    id: 'Ledger & Reconciliation',
    method: 'POST',
    endpoint: '/api/v1/ledger/transactions · /api/v1/reconciliation/ingest',
    desc: 'Posts balanced double-entry transactions (SUM(debits) == SUM(credits)) and runs multi-pass settlement matching.',
    curl: `curl https://sandbox.ledgerpay.in/api/v1/ledger/overview -H "Authorization: Bearer lp_test_..."`,
    js: `const overview = await fetch("/api/v1/ledger/overview", { headers }).then(r => r.json());`,
    py: `requests.get(f"{BASE}/ledger/overview", headers=headers).json()`,
  },
  {
    id: 'Pagination & Errors',
    method: 'GET',
    endpoint: '?limit=20&starting_after=...',
    desc: 'Supports cursor and page-based pagination plus Stripe-style structured errors { error: { type, code, message, request_id } }.',
    curl: `curl "https://sandbox.ledgerpay.in/api/v1/payments?limit=20&starting_after=pay_123"`,
    js: `// 409 idempotency_error returned if Idempotency-Key payload hash mismatches`,
    py: `# Errors follow { "error": { "type": "...", "code": "...", "message": "...", "request_id": "..." } }`,
  },
];

export function ApiDocsPage() {
  const [lang, setLang] = useState<'curl' | 'js' | 'py'>('curl');

  return (
    <div className="space-y-5">
      <PageHeader
        title="OpenAPI Reference"
        description="Resource-oriented REST documentation with idempotency, cursor pagination, and HMAC webhook specs."
        actions={
          <div className="inline-flex rounded-[6px] border border-[#CBD5E1] bg-[#FFFFFF] p-0.5 text-[12px]">
            {[
              { id: 'curl', label: 'cURL' },
              { id: 'js', label: 'JavaScript' },
              { id: 'py', label: 'Python' },
            ].map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => setLang(l.id as 'curl' | 'js' | 'py')}
                className={`rounded-[4px] px-3 py-1 font-medium ${
                  lang === l.id ? 'bg-[#2563EB] text-white' : 'text-[#64748B]'
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>
        }
      />

      <div className="space-y-4">
        {API_SECTIONS.map((s) => (
          <div key={s.id} className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[16px] font-semibold text-[#172B4D]">{s.id}</h2>
              <code className="rounded bg-[#F8FAFC] px-2.5 py-1 font-mono text-[12px] text-[#2563EB]">
                {s.method} {s.endpoint}
              </code>
            </div>
            <p className="text-[13px] text-[#64748B]">{s.desc}</p>
            <CodeViewer code={s[lang]} language={lang.toUpperCase()} />
          </div>
        ))}
      </div>
    </div>
  );
}
