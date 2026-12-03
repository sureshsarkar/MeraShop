import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mic, Plus, Receipt } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useCan, useDebounce, useDocumentTitle, useFetch } from '../../lib/hooks.js';
import { dateTimeText, inr } from '../../lib/format.js';
import { ORDER_STATUS, PAYMENT_STATUS } from '../../lib/constants.js';
import Button from '../../components/ui/Button.jsx';
import { Badge, Card, DataTable, EmptyState, PageHeader } from '../../components/ui/Display.jsx';
import { DateInput, FilterBar, FilterSelect, SearchBox } from '../../components/ui/Filters.jsx';

export const StatusBadge = ({ status }) => <Badge tone={ORDER_STATUS[status]?.tone}>{ORDER_STATUS[status]?.label || status}</Badge>;
export const PaymentBadge = ({ status }) => <Badge tone={PAYMENT_STATUS[status]?.tone}>{PAYMENT_STATUS[status]?.label || status}</Badge>;

const all = (label) => [{ value: '', label }];

export default function Orders() {
  useDocumentTitle('Orders');
  const navigate = useNavigate();
  const canSell = useCan('create_orders');
  const [filters, setFilters] = useState({ search: '', status: '', paymentStatus: '', source: '', from: '', to: '' });
  const [page, setPage] = useState(1);
  const search = useDebounce(filters.search);
  const set = (key) => (value) => { setFilters((f) => ({ ...f, [key]: value })); setPage(1); };

  const { data, meta, loading, error, reload } = useFetch(
    () => api.get('/orders', { params: { ...filters, search: search || undefined, status: filters.status || undefined, paymentStatus: filters.paymentStatus || undefined, source: filters.source || undefined, from: filters.from || undefined, to: filters.to || undefined, page, limit: 20 } }),
    [search, filters.status, filters.paymentStatus, filters.source, filters.from, filters.to, page],
  );

  const columns = [
    { key: 'orderNumber', header: 'Order', render: (o) => <span className="flex items-center gap-1.5 font-semibold">{o.orderNumber}{o.source === 'voice' && <Mic className="h-3.5 w-3.5 text-brand-500" aria-label="Voice order" />}</span> },
    { key: 'orderedAt', header: 'Date', render: (o) => dateTimeText(o.orderedAt) },
    { key: 'customerName', header: 'Customer', render: (o) => o.customerName || <span className="text-muted">Walk-in</span> },
    { key: 'itemCount', header: 'Items', align: 'right' },
    { key: 'totalPaise', header: 'Total', align: 'right', render: (o) => <b>{inr(o.totalPaise)}</b> },
    { key: 'balanceDuePaise', header: 'Due', align: 'right', render: (o) => (o.balanceDuePaise > 0 && o.status !== 'cancelled' ? <span className="font-semibold text-danger">{inr(o.balanceDuePaise)}</span> : '—') },
    { key: 'paymentStatus', header: 'Payment', render: (o) => <PaymentBadge status={o.paymentStatus} /> },
    { key: 'status', header: 'Status', render: (o) => <StatusBadge status={o.status} /> },
  ];

  return (
    <div>
      <PageHeader title="Orders" subtitle="Every bill, held order and return." actions={canSell && <Button icon={Plus} onClick={() => navigate('/new-order')}>New order</Button>} />
      <Card padded={false}>
        <FilterBar>
          <SearchBox className="min-w-[200px] flex-1" value={filters.search} onChange={set('search')} placeholder="Order no., invoice, customer, phone" />
          <FilterSelect label="Status" value={filters.status} onChange={set('status')} options={[...all('All'), ...Object.entries(ORDER_STATUS).map(([value, s]) => ({ value, label: s.label }))]} />
          <FilterSelect label="Payment" value={filters.paymentStatus} onChange={set('paymentStatus')} options={[...all('All'), ...Object.entries(PAYMENT_STATUS).map(([value, s]) => ({ value, label: s.label }))]} />
          <FilterSelect label="Created by" value={filters.source} onChange={set('source')} options={[...all('Any'), { value: 'voice', label: 'Voice' }, { value: 'manual', label: 'Manual' }]} />
          <DateInput label="From" value={filters.from} onChange={set('from')} />
          <DateInput label="To" value={filters.to} onChange={set('to')} />
        </FilterBar>
        <DataTable
          columns={columns} rows={data} loading={loading} error={error} onRetry={reload} meta={meta} onPage={setPage}
          onRowClick={(o) => navigate(`/orders/${o._id}`)}
          empty={<EmptyState icon={Receipt} title="No orders found" message="Orders appear here as soon as you confirm a bill." action={canSell && <Button icon={Mic} onClick={() => navigate('/new-order')}>Create first order</Button>} />}
        />
      </Card>
    </div>
  );
}
