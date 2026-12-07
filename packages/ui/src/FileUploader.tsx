import { useRef } from 'react';
import { Upload } from 'lucide-react';
import { cn } from './cn.js';

export interface FileUploaderProps {
  accept?: string;
  label?: string;
  helperText?: string;
  onFileSelected: (file: File) => void;
  className?: string;
}

export function FileUploader({
  accept = '.csv',
  label = 'Upload settlement CSV file',
  helperText = 'Supports UTF-8 CSV up to 10 MB',
  onFileSelected,
  className,
}: FileUploaderProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const file = e.dataTransfer.files[0];
        if (file) onFileSelected(file);
      }}
      className={cn(
        'flex flex-col items-center justify-center rounded-[8px] border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-6 text-center transition-colors hover:border-[#2563EB] hover:bg-[#EFF6FF]/40',
        className
      )}
    >
      <Upload className="mb-2 h-5 w-5 text-[#2563EB]" aria-hidden="true" />
      <p className="text-[13px] font-medium text-[#172B4D]">{label}</p>
      <p className="mt-0.5 text-[12px] text-[#64748B]">{helperText}</p>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onFileSelected(file);
        }}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="mt-3 rounded-[6px] border border-[#CBD5E1] bg-[#FFFFFF] px-3 py-1.5 text-[12px] font-medium text-[#172B4D] hover:bg-[#F1F5F9]"
      >
        Choose file
      </button>
    </div>
  );
}
