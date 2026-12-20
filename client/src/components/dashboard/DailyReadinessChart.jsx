import { Bar, CartesianGrid, ComposedChart, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { shortDate } from '../../utils/date.js';
import { num } from '../../utils/format.js';

export default function DailyReadinessChart({ rows, thresholds }) {
  const data = rows.map((r) => ({ date: r.key, label: shortDate(r.key), planned: r.plannedQty, expected: Math.round(r.expectedOnTimeQty), actual: r.actualOnTimeQty, score: r.readinessScore === null ? null : Math.round(r.readinessScore * 10) / 10 }));
  return (
    <div className="grid lg:grid-cols-2 gap-4">
      <div className="card p-4"><h3 className="font-semibold mb-2">Planned vs expected on-time units, by build date</h3>
        <div role="img" aria-label="Bar chart of planned, expected on-time and actual on-time units per day" style={{ height: 280 }}><ResponsiveContainer>
          <ComposedChart data={data}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="label" tick={{ fontSize: 11 }} interval="preserveStartEnd" /><YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => num(v)} /><Tooltip formatter={(v) => num(v)} /><Legend />
            <Bar dataKey="planned" name="Planned" fill="#cbd5e1" /><Bar dataKey="expected" name="Expected on time" fill="#1f4e9c" /><Bar dataKey="actual" name="Actual on time" fill="#15803d" /></ComposedChart></ResponsiveContainer></div></div>
      <div className="card p-4"><h3 className="font-semibold mb-2">Daily readiness (%)</h3>
        <div role="img" aria-label="Line chart of daily readiness score" style={{ height: 280 }}><ResponsiveContainer>
          <LineChart data={data}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="label" tick={{ fontSize: 11 }} interval="preserveStartEnd" /><YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
            <Tooltip formatter={(v) => (v === null ? 'n/a' : `${v}%`)} /><ReferenceLine y={thresholds.highRiskBelow} stroke="#dc2626" strokeDasharray="4 4" label={{ value: 'High risk', fontSize: 10, fill: '#dc2626' }} />
            <ReferenceLine y={thresholds.warningBelow} stroke="#d97706" strokeDasharray="4 4" label={{ value: 'Warning', fontSize: 10, fill: '#d97706' }} />
            <Line type="monotone" dataKey="score" name="Readiness %" stroke="#12305f" strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer></div></div>
    </div>
  );
}
