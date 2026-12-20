import { useSearchParams } from 'react-router-dom';
import { useSuppliers } from '../hooks/useApi.js';
import { Query } from '../components/common/States.jsx';
import DataTable from '../components/common/DataTable.jsx';
import { num, pct } from '../utils/format.js';

export default function SuppliersPage() {
  const q = useSuppliers();
  const [params, setParams] = useSearchParams();
  const supplier = params.get('supplier');
  return (
    <Query q={q}>{(d) => (
      <div className="card"><h2 className="font-semibold p-4 pb-1">Supplier intelligence</h2>
        <p className="px-4 text-xs text-slate-500">On-time rate is quantity-weighted over deliveries known at {d.asOfDate}; the smoothed rate blends in the lane (or global) rate when a supplier has few deliveries. Delays are days after the promised date.</p>
        {supplier && <div className="flex items-center gap-3 p-4"><b>Supplier: {supplier}</b><button className="btn" onClick={() => setParams({})}>Show all suppliers</button></div>}
        <DataTable data={supplier ? d.rows.filter(row => row.name === supplier) : d.rows} empty="Supplier not found for this filter." initialSort={[{ id: 'affectedUnitsAtRisk', desc: true }]} columns={[
          { header: 'Supplier', accessorKey: 'name', cell: (c) => <div><b>{c.getValue()}</b>{c.row.original.lowConfidence && <div className="text-xs text-amber-700">few observations</div>}</div> },
          { header: 'Country', accessorKey: 'country' }, { header: 'Lane', accessorKey: 'lane' }, { header: 'Deliveries observed', accessorKey: 'observations' },
          { header: 'On-time (raw)', accessorKey: 'onTimeRateRaw', cell: (c) => pct(c.getValue() === null ? null : c.getValue() * 100, 0) },
          { header: 'On-time (smoothed)', accessorKey: 'onTimeRateSmoothed', cell: (c) => pct(c.getValue() === null ? null : c.getValue() * 100, 0) },
          { header: 'Avg delay (d)', accessorKey: 'weightedAvgDelayDays', cell: (c) => num(c.getValue(), 1) }, { header: 'Median (d)', accessorKey: 'medianDelayDays' }, { header: 'P90 (d)', accessorKey: 'p90DelayDays' },
          { header: 'Quality pass', accessorKey: 'qualityPassRate', cell: (c) => pct(c.getValue() === null ? null : c.getValue() * 100, 1) },
          { header: 'Pending approval POs', accessorKey: 'pendingApprovalPOs' }, { header: 'Overdue POs', accessorKey: 'overduePOs' }, { header: 'Open POs', accessorKey: 'openPOs' },
          { header: 'Units at risk', accessorKey: 'affectedUnitsAtRisk', cell: (c) => num(c.getValue()), meta: { className: 'text-right' } },
        ]} /></div>)}</Query>
  );
}
