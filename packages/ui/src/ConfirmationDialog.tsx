import React, { useEffect } from 'react';
import { X, AlertTriangle } from 'lucide-react';
import { cn } from './cn.js';

export interface ConfirmationDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger';
  loading?: boolean;
  children?: React.ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmationDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'primary',
  loading = false,
  children,
  onConfirm,
  onCancel,
}: ConfirmationDialogProps) {
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onCancel();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1739]/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-md rounded-[10px] border border-[#E2E8F0] bg-[#FFFFFF] shadow-xl">
        <div className="flex items-start justify-between border-b border-[#E2E8F0] px-5 py-4">
          <div className="flex items-center gap-2.5">
            {tone === 'danger' && (
              <div className="flex h-8 w-8 items-center justify-center rounded-[6px] bg-[#FEF2F2] text-[#DC2626]">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              </div>
            )}
            <h2 id="confirm-dialog-title" className="text-[16px] font-semibold text-[#172B4D]">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close dialog"
            className="rounded-[6px] p-1 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#172B4D]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="px-5 py-4">
          <p className="text-[13px] leading-relaxed text-[#64748B]">{description}</p>
          {children && <div className="mt-4">{children}</div>}
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3 rounded-b-[10px]">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="rounded-[6px] border border-[#CBD5E1] bg-[#FFFFFF] px-3.5 py-1.5 text-[13px] font-medium text-[#172B4D] hover:bg-[#F1F5F9] disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={cn(
              'rounded-[6px] px-3.5 py-1.5 text-[13px] font-medium text-[#FFFFFF] transition-colors disabled:opacity-50',
              tone === 'danger'
                ? 'bg-[#DC2626] hover:bg-[#B91C1C]'
                : 'bg-[#2563EB] hover:bg-[#1D4ED8]'
            )}
          >
            {loading ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
