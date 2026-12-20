import { Fragment, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { usePlanLine, useReadiness } from '../hooks/useApi.js';
import { Query } from '../components/common/States.jsx';
import RiskBadge from '../components/common/RiskBadge.jsx';
import DataTable from '../components/common/DataTable.jsx';
import { inr, num } from '../utils/format.js';
import { shortDate, longDate } from '../utils/date.js';
import { usePlanning } from '../context/PlanningContext.jsx';

// Month > Day > Sales order > Finished product > Raw material > Purchase order > Supplier > Person.
// Every level aggregates the same plan-line results; filters only select lines, they never re-run the allocation.
const scoreCols = (keyHeader, keyFormat = (k) => k) => [
  { header: keyHeader, accessorKey: 'key', cell: (c) => <b>{keyFormat(c.getValue())}</b> },
  { header: 'Planned', accessorKey: 'plannedQty', cell: (c) => num(c.getValue()), meta: { className: 'text-right' } },
  { header: 'Done on time', accessorKey: 'actualOnTimeQty', cell: (c) => num(c.getValue()), meta: { className: 'text-right' } },
  { header: 'Expected on time', accessorKey: 'expectedOnTimeQty', cell: (c) => num(c.getValue()), meta: { className: 'text-right' } },
  { header: 'At risk', accessorKey: 'quantityAtRisk', cell: (c) => <>{num(c.getValue())}{c.row.original.unreportedQty > 0 && <div className="text-xs text-amber-800">{num(c.row.original.unreportedQty)} unreported</div>}</>, meta: { className: 'text-right' } },
  { header: 'Value at risk', accessorKey: 'valueAtRisk', cell: (c) => inr(c.getValue()), meta: { className: 'text-right' } },
  { header: 'Readiness', accessorKey: 'readinessScore', cell: (c) => <RiskBadge score={c.getValue()} /> },
];

export default function ProductionExplorerPage() {
  const { month, asOfDate } = usePlanning();
  // The key resets the entire explorer before queries run, including open PO rows.
  return <Explorer key={month + '|' + asOfDate} month={month} />;
}

function Explorer({ month }) {
  const [path, setPath] = useState([]); // [{level:'day'|'order'|'product'|'line', key}]
  const date = path.find((p) => p.level === 'day')?.key, soId = path.find((p) => p.level === 'order')?.key, fgCode = path.find((p) => p.level === 'product')?.key, lineId = path.find((p) => p.level === 'line')?.key;
  const depth = path.length;
  const view = depth === 0 ? 'daily' : depth === 1 ? 'orders' : depth === 2 ? 'products' : 'products';
  const q = useReadiness(view, { date, soId, fgCode: depth >= 3 ? fgCode : undefined }, depth < 4);
  const push = (level, key) => setPath(p => [...p, { level, key }]);
  const crumbs = [{ label: month, to: 0 }, ...path.map((p, i) => ({ label: p.level === 'day' ? shortDate(p.key) : p.key, to: i + 1 }))];

  return (
    <div className="space-y-4">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-sm">
        {crumbs.map((c, i) => (<Fragment key={i}>{i > 0 && <ChevronRight size={14} className="text-slate-400" />}<button className={`px-2 py-1 rounded ${i === crumbs.length - 1 ? 'bg-navy-100 font-semibold' : 'hover:bg-slate-200'}`} onClick={() => setPath(path.slice(0, c.to))}>{c.label}</button></Fragment>))}
      </nav>
      <div className="card">
        <h2 className="font-semibold p-4 pb-0">{['Build days', 'Sales orders on this day', 'Finished products in this order', 'Plan lines', 'Plan line detail'][Math.min(depth, 4)]}</h2>
        <p className="px-4 text-xs text-slate-500">Readiness = expected on-time units ÷ planned units.{depth < 4 ? ' Click a row to drill down.' : ''}</p>
        {depth < 3 && (
          <Query q={q}>{(d) => (
            <DataTable data={d.rows} columns={scoreCols(['Day', 'Sales order', 'Finished product'][depth], depth === 0 ? shortDate : undefined)}
              onRowClick={(r) => push(['day', 'order', 'product'][depth], r.key)} empty="No plan lines." />)}</Query>)}
        {depth === 3 && (
          <Query q={q}>{(d) => (
            <DataTable data={d.rows.flatMap((r) => r.lines)} onRowClick={(l) => push('line', l.planLineId)}
              columns={[{ header: 'Plan line', accessorKey: 'planLineId' }, { header: 'Build date', accessorKey: 'buildDate', cell: (c) => shortDate(c.getValue()) },
                { header: 'Planned', accessorKey: 'plannedQty', meta: { className: 'text-right' } }, { header: 'Expected', accessorKey: 'expectedOnTimeQty', cell: (c) => num(c.getValue(), 1), meta: { className: 'text-right' } },
                { header: 'Status', accessorKey: 'status' }, { header: 'Why', accessorKey: 'reason' }, { header: 'Readiness', accessorKey: 'readinessScore', cell: (c) => <RiskBadge score={c.getValue()} /> }]} />)}</Query>)}
        {depth >= 4 && <PlanLineDetail key={lineId} id={lineId} />}
      </div>
    </div>
  );
}

function PlanLineDetail({ id }) {
  const q = usePlanLine(id);
  const [open, setOpen] = useState(null);
  return (
    <Query q={q}>{(d) => (
      <div className="p-4 space-y-3">
        <div className="text-sm"><b>{d.planLine.fgName || d.planLine.fgCode}</b> for {d.planLine.soId}, build {shortDate(d.planLine.buildDate)}: planned {num(d.planLine.plannedQty)}, done on time {num(d.explanation.actualOnTimeQty)}, material-feasible additional {num(d.explanation.materialBuildableQty, 1)}, yield-adjusted additional {num(d.explanation.expectedAdditionalQty, 1)}, expected on time <b>{num(d.planLine.expectedOnTimeQty, 1)}</b>.</div>
        <div className="text-xs text-slate-500">{d.formula}. {d.planLine.reason}</div>
        {d.materials.length === 0 ? <NoForecastMaterials detail={d} /> : <table aria-label="Forecast material readiness" className="min-w-full"><thead><tr>{['Part', 'Own reserved', 'Shared free', 'Available', 'Needed (remaining)', 'Can build', 'Shortage', ''].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
          <tbody>{d.materials.map((m) => (
            <Fragment key={m.rm}>
              <tr className={!m.assumedReplenished && m.capacity < (d.planLine.plannedQty - d.explanation.actualOnTimeQty) ? 'bg-red-50' : ''}>
                <td className="td"><b>{m.name}</b><div className="text-xs text-slate-500">{m.rm}{m.assumedReplenished ? ' · assumed replenished (not verified stock)' : ''}</div></td><td className="td">{num(m.reservedStock,1)}</td><td className="td">{num(m.freeStock,1)}</td><td className="td">{num(m.available, 1)}</td><td className="td">{num(m.required, 1)}</td><td className="td">{num(m.capacity)}</td><td className="td">{num(m.shortage, 1)}</td>
                <td className="td"><button className="btn" onClick={() => setOpen(open === m.rm ? null : m.rm)}>{open === m.rm ? 'Hide' : 'Purchase orders'}</button></td></tr>
              {open === m.rm && <tr><td colSpan={8} className="td bg-slate-50">
                {m.sources.length === 0 ? 'No open purchase order or pending receipt for this part and order.' : (
                  <table className="min-w-full"><thead><tr>{['Type', 'Purchase order', 'Supplier', 'Owner (buyer)', 'Outstanding', 'Promised', 'Approved', 'Expected usable by build date'].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
                    <tbody>{m.sources.map((s, i) => <tr key={i}><td className="td">{s.kind === 'PO_LINE' ? 'Open PO' : s.kind === 'PENDING_RECEIPT' ? `Awaiting ${s.pendingStage || 'inspection'}${s.knownPassedQty == null ? '' : ' · '+s.knownPassedQty+' accepted'}` : 'Hypothetical'}</td><td className="td">{s.purchaseOrderId || '—'}</td>
                      <td className="td">{s.supplierName ? <Link className="text-navy-700 underline" to={`/suppliers?supplier=${encodeURIComponent(s.supplierName)}`}>{s.supplierName}</Link> : '—'}</td><td className="td">{s.ownerName || 'Assignment required'}</td><td className="td">{num(s.outstandingQty)}</td>
                      <td className="td">{s.promisedDate ? longDate(s.promisedDate) : '—'}</td><td className="td">{s.approved === undefined ? '—' : s.approved ? 'Yes' : 'No'}</td><td className="td">{num(s.expectedUsableByBuildDate, 1)}</td></tr>)}</tbody></table>)}
              </td></tr>}
            </Fragment>))}</tbody></table>}
      </div>)}</Query>
  );
}

function NoForecastMaterials({ detail }) {
  const { planLine, referenceBom } = detail;
  const message = {
    missed: 'The scheduled build date has passed. Material readiness forecasting is not applicable to this plan line.',
    completed: 'This plan line is fully built. No additional production needs to be forecast.',
    unreported: 'The scheduled build date has passed, but actual production reporting is incomplete. The remaining units are not confirmed missed.',
    blocked: 'Material readiness cannot be calculated until the bill of materials is valid and approved.',
  }[planLine.status] || 'No material allocation details are available for this plan line.';
  return (
    <section aria-label="Material readiness explanation" className="space-y-3">
      <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
        <b>No forecast material allocation</b>
        <p className="mt-1">{message}</p>
      </div>
      {referenceBom?.parts?.length > 0 ? <>
        <h3 className="font-semibold text-sm">BOM requirements — reference only</h3>
        <p className="text-xs text-slate-500">Exported BOM version {referenceBom.version} ({referenceBom.invalid ? 'invalid' : referenceBom.approved ? 'approved' : 'pending approval'}). These theoretical quantities use the original planned quantity. Historical BOM versions, actual material consumption, stock and shortages are not established by this table.</p>
        <div className="overflow-x-auto">
          <table aria-label="Reference BOM requirements" className="min-w-full">
            <thead><tr>{['Part', 'Unit', 'Quantity per finished unit', 'Planned requirement', 'BOM status'].map(h => <th key={h} className="th">{h}</th>)}</tr></thead>
            <tbody>{referenceBom.parts.map(m => <tr key={m.rm}>
              <td className="td"><b>{m.name || m.rm}</b><div className="text-xs text-slate-500">{m.rm}</div></td>
              <td className="td">{m.uom || '—'}</td>
              <td className="td">{num(m.qtyPerFg, 2)}</td>
              <td className="td">{num(m.plannedRequirement, 2)}</td>
              <td className="td">{m.status || 'Unknown'}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </> : <p className="text-sm text-slate-500">No reference BOM requirements are available in the dataset.</p>}
    </section>
  );
}
