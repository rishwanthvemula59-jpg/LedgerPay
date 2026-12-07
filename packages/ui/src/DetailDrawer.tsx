import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { cn } from './cn.js';

export interface DetailDrawerProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  widthClass?: string;
}

export function DetailDrawer({
  open,
  title,
  subtitle,
  onClose,
  children,
  footer,
  widthClass = 'max-w-xl',
}: DetailDrawerProps) {
  useEffect(() => {
    if (!open) return;
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#0B1739]/40" role="dialog" aria-modal="true" aria-label={title}>
      <div className={cn('flex h-full w-full flex-col border-l border-[#E2E8F0] bg-[#FFFFFF] shadow-2xl', widthClass)}>
        <div className="flex items-start justify-between border-b border-[#E2E8F0] px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-[16px] font-semibold text-[#172B4D]">{title}</h2>
            {subtitle && <p className="mt-0.5 truncate font-mono text-[12px] text-[#64748B]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="rounded-[6px] p-1 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#172B4D]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="border-t border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}
