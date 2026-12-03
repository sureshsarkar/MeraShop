import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { AlertTriangle, Bell, CheckCheck, CheckCircle2, Info, OctagonAlert, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, errorMessage } from '../lib/api.js';
import { useDocumentTitle, useFetch } from '../lib/hooks.js';
import { relativeDays, dateTimeText } from '../lib/format.js';
import { setUnread } from '../store/uiSlice.js';
import Button from '../components/ui/Button.jsx';
import { Card, EmptyState, ErrorState, PageHeader, Pagination, TableSkeleton, Tabs } from '../components/ui/Display.jsx';

const ICONS = { info: [Info, 'bg-brand-50 text-brand-600'], success: [CheckCircle2, 'bg-success-soft text-success'], warning: [AlertTriangle, 'bg-warning-soft text-warning'], danger: [OctagonAlert, 'bg-danger-soft text-danger'] };
const LINKS = { product: '/inventory', order: '/orders', customer: '/udhaar', purchase: '/purchases' };

export default function Notifications() {
  useDocumentTitle('Notifications');
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [tab, setTab] = useState('all');
  const [page, setPage] = useState(1);
  const { data, meta, loading, error, reload } = useFetch(() => api.get('/notifications', { params: { unread: tab === 'unread' || undefined, page, limit: 30 } }), [tab, page]);

  const sync = (unread) => dispatch(setUnread(unread));
  const act = async (fn, message) => {
    try { await fn(); if (message) toast.success(message); await reload(); const c = await api.get('/notifications/unread-count'); sync(c.data.unread); } catch (e) { toast.error(errorMessage(e)); }
  };
  const open = (n) => {
    if (!n.isRead) act(() => api.post(`/notifications/${n._id}/read`));
    const kind = n.entity?.kind;
    if (kind === 'order' && n.entity.id) navigate(`/orders/${n.entity.id}`);
    else if (LINKS[kind]) navigate(LINKS[kind]);
  };

  return (
    <div>
      <PageHeader title="Notifications" subtitle={meta?.unread ? `${meta.unread} unread` : 'You are all caught up.'}
        actions={<><Button variant="outline" icon={CheckCheck} onClick={() => act(() => api.post('/notifications/read-all'), 'All marked as read.')}>Mark all read</Button><Button variant="ghost" icon={Trash2} onClick={() => act(() => api.delete('/notifications/read'), 'Read notifications cleared.')}>Clear read</Button></>} />
      <div className="mb-4"><Tabs value={tab} onChange={(t) => { setTab(t); setPage(1); }} tabs={[{ value: 'all', label: 'All' }, { value: 'unread', label: 'Unread', count: meta?.unread }]} /></div>
      <Card padded={false}>
        {loading && !data ? <TableSkeleton rows={6} cols={2} /> : error ? <ErrorState message={error} onRetry={reload} /> : !data?.length ? (
          <EmptyState icon={Bell} title="No notifications" message="Low stock, big sales and unpaid udhaar alerts will show up here." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {data.map((n) => {
              const [Icon, tone] = ICONS[n.severity] || ICONS.info;
              return (
                <li key={n._id}>
                  <button type="button" onClick={() => open(n)} className={`flex w-full items-start gap-3 px-4 py-3.5 text-left transition hover:bg-brand-50/40 sm:px-5 ${n.isRead ? '' : 'bg-brand-50/30'}`}>
                    <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tone}`}><Icon className="h-5 w-5" /></span>
                    <span className="min-w-0 flex-1">
                      <span className={`block text-sm ${n.isRead ? 'font-medium' : 'font-bold'}`}>{n.title}</span>
                      {n.message && <span className="block text-sm text-muted">{n.message}</span>}
                      <span className="mt-0.5 block text-xs text-muted" title={dateTimeText(n.createdAt)}>{relativeDays(n.createdAt)}</span>
                    </span>
                    {!n.isRead && <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-brand-600" aria-label="Unread" />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <Pagination meta={meta} onPage={setPage} />
      </Card>
    </div>
  );
}
