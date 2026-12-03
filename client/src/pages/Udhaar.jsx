import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { HandCoins, IndianRupee, Phone, Users } from 'lucide-react';
import { api } from '../lib/api.js';
import { useCan, useDebounce, useDocumentTitle, useFetch } from '../lib/hooks.js';
import { dateText, dateTimeText, inr, relativeDays } from '../lib/format.js';
import { paymentLabel } from '../lib/constants.js';
import Button from '../components/ui/Button.jsx';
import { Card, DataTable, EmptyState, PageHeader, StatCard, Tabs } from '../components/ui/Display.jsx';
import { FilterBar, SearchBox } from '../components/ui/Filters.jsx';
import CollectPaymentModal from './CollectPaymentModal.jsx';

export default function Udhaar() {
  useDocumentTitle('Udhaar');
  const navigate = useNavigate();
  const canCollect = useCan('manage_customers');
  const [tab, setTab] = useState('due');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [cp, setCp] = useState(1);
  const [collect, setCollect] = useState(null);
  const q = useDebounce(search);
  const overview = useFetch(() => api.get('/udhaar', { params: { search: q || undefined, page, limit: 20 } }), [q, page], { enabled: tab === 'due' });
  const history = useFetch(() => api.get('/udhaar/collections', { params: { page: cp, limit: 20 } }), [cp], { enabled: tab === 'history' });
  const s = overview.data?.summary;

  const columns = [
    { key: 'name', header: 'Customer', render: (c) => <span><b className="block">{c.name}</b><span className="inline-flex items-center gap-1 text-xs text-muted"><Phone className="h-3 w-3" />{c.phone || 'No phone'}</span></span> },
    { key: 'dueSince', header: 'Owing since', render: (c) => (c.dueSince ? <span>{dateText(c.dueSince)}<span className="block text-xs text-muted">{relativeDays(c.dueSince)}</span></span> : '—') },
    { key: 'balancePaise', header: 'Amount due', align: 'right', render: (c) => <b className="text-danger">{inr(c.balancePaise)}</b> },
    ...(canCollect ? [{ key: 'a', header: '', align: 'right', render: (c) => <Button size="sm" variant="success" icon={IndianRupee} onClick={(e) => { e.stopPropagation(); setCollect(c); }}>Receive</Button> }] : []),
  ];
  const historyColumns = [
    { key: 'paidAt', header: 'When', render: (p) => dateTimeText(p.paidAt || p.createdAt) },
    { key: 'customer', header: 'Customer', render: (p) => <b>{p.customer?.name || '—'}</b> },
    { key: 'method', header: 'Method', render: (p) => paymentLabel(p.method) },
    { key: 'amountPaise', header: 'Received', align: 'right', render: (p) => <b className="text-success">{inr(p.amountPaise)}</b> },
  ];

  return (
    <div>
      <PageHeader title="Udhaar" subtitle="Money your customers owe you, and what you have collected." />
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard icon={HandCoins} tone="danger" label="Total to collect" value={s ? inr(s.outstandingPaise) : '…'} />
        <StatCard icon={Users} tone="warning" label="Customers owing" value={s ? s.customers : '…'} />
        <StatCard icon={IndianRupee} tone="success" label="Collected (30 days)" value={s ? inr(s.collectedLast30DaysPaise) : '…'} />
      </div>
      <div className="mb-4"><Tabs value={tab} onChange={setTab} tabs={[{ value: 'due', label: 'Who owes' }, { value: 'history', label: 'Collections' }]} /></div>
      <Card padded={false}>
        {tab === 'due' ? (
          <>
            <FilterBar><SearchBox className="min-w-[200px] flex-1" value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Name or phone" /></FilterBar>
            <DataTable columns={columns} rows={overview.data?.customers} loading={overview.loading} error={overview.error} onRetry={overview.reload} meta={overview.meta} onPage={setPage}
              onRowClick={(c) => navigate(`/customers/${c._id}`)} empty={<EmptyState icon={HandCoins} title="Nobody owes you anything" message="Credit (udhaar) sales will show up here until they are paid." />} />
          </>
        ) : (
          <DataTable columns={historyColumns} rows={history.data} loading={history.loading} error={history.error} onRetry={history.reload} meta={history.meta} onPage={setCp} empty={<EmptyState title="No collections yet" />} />
        )}
      </Card>
      {collect && <CollectPaymentModal customer={collect} onClose={() => setCollect(null)} onDone={() => { setCollect(null); overview.reload(); history.reload(); }} />}
    </div>
  );
}
