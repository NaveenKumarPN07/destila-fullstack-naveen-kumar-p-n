import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useInbox } from '../hooks/useApi.js';
import { Query } from '../components/common/States.jsx';
import { SeverityBadge } from '../components/common/RiskBadge.jsx';
import { inr, num } from '../utils/format.js';
import { longDate } from '../utils/date.js';

// Customer > Sales order > Finished product > Raw material > Stage > Owner / root cause / days in stage
function buildTree(rows) {
  const tree = new Map();
  for (const r of rows) {
    const c = tree.get(r.customer) || tree.set(r.customer, new Map()).get(r.customer);
    const s = c.get(r.soId) || c.set(r.soId, new Map()).get(r.soId);
    const f = s.get(r.fgCode) || s.set(r.fgCode, new Map()).get(r.fgCode);
    const m = f.get(r.rmCode) || f.set(r.rmCode, []).get(r.rmCode);
    m.push(r);
  }
  return tree;
}
const count = (node) => Array.isArray(node) ? node.length : node instanceof Map ? [...node.values()].reduce((s, n) => s + count(n), 0) : 0;
// A sales order contains Maps of products and materials, not row arrays.
const firstRecord = (node) => {
  if (Array.isArray(node)) return node[0];
  if (!(node instanceof Map)) return undefined;
  for (const child of node.values()) {
    const row = firstRecord(child);
    if (row) return row;
  }
  return undefined;
};

