import DataTable from '../common/DataTable.jsx';
import { num } from '../../utils/format.js';

export default function BottleneckTable({ rows }) {
  const cols = [
    { header: 'Part', accessorKey: 'name', cell: (c) => <div><div className="font-medium">{c.getValue()}</div><div className="text-xs text-slate-500">{c.row.original.rm}</div></div> },
    { header: 'Units at risk', accessorKey: 'unitsAtRisk', cell: (c) => num(c.getValue()), meta: { className: 'text-right' } },
    { header: 'Shortage (parts)', accessorKey: 'shortageQty', cell: (c) => num(c.getValue()), meta: { className: 'text-right' } },
    { header: 'Orders', accessorFn: (r) => r.ordersAffected.length, cell: (c) => c.getValue() },
    { header: 'Supplier', accessorFn: (r) => r.supplierName || '—' }, { header: 'Owner', accessorFn: (r) => r.ownerName || 'Assignment required' },
    { header: 'Status', accessorKey: 'status' },
  ];
  return <div className="card"><h3 className="font-semibold p-4 pb-2">Top 5 bottleneck parts</h3><DataTable data={rows} columns={cols} empty="No bottlenecks: every build has its parts." /></div>;
}
