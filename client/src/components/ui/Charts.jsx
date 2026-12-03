import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { inr, inrCompact, num } from '../../lib/format.js';

export const CHART_COLORS = ['#6F1E51', '#E69A28', '#16A36A', '#3B82C4', '#C46EA1', '#8A8F98', '#D9534F', '#2F9E9E'];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Turns the server's bucket keys ("2026-12-03 14:00", "2026-12-03", "2026-12") into short axis labels. */
export function bucketLabel(key) {
  const text = String(key ?? '');
  let m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):00$/.exec(text);
  if (m) { const h = Number(m[4]); return `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`; }
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (m) return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}`;
  m = /^(\d{4})-(\d{2})$/.exec(text);
  if (m) return `${MONTHS[Number(m[2]) - 1]} ${m[1].slice(2)}`;
  return text.length > 14 ? `${text.slice(0, 13)}…` : text;
}

const axisProps = { tick: { fontSize: 11, fill: '#77717A' }, tickLine: false, axisLine: false };

function Tip({ active, payload, label, series }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-slate-100 bg-white px-3 py-2 text-xs shadow-pop">
      <p className="mb-1 font-semibold">{bucketLabel(label)}</p>
      {payload.map((p) => {
        const meta = series.find((s) => s.key === p.dataKey) || {};
        return <p key={p.dataKey} style={{ color: p.color }}>{meta.label || p.dataKey}: <b>{meta.money ? inr(p.value) : num(p.value)}</b></p>;
      })}
    </div>
  );
}

/** One chart component for every report: `spec` is { type: 'area' | 'line' | 'bar' | 'pie', x, series: [{ key, label, money }] }. */
export default function Chart({ type = 'area', data, x = 'key', series, height = 260, limit }) {
  const rows = limit ? data.slice(0, limit) : data;
  if (!rows?.length) return <p className="py-10 text-center text-sm text-muted">No data for this period.</p>;
  const money = series[0]?.money;
  const yFormat = (v) => (money ? inrCompact(v) : num(v, 0));

  if (type === 'pie') {
    const key = series[0].key;
    const pie = rows.filter((r) => r[key] > 0);
    if (!pie.length) return <p className="py-10 text-center text-sm text-muted">No sales in this period.</p>;
    return (
      <ResponsiveContainer width="100%" height={height}>
        <PieChart>
          <Pie data={pie} dataKey={key} nameKey={x} innerRadius="50%" outerRadius="80%" paddingAngle={2}>
            {pie.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
          </Pie>
          <Tooltip formatter={(v) => (money ? inr(v) : num(v))} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
        </PieChart>
      </ResponsiveContainer>
    );
  }

  const common = { data: rows, margin: { top: 8, right: 8, left: -8, bottom: 0 } };
  const grid = <CartesianGrid strokeDasharray="3 3" stroke="#EEE9EE" vertical={false} />;
  const xAxis = <XAxis dataKey={x} {...axisProps} tickFormatter={bucketLabel} interval="preserveStartEnd" minTickGap={18} />;
  const yAxis = <YAxis {...axisProps} tickFormatter={yFormat} width={52} />;
  const tooltip = <Tooltip content={<Tip series={series} />} />;
  const legend = series.length > 1 ? <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} /> : null;

  return (
    <ResponsiveContainer width="100%" height={height}>
      {type === 'bar' ? (
        <BarChart {...common}>{grid}{xAxis}{yAxis}{tooltip}{legend}{series.map((s, i) => <Bar key={s.key} dataKey={s.key} name={s.label} fill={CHART_COLORS[i]} radius={[6, 6, 0, 0]} maxBarSize={36} />)}</BarChart>
      ) : type === 'line' ? (
        <LineChart {...common}>{grid}{xAxis}{yAxis}{tooltip}{legend}{series.map((s, i) => <Line key={s.key} dataKey={s.key} name={s.label} stroke={CHART_COLORS[i]} strokeWidth={2.5} dot={false} />)}</LineChart>
      ) : (
        <AreaChart {...common}>
          <defs>{series.map((s, i) => (
            <linearGradient key={s.key} id={`fill-${s.key}`} x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor={CHART_COLORS[i]} stopOpacity={0.3} /><stop offset="95%" stopColor={CHART_COLORS[i]} stopOpacity={0} /></linearGradient>
          ))}</defs>
          {grid}{xAxis}{yAxis}{tooltip}{legend}
          {series.map((s, i) => <Area key={s.key} dataKey={s.key} name={s.label} type="monotone" stroke={CHART_COLORS[i]} strokeWidth={2.5} fill={`url(#fill-${s.key})`} />)}
        </AreaChart>
      )}
    </ResponsiveContainer>
  );
}
