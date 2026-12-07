import { AlertCircle, RefreshCw } from 'lucide-react';
import { cn } from './cn.js';

export interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  className?: string;
}

export function ErrorState({
  title = 'Unable to load records',
  message,
  onRetry,
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center rounded-[8px] border border-[#FECACA] bg-[#FEF2F2] px-6 py-8 text-center',
        className
      )}
    >
      <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#FFFFFF] text-[#DC2626] border border-[#FECACA]">
        <AlertCircle className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="text-[15px] font-semibold text-[#172B4D]">{title}</h3>
      <p className="mt-1 max-w-md text-[13px] text-[#64748B]">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 inline-flex items-center gap-1.5 rounded-[6px] border border-[#CBD5E1] bg-[#FFFFFF] px-3 py-1.5 text-[13px] font-medium text-[#172B4D] transition-colors hover:bg-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Try again
        </button>
      )}
    </div>
  );
}
