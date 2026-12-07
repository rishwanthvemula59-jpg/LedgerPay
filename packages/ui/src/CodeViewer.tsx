import { CopyButton } from './CopyButton.js';
import { cn } from './cn.js';

export interface CodeViewerProps {
  title?: string;
  language?: string;
  code: string;
  className?: string;
}

export function CodeViewer({ title, language, code, className }: CodeViewerProps) {
  return (
    <div className={cn('overflow-hidden rounded-[8px] border border-[#1E293B] bg-[#0B1739] text-[#E2E8F0]', className)}>
      {(title || language) && (
        <div className="flex items-center justify-between border-b border-[#1E293B] bg-[#14264D] px-3.5 py-2 text-[12px]">
          <span className="font-medium text-[#CBD5E1]">{title ?? language}</span>
          <CopyButton value={code} label="Copy snippet" className="text-[#CBD5E1] hover:bg-[#1E3A8A]/40 hover:text-white" />
        </div>
      )}
      <pre className="overflow-x-auto p-3.5 font-mono text-[12px] leading-5 text-[#E2E8F0]">
        <code>{code}</code>
      </pre>
    </div>
  );
}
