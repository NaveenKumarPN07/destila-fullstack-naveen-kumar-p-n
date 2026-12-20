import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Activity, BarChart3, ClipboardList, Database, FlaskConical, Inbox, Layers, Truck } from 'lucide-react';
import PageErrorBoundary from '../components/common/PageErrorBoundary.jsx';
import { usePlanning } from '../context/PlanningContext.jsx';

const NAV = [
  ['/', 'Dashboard', Activity], ['/explorer', 'Production explorer', Layers], ['/chase', 'Chase list', ClipboardList], ['/what-if', 'What-if', FlaskConical],
  ['/backtest', 'Back-test', BarChart3], ['/suppliers', 'Suppliers', Truck], ['/inbox', 'Value chain inbox', Inbox], ['/data-quality', 'Data quality', Database],
];
const MONTHS = ['2026-10', '2026-11', '2026-12', '2027-01'];

export default function AppLayout() {
  const { month, setMonth, asOfDate, setAsOfDate } = usePlanning();
  const location = useLocation();
  return (
    <div className="min-h-screen flex">
      <aside className="w-56 shrink-0 bg-navy-900 text-white flex flex-col" aria-label="Main navigation">
        <div className="px-4 py-4 text-lg font-bold tracking-wide">DESTILA<div className="text-xs font-normal text-navy-100">Plan readiness</div></div>
        <nav className="flex-1 px-2 space-y-1">
          {NAV.map(([to, label, Icon]) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `flex items-center gap-2 px-3 py-2 rounded-md text-sm ${isActive ? 'bg-navy-700 font-semibold' : 'hover:bg-navy-800'}`}><Icon size={16} />{label}</NavLink>
          ))}
        </nav>
      </aside>
      <div className="flex-1 min-w-0">
        <header className="bg-white border-b border-slate-200 px-6 py-3 flex flex-wrap items-center gap-4">
          <label className="text-sm text-slate-600">Month
            <select className="input ml-2" value={month} onChange={(e) => setMonth(e.target.value)}>{MONTHS.map((m) => <option key={m} value={m}>{m}</option>)}</select></label>
          <label className="text-sm text-slate-600">As of
            <input type="date" className="input ml-2" value={asOfDate} onChange={(e) => e.target.value && setAsOfDate(e.target.value)} /></label>
          <span className="text-xs text-slate-500">Dataset reference date is 15 Dec 2026 (not today's clock). Values in ₹, before tax.</span>
        </header>
        {asOfDate > '2026-12-15' && !['/inbox','/data-quality','/backtest'].includes(location.pathname) && <div role="status" className="mx-6 mt-3 p-3 rounded border border-amber-300 bg-amber-50 text-sm text-amber-900">Production actuals are supplied through 14 December; the reference snapshot is 15 December. Later elapsed build dates may be unreported, not confirmed missed. Forecasts beyond the reference date are uncertain.</div>}
        <main className="p-6"><PageErrorBoundary key={location.key}><Outlet /></PageErrorBoundary></main>
      </div>
    </div>
  );
}
