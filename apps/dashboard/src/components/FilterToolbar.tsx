import React from 'react';
import { Search, Download, X } from 'lucide-react';

export interface FilterSelectOption {
  label: string;
  value: string;
}

export interface FilterConfig {
  key: string;
  label: string;
  value: string;
  options: FilterSelectOption[];
  onChange: (value: string) => void;
}

export interface FilterToolbarProps {
  search: string;
  onSearchChange: (val: string) => void;
  searchPlaceholder?: string;
  filters?: FilterConfig[];
  datePreset?: string;
  onDatePresetChange?: (preset: string) => void;
  onExport?: () => void;
  onClear?: () => void;
  extra?: React.ReactNode;
}

export function DateRangePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (val: string) => void;
}) {
  return (
    <select
      aria-label="Date range"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-9 rounded-[6px] border border-[#CBD5E1] bg-[#FFFFFF] px-2.5 text-[13px] text-[#172B4D] focus:border-[#2563EB] focus:outline-none"
    >
      <option value="7d">Last 7 days</option>
      <option value="30d">Last 30 days</option>
      <option value="90d">Last 90 days</option>
      <option value="all">All history</option>
    </select>
  );
}

export function FilterToolbar({
  search,
  onSearchChange,
  searchPlaceholder = 'Search by ID, reference, customer...',
  filters = [],
  datePreset,
  onDatePresetChange,
  onExport,
  onClear,
  extra,
}: FilterToolbarProps) {
  const hasActiveFilter = Boolean(search) || filters.some((f) => f.value !== 'all' && f.value !== '');

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5 rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-3">
      <div className="flex flex-1 flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[#94A3B8]" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="h-9 w-full rounded-[6px] border border-[#CBD5E1] bg-[#FFFFFF] pl-8 pr-3 text-[13px] text-[#172B4D] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none"
          />
        </div>

        {datePreset !== undefined && onDatePresetChange && (
          <DateRangePicker value={datePreset} onChange={onDatePresetChange} />
        )}

        {filters.map((f) => (
          <select
            key={f.key}
            aria-label={f.label}
            value={f.value}
            onChange={(e) => f.onChange(e.target.value)}
            className="h-9 rounded-[6px] border border-[#CBD5E1] bg-[#FFFFFF] px-2.5 text-[13px] text-[#172B4D] focus:border-[#2563EB] focus:outline-none"
          >
            <option value="all">{f.label}: All</option>
            {f.options.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        ))}

        {hasActiveFilter && onClear && (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex h-9 items-center gap-1 rounded-[6px] px-2.5 text-[12px] font-medium text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#172B4D]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Reset
          </button>
        )}
      </div>

      <div className="flex items-center gap-2">
        {extra}
        {onExport && (
          <button
            type="button"
            onClick={onExport}
            className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-[#CBD5E1] bg-[#FFFFFF] px-3 text-[13px] font-medium text-[#172B4D] hover:bg-[#F8FAFC]"
          >
            <Download className="h-3.5 w-3.5 text-[#64748B]" aria-hidden="true" />
            Export CSV
          </button>
        )}
      </div>
    </div>
  );
}
