import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FlaskConical } from 'lucide-react';
import { useChaseList } from '../hooks/useApi.js';
import { Query } from '../components/common/States.jsx';
import DataTable from '../components/common/DataTable.jsx';
import { inr, num, pts } from '../utils/format.js';
import { shortDate } from '../utils/date.js';

const TYPE = { EXPEDITE_PO: 'Expedite PO', APPROVE_PO: 'Approve PO', RAISE_PO: 'Raise PO', CLEAR_QUALITY_CHECK: 'Clear quality check', REVIEW_BOM: 'Approve BOM', REALLOCATE_STOCK: 'Reallocate stock' };

export default function ChaseListPage() {
  const nav = useNavigate();
  const [f, setF] = useState({ owner: '', supplier: '', actionType: '', urgentWithinDays: '' });
  const q = useChaseList(f);
  const sel = (k, label, opts, fmt = (x) => x) => (
    <label className="text-sm text-slate-600">{label}<select className="input ml-2" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}><option value="">All</option>{opts.map((o) => <option key={o} value={o}>{fmt(o)}</option>)}</select></label>);
  return (
    <Query q={q}>{(d) => (
      <div className="space-y-3">
        <div className="card p-3 flex flex-wrap gap-4 items-center">
          {sel('owner', 'Owner', d.facets.owners)}{sel('supplier', 'Supplier', d.facets.suppliers)}{sel('actionType', 'Action', d.facets.actionTypes, (x) => TYPE[x] || x)}
          <label className="text-sm text-slate-600">Urgency<select className="input ml-2" value={f.urgentWithinDays} onChange={(e) => setF({ ...f, urgentWithinDays: e.target.value })}>
            <option value="">Any</option><option value="3">First build within 3 days</option><option value="7">Within 7 days</option><option value="14">Within 14 days</option></select></label>
          <button className="btn" onClick={() => setF({ owner: '', supplier: '', actionType: '', urgentWithinDays: '' })}>Reset filters</button>
        </div>
        <p className="text-xs text-slate-600">{d.caveat} Evaluated {d.evaluatedCount} of {d.candidateCount} candidates{d.candidateLimitReached ? " (evaluation cap reached; ranking is not exhaustive)" : ""}.</p>
        <div className="card"><DataTable data={d.rows} empty="No actions match these filters." initialSort={[]}
          columns={[
            { header: '#', accessorKey: 'priority' },
            { header: 'Action', accessorKey: 'title', cell: (c) => <div className="max-w-xs"><b>{c.getValue()}</b><div className="text-xs text-slate-500">{TYPE[c.row.original.actionType]}</div><div className="text-xs text-slate-500">{c.row.original.scenarioChanges.map(x=>x.expectedUsableDate || x.transferDate || x.approvalDate || x.usableDate || 'approval at forecast start').join(', ')}</div>{c.row.original.note && <div className="text-xs text-amber-700">{c.row.original.note}</div>}</div> },
            { header: 'Root cause', accessorKey: 'rootCause', cell: (c) => <div className="max-w-xs text-xs">{c.getValue()}</div> },
            { header: 'Material', accessorKey: 'materialCode' }, { header: 'Supplier', accessorFn: (r) => r.supplierName || '—' }, { header: 'PO', accessorFn: (r) => r.purchaseOrderId || '—' },
            { header: 'Owner', accessorKey: 'ownerName', cell: (c) => <div>{c.getValue() || 'Assignment required'}<div className="text-xs text-slate-500 max-w-[10rem]">{c.row.original.ownerBasis}</div></div> },
            { header: 'Affected orders', accessorFn: (r) => r.affectedOrderIds.join(', '), cell: (c) => <div className="max-w-[10rem] text-xs">{c.getValue()}</div> },
            { header: 'First build', accessorFn: (r) => r.affectedBuildDates[0], cell: (c) => shortDate(c.getValue()) },
            { header: 'Readiness', accessorKey: 'impactPercentagePoints', cell: (c) => <b className={c.getValue() > 0 ? 'text-green-800' : 'text-slate-500'}>{pts(c.getValue(), 2)}</b> },
            { header: 'Extra units', accessorKey: 'additionalBuildableUnits', cell: (c) => num(c.getValue()), meta: { className: 'text-right' } },
            { header: 'Value unlocked', accessorKey: 'estimatedValueUnlocked', cell: (c) => inr(c.getValue()), meta: { className: 'text-right' } },
            { header: '', id: 'go', enableSorting: false, cell: (c) => <button className="btn" onClick={() => nav('/what-if', { state: { title: c.row.original.title, changes: c.row.original.scenarioChanges, month: d.month, asOfDate: d.asOfDate } })}><FlaskConical size={14} />What-if</button> },
          ]} /></div>
        <details className="text-xs text-slate-600"><summary className="cursor-pointer">Assumptions behind the top action</summary><ul className="list-disc pl-5">{(d.rows[0]?.assumptions || []).map((a) => <li key={a}>{a}</li>)}</ul></details>
      </div>)}</Query>
  );
}
