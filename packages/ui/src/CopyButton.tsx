import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { cn } from './cn.js';

export interface CopyButtonProps {
  value: string;
  label?: string;
  className?: string;
}

export function CopyButton({ value, label = 'Copy', className }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy(e: React.MouseEvent) {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard fallback ignored if restricted
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={`${label} ${value}`}
      title={copied ? 'Copied' : label}
      className={cn(
        'inline-flex items-center gap-1 rounded-[6px] px-1.5 py-0.5 text-[12px] text-[#64748B] transition-colors duration-150 hover:bg-[#F1F5F9] hover:text-[#172B4D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]',
        className
      )}
    >
      {copied ? (
        <Check className="h-3.5 w-3.5 text-[#16865C]" aria-hidden="true" />
      ) : (
        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
      )}
    </button>
  );
}
