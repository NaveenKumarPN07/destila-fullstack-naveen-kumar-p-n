import { useState } from 'react';
import { flexRender, getCoreRowModel, getSortedRowModel, useReactTable } from '@tanstack/react-table';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { EmptyState } from './States.jsx';

// columns: TanStack column defs. onRowClick optional. Sorting on header click.
export default function DataTable({ data, columns, onRowClick, empty, initialSort = [], dense = true }) {
  const [sorting, setSorting] = useState(initialSort);
  const table = useReactTable({ data, columns, state: { sorting }, onSortingChange: setSorting, getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel() });
  if (!data?.length) return <EmptyState>{empty || 'No rows match.'}</EmptyState>;
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full">
        <thead>{table.getHeaderGroups().map((hg) => (
          <tr key={hg.id}>{hg.headers.map((h) => (
            <th key={h.id} className="th cursor-pointer select-none" onClick={h.column.getToggleSortingHandler()} aria-sort={h.column.getIsSorted() ? (h.column.getIsSorted() === 'asc' ? 'ascending' : 'descending') : 'none'}>
              <span className="inline-flex items-center gap-1">{flexRender(h.column.columnDef.header, h.getContext())}{h.column.getIsSorted() === 'asc' && <ArrowUp size={12} />}{h.column.getIsSorted() === 'desc' && <ArrowDown size={12} />}</span>
            </th>))}</tr>))}</thead>
        <tbody>{table.getRowModel().rows.map((r) => (
          <tr key={r.id} onClick={onRowClick ? () => onRowClick(r.original) : undefined} className={onRowClick ? 'cursor-pointer hover:bg-navy-50' : ''}>
            {r.getVisibleCells().map((c) => <td key={c.id} className={`td ${c.column.columnDef.meta?.className || ''}`}>{flexRender(c.column.columnDef.cell, c.getContext())}</td>)}
          </tr>))}</tbody>
      </table>
    </div>
  );
}