export default function ValueChainInboxPage() {
  const [f, setF] = useState({ q: '', customer: '', vendor: '', severity: '', owner: '', stage: '', sort: '', sortDir: 'desc' });
  const [grouped, setGrouped] = useState(true);
  const [open, setOpen] = useState(new Set());
  const q = useInbox(f);
  const toggle = (k) => setOpen((o) => { const n = new Set(o); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const sel = (k, label, opts) => <label className="text-xs text-slate-600 flex flex-col">{label}<select className="input" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}><option value="">All</option>{opts.map((o) => <option key={o}>{o}</option>)}</select></label>;
  return (
    <Query q={q}>{(d) => <InboxBody d={d} f={f} setF={setF} sel={sel} grouped={grouped} setGrouped={setGrouped} open={open} toggle={toggle} setOpen={setOpen} updating={q.isPlaceholderData || q.isFetching} />}</Query>
  );
}

function InboxBody({ d, f, setF, sel, grouped, setGrouped, open, toggle, setOpen, updating }) {
  const tree = useMemo(() => buildTree(d.rows || []), [d.rows]);
  const allKeys = () => { const ks = []; for (const [c, sos] of tree) { ks.push(c); for (const [so, fgs] of sos) { ks.push(`${c}|${so}`); for (const [fg, rms] of fgs) { ks.push(`${c}|${so}|${fg}`); for (const rm of rms.keys()) ks.push(`${c}|${so}|${fg}|${rm}`); } } } return ks; };
  const indent = (n) => ({ paddingLeft: `${n * 20 + 8}px` });
  const Row = ({ k, depth, label, sub, n }) => (
    <button className="w-full flex items-center gap-2 py-1.5 text-left hover:bg-slate-100 border-b border-slate-100" style={indent(depth)} onClick={() => toggle(k)} aria-expanded={open.has(k)}>
      {open.has(k) ? <ChevronDown size={14} /> : <ChevronRight size={14} />}<b>{label}</b><span className="text-xs text-slate-500">{sub}</span><span className="ml-auto mr-3 text-xs bg-slate-200 rounded px-2">{n}</span></button>);
  const leaf = (r) => (
    <div key={r.id} data-problem-id={r.id} className="grid grid-cols-12 gap-2 text-sm py-1.5 border-b border-slate-100 items-center" style={indent(5)}>
      <div className="col-span-3"><b>{r.stage}</b></div><div className="col-span-2">{r.owner}</div><div className="col-span-1">{r.daysInStage} d</div><div className="col-span-1"><SeverityBadge level={r.severity} /></div>
      <div className="col-span-3 text-xs text-slate-700">{r.rootCause}</div><div className="col-span-2 text-xs">{r.vendor || '—'} {r.poId || ''}<div className="text-slate-500">need {num(r.qtyNeeded)} · usable {num(r.qtyUsable)}</div></div></div>);
  return (
    <div className="space-y-3"><p className="text-sm text-slate-600">Static supplied operational export; not a historical reconstruction and not used to calculate PRS.</p>
      <div className="card p-3 flex flex-wrap gap-3 items-end">
        <label className="text-xs text-slate-600 flex flex-col">Search<input className="input" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="order, part, owner, supplier…" /></label>
        {sel('customer', 'Customer', d.facets.customers)}{sel('stage', 'Stage', d.facets.stages)}{sel('owner', 'Owner', d.facets.owners)}{sel('vendor', 'Supplier', d.facets.vendors)}{sel('severity', 'Severity', d.facets.severities)}
        <button className="btn" onClick={() => setF({ ...f, sort: 'daysInStage', sortDir: f.sortDir === 'desc' ? 'asc' : 'desc' })}>Sort by days in stage {f.sort ? (f.sortDir === 'desc' ? '↓' : '↑') : ''}</button>
        <button className="btn" onClick={() => setGrouped(!grouped)}>{grouped ? 'Show flat list' : 'Show grouped'}</button>
        {grouped && <><button className="btn" onClick={() => setOpen(new Set(allKeys()))}>Expand all</button><button className="btn" onClick={() => setOpen(new Set())}>Collapse all</button></>}
        <button className="btn" onClick={() => setF({ q: '', customer: '', vendor: '', severity: '', owner: '', stage: '', sort: '', sortDir: 'desc' })}>Clear</button>
      </div>
      {updating && <p role="status" className="text-xs text-slate-600">Updating filters… Previous results are shown until the request completes.</p>}
      <div className="grid md:grid-cols-4 gap-3">
        {[['Open problems', num(d.totals.rows)], ['Sales orders', num(d.totals.orders)], ['Order value (each order once)', inr(d.totals.orderValueDeduplicated)], ['Value at risk (each order / product / date once)', inr(d.totals.valueAtRiskDeduplicated), d.totals.rowsWithUnknownValueAtRisk ? `${d.totals.rowsWithUnknownValueAtRisk} item(s) with unknown value` : null]].map(([k, v, s]) => (
          <div key={k} className="card p-3"><div className="text-xs font-semibold uppercase text-slate-600">{k}</div><div className="text-xl font-bold">{v}</div>{s && <div className="text-xs text-slate-500">{s}</div>}</div>))}
      </div>
      <div className="grid md:grid-cols-2 gap-3">
        <div className="card p-3"><h3 className="font-semibold text-sm mb-1">Count per stage</h3><div className="flex flex-wrap gap-2">{d.stageCounts.map((s) => <button key={s.key} className="text-xs border rounded px-2 py-1 bg-white hover:bg-slate-100" onClick={() => setF({ ...f, stage: f.stage === s.key ? '' : s.key })}>{s.key}: <b>{s.count}</b></button>)}</div></div>
        <div className="card p-3"><h3 className="font-semibold text-sm mb-1">Count per owner</h3><div className="flex flex-wrap gap-2">{d.ownerCounts.map((s) => <button key={s.key} className="text-xs border rounded px-2 py-1 bg-white hover:bg-slate-100" onClick={() => setF({ ...f, owner: f.owner === s.key ? '' : s.key })}>{s.key}: <b>{s.count}</b></button>)}</div></div>
      </div>
      <div className="card">
        {d.rows.length === 0 && <div className="p-6 text-slate-500">No problems match these filters.</div>}
        {grouped ? [...tree].map(([c, sos]) => (
          <div key={c}><Row k={c} depth={0} label={c} sub="customer" n={count(sos)} />
            {open.has(c) && [...sos].map(([so, fgs]) => { const k2 = `${c}|${so}`; const first = firstRecord(fgs); return (
              <div key={so}><Row k={k2} depth={1} label={so} sub={`due ${longDate(first?.soDueDate)} · order value ${inr(first?.soValue)}`} n={count(fgs)} />
                {open.has(k2) && [...fgs].map(([fg, rms]) => { const k3 = `${k2}|${fg}`; const r0 = firstRecord(rms); return (
                  <div key={fg}><Row k={k3} depth={2} label={`${fg} ${r0?.fgName || ''}`} sub={`build ${longDate(r0?.buildDate)} · qty ${num(r0?.plannedQty)} · at risk ${inr(r0?.valueAtRisk)}`} n={count(rms)} />
                    {open.has(k3) && [...rms].map(([rm, rows]) => { const k4 = `${k3}|${rm}`; return (
                      <div key={rm}><Row k={k4} depth={3} label={`${rm} ${rows[0]?.rmName || ''}`} sub="part" n={rows.length} />{open.has(k4) && rows.map(leaf)}</div>); })}</div>); })}</div>); })}</div>))
          : <div className="divide-y">{d.rows.map((r) => <div key={r.id} data-problem-id={r.id} className="grid grid-cols-12 gap-2 text-sm p-2 items-center"><div className="col-span-2"><b>{r.soId}</b><div className="text-xs text-slate-500">{r.customer}</div></div><div className="col-span-2">{r.fgCode}</div><div className="col-span-2">{r.rmCode}</div>
            <div className="col-span-2">{r.stage}</div><div className="col-span-1">{r.owner}</div><div className="col-span-1">{r.daysInStage} d</div><div className="col-span-1"><SeverityBadge level={r.severity} /></div><div className="col-span-1 text-xs">{r.vendor || '—'}</div></div>)}</div>}
      </div>
    </div>
  );
}
