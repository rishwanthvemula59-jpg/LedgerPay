import { cn } from './cn.js';

export interface LoadingSkeletonProps {
  rows?: number;
  className?: string;
}

export function LoadingSkeleton({ rows = 5, className }: LoadingSkeletonProps) {
  return (
    <div className={cn('space-y-3 rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-4', className)} aria-busy="true">
      <div className="h-5 w-48 animate-pulse rounded-[6px] bg-[#E2E8F0]" />
      <div className="space-y-2.5 pt-2">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex items-center gap-4">
            <div className="h-4 w-28 animate-pulse rounded bg-[#F1F5F9]" />
            <div className="h-4 flex-1 animate-pulse rounded bg-[#F1F5F9]" />
            <div className="h-4 w-24 animate-pulse rounded bg-[#F1F5F9]" />
            <div className="h-4 w-20 animate-pulse rounded bg-[#F1F5F9]" />
          </div>
        ))}
      </div>
    </div>
  );
}
