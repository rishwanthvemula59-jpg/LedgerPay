import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from 'recharts';
import { Check, X, AlertTriangle, Plus, Play, ShieldAlert } from 'lucide-react';
import { type RiskCaseRecord } from '@ledgerpay/shared-types';
import {
  PageHeader,
  MetricCard,
  StatusBadge,
  CurrencyAmount,
  RiskIndicator,
  LoadingSkeleton,
  ErrorState,
  ConfirmationDialog,
  PermissionGuard,
} from '@ledgerpay/ui';
import { apiRequest } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.js';
import { useToast } from '../../components/ToastProvider.js';

interface RiskOverviewData {
  stats: {
    totalScreened: number;
    flaggedCount: number;
    reviewQueueCount: number;
    blockedCount: number;
    avgResolutionHours: number;
  };
  distribution: Array<{ level: string; count: number }>;
  mlModels: {
    datasetNote: string;
    models: Array<{
      name: string;
      precision: number;
      recall: number;
      f1Score: number;
      prAuc: number;
      falsePositiveRate: number;
    }>;
  };
}

interface RiskRuleItem {
  id: string;
  name: string;
  field: string;
  operator: string;
  threshold: string;
  action: 'allow' | 'block' | 'review' | 'step_up';
  priority: number;
  enabled: boolean;
}

