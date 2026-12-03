import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, downloadFile, errorMessage } from '../lib/api.js';
import { useDocumentTitle, useFetch } from '../lib/hooks.js';
import { dateText, inr, num, percent } from '../lib/format.js';
import { RANGES } from '../lib/constants.js';
import Button from '../components/ui/Button.jsx';
import Chart from '../components/ui/Charts.jsx';
import { Card, ErrorState, PageHeader, Skeleton, StatCard } from '../components/ui/Display.jsx';
import { DateInput, FilterBar, FilterSelect } from '../components/ui/Filters.jsx';

const REPORTS = [
  { value: 'analytics', label: 'Business overview' }, { value: 'sales', label: 'Sales' }, { value: 'profit', label: 'Profit & loss' },
  { value: 'products', label: 'Products (top selling)' }, { value: 'categories', label: 'Categories' }, { value: 'purchases', label: 'Purchases' },
  { value: 'purchase-vs-sales', label: 'Purchase vs sales' }, { value: 'expenses', label: 'Expenses' }, { value: 'inventory', label: 'Inventory & stock value' },
  { value: 'customers', label: 'Customers' }, { value: 'udhaar', label: 'Udhaar (credit)' },
];
const NO_RANGE = new Set(['inventory', 'udhaar']);
const SUMMARY_LABELS = {
  salesPaise: 'Sales (after returns)', orders: 'Orders', unitsSold: 'Units sold', averageOrderPaise: 'Average order', discountPaise: 'Discounts given', taxPaise: 'Tax collected',
  returnsPaise: 'Returns', previousSalesPaise: 'Previous period sales', growthPct: 'Growth', revenuePaise: 'Net revenue (ex tax)', cogsPaise: 'Cost of goods sold',
  grossProfitPaise: 'Gross profit', grossMarginPct: 'Gross margin', expensesPaise: 'Expenses', otherCostsPaise: 'Damaged / wasted', netProfitPaise: 'Net profit',
  purchasesPaise: 'Purchases', products: 'Products', categories: 'Categories',
};
const labelOf = (key) => SUMMARY_LABELS[key] || key.replace(/Paise$/, '').replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
const formatSummary = (key, value) => (value === null || value === undefined ? '—' : /Paise$/.test(key) ? inr(value) : /Pct$/.test(key) ? (key === 'growthPct' ? percent(value) : `${value}%`) : num(value));
const formatCell = (col, value) => (value === null || value === undefined ? '—' : col.type === 'money' ? inr(value) : col.type === 'number' ? num(value) : col.type === 'percent' ? `${value}%` : col.type === 'date' ? dateText(value) : String(value));

export default function Reports() {
  useDocumentTitle('Reports');
  const [type, setType] = useState('analytics');
  const [range, setRange] = useState('last30');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [view, setView] = useState('top');
  const custom = range === 'custom';
  const params = { range: NO_RANGE.has(type) ? undefined : range, from: custom ? from || undefined : undefined, to: custom ? to || undefined : undefined, view: type === 'products' ? view : undefined };
  const ready = !custom || (from && to);

  const { data: report, loading, error, reload } = useFetch(() => api.get(`/reports/${type}`, { params }), [type, range, from, to, view], { enabled: Boolean(ready) });

  const download = async (format) => {
    try { await downloadFile(`/reports/${type}/export`, { ...params, format }, `report.${format}`); } catch (e) { toast.error(errorMessage(e)); }
  };

  return (
    <div>
      <PageHeader title="Reports" subtitle="Real numbers from your orders, purchases and expenses."
        actions={report && (
          <>
            <Button variant="outline" icon={FileSpreadsheet} onClick={() => download('xlsx')}>Excel</Button>
            <Button variant="outline" icon={Download} onClick={() => download('csv')}>CSV</Button>
            <Button icon={Printer} onClick={() => setTimeout(() => window.print(), 80)}>Print / PDF</Button>
          </>
        )} />

      <Card padded={false} className="mb-5">
        <FilterBar>
          <FilterSelect label="Report" value={type} onChange={setType} options={REPORTS} className="min-w-[200px]" />
          {!NO_RANGE.has(type) && <FilterSelect label="Period" value={range} onChange={setRange} options={RANGES} />}
          {custom && <><DateInput label="From" value={from} onChange={setFrom} /><DateInput label="To" value={to} onChange={setTo} /></>}
          {type === 'products' && <FilterSelect label="Show" value={view} onChange={setView} options={[{ value: 'top', label: 'Top selling' }, { value: 'least', label: 'Least selling' }]} />}
        </FilterBar>
      </Card>

      {!ready ? <p className="py-10 text-center text-sm text-muted">Choose the start and end dates.</p> : error ? <ErrorState message={error} onRetry={reload} /> : loading && !report ? (
        <div className="space-y-4"><div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-24" />)}</div><Skeleton className="h-72" /></div>
      ) : report && (
        <div className={loading ? 'opacity-60 transition' : ''}>
          <ReportView report={report} />
          {document.getElementById('print-root') && createPortal(<ReportPrint report={report} />, document.getElementById('print-root'))}
        </div>
      )}
    </div>
  );
}

