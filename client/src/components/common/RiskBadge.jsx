import { pct, risk } from '../../utils/format.js';
const STYLE = { high: 'bg-red-100 text-red-900 border-red-300', warning: 'bg-amber-100 text-amber-900 border-amber-300', low: 'bg-green-100 text-green-900 border-green-300', na: 'bg-slate-100 text-slate-700 border-slate-300' };
const LABEL = { high: 'High risk', warning: 'Warning', low: 'On track', na: 'Not applicable' };
// Colour is always paired with a text label.
export default function RiskBadge({ score, thresholds, showScore = true }) {
  const k = risk(score, thresholds);
  return <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-xs font-semibold ${STYLE[k]}`}>{showScore && score !== null && score !== undefined ? `${pct(score)} · ` : ''}{LABEL[k]}</span>;
}
export const SeverityBadge = ({ level }) => {
  const s = { Critical: 'bg-red-100 text-red-900 border-red-300', Warning: 'bg-amber-100 text-amber-900 border-amber-300', Watch: 'bg-slate-100 text-slate-800 border-slate-300' }[level] || 'bg-slate-100';
  return <span className={`px-2 py-0.5 rounded border text-xs font-semibold ${s}`}>{level}</span>;
};
