import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Boxes, HandCoins, IndianRupee, Mic, PackageX, Plus, Receipt, TrendingUp, Wallet } from 'lucide-react';
import { api } from '../lib/api.js';
import { useCan, useDocumentTitle, useFetch } from '../lib/hooks.js';
import { dateTimeText, inr, inrCompact, num, percent } from '../lib/format.js';
import Button from '../components/ui/Button.jsx';
import Chart from '../components/ui/Charts.jsx';
import { Card, EmptyState, ErrorState, PageHeader, Skeleton, StatCard, Tabs } from '../components/ui/Display.jsx';
import { PaymentBadge, StatusBadge } from './orders/Orders.jsx';

const PERIODS = [
  { value: 'daily', label: 'Today' }, { value: 'weekly', label: '7 days' }, { value: 'monthly', label: '30 days' }, { value: 'yearly', label: '12 months' },
];

export default function Dashboard() {
  useDocumentTitle('Dashboard');
  const navigate = useNavigate();
  const canSell = useCan('create_orders');
  const [period, setPeriod] = useState('weekly');
  const { data, loading, error, reload } = useFetch(() => api.get('/dashboard'), []);

  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (loading && !data) {
    return <div className="space-y-5"><Skeleton className="h-10 w-1/3" /><div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-24" />)}</div><Skeleton className="h-72" /></div>;
  }
  const { stats, charts, comparison, recentOrders, topProducts, lowStockProducts, categorySales } = data;
  const empty = stats.totalProducts === 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Dashboard" subtitle="How your shop is doing, from real orders and stock."
        actions={canSell && <Button icon={Mic} onClick={() => navigate('/new-order')}>New order</Button>}
      />

      {empty && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-brand-50 p-4 text-sm">
          <p><b>Start here:</b> add your products, then take your first order by voice.</p>
          <Button size="sm" icon={Plus} onClick={() => navigate('/products')}>Add products</Button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={IndianRupee} label="Today’s sales" value={inr(stats.todaySalesPaise)} hint={`${stats.todayOrders} order${stats.todayOrders === 1 ? '' : 's'}`} />
        <StatCard icon={TrendingUp} tone="success" label="Gross profit (this month)" value={inr(stats.grossProfitMonthPaise)} hint="Revenue minus cost of goods" />
        <StatCard icon={HandCoins} tone="warning" label="Udhaar to collect" value={inr(stats.pendingPaymentsPaise)} hint={`${stats.customersWithDue} customer${stats.customersWithDue === 1 ? '' : 's'}`} onClick={() => navigate('/udhaar')} />
        <StatCard icon={Wallet} tone="danger" label="Today’s expenses" value={inr(stats.todayExpensesPaise)} onClick={() => navigate('/expenses')} />
        <StatCard icon={Receipt} tone="neutral" label="Total revenue" value={inr(stats.totalRevenuePaise)} hint="All time" />
        <StatCard icon={Boxes} tone="brand" label="Inventory value" value={inr(stats.inventoryValuePaise)} hint={`${stats.totalProducts} products`} onClick={() => navigate('/inventory')} />
        <StatCard icon={AlertTriangle} tone="warning" label="Low stock" value={stats.lowStock} hint="Items to reorder" onClick={() => navigate('/inventory?stock=low')} />
        <StatCard icon={PackageX} tone="danger" label="Out of stock" value={stats.outOfStock} hint="Cannot be sold" onClick={() => navigate('/inventory?stock=out')} />
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card
          title="Sales" className="xl:col-span-2"
          actions={<Tabs tabs={PERIODS} value={period} onChange={setPeriod} />}
        >
          <Chart type={period === 'daily' || period === 'yearly' ? 'bar' : 'area'} data={charts[period]} series={[{ key: 'salesPaise', label: 'Sales', money: true }]} />
        </Card>

        <Card title="Growth">
          <ul className="space-y-4">
            {comparison.map((c) => (
              <li key={c.label}>
                <p className="text-xs text-muted">{c.label}</p>
                <div className="mt-0.5 flex items-baseline justify-between gap-2">
                  <span className="text-lg font-bold tabular-nums">{inrCompact(c.currentPaise)}</span>
                  {c.changePct === null ? <span className="text-xs text-muted">no earlier sales</span> : (
                    <span className={`inline-flex items-center gap-0.5 text-sm font-semibold ${c.changePct >= 0 ? 'text-success' : 'text-danger'}`}>
                      {c.changePct >= 0 ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownRight className="h-4 w-4" />}{percent(c.changePct).replace('+', '')}
                    </span>
                  )}
                </div>
                <p className="text-xs text-muted">before: {inrCompact(c.previousPaise)}</p>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Top selling (30 days)" padded={false} actions={<Link to="/reports" className="text-xs font-semibold text-brand-600">All reports</Link>}>
          {topProducts.length === 0 ? <EmptyState title="No sales yet" message="Your best sellers appear here after a few orders." /> : (
            <ul className="divide-y divide-slate-100">
              {topProducts.map((p, i) => (
                <li key={p.productId} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-50 text-sm font-bold text-brand-600">{i + 1}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{p.name}</span><span className="text-xs text-muted">{num(p.quantity)} {p.unit} sold</span></span>
                  <span className="text-sm font-semibold tabular-nums">{inr(p.revenuePaise)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Sales by category (30 days)">
          <Chart type="pie" data={categorySales} x="category" series={[{ key: 'revenuePaise', label: 'Revenue', money: true }]} height={240} />
        </Card>

        <Card title="Needs restocking" padded={false} actions={<Link to="/inventory" className="text-xs font-semibold text-brand-600">Inventory</Link>}>
          {lowStockProducts.length === 0 ? <EmptyState icon={Boxes} title="Stock looks healthy" message="Items at or below their minimum level show up here." /> : (
            <ul className="divide-y divide-slate-100">
              {lowStockProducts.map((p) => (
                <li key={p._id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <span className="min-w-0"><span className="block truncate font-medium">{p.name}</span><span className="text-xs text-muted">Minimum {num(p.minStock)}</span></span>
                  <span className={`badge ${p.stock <= 0 ? 'badge-danger' : 'badge-warning'}`}>{p.stock <= 0 ? 'Out of stock' : `${num(p.stock)} left`}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Recent orders" padded={false} actions={<Link to="/orders" className="text-xs font-semibold text-brand-600">All orders</Link>}>
          {recentOrders.length === 0 ? <EmptyState icon={Receipt} title="No orders yet" /> : (
            <ul className="divide-y divide-slate-100">
              {recentOrders.map((o) => (
                <li key={o._id}>
                  <Link to={`/orders/${o._id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-brand-50/50 sm:px-5">
                    <span className="min-w-0"><span className="block font-semibold">{o.orderNumber}</span><span className="block truncate text-xs text-muted">{o.customerName || 'Walk-in'} · {dateTimeText(o.orderedAt)}</span></span>
                    <span className="flex flex-col items-end gap-1"><span className="font-semibold tabular-nums">{inr(o.totalPaise)}</span><span className="flex gap-1"><StatusBadge status={o.status} /><PaymentBadge status={o.paymentStatus} /></span></span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