function SummaryCards({ summary }) {
  const entries = Object.entries(summary || {}).filter(([, v]) => typeof v === 'number' || v === null);
  if (!entries.length) return null;
  return (
    <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {entries.map(([key, value]) => (
        <StatCard key={key} label={labelOf(key)} value={formatSummary(key, value)} tone={/profit/i.test(key) ? (value < 0 ? 'danger' : 'success') : 'brand'} />
      ))}
    </div>
  );
}

function DataGrid({ columns, rows }) {
  if (!rows?.length) return <p className="px-4 py-8 text-center text-sm text-muted">No records for this period.</p>;
  return (
    <div className="table-wrap">
      <table className="tbl">
        <thead><tr>{columns.map((c) => <th key={c.key} className={c.type === 'money' || c.type === 'number' || c.type === 'percent' ? 'text-right' : ''}>{c.label}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{columns.map((c) => <td key={c.key} className={c.type === 'money' || c.type === 'number' || c.type === 'percent' ? 'text-right tabular-nums' : ''}>{formatCell(c, r[c.key])}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function ReportView({ report }) {
  if (report.type === 'analytics') return <Analytics report={report} />;
  const spec = report.chart;
  const chartData = spec?.data || report.rows;
  return (
    <div className="space-y-5">
      <p className="text-sm font-semibold">{report.title}</p>
      <SummaryCards summary={report.summary} />
      {report.type === 'profit' && <p className="rounded-xl bg-brand-50 px-4 py-3 text-xs text-brand-800"><b>Revenue</b> is what customers paid (after returns). <b>Gross profit</b> is revenue minus what the goods cost you. <b>Net profit</b> also subtracts expenses and damaged or wasted stock.</p>}
      {spec && <Card title={spec.series.map((s) => s.label).join(' vs ')}><Chart type={spec.type} data={chartData} x={spec.x} series={spec.series} limit={spec.limit} /></Card>}
      <Card padded={false}><DataGrid columns={report.columns} rows={report.rows} /></Card>
    </div>
  );
}

function Analytics({ report }) {
  const best = report.bestSelling;
  return (
    <div className="space-y-5">
      <p className="text-sm font-semibold">{report.title}</p>
      <SummaryCards summary={report.summary} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Revenue trend"><Chart type="area" data={report.revenueTrend} series={[{ key: 'salesPaise', label: 'Sales', money: true }]} /></Card>
        <Card title="Purchase vs sales"><Chart type="bar" data={report.purchaseVsSales} series={[{ key: 'salesPaise', label: 'Sales', money: true }, { key: 'purchasesPaise', label: 'Purchases', money: true }]} /></Card>
        <Card title="Sales by category"><Chart type="pie" data={report.categories} x="category" series={[{ key: 'revenuePaise', label: 'Revenue', money: true }]} /></Card>
        <Card title="Best selling products" padded={false}>
          {best ? (
            <ul className="divide-y divide-slate-100">
              {report.topProducts.map((p, i) => <li key={p.productId} className="flex items-center justify-between px-4 py-3 text-sm sm:px-5"><span><b>{i + 1}. {p.name}</b><span className="block text-xs text-muted">{num(p.quantity)} {p.unit} sold</span></span><b>{inr(p.revenuePaise)}</b></li>)}
            </ul>
          ) : <p className="px-4 py-8 text-center text-sm text-muted">No sales in this period.</p>}
        </Card>
      </div>
      <Card title="Slow moving stock" subtitle="In stock, but not sold in the last 30 days" padded={false}>
        {report.slowMoving.length === 0 ? <p className="px-4 py-8 text-center text-sm text-muted">Everything in stock has been selling.</p> : (
          <ul className="divide-y divide-slate-100">{report.slowMoving.map((p) => <li key={p.name} className="flex justify-between px-4 py-3 text-sm sm:px-5"><span><b>{p.name}</b><span className="block text-xs text-muted">{p.category}</span></span><span className="tabular-nums">{num(p.stock)} {p.unit}</span></li>)}</ul>
        )}
      </Card>
    </div>
  );
}

/** Plain table version of the report: this is what the browser prints (or saves as PDF). */
function ReportPrint({ report }) {
  const summary = Object.entries(report.summary || {}).filter(([, v]) => typeof v === 'number');
  const sections = report.type === 'analytics'
    ? [
      { title: 'Top products', columns: [{ key: 'name', label: 'Product', type: 'text' }, { key: 'quantity', label: 'Qty', type: 'number' }, { key: 'revenuePaise', label: 'Revenue', type: 'money' }], rows: report.topProducts },
      { title: 'Categories', columns: [{ key: 'category', label: 'Category', type: 'text' }, { key: 'revenuePaise', label: 'Revenue', type: 'money' }, { key: 'sharePct', label: 'Share', type: 'percent' }], rows: report.categories },
      { title: 'Slow moving stock', columns: [{ key: 'name', label: 'Product', type: 'text' }, { key: 'stock', label: 'Stock', type: 'number' }, { key: 'unit', label: 'Unit', type: 'text' }], rows: report.slowMoving },
    ]
    : [{ title: '', columns: report.columns, rows: report.rows }];
  return (
    <div style={{ fontFamily: 'Inter, system-ui, sans-serif', fontSize: 12, color: '#000', padding: 8 }}>
      <h1 style={{ fontSize: 20, fontWeight: 800, color: '#6F1E51' }}>MeraShop · {report.title}</h1>
      <p style={{ color: '#555', marginBottom: 10 }}>Generated {new Date().toLocaleString('en-IN')}</p>
      <table style={{ marginBottom: 12 }}><tbody>{summary.map(([k, v]) => <tr key={k}><td style={{ padding: '2px 16px 2px 0', color: '#555' }}>{labelOf(k)}</td><td style={{ fontWeight: 700 }}>{formatSummary(k, v)}</td></tr>)}</tbody></table>
      {sections.map((s, i) => (
        <div key={i} style={{ marginBottom: 14 }}>
          {s.title && <h2 style={{ fontWeight: 700, margin: '8px 0 4px' }}>{s.title}</h2>}
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>{s.columns.map((c) => <th key={c.key} style={{ borderBottom: '1px solid #000', textAlign: c.type === 'text' ? 'left' : 'right', padding: 4 }}>{c.label}</th>)}</tr></thead>
            <tbody>{s.rows.map((r, j) => <tr key={j}>{s.columns.map((c) => <td key={c.key} style={{ borderBottom: '1px solid #ddd', padding: 4, textAlign: c.type === 'text' ? 'left' : 'right' }}>{formatCell(c, r[c.key])}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