export function RiskOverviewPage() {
  const { activeMerchant } = useAuth();
  const query = useQuery({
    queryKey: ['risk-overview', activeMerchant?.id],
    queryFn: () => apiRequest<{ data: RiskOverviewData }>('/risk/overview'),
    enabled: Boolean(activeMerchant?.id),
  });

  const data = query.data?.data;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Risk Intelligence Center"
        description="Real-time deterministic rule evaluation paired with experimental ML anomaly scoring."
      />

      {query.isLoading ? (
        <LoadingSkeleton rows={6} />
      ) : query.isError || !data ? (
        <ErrorState message="We couldn't load risk overview." onRetry={() => void query.refetch()} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard label="Total Screened Payments" value={data.stats.totalScreened.toLocaleString('en-IN')} />
            <MetricCard label="Flagged Transactions" value={data.stats.flaggedCount} />
            <MetricCard label="Active Review Queue" value={data.stats.reviewQueueCount} />
            <MetricCard label="Blocked Transactions" value={data.stats.blockedCount} />
          </div>

          <div className="grid gap-4 lg:grid-cols-12">
            <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-4 lg:col-span-5">
              <h2 className="text-[15px] font-semibold">Risk Score Distribution</h2>
              <div className="mt-3 h-[210px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.distribution}>
                    <XAxis dataKey="level" tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#2563EB" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-4 lg:col-span-7 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] font-semibold">Experimental ML Model Benchmarks</h2>
                <span className="rounded bg-[#FFF7ED] px-2 py-0.5 text-[11px] font-medium text-[#D97706]">
                  Synthetic Dataset · Experimental
                </span>
              </div>
              <p className="text-[12px] text-[#64748B]">{data.mlModels.datasetNote}</p>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[12px]">
                  <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]">
                    <tr>
                      <th className="px-3 py-2">Model</th>
                      <th className="px-3 py-2 text-right">Precision</th>
                      <th className="px-3 py-2 text-right">Recall</th>
                      <th className="px-3 py-2 text-right">F1</th>
                      <th className="px-3 py-2 text-right">PR-AUC</th>
                      <th className="px-3 py-2 text-right">FPR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {data.mlModels.models.map((m) => (
                      <tr key={m.name}>
                        <td className="px-3 py-2 font-medium">{m.name}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{m.precision.toFixed(3)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{m.recall.toFixed(3)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{m.f1Score.toFixed(3)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{m.prAuc.toFixed(3)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{m.falsePositiveRate.toFixed(3)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export function RiskQueuePage() {
  const { activeMerchant, activeRole } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [note, setNote] = useState('');

  const query = useQuery({
    queryKey: ['risk-queue', activeMerchant?.id],
    queryFn: () => apiRequest<{ data: RiskCaseRecord[] }>('/risk/cases'),
    enabled: Boolean(activeMerchant?.id),
  });

  const cases = query.data?.data ?? [];
  const active = cases.find((c) => c.id === selectedId) ?? cases[0] ?? null;

  async function decide(caseId: string, decision: 'approved' | 'declined' | 'additional_review' | 'escalated') {
    try {
      await apiRequest(`/risk/cases/${caseId}/decision`, {
        method: 'POST',
        body: { decision, note },
      });
      setNote('');
      await queryClient.invalidateQueries({ queryKey: ['risk-queue'] });
      await queryClient.invalidateQueries({ queryKey: ['risk-overview'] });
      pushToast({ title: `Risk decision recorded: ${decision}`, tone: 'success' });
    } catch (err) {
      pushToast({ title: 'Decision rejected', description: err instanceof Error ? err.message : 'Error', tone: 'error' });
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Risk Review Queue"
        description="Two-column human analyst investigation workspace. ML models and explanations never autonomously authorize or decline."
      />

      {query.isLoading ? (
        <LoadingSkeleton rows={6} />
      ) : query.isError ? (
        <ErrorState message="We couldn't load the risk queue." onRetry={() => void query.refetch()} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] overflow-hidden lg:col-span-5">
            <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 text-[14px] font-semibold">
              Flagged Payments ({cases.length})
            </div>
            <div className="max-h-[560px] divide-y divide-[#E2E8F0] overflow-y-auto">
              {cases.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  className={`w-full px-4 py-3 text-left ${active?.id === c.id ? 'bg-[#EFF6FF]' : 'hover:bg-[#F8FAFC]'}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[13px]">{c.customerName}</span>
                    <RiskIndicator score={c.riskScore} level={c.riskLevel} />
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[12px] text-[#64748B]">
                    <CurrencyAmount minorAmount={c.amountMinor} currency={c.currency} />
                    <StatusBadge status={c.reviewStatus} />
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-4 lg:col-span-7">
            {active ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
                  <div>
                    <h2 className="text-[16px] font-semibold">Investigation · {active.paymentId.slice(0, 14)}…</h2>
                    <p className="text-[12px] text-[#64748B]">
                      {active.customerName} · <CurrencyAmount minorAmount={active.amountMinor} currency={active.currency} />
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <RiskIndicator score={active.riskScore} level={active.riskLevel} />
                    <StatusBadge status={active.reviewStatus} />
                  </div>
                </div>

                {/* Signal-grounded AI Explanation */}
                <div className="rounded-[8px] border border-[#BFDBFE] bg-[#EFF6FF] p-3 text-[12px] text-[#1E40AF]">
                  <p className="font-semibold flex items-center gap-1.5">
                    <ShieldAlert className="h-4 w-4" /> Signal-Based Risk Explanation
                  </p>
                  <p className="mt-1">{active.explanation}</p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 text-[12px]">
                  <div className="rounded-[8px] border border-[#E2E8F0] p-3 space-y-1.5">
                    <p className="font-semibold text-[#172B4D]">Triggered Rules</p>
                    {active.triggeredRules.length === 0 ? (
                      <p className="text-[#64748B]">No deterministic rules triggered.</p>
                    ) : (
                      <ul className="list-disc pl-4 text-[#64748B]">
                        {active.triggeredRules.map((r) => (
                          <li key={r}>{r}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="rounded-[8px] border border-[#E2E8F0] p-3 space-y-1.5">
                    <p className="font-semibold text-[#172B4D]">Experimental ML Ensemble</p>
                    <div className="flex justify-between">
                      <span className="text-[#64748B]">Isolation Forest</span>
                      <span className="font-mono">{active.mlScores.isolationForest.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#64748B]">Logistic Regression</span>
                      <span className="font-mono">{active.mlScores.logisticRegression.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#64748B]">Random Forest</span>
                      <span className="font-mono">{active.mlScores.randomForest.toFixed(2)}</span>
                    </div>
                  </div>
                </div>

                <div className="rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-[12px]">
                  <p className="font-semibold text-[#172B4D] mb-1">Recorded Signals</p>
                  <pre className="overflow-x-auto font-mono text-[11px] text-[#475569]">
                    {JSON.stringify(active.signals, null, 2)}
                  </pre>
                </div>

                <PermissionGuard role={activeRole} permission="risk:review" showDeniedNotice>
                  <div className="space-y-2.5 border-t border-[#E2E8F0] pt-3">
                    <input
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Analyst investigation rationale..."
                      className="h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[12px]"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void decide(active.id, 'approved')}
                        className="inline-flex items-center gap-1 rounded-[6px] bg-[#16865C] px-3 py-1.5 text-[12px] font-medium text-white"
                      >
                        <Check className="h-3.5 w-3.5" /> Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => void decide(active.id, 'declined')}
                        className="inline-flex items-center gap-1 rounded-[6px] bg-[#DC2626] px-3 py-1.5 text-[12px] font-medium text-white"
                      >
                        <X className="h-3.5 w-3.5" /> Decline
                      </button>
                      <button
                        type="button"
                        onClick={() => void decide(active.id, 'additional_review')}
                        className="rounded-[6px] border border-[#CBD5E1] px-3 py-1.5 text-[12px] font-medium text-[#172B4D]"
                      >
                        Request Additional Review
                      </button>
                      <button
                        type="button"
                        onClick={() => void decide(active.id, 'escalated')}
                        className="inline-flex items-center gap-1 rounded-[6px] border border-[#FED7AA] bg-[#FFF7ED] px-3 py-1.5 text-[12px] font-medium text-[#D97706]"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" /> Escalate
                      </button>
                    </div>
                  </div>
                </PermissionGuard>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}

export function RiskRulesPage() {
  const { activeMerchant, activeRole } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [testResult, setTestResult] = useState<{ testedCount: number; matchedCount: number } | null>(null);
  const [form, setForm] = useState({
    name: 'High-value UPI velocity guard',
    field: 'amount_minor',
    operator: 'gt',
    threshold: '5000000',
    action: 'review' as 'allow' | 'block' | 'review' | 'step_up',
    priority: 50,
  });

  const query = useQuery({
    queryKey: ['risk-rules', activeMerchant?.id],
    queryFn: () => apiRequest<{ data: RiskRuleItem[] }>('/risk/rules'),
    enabled: Boolean(activeMerchant?.id),
  });

  async function createRule() {
    try {
      await apiRequest('/risk/rules', { method: 'POST', body: form });
      setOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['risk-rules'] });
      pushToast({ title: 'Risk rule created', tone: 'success' });
    } catch (err) {
      pushToast({ title: 'Failed to create rule', description: err instanceof Error ? err.message : 'Error', tone: 'error' });
    }
  }

  async function testRule(ruleId: string) {
    try {
      const res = await apiRequest<{ data: { testedCount: number; matchedCount: number } }>(`/risk/rules/${ruleId}/test`, {
        method: 'POST',
      });
      setTestResult(res.data);
      pushToast({
        title: 'Synthetic backtest finished',
        description: `Matched ${res.data.matchedCount} of ${res.data.testedCount} historical payments.`,
        tone: 'info',
      });
    } catch (err) {
      pushToast({ title: 'Test failed', description: err instanceof Error ? err.message : 'Error', tone: 'error' });
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Risk Rules"
        description="Cascading evaluation order: Allow → Block → Review → Step-Up Auth."
        actions={
          <PermissionGuard role={activeRole} permission="risk:rules_write">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-[6px] bg-[#2563EB] px-3.5 text-[13px] font-medium text-white"
            >
              <Plus className="h-4 w-4" /> New Risk Rule
            </button>
          </PermissionGuard>
        }
      />

      {testResult && (
        <div className="rounded-[8px] border border-[#BFDBFE] bg-[#EFF6FF] p-3 text-[12px] text-[#1E40AF]">
          Synthetic Backtest Result: Matched <strong>{testResult.matchedCount}</strong> out of{' '}
          <strong>{testResult.testedCount}</strong> recent transactions.
        </div>
      )}

      {query.isLoading ? (
        <LoadingSkeleton rows={5} />
      ) : query.isError ? (
        <ErrorState message="We couldn't load risk rules." onRetry={() => void query.refetch()} />
      ) : (
        <div className="overflow-x-auto rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF]">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] text-[#64748B]">
              <tr>
                <th className="px-4 py-2.5">Rule Name</th>
                <th className="px-4 py-2.5">Expression</th>
                <th className="px-4 py-2.5">Action</th>
                <th className="px-4 py-2.5">Priority</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Backtest</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {query.data?.data.map((r) => (
                <tr key={r.id} className="h-[46px]">
                  <td className="px-4 py-2 font-medium">{r.name}</td>
                  <td className="px-4 py-2 font-mono text-[12px] text-[#475569]">
                    {r.field} {r.operator} {r.threshold}
                  </td>
                  <td className="px-4 py-2 uppercase text-[12px] font-semibold">{r.action}</td>
                  <td className="px-4 py-2 tabular-nums">{r.priority}</td>
                  <td className="px-4 py-2"><StatusBadge status={r.enabled ? 'active' : 'disabled'} /></td>
                  <td className="px-4 py-2">
                    <button
                      type="button"
                      onClick={() => void testRule(r.id)}
                      className="inline-flex items-center gap-1 rounded-[6px] border border-[#CBD5E1] px-2.5 py-1 text-[12px] hover:bg-[#F8FAFC]"
                    >
                      <Play className="h-3 w-3" /> Test
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmationDialog
        open={open}
        title="Create Deterministic Risk Rule"
        description="Rules evaluate synchronously during payment authorization."
        confirmLabel="Save Rule"
        onCancel={() => setOpen(false)}
        onConfirm={() => void createRule()}
      >
        <div className="space-y-3">
          <div>
            <label className="block text-[12px] font-medium">Rule Name</label>
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <select
              value={form.field}
              onChange={(e) => setForm({ ...form, field: e.target.value })}
              className="h-9 rounded-[6px] border border-[#CBD5E1] px-2 text-[12px]"
            >
              <option value="amount_minor">amount_minor</option>
              <option value="velocity_1h">velocity_1h</option>
              <option value="failed_attempts_24h">failed_attempts_24h</option>
              <option value="new_device">new_device</option>
              <option value="risk_score">risk_score</option>
            </select>
            <select
              value={form.operator}
              onChange={(e) => setForm({ ...form, operator: e.target.value })}
              className="h-9 rounded-[6px] border border-[#CBD5E1] px-2 text-[12px]"
            >
              <option value="gt">&gt;</option>
              <option value="gte">&gt;=</option>
              <option value="lt">&lt;</option>
              <option value="eq">==</option>
            </select>
            <input
              value={form.threshold}
              onChange={(e) => setForm({ ...form, threshold: e.target.value })}
              className="h-9 rounded-[6px] border border-[#CBD5E1] px-2 font-mono text-[12px]"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={form.action}
              onChange={(e) => setForm({ ...form, action: e.target.value as 'allow' | 'block' | 'review' | 'step_up' })}
              className="h-9 rounded-[6px] border border-[#CBD5E1] px-2 text-[13px]"
            >
              <option value="review">Send to Review Queue</option>
              <option value="block">Block Transaction</option>
              <option value="step_up">Step-Up Auth</option>
              <option value="allow">Allow</option>
            </select>
            <input
              type="number"
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: Number(e.target.value) })}
              className="h-9 rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
            />
          </div>
        </div>
      </ConfirmationDialog>
    </div>
  );
}
