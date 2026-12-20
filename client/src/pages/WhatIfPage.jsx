import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Plus, RotateCcw, Play, X } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { post } from '../services/api.js';
import { usePlanning } from '../context/PlanningContext.jsx';
import { useChaseList } from '../hooks/useApi.js';
import { ErrorState } from '../components/common/States.jsx';
import DataTable from '../components/common/DataTable.jsx';
import { inr, num, pct, pts } from '../utils/format.js';
import { shortDate } from '../utils/date.js';
import { TYPES, describe, defaultDraft, buildChange } from '../utils/scenario.js';

// Keying the session by planning context and location prevents stale requests or form
// state from leaking into a different period. Replay payloads are tied to their origin.
export default function WhatIfPage() {
  const { month, asOfDate } = usePlanning();
  const loc = useLocation();
  // Once the context changes, do not replay an old action even if the user later
  // returns to its original dates on this same history entry.
  const contextKey = month + '|' + asOfDate;
  const [origin, setOrigin] = useState({ key: loc.key, contextKey, invalidated: false });
  let current = origin;
  if (origin.key !== loc.key) {
    current = { key: loc.key, contextKey, invalidated: false };
    setOrigin(current);
  } else if (!origin.invalidated && origin.contextKey !== contextKey) {
    current = { ...origin, invalidated: true };
    setOrigin(current);
  }
  const replay = !current.invalidated && loc.state?.month === month && loc.state?.asOfDate === asOfDate ? loc.state : null;
  return <ScenarioSession key={`${month}|${asOfDate}|${loc.key}`} month={month} asOfDate={asOfDate} replay={replay} />;
}

