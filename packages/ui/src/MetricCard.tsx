import React from 'react';
import { ArrowDownRight, ArrowUpRight, Info } from 'lucide-react';
import { cn } from './cn.js';

export interface MetricCardProps {
  label: string;
  value: React.ReactNode;
  delta?: string;
  deltaDirection?: 'up' | 'down' | 'neutral';
  deltaPositiveIsGood?: boolean;
  tooltip?: string;
  footer?: React.ReactNode;
  onClick?: () => void;
  className?: string;
}

export function MetricCard({
  label,
  value,
  delta,
  deltaDirection = 'neutral',
  deltaPositiveIsGood = true,
  tooltip,
  footer,
  onClick,
  className,
}: MetricCardProps) {
  const isGood =
    deltaDirection === 'neutral'
      ? null
      : (deltaDirection === 'up' && deltaPositiveIsGood) ||
        (deltaDirection === 'down' && !deltaPositiveIsGood);

  const deltaClasses =
    isGood === null
      ? 'text-[#64748B]'
      : isGood
        ? 'text-[#16865C]'
        : 'text-[#DC2626]';

  const Wrapper = onClick ? 'button' : 'div';

  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cn(
        'flex w-full flex-col justify-between rounded-[10px] border border-[#E2E8F0] bg-[#FFFFFF] p-4 text-left transition-colors duration-150',
        onClick && 'cursor-pointer hover:border-[#CBD5E1] hover:bg-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]',
        className
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-medium text-[#64748B]">{label}</span>
        {tooltip && (
          <span title={tooltip} className="text-[#94A3B8] hover:text-[#64748B]">
            <Info className="h-3.5 w-3.5" aria-label={tooltip} />
          </span>
        )}
      </div>
      <div className="mt-2 flex items-baseline justify-between gap-2">
        <div className="text-[24px] font-semibold leading-tight tracking-[-0.02em] text-[#172B4D] tabular-nums">
          {value}
        </div>
        {delta && (
          <span className={cn('inline-flex items-center gap-0.5 text-[12px] font-medium tabular-nums', deltaClasses)}>
            {deltaDirection === 'up' && <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />}
            {deltaDirection === 'down' && <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />}
            {delta}
          </span>
        )}
      </div>
      {footer && <div className="mt-2.5 border-t border-[#F1F5F9] pt-2 text-[12px] text-[#64748B]">{footer}</div>}
    </Wrapper>
  );
}
