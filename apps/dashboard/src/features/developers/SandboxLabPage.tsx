import { useState } from 'react';
import { Play, CheckCircle2, ShieldCheck } from 'lucide-react';
import { PageHeader, CodeViewer, StatusBadge } from '@ledgerpay/ui';
import { apiRequest } from '../../lib/api.js';
import { useToast } from '../../components/ToastProvider.js';

interface SimulationScenario {
  id: string;
  title: string;
  category: string;
  description: string;
  defaultParams: Record<string, unknown>;
}

const SCENARIOS: SimulationScenario[] = [
  {
    id: 'successful_payment',
    title: 'Successful Payment',
    category: 'Payments',
    description: 'Authorizes, captures, posts balanced double-entry journal lines, and records an outbox event.',
    defaultParams: { amountMinor: '185000', paymentMethod: 'upi' },
  },
  {
    id: 'failed_payment',
    title: 'Failed Payment',
    category: 'Payments',
    description: 'Simulates an issuer decline with zero ledger postings and payment.failed outbox event.',
    defaultParams: { amountMinor: '95000', paymentMethod: 'card_credit' },
  },
  {
    id: 'payment_authorization',
    title: 'Payment Authorization (Hold)',
    category: 'Payments',
    description: 'Places payment into authorized state without moving settled merchant balance until capture.',
    defaultParams: { amountMinor: '240000', paymentMethod: 'card_credit' },
  },
  {
    id: 'delayed_capture',
    title: 'Delayed Capture',
    category: 'Payments',
    description: 'Creates an authorized payment and executes a separate backend capture step.',
    defaultParams: { amountMinor: '310000' },
  },
  {
    id: 'provider_timeout',
    title: 'Provider Timeout (Uncertain Outcome)',
    category: 'Reliability',
    description: 'Simulates a gateway timeout leaving status as unknown, then resolves via provider status polling.',
    defaultParams: { amountMinor: '125000' },
  },
  {
    id: 'duplicate_payment_request',
    title: 'Duplicate Payment Request (Idempotency)',
    category: 'Idempotency',
    description: 'Sends 3 concurrent identical requests with the same Idempotency-Key. Proves exactly 1 ledger transaction is created.',
    defaultParams: { amountMinor: '149900', repeatCount: 3 },
  },
  {
    id: 'duplicate_webhook',
    title: 'Duplicate Webhook Callback',
    category: 'Idempotency',
    description: 'Delivers an identical signed provider event twice; second delivery is deduplicated in processed_events.',
    defaultParams: { eventId: 'evt_dup_test_01' },
  },
  {
    id: 'partial_refund',
    title: 'Partial Refund',
    category: 'Refunds',
    description: 'Captures ₹2,000.00 and issues a ₹750.00 partial refund, updating state to partially_refunded.',
    defaultParams: { amountMinor: '200000', refundMinor: '75000' },
  },
  {
    id: 'full_refund',
    title: 'Full Refund',
    category: 'Refunds',
    description: 'Captures ₹1,000.00 and refunds 100%, enforcing ceiling check on any subsequent refund attempt.',
    defaultParams: { amountMinor: '100000' },
  },
  {
    id: 'concurrent_wallet_transfers',
    title: 'Concurrent Wallet Transfers (Overdraft Guard)',
    category: 'Concurrency',
    description: 'Fires 5 simultaneous ₹600.00 withdrawals against a ₹1,000.00 wallet using ordered FOR UPDATE locks. Proves zero negative balances.',
    defaultParams: { startingMinor: '100000', withdrawalMinor: '60000', concurrency: 5 },
  },
  {
    id: 'settlement_mismatch',
    title: 'Settlement Mismatch',
    category: 'Reconciliation',
    description: 'Ingests a PSP settlement line differing by ₹25.00 from captured ledger amount and opens a reconciliation case.',
    defaultParams: { varianceMinor: '2500' },
  },
  {
    id: 'high_risk_payment',
    title: 'High-Risk Payment Evaluation',
    category: 'Risk',
    description: 'Triggers high-value/velocity rules, assigns elevated/highest risk score, and opens a review queue case.',
    defaultParams: { amountMinor: '12500000' },
  },
  {
    id: 'worker_interruption',
    title: 'Worker Interruption & Outbox Recovery',
    category: 'Reliability',
    description: 'Commits an outbox event while worker is paused, then runs recovery drain proving zero lost events.',
    defaultParams: { simulateCrash: true },
  },
];

interface SimulationResult {
  scenario: string;
  input: Record<string, unknown>;
  apiRequest: Record<string, unknown>;
  apiResponse: Record<string, unknown>;
  stateTransitions: string[];
  ledgerPostings: Array<{ reference: string; balanced: boolean; entriesCount: number; amountMinor: string }>;
  generatedEvents: string[];
  finalOutcome: string;
  invariantsVerified: string[];
}