function ScenarioSession({ month, asOfDate, replay }) {
  const [changes, setChanges] = useState([]);
  const [draft, setDraft] = useState(() => defaultDraft(asOfDate));
  const [result, setResult] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const [banner, setBanner] = useState(null);
  const active = useRef(null);
  const hints = useChaseList({});

  // An API success is the transaction boundary for the UI: rejected drafts never
  // become active changes. Aborted/stale responses cannot commit to this session.
  const cancel = () => { active.current?.abort(); active.current = null; };
  const run = async (next, title = null) => {
    cancel();
    const controller = new AbortController();
    active.current = controller;
    setPending(true); setError(null);
    try {
      const r = await post('/scenarios/simulate', { month, asOfDate, changes: next }, { signal: controller.signal });
      if (active.current !== controller || controller.signal.aborted) return;
      if (r.month !== month || r.asOfDate !== asOfDate) throw new Error('Scenario response does not match the selected planning context.');
      setChanges(next); setResult(r); setBanner(title);
    } catch (err) {
      if (active.current === controller && !controller.signal.aborted) setError(err);
    } finally {
      if (active.current === controller) { active.current = null; setPending(false); }
    }
  };
  useEffect(() => {
    if (replay?.changes?.length) void run(replay.changes, replay.title);
    return cancel;
    // Session identity is set by the parent key; run once for this replay.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const set = (k) => (e) => setDraft(d => ({ ...d, [k]: e.target.value }));
  const add = () => {
    try {
      if (changes.length >= 20) throw new Error('At most 20 scenario changes are allowed.');
      const c = buildChange(draft, asOfDate);
      void run([...changes, c]);
    } catch (err) { setError(err); }
  };
  const reset = () => { cancel(); setPending(false); setChanges([]); setResult(null); setError(null); setBanner(null); setDraft(defaultDraft(asOfDate)); };
  const remove = (i) => {
    const next = changes.filter((_, j) => j !== i);
    if (next.length) void run(next);
    else reset();
  };
  const rows = hints.data?.rows || [];
  const r = result;
  const F = (label, el) => <label className="text-sm text-slate-600 flex flex-col gap-1">{label}{el}</label>;
  return (
    <div className="space-y-4">
      {banner && <div className="card p-3 text-sm">Replaying ranked action: <b>{banner}</b></div>}
      <section className="card p-4 space-y-3" aria-labelledby="wi">
        <h2 id="wi" className="font-semibold">Build a scenario</h2>
        <div className="flex flex-wrap gap-3 items-end">
          {F('Change', <select className="input" value={draft.type} onChange={set('type')}>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>)}
          {['ADD_INVENTORY','RAISE_PO'].includes(draft.type) && <>{F('Raw material code', <input className="input" list="rms" value={draft.rmCode} onChange={set('rmCode')} placeholder="RM-…" />)}{F('Quantity', <input className="input w-28" type="number" min="1" value={draft.quantity} onChange={set('quantity')} />)}
            {F('Usable from', <input className="input" type="date" min={asOfDate} value={draft.availableDate} onChange={set('availableDate')} />)}{F('Reserve for order (optional)', <input className="input w-32" value={draft.soId} onChange={set('soId')} placeholder="SO-…" />)}</>}
          {draft.type === 'EXPEDITE_PO' && <>{F('PO line IDs (comma-separated)', <input className="input" value={draft.poLineIds} onChange={set('poLineIds')} />)}{F('Expected usable date', <input className="input" type="date" min={asOfDate} value={draft.availableDate} onChange={set('availableDate')} />)}</>}
          {draft.type === 'REALLOCATE_STOCK' && <>{F('Raw material', <input className="input" list="rms" value={draft.rmCode} onChange={set('rmCode')} />)}{F('Quantity', <input className="input w-28" type="number" min="1" value={draft.quantity} onChange={set('quantity')} />)}{F('From order', <input className="input" value={draft.fromSoId} onChange={set('fromSoId')} />)}{F('To order', <input className="input" value={draft.toSoId} onChange={set('toSoId')} />)}<span className="text-xs text-slate-500">Transfer on {asOfDate}; opening reserved stock only.</span></>}
          {draft.type === 'MOVE_PO_DATE' && <>{F('PO line id', <input className="input" value={draft.poLineId} onChange={set('poLineId')} placeholder="PO-xxxx-1" />)}{F('New promised date', <input className="input" type="date" min={asOfDate} value={draft.newPromisedDate} onChange={set('newPromisedDate')} />)}</>}
          {draft.type === 'APPROVE_PO' && <>{F('PO id', <input className="input" list="pos" value={draft.poId} onChange={set('poId')} placeholder="PO-xxxx" />)}{F('Approval date', <input className="input" type="date" min={asOfDate} value={draft.approvalDate} onChange={set('approvalDate')} />)}</>}
          {draft.type === 'CLEAR_QUALITY' && <>{F('Receipt id', <input className="input" value={draft.receiptId} onChange={set('receiptId')} placeholder="RCPT-…" />)}{F('Passed quantity', <input className="input w-28" type="number" min="0" value={draft.passedQuantity} onChange={set('passedQuantity')} />)}{F('Usable from', <input className="input" type="date" min={asOfDate} value={draft.usableDate} onChange={set('usableDate')} />)}</>}
          {draft.type === 'APPROVE_BOM' && <>{F('Finished product', <input className="input" value={draft.fgCode} onChange={set('fgCode')} placeholder="CH-…" />)}{F('BOM version', <input className="input w-20" value={draft.bomVersion} onChange={set('bomVersion')} />)}</>}
          <button className="btn btn-primary" onClick={add} disabled={pending}><Plus size={14} />Add change</button>
          <button className="btn" onClick={() => run(changes, banner)} disabled={pending || !changes.length}><Play size={14} />Re-run</button>
          <button className="btn" onClick={reset}><RotateCcw size={14} />Reset</button>
        </div>
        <datalist id="rms">{[...new Set(rows.map((a) => a.materialCode).filter(Boolean))].map((x) => <option key={x} value={x} />)}</datalist>
        <datalist id="pos">{[...new Set(rows.filter((a) => a.actionType === 'APPROVE_PO').map((a) => a.purchaseOrderId))].map((x) => <option key={x} value={x} />)}</datalist>
        <p className="text-xs text-slate-500">Suggestions come from the ranked chase list. Changes are added only after validation succeeds. Nothing here changes the stored data; the same scoring engine is re-run on a copy.</p>
        {changes.length > 0 && <ul aria-label="Active scenario changes" className="space-y-1">{changes.map((c, i) => <li key={i} className="flex items-center gap-2 text-sm bg-slate-100 rounded px-2 py-1">{describe(c)}<button aria-label="Remove change" className="ml-auto" disabled={pending} onClick={() => remove(i)}><X size={14} /></button></li>)}</ul>}
      </section>
      {pending && <div role="status" className="p-3">Running scenario…</div>}
      {error && <ErrorState error={error} />}
      {r && !pending && (
        <section className="space-y-4" aria-label="Scenario result">
          <div className="grid md:grid-cols-4 gap-3">
            {[['Baseline readiness', pct(r.baseline.readinessScore)], ['Scenario readiness', pct(r.scenario.readinessScore), pts(r.readinessImprovementPoints, 2)],
              ['Change in expected on-time units', num(r.additionalBuildableUnits), `${num(r.baseline.expectedOnTimeQty)} → ${num(r.scenario.expectedOnTimeQty)}`], ['Order value at risk', `${inr(r.baseline.valueAtRisk)} → ${inr(r.scenario.valueAtRisk)}`, `Unlocked ${inr(r.valueUnlocked)}`]].map(([k, v, s]) => (
              <div key={k} className="card p-4"><div className="text-xs font-semibold uppercase text-slate-600">{k}</div><div className="text-2xl font-bold">{v}</div>{s && <div className="text-sm text-slate-700">{s}</div>}</div>))}
          </div>
          <div className="card p-4"><h3 className="font-semibold mb-2">Daily expected on-time units: baseline vs scenario</h3>
            <div role="img" aria-label="Bar chart comparing baseline and scenario daily expected units" style={{ height: 260 }}><ResponsiveContainer><BarChart data={r.dailyComparison.map((d) => ({ ...d, label: shortDate(d.date) }))}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="label" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} /><Tooltip formatter={(v) => num(v, 2)} /><Legend />
              <Bar dataKey="baselineQty" name="Baseline" fill="#94a3b8" /><Bar dataKey="scenarioQty" name="Scenario" fill="#1f4e9c" /></BarChart></ResponsiveContainer></div></div>
          <div className="grid lg:grid-cols-2 gap-4">
            <div className="card"><h3 className="font-semibold p-4 pb-2">Orders affected</h3><DataTable data={r.affectedOrders} empty="No order changes." columns={[{ header: 'Order', accessorKey: 'soId' }, { header: 'Baseline', accessorKey: 'baselineQty', cell: (c) => num(c.getValue(), 1) }, { header: 'Scenario', accessorKey: 'scenarioQty', cell: (c) => num(c.getValue(), 1) }]} /></div>
            <div className="card"><h3 className="font-semibold p-4 pb-2">Remaining bottlenecks</h3><DataTable data={r.remainingBottlenecks} empty="None." columns={[{ header: 'Part', accessorKey: 'name' }, { header: 'Units at risk', accessorKey: 'unitsAtRisk', cell: (c) => num(c.getValue()) }, { header: 'Owner', accessorFn: (x) => x.ownerName || 'Assignment required' }]} /></div>
          </div>
          <div className="card p-4"><h3 className="font-semibold">Assumptions</h3><ul className="list-disc pl-5 text-sm text-slate-700">{r.assumptions.map((a) => <li key={a}>{a}</li>)}</ul></div>
        </section>)}
    </div>
  );
}
