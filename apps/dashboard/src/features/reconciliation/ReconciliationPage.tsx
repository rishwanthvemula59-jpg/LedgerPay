import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, AlertTriangle, Play, Sparkles, X, ArrowUpRight } from 'lucide-react';
import { type CurrencyCode, type ReconciliationCaseRecord } from '@ledgerpay/shared-types';
import {
  PageHeader,
  MetricCard,
  StatusBadge,
  CurrencyAmount,
  FileUploader,
  LoadingSkeleton,
  ErrorState,
  EmptyState,
  PermissionGuard,
} from '@ledgerpay/ui';
import { apiRequest } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.js';
import { useToast } from '../../components/ToastProvider.js';

interface ReconOverviewResponse {
  metrics: {
    totalProcessed: number;
    matchedCount: number;
    unmatchedCount: number;
    amountDiscrepancies: number;
    missingTransactions: number;
    duplicateRecords: number;
    unresolvedValueMinor: string;
    matchRatePct: number;
  };
  files: Array<{
    id: string;
    fileName: string;
    provider: string;
    rowCount: number;
    status: string;
    createdAt: string;
  }>;
  cases: ReconciliationCaseRecord[];
}

export function ReconciliationPage() {
  const { activeMerchant, activeRole } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [noteText, setNoteText] = useState('');
  const [assignee, setAssignee] = useState('finance@kaverimerchant.in');
  const [csvPreview, setCsvPreview] = useState<{ fileName: string; headers: string[]; rows: string[][] } | null>(null);
  const [rawCsv, setRawCsv] = useState('');
  const [running, setRunning] = useState(false);

  const query = useQuery({
    queryKey: ['reconciliation', activeMerchant?.id],
    queryFn: () => apiRequest<{ data: ReconOverviewResponse }>('/reconciliation/overview'),
    enabled: Boolean(activeMerchant?.id),
  });

  const data = query.data?.data;
  const cases = data?.cases ?? [];
  const activeCase = cases.find((c) => c.id === selectedCaseId) ?? cases[0] ?? null;

  async function handleFileSelect(file: File) {
    const text = await file.text();
    const lines = text.trim().split(/\r?\n/).filter(Boolean);
    const headers = (lines[0] ?? '').split(',').map((h) => h.trim());
    const rows = lines.slice(1, 6).map((l) => l.split(',').map((c) => c.trim()));
    setRawCsv(text);
    setCsvPreview({ fileName: file.name, headers, rows });
  }

  async function loadSampleCsv() {
    const sample = [
      'external_ref,payment_id,amount_minor,fee_minor,currency,settlement_date,status',
      'ext_psp_90101,,125000,2500,INR,2026-12-06,settled',
      'ext_psp_90102,,84900,1700,INR,2026-12-06,settled',
      'ext_psp_90103_dup,,84900,1700,INR,2026-12-06,settled',
    ].join('\n');
    setRawCsv(sample);
    setCsvPreview({
      fileName: `mock_psp_settlement_${Date.now().toString().slice(-4)}.csv`,
      headers: ['external_ref', 'payment_id', 'amount_minor', 'fee_minor', 'currency', 'settlement_date', 'status'],
      rows: [
        ['ext_psp_90101', '', '125000', '2500', 'INR', '2026-12-06', 'settled'],
        ['ext_psp_90102', '', '84900', '1700', 'INR', '2026-12-06', 'settled'],
      ],
    });
  }

  async function runIngestionAndMatch() {
    if (!csvPreview || !rawCsv) return;
    setRunning(true);
    try {
      const res = await apiRequest<{ data: { matched: number; exceptionsCreated: number } }>('/reconciliation/ingest', {
        method: 'POST',
        body: {
          fileName: csvPreview.fileName,
          provider: 'mock_psp',
          csvContent: rawCsv,
        },
      });
      setCsvPreview(null);
      setRawCsv('');
      await queryClient.invalidateQueries({ queryKey: ['reconciliation'] });
      pushToast({
        title: 'Reconciliation run completed',
        description: `Matched ${res.data.matched} records, ${res.data.exceptionsCreated} exception(s) logged.`,
        tone: 'success',
      });
    } catch (err) {
      pushToast({ title: 'Ingestion failed', description: err instanceof Error ? err.message : 'Error', tone: 'error' });
    } finally {
      setRunning(false);
    }
  }

  async function runAutoMatch() {
    setRunning(true);
    try {
      const res = await apiRequest<{ data: { matched: number; flagged: number } }>('/reconciliation/run', {
        method: 'POST',
      });
      await queryClient.invalidateQueries({ queryKey: ['reconciliation'] });
      pushToast({
        title: 'Matching engine executed',
        description: `Matched ${res.data.matched}, surfaced ${res.data.flagged} exceptions.`,
        tone: 'success',
      });
    } catch (err) {
      pushToast({ title: 'Matching failed', description: err instanceof Error ? err.message : 'Error', tone: 'error' });
    } finally {
      setRunning(false);
    }
  }

  async function handleCaseAction(
    caseId: string,
    action: 'approve' | 'reject' | 'escalate' | 'resolve' | 'request_adjustment' | 'assign' | 'note'
  ) {
    try {
      await apiRequest(`/reconciliation/cases/${caseId}/action`, {
        method: 'POST',
        body: { action, note: noteText || undefined, assignee },
      });
      setNoteText('');
      await queryClient.invalidateQueries({ queryKey: ['reconciliation'] });
      pushToast({ title: `Case ${action.replace('_', ' ')} recorded`, tone: 'success' });
    } catch (err) {
      pushToast({ title: 'Case update failed', description: err instanceof Error ? err.message : 'Error', tone: 'error' });
    }
  }

  const currency: CurrencyCode = activeMerchant?.defaultCurrency ?? 'INR';

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reconciliation Command Center"
        description="Automated multi-pass matching between LedgerPay internal records and external PSP settlement files."
        actions={
          <PermissionGuard role={activeRole} permission="reconciliation:write">
            <button
              type="button"
              disabled={running}
              onClick={() => void runAutoMatch()}
              className="inline-flex h-9 items-center gap-1.5 rounded-[6px] bg-[#2563EB] px-3.5 text-[13px] font-medium text-white hover:bg-[#1D4ED8] disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" /> Run Matching Engine
            </button>
          </PermissionGuard>
        }
      />

      {query.isLoading ? (
        <LoadingSkeleton rows={8} />
      ) : query.isError || !data ? (
        <ErrorState message="We couldn't load reconciliation metrics." onRetry={() => void query.refetch()} />
      ) : (
        <>
          {/* 8 Overview Metrics */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard label="Total Records Processed" value={data.metrics.totalProcessed.toLocaleString('en-IN')} />
            <MetricCard label="Matched Records" value={data.metrics.matchedCount.toLocaleString('en-IN')} />
            <MetricCard label="Unmatched Exceptions" value={data.metrics.unmatchedCount} />
            <MetricCard label="Reconciliation Match Rate" value={`${data.metrics.matchRatePct.toFixed(1)}%`} />
            <MetricCard label="Amount Discrepancies" value={data.metrics.amountDiscrepancies} />
            <MetricCard label="Missing Transactions" value={data.metrics.missingTransactions} />
            <MetricCard label="Duplicate Records" value={data.metrics.duplicateRecords} />
            <MetricCard
              label="Total Unresolved Value"
              value={<CurrencyAmount minorAmount={data.metrics.unresolvedValueMinor} currency={currency} compact />}
            />
          </div>

          {/* Settlement File Ingestion */}
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-4 lg:col-span-6 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] font-semibold">Settlement File Ingestion</h2>
                <button
                  type="button"
                  onClick={() => void loadSampleCsv()}
                  className="text-[12px] font-medium text-[#2563EB] hover:underline"
                >
                  Load sample PSP CSV
                </button>
              </div>
              <FileUploader onFileSelected={(f) => void handleFileSelect(f)} />
              {csvPreview && (
                <div className="rounded-[6px] border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-[12px] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-[#172B4D]">{csvPreview.fileName}</span>
                    <button
                      type="button"
                      disabled={running}
                      onClick={() => void runIngestionAndMatch()}
                      className="rounded-[6px] bg-[#2563EB] px-3 py-1 text-[12px] font-medium text-white hover:bg-[#1D4ED8]"
                    >
                      Validate & Ingest
                    </button>
                  </div>
                  <p className="font-mono text-[11px] text-[#64748B]">Columns: {csvPreview.headers.join(' · ')}</p>
                </div>
              )}
            </div>

            <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-4 lg:col-span-6">
              <h2 className="text-[15px] font-semibold mb-3">Import History</h2>
              <div className="max-h-[190px] overflow-y-auto divide-y divide-[#F1F5F9] text-[12px]">
                {data.files.map((f) => (
                  <div key={f.id} className="flex items-center justify-between py-2">
                    <div>
                      <p className="font-mono font-medium text-[#172B4D]">{f.fileName}</p>
                      <p className="text-[#64748B]">{f.provider} · {f.rowCount} rows</p>
                    </div>
                    <StatusBadge status={f.status} />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Split-Panel Exception Investigation Workspace */}
          <div className="grid gap-4 lg:grid-cols-12">
            {/* Exception Queue */}
            <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] overflow-hidden lg:col-span-5">
              <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
                <h2 className="text-[14px] font-semibold">Exception Queue ({cases.length})</h2>
              </div>
              {cases.length === 0 ? (
                <EmptyState title="Zero open exceptions" description="All ingested records match internal ledger postings." />
              ) : (
                <div className="max-h-[540px] divide-y divide-[#E2E8F0] overflow-y-auto">
                  {cases.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedCaseId(c.id)}
                      className={`w-full px-4 py-3 text-left transition-colors ${
                        activeCase?.id === c.id ? 'bg-[#EFF6FF]' : 'hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[12px] font-medium text-[#172B4D]">{c.externalRef}</span>
                        <StatusBadge status={c.status} />
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[12px] text-[#64748B]">
                        <span className="capitalize">{c.discrepancyType.replace(/_/g, ' ')}</span>
                        <span>Confidence: {Math.round(c.matchConfidence * 100)}%</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Split-Panel Investigator */}
            <div className="rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-4 lg:col-span-7">
              {!activeCase ? (
                <EmptyState title="Select a reconciliation case" description="Inspect internal vs external differences." />
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
                    <div>
                      <h2 className="text-[15px] font-semibold">Case Investigation · {activeCase.externalRef}</h2>
                      <p className="text-[12px] text-[#64748B]">
                        Discrepancy: <strong className="text-[#172B4D]">{activeCase.discrepancyType.replace(/_/g, ' ')}</strong> · Match
                        Confidence <strong className="text-[#2563EB]">{Math.round(activeCase.matchConfidence * 100)}%</strong>
                      </p>
                    </div>
                    <StatusBadge status={activeCase.status} />
                  </div>

                  {/* Side-by-Side Internal vs External */}
                  <div className="grid gap-3 sm:grid-cols-2 text-[13px]">
                    <div className="rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                        Internal LedgerPay Record
                      </p>
                      <div className="flex justify-between">
                        <span className="text-[#64748B]">Payment ID</span>
                        <span className="font-mono text-[11px]">{activeCase.paymentId?.slice(0, 14) ?? 'Missing'}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#64748B]">Internal Amount</span>
                        <span className="font-semibold">
                          {activeCase.internalAmountMinor ? (
                            <CurrencyAmount minorAmount={activeCase.internalAmountMinor} currency={activeCase.currency} />
                          ) : (
                            '—'
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#64748B]">Internal Fee</span>
                        <span>
                          {activeCase.internalFeeMinor ? (
                            <CurrencyAmount minorAmount={activeCase.internalFeeMinor} currency={activeCase.currency} />
                          ) : (
                            '—'
                          )}
                        </span>
                      </div>
                    </div>

                    <div className="rounded-[8px] border border-[#FED7AA] bg-[#FFF7ED]/50 p-3 space-y-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#D97706]">
                        External PSP / Bank Record
                      </p>
                      <div className="flex justify-between">
                        <span className="text-[#64748B]">External Ref</span>
                        <span className="font-mono text-[11px]">{activeCase.externalRef}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#64748B]">External Amount</span>
                        <span className="font-semibold text-[#D97706]">
                          {activeCase.externalAmountMinor ? (
                            <CurrencyAmount minorAmount={activeCase.externalAmountMinor} currency={activeCase.currency} />
                          ) : (
                            '—'
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#64748B]">External Fee</span>
                        <span>
                          {activeCase.externalFeeMinor ? (
                            <CurrencyAmount minorAmount={activeCase.externalFeeMinor} currency={activeCase.currency} />
                          ) : (
                            '—'
                          )}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Matching Evidence & AI Suggestion */}
                  <div className="rounded-[8px] border border-[#E2E8F0] p-3 text-[12px] space-y-2">
                    <p className="font-semibold text-[#172B4D]">Matching Evidence</p>
                    <ul className="list-disc pl-4 text-[#64748B] space-y-0.5">
                      {activeCase.matchEvidence.map((ev, i) => (
                        <li key={i}>{ev}</li>
                      ))}
                    </ul>
                    {activeCase.aiSuggestion && (
                      <div className="mt-2 flex items-start gap-2 rounded-[6px] border border-[#BFDBFE] bg-[#EFF6FF] p-2.5 text-[#1E40AF]">
                        <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>
                          <strong>AI Match Advisory (Non-Executing):</strong> {activeCase.aiSuggestion}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Investigator Note & Assignment */}
                  <div className="grid gap-2 sm:grid-cols-3">
                    <input
                      value={assignee}
                      onChange={(e) => setAssignee(e.target.value)}
                      placeholder="Investigator email"
                      className="h-9 rounded-[6px] border border-[#CBD5E1] px-2.5 text-[12px]"
                    />
                    <input
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                      placeholder="Add investigation note..."
                      className="h-9 rounded-[6px] border border-[#CBD5E1] px-2.5 text-[12px] sm:col-span-2"
                    />
                  </div>

                  {/* Authorized Actions */}
                  <PermissionGuard role={activeRole} permission="reconciliation:resolve" showDeniedNotice>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCaseAction(activeCase.id, 'approve')}
                        className="inline-flex items-center gap-1 rounded-[6px] bg-[#16865C] px-3 py-1.5 text-[12px] font-medium text-white hover:bg-[#15734E]"
                      >
                        <Check className="h-3.5 w-3.5" /> Approve Match
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCaseAction(activeCase.id, 'reject')}
                        className="inline-flex items-center gap-1 rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] px-3 py-1.5 text-[12px] font-medium text-[#DC2626]"
                      >
                        <X className="h-3.5 w-3.5" /> Reject Match
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCaseAction(activeCase.id, 'request_adjustment')}
                        className="inline-flex items-center gap-1 rounded-[6px] border border-[#CBD5E1] bg-[#FFFFFF] px-3 py-1.5 text-[12px] font-medium text-[#172B4D] hover:bg-[#F8FAFC]"
                      >
                        Request Adjustment
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCaseAction(activeCase.id, 'escalate')}
                        className="inline-flex items-center gap-1 rounded-[6px] border border-[#FED7AA] bg-[#FFF7ED] px-3 py-1.5 text-[12px] font-medium text-[#D97706]"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" /> Escalate
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCaseAction(activeCase.id, 'resolve')}
                        className="inline-flex items-center gap-1 rounded-[6px] bg-[#2563EB] px-3 py-1.5 text-[12px] font-medium text-white"
                      >
                        <ArrowUpRight className="h-3.5 w-3.5" /> Resolve
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCaseAction(activeCase.id, 'note')}
                        className="rounded-[6px] border border-[#CBD5E1] px-3 py-1.5 text-[12px] font-medium text-[#172B4D]"
                      >
                        Save Note & Assign
                      </button>
                    </div>
                  </PermissionGuard>

                  {activeCase.notes.length > 0 && (
                    <div className="border-t border-[#E2E8F0] pt-3 space-y-1.5 text-[12px]">
                      <p className="font-medium text-[#64748B]">Audit Notes</p>
                      {activeCase.notes.map((n, idx) => (
                        <div key={idx} className="rounded bg-[#F8FAFC] px-2.5 py-1.5">
                          <span className="font-medium text-[#172B4D]">{n.author}:</span> {n.text}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
