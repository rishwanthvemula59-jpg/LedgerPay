import { CheckCircle2, Clock, AlertTriangle, XCircle } from 'lucide-react';
import { cn } from './cn.js';

export interface TimelineItem {
  id: string;
  title: string;
  description?: string;
  timestamp: string;
  actor?: string;
  tone?: 'success' | 'info' | 'warning' | 'error' | 'neutral';
}

export function TransactionTimeline({ items, className }: { items: TimelineItem[]; className?: string }) {
  return (
    <ol className={cn('relative space-y-4 border-l border-[#E2E8F0] pl-5', className)}>
      {items.map((item) => {
        const Icon =
          item.tone === 'success'
            ? CheckCircle2
            : item.tone === 'error'
              ? XCircle
              : item.tone === 'warning'
                ? AlertTriangle
                : Clock;
        const iconColor =
          item.tone === 'success'
            ? 'text-[#16865C] bg-[#ECFDF3]'
            : item.tone === 'error'
              ? 'text-[#DC2626] bg-[#FEF2F2]'
              : item.tone === 'warning'
                ? 'text-[#D97706] bg-[#FFF7ED]'
                : 'text-[#2563EB] bg-[#EFF6FF]';

        return (
          <li key={item.id} className="relative">
            <span
              className={cn(
                'absolute -left-[29px] top-0.5 flex h-4 w-4 items-center justify-center rounded-full border border-[#FFFFFF]',
                iconColor
              )}
            >
              <Icon className="h-3 w-3" aria-hidden="true" />
            </span>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-[13px] font-medium text-[#172B4D]">{item.title}</p>
              <time className="font-mono text-[11px] text-[#64748B]">{item.timestamp}</time>
            </div>
            {item.description && <p className="mt-0.5 text-[12px] text-[#64748B]">{item.description}</p>}
            {item.actor && <p className="mt-0.5 text-[11px] text-[#94A3B8]">Actor: {item.actor}</p>}
          </li>
        );
      })}
    </ol>
  );
}

export function AuditTimeline({ items, className }: { items: TimelineItem[]; className?: string }) {
  return <TransactionTimeline items={items} className={className} />;
}
