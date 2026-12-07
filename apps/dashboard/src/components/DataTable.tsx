import React, { useState } from 'react';
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
  type VisibilityState,
  type RowSelectionState,
} from '@tanstack/react-table';
import { ArrowUpDown, ChevronLeft, ChevronRight, Columns3 } from 'lucide-react';
import { cn } from '@ledgerpay/ui';

export interface DataTableProps<TData> {
  data: TData[];
  columns: ColumnDef<TData, unknown>[];
  totalCount?: number;
  page?: number;
  pageSize?: number;
  onPageChange?: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  onRowClick?: (row: TData) => void;
  enableRowSelection?: boolean;
  onSelectionChange?: (selectedRows: TData[]) => void;
  enableColumnToggle?: boolean;
  getRowId?: (row: TData) => string;
  emptySlot?: React.ReactNode;
}

export function DataTable<TData>({
  data,
  columns,
  totalCount,
  page = 1,
  pageSize = 20,
  onPageChange,
  onPageSizeChange,
  onRowClick,
  enableRowSelection = false,
  onSelectionChange,
  enableColumnToggle = true,
  getRowId,
  emptySlot,
}: DataTableProps<TData>) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [colMenuOpen, setColMenuOpen] = useState(false);

  const selectionColumn: ColumnDef<TData, unknown> = {
    id: '_select',
    header: ({ table }) => (
      <input
        type="checkbox"
        aria-label="Select all rows"
        checked={table.getIsAllPageRowsSelected()}
        onChange={table.getToggleAllPageRowsSelectedHandler()}
        className="h-3.5 w-3.5 rounded border-[#CBD5E1] text-[#2563EB] focus:ring-[#2563EB]"
      />
    ),
    cell: ({ row }) => (
      <input
        type="checkbox"
        aria-label="Select row"
        checked={row.getIsSelected()}
        onClick={(e) => e.stopPropagation()}
        onChange={row.getToggleSelectedHandler()}
        className="h-3.5 w-3.5 rounded border-[#CBD5E1] text-[#2563EB] focus:ring-[#2563EB]"
      />
    ),
    enableSorting: false,
    enableHiding: false,
  };

  const finalColumns = enableRowSelection ? [selectionColumn, ...columns] : columns;

  const table = useReactTable({
    data,
    columns: finalColumns,
    state: { sorting, columnVisibility, rowSelection },
    onSortingChange: setSorting,
    onColumnVisibilityChange: setColumnVisibility,
    onRowSelectionChange: (updater) => {
      const next = typeof updater === 'function' ? updater(rowSelection) : updater;
      setRowSelection(next);
      if (onSelectionChange) {
        const selected = Object.keys(next)
          .filter((k) => next[k])
          .map((idx) => data[Number(idx)])
          .filter((item): item is TData => Boolean(item));
        onSelectionChange(selected);
      }
    },
    getRowId,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  if (data.length === 0 && emptySlot) {
    return <>{emptySlot}</>;
  }

  const total = totalCount ?? data.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="overflow-hidden rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF]">
      {enableColumnToggle && (
        <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2 text-[12px] text-[#64748B]">
          <span>
            Showing <strong className="font-medium text-[#172B4D]">{data.length}</strong> of{' '}
            <strong className="font-medium text-[#172B4D]">{total}</strong> records
          </span>
          <div className="relative">
            <button
              type="button"
              onClick={() => setColMenuOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 rounded-[6px] border border-[#CBD5E1] bg-[#FFFFFF] px-2.5 py-1 text-[12px] font-medium text-[#172B4D] hover:bg-[#F1F5F9]"
            >
              <Columns3 className="h-3.5 w-3.5 text-[#64748B]" aria-hidden="true" />
              Columns
            </button>
            {colMenuOpen && (
              <div className="absolute right-0 z-20 mt-1.5 w-48 rounded-[8px] border border-[#E2E8F0] bg-[#FFFFFF] p-2 shadow-lg">
                {table
                  .getAllLeafColumns()
                  .filter((col) => col.getCanHide())
                  .map((col) => (
                    <label
                      key={col.id}
                      className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-[12px] text-[#172B4D] hover:bg-[#F8FAFC]"
                    >
                      <input
                        type="checkbox"
                        checked={col.getIsVisible()}
                        onChange={col.getToggleVisibilityHandler()}
                        className="h-3.5 w-3.5 rounded border-[#CBD5E1]"
                      />
                      <span className="truncate capitalize">
                        {typeof col.columnDef.header === 'string' ? col.columnDef.header : col.id.replace(/_/g, ' ')}
                      </span>
                    </label>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead className="sticky top-0 z-10 border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] font-medium text-[#64748B]">
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {hg.headers.map((header) => {
                  const canSort = header.column.getCanSort();
                  const alignRight = (header.column.columnDef.meta as { align?: string } | undefined)?.align === 'right';
                  return (
                    <th
                      key={header.id}
                      scope="col"
                      className={cn(
                        'whitespace-nowrap px-3.5 py-2.5 font-medium select-none',
                        alignRight && 'text-right'
                      )}
                    >
                      {header.isPlaceholder ? null : canSort ? (
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          className={cn(
                            'inline-flex items-center gap-1 hover:text-[#172B4D]',
                            alignRight && 'flex-row-reverse'
                          )}
                        >
                          {flexRender(header.column.columnDef.header, header.getContext())}
                          <ArrowUpDown className="h-3 w-3 text-[#94A3B8]" aria-hidden="true" />
                        </button>
                      ) : (
                        flexRender(header.column.columnDef.header, header.getContext())
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {table.getRowModel().rows.map((row) => (
              <tr
                key={row.id}
                onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                className={cn(
                  'h-[48px] transition-colors duration-100',
                  onRowClick ? 'cursor-pointer hover:bg-[#F8FAFC]' : 'hover:bg-[#F8FAFC]/60'
                )}
              >
                {row.getVisibleCells().map((cell) => {
                  const alignRight = (cell.column.columnDef.meta as { align?: string } | undefined)?.align === 'right';
                  return (
                    <td
                      key={cell.id}
                      className={cn(
                        'whitespace-nowrap px-3.5 py-2.5 text-[#172B4D]',
                        alignRight && 'text-right'
                      )}
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {(onPageChange || onPageSizeChange) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] bg-[#FFFFFF] px-3.5 py-2.5 text-[12px] text-[#64748B]">
          <div className="flex items-center gap-2">
            <span>Rows per page</span>
            <select
              aria-label="Rows per page"
              value={pageSize}
              onChange={(e) => onPageSizeChange?.(Number(e.target.value))}
              className="rounded-[6px] border border-[#CBD5E1] bg-[#FFFFFF] px-2 py-1 text-[12px] text-[#172B4D]"
            >
              {[10, 20, 50, 100].map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <span>
              Page <strong className="text-[#172B4D]">{page}</strong> of{' '}
              <strong className="text-[#172B4D]">{totalPages}</strong>
            </span>
            <button
              type="button"
              aria-label="Previous page"
              disabled={page <= 1}
              onClick={() => onPageChange?.(page - 1)}
              className="rounded-[6px] border border-[#CBD5E1] p-1 text-[#172B4D] hover:bg-[#F8FAFC] disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Next page"
              disabled={page >= totalPages}
              onClick={() => onPageChange?.(page + 1)}
              className="rounded-[6px] border border-[#CBD5E1] p-1 text-[#172B4D] hover:bg-[#F8FAFC] disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
