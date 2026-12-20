export const num = (n, d = 0) => (n === null || n === undefined || Number.isNaN(n) ? '—' : Number(n).toLocaleString('en-IN', { maximumFractionDigits: d, minimumFractionDigits: d }));
export const pct = (n, d = 1) => (n === null || n === undefined || Number.isNaN(n) ? 'n/a' : `${Number(n).toFixed(d)}%`);
export const pts = (n, d = 1) => (n === null || n === undefined ? '—' : `${n > 0 ? '+' : ''}${Number(n).toFixed(d)} pts`);
// Indian rupee display: crore / lakh for large values. null stays "Unknown" (never shown as zero).
export function inr(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return 'Unknown';
  const a = Math.abs(n), sign = n < 0 ? '-' : '';
  if (a >= 1e7) return `${sign}₹${(a / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `${sign}₹${(a / 1e5).toFixed(2)} L`;
  return `${sign}₹${Math.round(a).toLocaleString('en-IN')}`;
}
export const risk = (score, t = { highRiskBelow: 50, warningBelow: 80 }) => (score === null || score === undefined ? 'na' : score < t.highRiskBelow ? 'high' : score < t.warningBelow ? 'warning' : 'low');