export function SandboxLabPage() {
  const { pushToast } = useToast();
  const [selectedId, setSelectedId] = useState<string>(SCENARIOS[0]!.id);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<SimulationResult | null>(null);

  const activeScenario = SCENARIOS.find((s) => s.id === selectedId) ?? SCENARIOS[0]!;

  async function runSimulation() {
    setRunning(true);
    try {
      const res = await apiRequest<{ data: SimulationResult }>('/sandbox/simulate', {
        method: 'POST',
        body: { scenario: activeScenario.id, params: activeScenario.defaultParams },
      });
      setResult(res.data);
      pushToast({ title: `Simulation complete: ${activeScenario.title}`, tone: 'success' });
    } catch (err) {
      pushToast({ title: 'Simulation failed', description: err instanceof Error ? err.message : 'Error', tone: 'error' });
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Sandbox Simulation Lab"
        description="Execute live backend financial reliability scenarios directly against PostgreSQL transactions, row locks, and the outbox."
      />

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Scenario Picker */}
        <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] overflow-hidden lg:col-span-4">
          <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 text-[13px] font-semibold">
            13 Financial Scenarios
          </div>
          <div className="max-h-[620px] divide-y divide-[#E2E8F0] overflow-y-auto">
            {SCENARIOS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setSelectedId(s.id);
                  setResult(null);
                }}
                className={`w-full px-4 py-3 text-left transition-colors ${
                  s.id === selectedId ? 'bg-[#EFF6FF]' : 'hover:bg-[#F8FAFC]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-medium text-[#172B4D]">{s.title}</span>
                  <span className="rounded bg-[#F1F5F9] px-1.5 py-0.5 text-[10px] font-medium text-[#475569]">
                    {s.category}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[#64748B] line-clamp-2">{s.description}</p>
              </button>
            ))}
          </div>
        </div>

        {/* Execution & Inspection */}
        <div className="space-y-4 lg:col-span-8">
          <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-5 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-[17px] font-semibold text-[#172B4D]">{activeScenario.title}</h2>
                <p className="mt-1 text-[13px] text-[#64748B]">{activeScenario.description}</p>
              </div>
              <button
                type="button"
                disabled={running}
                onClick={() => void runSimulation()}
                className="inline-flex h-9 items-center gap-1.5 rounded-[6px] bg-[#2563EB] px-4 text-[13px] font-medium text-white hover:bg-[#1D4ED8] disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                {running ? 'Executing on Backend...' : 'Run Live Simulation'}
              </button>
            </div>
            <CodeViewer title="Input Configuration" code={JSON.stringify(activeScenario.defaultParams, null, 2)} />
          </div>

          {result && (
            <div className="space-y-4">
              <div className="rounded-[8px] border border-[#BBF7D0] bg-[#ECFDF3] p-4 space-y-2">
                <div className="flex items-center gap-2 text-[14px] font-semibold text-[#16865C]">
                  <ShieldCheck className="h-4 w-4" />
                  Final Financial Outcome
                </div>
                <p className="text-[13px] text-[#172B4D]">{result.finalOutcome}</p>
                <ul className="space-y-1 pt-1 text-[12px] text-[#16865C]">
                  {result.invariantsVerified.map((inv) => (
                    <li key={inv} className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> {inv}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <CodeViewer title="Backend API Request" code={JSON.stringify(result.apiRequest, null, 2)} />
                <CodeViewer title="Backend API Response" code={JSON.stringify(result.apiResponse, null, 2)} />
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-4 space-y-2">
                  <h3 className="text-[13px] font-semibold">State Changes & Generated Events</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {result.stateTransitions.map((st, idx) => (
                      <StatusBadge key={idx} status="completed" label={st} />
                    ))}
                  </div>
                  <div className="pt-2 space-y-1 font-mono text-[12px] text-[#2563EB]">
                    {result.generatedEvents.map((ev, idx) => (
                      <div key={idx}>{ev}</div>
                    ))}
                  </div>
                </div>

                <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-4 space-y-2">
                  <h3 className="text-[13px] font-semibold">Double-Entry Ledger Postings</h3>
                  {result.ledgerPostings.length === 0 ? (
                    <p className="text-[12px] text-[#64748B]">No ledger postings created (as expected for this scenario).</p>
                  ) : (
                    <ul className="space-y-2 text-[12px]">
                      {result.ledgerPostings.map((lp, idx) => (
                        <li key={idx} className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-2">
                          <div className="flex justify-between font-mono">
                            <span>{lp.reference}</span>
                            <StatusBadge status={lp.balanced ? 'posted' : 'failed'} label={lp.balanced ? 'Balanced' : 'Unbalanced'} />
                          </div>
                          <p className="mt-1 text-[#64748B]">
                            {lp.entriesCount} journal lines · minor amount {lp.amountMinor}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
