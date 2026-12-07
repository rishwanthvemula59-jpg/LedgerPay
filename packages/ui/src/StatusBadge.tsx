import React from 'react';
import { CheckCircle2, Clock, AlertTriangle, XCircle, CircleDot, MinusCircle } from 'lucide-react';
import { cn } from './cn.js';

export type StatusTone = 'success' | 'info' | 'warning' | 'error' | 'neutral';

const TONE_CLASSES: Record<StatusTone, string> = {
  success: 'bg-[#ECFDF3] text-[#16865C] border-[#BBF7D0]',
  info: 'bg-[#EFF6FF] text-[#2563EB] border-[#BFDBFE]',
  warning: 'bg-[#FFF7ED] text-[#D97706] border-[#FED7AA]',
  error: 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]',
  neutral: 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0]',
};

const STATUS_MAP: Record<string, { label: string; tone: StatusTone; icon: React.ComponentType<{ className?: string }> }> = {
  captured: { label: 'Captured', tone: 'success', icon: CheckCircle2 },
  completed: { label: 'Completed', tone: 'success', icon: CheckCircle2 },
  settled: { label: 'Settled', tone: 'success', icon: CheckCircle2 },
  posted: { label: 'Posted', tone: 'success', icon: CheckCircle2 },
  approved: { label: 'Approved', tone: 'success', icon: CheckCircle2 },
  resolved: { label: 'Resolved', tone: 'success', icon: CheckCircle2 },
  active: { label: 'Active', tone: 'success', icon: CheckCircle2 },
  delivered: { label: 'Delivered', tone: 'success', icon: CheckCircle2 },
  paid: { label: 'Paid', tone: 'success', icon: CheckCircle2 },
  authorized: { label: 'Authorized', tone: 'info', icon: CircleDot },
  processing: { label: 'Processing', tone: 'info', icon: Clock },
  investigating: { label: 'Investigating', tone: 'info', icon: Clock },
  pending: { label: 'Pending', tone: 'warning', icon: Clock },
  pending_approval: { label: 'Pending Approval', tone: 'warning', icon: Clock },
  pending_provider: { label: 'Pending Provider', tone: 'warning', icon: Clock },
  pending_review: { label: 'Pending Review', tone: 'warning', icon: AlertTriangle },
  additional_review: { label: 'Additional Review', tone: 'warning', icon: AlertTriangle },
  unknown: { label: 'Status Unknown', tone: 'warning', icon: AlertTriangle },
  partially_refunded: { label: 'Partially Refunded', tone: 'neutral', icon: MinusCircle },
  partially_paid: { label: 'Partially Paid', tone: 'info', icon: CircleDot },
  open: { label: 'Open', tone: 'warning', icon: AlertTriangle },
  escalated: { label: 'Escalated', tone: 'error', icon: AlertTriangle },
  failed: { label: 'Failed', tone: 'error', icon: XCircle },
  declined: { label: 'Declined', tone: 'error', icon: XCircle },
  rejected: { label: 'Rejected', tone: 'error', icon: XCircle },
  frozen: { label: 'Frozen', tone: 'error', icon: XCircle },
  refunded: { label: 'Refunded', tone: 'neutral', icon: MinusCircle },
  cancelled: { label: 'Cancelled', tone: 'neutral', icon: MinusCircle },
  reversed: { label: 'Reversed', tone: 'neutral', icon: MinusCircle },
  expired: { label: 'Expired', tone: 'neutral', icon: MinusCircle },
  disabled: { label: 'Disabled', tone: 'neutral', icon: MinusCircle },
  created: { label: 'Created', tone: 'neutral', icon: CircleDot },
};

export interface StatusBadgeProps {
  status: string;
  label?: string;
  className?: string;
}

export function StatusBadge({ status, label, className }: StatusBadgeProps) {
  const normalized = status.toLowerCase();
  const entry = STATUS_MAP[normalized] ?? {
    label: status.replace(/_/g, ' '),
    tone: 'neutral' as StatusTone,
    icon: CircleDot,
  };
  const Icon = entry.icon;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-[8px] border px-2.5 py-0.5 text-[12px] font-medium leading-4 whitespace-nowrap',
        TONE_CLASSES[entry.tone],
        className
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label ?? entry.label}</span>
    </span>
  );
}
