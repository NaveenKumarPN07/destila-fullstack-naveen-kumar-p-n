import { useDataQuality } from '../hooks/useApi.js';
import { Query } from '../components/common/States.jsx';
import DataTable from '../components/common/DataTable.jsx';
import { num } from '../utils/format.js';

const SEV = { error: 'bg-red-100 text-red-900', warning: 'bg-amber-100 text-amber-900', info: 'bg-slate-100 text-slate-800' };
export default function DataQualityPage() {
  const q = useDataQuality();
  return (
    <Query q={q}>{(d) => (
      <div className="space-y-4">
        <p className="text-sm text-slate-600">Static dataset quality report; month and as-of filters do not change imported row counts.</p>
        <div className="card"><h2 className="font-semibold p-4 pb-1">Datasets</h2>
          <DataTable data={d.datasets} columns={[{ header: 'Dataset', accessorKey: 'name' }, { header: 'Rows loaded', accessorKey: 'rows', cell: (c) => num(c.getValue()) },
            { header: 'Rows per requirements', accessorKey: 'documentedRows', cell: (c) => num(c.getValue()) }, { header: 'Difference', accessorKey: 'rowDifference', cell: (c) => <b className={c.getValue() ? 'text-red-700' : ''}>{c.getValue() ?? '—'}</b> },
            { header: 'Missing values', accessorFn: (r) => Object.entries(r.missing).map(([k, v]) => `${k}: ${v}`).join(', ') || '—' }, { header: 'Invalid dates', accessorFn: (r) => Object.entries(r.invalidDates).map(([k, v]) => `${k}: ${v}`).join(', ') || '—' },
            { header: 'Identical rows', accessorKey: 'identicalRows' }]} /></div>
        <div className="card"><h2 className="font-semibold p-4 pb-1">Findings and cleaning decisions</h2>
          <DataTable data={d.checks} columns={[{ header: 'Finding', accessorKey: 'title', cell: (c) => <div className="max-w-md">{c.getValue()}</div> }, { header: 'Count', accessorKey: 'count', cell: (c) => <b>{num(c.getValue())}</b> },
            { header: 'Severity', accessorKey: 'severity', cell: (c) => <span className={`px-2 py-0.5 rounded text-xs font-semibold ${SEV[c.getValue()]}`}>{c.getValue()}</span> }, { header: 'Decision', accessorKey: 'decision', cell: (c) => <div className="max-w-xl text-xs">{c.getValue()}</div> }]} /></div>
        <div className="card p-4"><h2 className="font-semibold">Orphaned references</h2><p className="text-sm text-slate-700">{d.orphanedReferences.reduce((s, o) => s + o.count, 0) === 0 ? `None found across ${d.orphanedReferences.length} relationships checked.` : d.orphanedReferences.filter((o) => o.count).map((o) => `${o.label}: ${o.count}`).join('; ')}</p>
          <h2 className="font-semibold mt-3">General rules</h2><ul className="list-disc pl-5 text-sm">{d.decisions.map((x) => <li key={x}>{x}</li>)}</ul></div>
      </div>)}</Query>
  );
}
