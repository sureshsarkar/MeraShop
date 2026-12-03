import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, HandCoins, Pencil, Phone } from 'lucide-react';
import { api } from '../lib/api.js';
import { useDocumentTitle, useFetch } from '../lib/hooks.js';
import { dateTimeText, inr } from '../lib/format.js';
import Button from '../components/ui/Button.jsx';
import { Badge, Card, DataTable, EmptyState, ErrorState, KeyValue, Skeleton, StatCard, Tabs } from '../components/ui/Display.jsx';
import { IndianRupee, Receipt, ShoppingBag } from 'lucide-react';
import { CustomerForm } from './Customers.jsx';
import CollectPaymentModal from './CollectPaymentModal.jsx';
import { PaymentBadge, StatusBadge } from './orders/Orders.jsx';

const LEDGER_LABELS = { opening_balance: 'Old balance', sale: 'Sale', payment: 'Payment', return: 'Return', cancel: 'Cancelled', refund: 'Refund', adjustment: 'Adjustment' };

export default function CustomerDetail() {
  const { id } = useParams();
  const [tab, setTab] = useState('ledger');
  const [edit, setEdit] = useState(false);
  const [collect, setCollect] = useState(false);
  const [lp, setLp] = useState(1);
  const [op, setOp] = useState(1);
  const customer = useFetch(() => api.get(`/customers/${id}`), [id]);
  const ledger = useFetch(() => api.get(`/customers/${id}/ledger`, { params: { page: lp } }), [id, lp], { enabled: tab === 'ledger' });
  const orders = useFetch(() => api.get(`/customers/${id}/orders`, { params: { page: op } }), [id, op], { enabled: tab === 'orders' });
  const c = customer.data;
  useDocumentTitle(c?.name || 'Customer');

  if (customer.error) return <ErrorState message={customer.error} onRetry={customer.reload} />;
  if (!c) return <div className="space-y-4"><Skeleton className="h-10 w-1/3" /><Skeleton className="h-40" /></div>;

  const refresh = () => { customer.reload(); ledger.reload(); orders.reload(); };

  const ledgerColumns = [
    { key: 'date', header: 'Date', render: (t) => dateTimeText(t.date || t.createdAt) },
    { key: 'type', header: 'Entry', render: (t) => <span><Badge tone={t.amountPaise > 0 ? 'warning' : 'success'}>{LEDGER_LABELS[t.type] || t.type}</Badge>{t.orderNumber && <span className="ml-2 text-xs text-muted">{t.orderNumber}</span>}</span> },
    { key: 'note', header: 'Note', render: (t) => t.note || '—' },
    { key: 'amountPaise', header: 'Amount', align: 'right', render: (t) => <b className={t.amountPaise > 0 ? 'text-danger' : 'text-success'}>{t.amountPaise > 0 ? '+' : '−'} {inr(Math.abs(t.amountPaise))}</b> },
    { key: 'balanceAfterPaise', header: 'Balance', align: 'right', render: (t) => inr(t.balanceAfterPaise) },
  ];
  const orderColumns = [
    { key: 'orderNumber', header: 'Order', render: (o) => <Link to={`/orders/${o._id}`} className="font-semibold text-brand-600 hover:underline">{o.orderNumber}</Link> },
    { key: 'orderedAt', header: 'Date', render: (o) => dateTimeText(o.orderedAt) },
    { key: 'totalPaise', header: 'Total', align: 'right', render: (o) => inr(o.totalPaise) },
    { key: 'balanceDuePaise', header: 'Due', align: 'right', render: (o) => (o.balanceDuePaise > 0 ? <b className="text-danger">{inr(o.balanceDuePaise)}</b> : '—') },
    { key: 'paymentStatus', header: 'Payment', render: (o) => <PaymentBadge status={o.paymentStatus} /> },
    { key: 'status', header: 'Status', render: (o) => <StatusBadge status={o.status} /> },
  ];

  return (
    <div>
      <Link to="/customers" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"><ArrowLeft className="h-4 w-4" /> All customers</Link>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold sm:text-2xl">{c.name}</h1>
          <p className="mt-1 flex items-center gap-3 text-sm text-muted">{c.phone && <span className="inline-flex items-center gap-1"><Phone className="h-3.5 w-3.5" />{c.phone}</span>}{c.address}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" icon={Pencil} onClick={() => setEdit(true)}>Edit</Button>
          {c.balancePaise > 0 && <Button variant="success" icon={HandCoins} onClick={() => setCollect(true)}>Receive payment</Button>}
        </div>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={HandCoins} tone={c.balancePaise > 0 ? 'danger' : 'success'} label="Udhaar due" value={inr(c.balancePaise)} />
        <StatCard icon={Receipt} label="Orders" value={c.totalOrders} />
        <StatCard icon={ShoppingBag} tone="success" label="Total bought" value={inr(c.totalPurchasePaise)} />
        <StatCard icon={IndianRupee} tone="neutral" label="Total paid" value={inr(c.totalPaidPaise)} />
      </div>

      {c.dueOrders?.length > 0 && (
        <Card title="Unpaid bills" className="mb-5" padded={false}>
          <ul className="divide-y divide-slate-100">
            {c.dueOrders.map((o) => (
              <li key={o._id}><Link to={`/orders/${o._id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-brand-50/50 sm:px-5"><span><b>{o.orderNumber}</b><span className="ml-2 text-xs text-muted">{dateTimeText(o.orderedAt)}</span></span><b className="text-danger">{inr(o.balanceDuePaise)}</b></Link></li>
            ))}
          </ul>
        </Card>
      )}
      {c.notes && <p className="mb-5 rounded-xl bg-slate-50 p-3 text-sm"><KeyValue label="Notes">{c.notes}</KeyValue></p>}

      <div className="mb-4"><Tabs value={tab} onChange={setTab} tabs={[{ value: 'ledger', label: 'Khata (ledger)' }, { value: 'orders', label: 'Orders' }]} /></div>
      <Card padded={false}>
        {tab === 'ledger'
          ? <DataTable columns={ledgerColumns} rows={ledger.data} loading={ledger.loading} error={ledger.error} onRetry={ledger.reload} meta={ledger.meta} onPage={setLp} empty={<EmptyState title="No entries yet" />} />
          : <DataTable columns={orderColumns} rows={orders.data} loading={orders.loading} error={orders.error} onRetry={orders.reload} meta={orders.meta} onPage={setOp} empty={<EmptyState icon={Receipt} title="No orders yet" />} />}
      </Card>

      {edit && <CustomerForm customer={c} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); refresh(); }} />}
      {collect && <CollectPaymentModal customer={c} onClose={() => setCollect(false)} onDone={() => { setCollect(false); refresh(); }} />}
    </div>
  );
}
