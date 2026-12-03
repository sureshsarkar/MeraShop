import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Ban, Mic, PlayCircle, Printer, Undo2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, errorMessage } from '../../lib/api.js';
import { useCan, useDocumentTitle, useFetch, useSettings } from '../../lib/hooks.js';
import { dateTimeText, inr, num } from '../../lib/format.js';
import { UNIT_LABELS, PAYMENT_METHODS, paymentLabel } from '../../lib/constants.js';
import Button from '../../components/ui/Button.jsx';
import Modal, { ConfirmDialog } from '../../components/ui/Modal.jsx';
import { Card, ErrorState, KeyValue, Skeleton } from '../../components/ui/Display.jsx';
import { Checkbox, Select, Textarea } from '../../components/ui/Form.jsx';
import NumberInput from '../../components/ui/NumberInput.jsx';
import InvoiceModal from '../../components/invoice/InvoiceModal.jsx';
import { PaymentBadge, StatusBadge } from './Orders.jsx';

export default function OrderDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const settings = useSettings();
  const canCancel = useCan('cancel_orders');
  const canSell = useCan('create_orders');
  const { data: order, loading, error, reload } = useFetch(() => api.get(`/orders/${id}`), [id]);
  useDocumentTitle(order ? order.orderNumber : 'Order');
  const [showInvoice, setShowInvoice] = useState(false);
  const [showCancel, setShowCancel] = useState(false);
  const [showReturn, setShowReturn] = useState(false);
  const [reason, setReason] = useState('');

  if (loading && !order) return <div className="space-y-4"><Skeleton className="h-10 w-1/3" /><Skeleton className="h-64 w-full" /></div>;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!order) return null;

  const live = ['completed', 'partially_returned'].includes(order.status);
  const cancellable = (order.status === 'pending' || (order.status === 'completed' && settings?.orders?.allowCancelCompleted !== false)) && canCancel;
  const returnable = live && canCancel && order.items.some((i) => i.quantity - i.returnedQty > 0);

  const cancel = async () => {
    try {
      await api.post(`/orders/${order._id}/cancel`, { reason: reason.trim() || undefined });
      toast.success(order.status === 'pending' ? 'Held order cancelled.' : 'Order cancelled. Stock has been put back.');
      setReason('');
      reload();
    } catch (e) { toast.error(errorMessage(e)); throw e; }
  };

  return (
    <div>
      <Link to="/orders" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"><ArrowLeft className="h-4 w-4" /> All orders</Link>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex flex-wrap items-center gap-2 text-xl font-bold sm:text-2xl">
            {order.orderNumber} <StatusBadge status={order.status} /> <PaymentBadge status={order.paymentStatus} />
            {order.source === 'voice' && <span className="badge badge-brand"><Mic className="h-3 w-3" /> Voice</span>}
          </h1>
          <p className="mt-1 text-sm text-muted">{dateTimeText(order.orderedAt)}{order.invoiceNumber ? ` · Invoice ${order.invoiceNumber}` : ''}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" icon={Printer} onClick={() => setShowInvoice(true)}>Bill / PDF</Button>
          {order.status === 'pending' && canSell && <Button icon={PlayCircle} onClick={() => navigate(`/new-order?resume=${order._id}`)}>Resume</Button>}
          {returnable && <Button variant="outline" icon={Undo2} onClick={() => setShowReturn(true)}>Return items</Button>}
          {cancellable && <Button variant="danger" icon={Ban} onClick={() => setShowCancel(true)}>Cancel order</Button>}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Items" padded={false} className="lg:col-span-2">
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>Item</th><th className="text-right">Qty</th><th className="text-right">Rate</th><th className="text-right">Amount</th></tr></thead>
              <tbody>
                {order.items.map((i) => (
                  <tr key={i._id}>
                    <td><span className="font-medium">{i.name}</span>{i.returnedQty > 0 && <span className="block text-xs text-warning">Returned {num(i.returnedQty)} {UNIT_LABELS[i.unit]}</span>}</td>
                    <td className="text-right tabular-nums">{num(i.quantity)} {UNIT_LABELS[i.unit]}</td>
                    <td className="text-right tabular-nums">{inr(i.unitPricePaise)}</td>
                    <td className="text-right font-semibold tabular-nums">{inr(i.amountPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="space-y-5">
          <Card title="Summary">
            <dl>
              <KeyValue label="Subtotal">{inr(order.subtotalPaise)}</KeyValue>
              {order.discountPaise > 0 && <KeyValue label="Discount">− {inr(order.discountPaise)}</KeyValue>}
              {order.taxPaise > 0 && <KeyValue label={settings?.tax?.label || 'Tax'}>{inr(order.taxPaise)}</KeyValue>}
              {order.roundOffPaise !== 0 && <KeyValue label="Round off">{inr(order.roundOffPaise, { sign: true })}</KeyValue>}
              <KeyValue label={<b>Total</b>}><b className="text-lg text-brand-600">{inr(order.totalPaise)}</b></KeyValue>
              <KeyValue label={`Paid (${paymentLabel(order.paymentMethod)})`}>{inr(order.paidPaise)}</KeyValue>
              {order.returnedPaise > 0 && <KeyValue label="Returned goods">{inr(order.returnedPaise)}</KeyValue>}
              {order.refundedPaise > 0 && <KeyValue label="Refunded">{inr(order.refundedPaise)}</KeyValue>}
              {order.balanceDuePaise > 0 && <KeyValue label="Balance due"><b className="text-danger">{inr(order.balanceDuePaise)}</b></KeyValue>}
            </dl>
          </Card>
          <Card title="Customer">
            {order.customer?._id ? <Link to={`/customers/${order.customer._id}`} className="font-semibold text-brand-600 hover:underline">{order.customer.name}</Link> : <p className="font-medium">{order.customerName || 'Walk-in customer'}</p>}
            {order.customerPhone && <p className="text-sm text-muted">{order.customerPhone}</p>}
            {order.notes && <p className="mt-2 rounded-lg bg-slate-50 p-2 text-sm">{order.notes}</p>}
          </Card>
          {order.status === 'cancelled' && <Card title="Cancelled"><p className="text-sm">{order.cancelReason || 'No reason given.'}</p><p className="text-xs text-muted">{dateTimeText(order.cancelledAt)}</p></Card>}
        </div>
      </div>

      {order.returns?.length > 0 && (
        <Card title="Returns" className="mt-5" padded={false}>
          <ul className="divide-y divide-slate-100">
            {order.returns.map((r) => (
              <li key={r._id} className="px-4 py-3 text-sm sm:px-5">
                <div className="flex items-center justify-between"><b>{r.returnNumber}</b><span>{dateTimeText(r.createdAt)}</span></div>
                <p className="text-muted">Value {inr(r.refundPaise)}{r.reducedDuePaise > 0 ? ` · cancelled from balance due ${inr(r.reducedDuePaise)}` : ''}{r.cashRefundPaise > 0 ? ` · refunded ${inr(r.cashRefundPaise)}` : ''}{r.reason ? ` · ${r.reason}` : ''}</p>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <InvoiceModal order={order} open={showInvoice} onClose={() => setShowInvoice(false)} />

      <ConfirmDialog
        open={showCancel} onClose={() => setShowCancel(false)} onConfirm={cancel} confirmLabel="Cancel order"
        title={`Cancel ${order.orderNumber}?`}
        message={order.status === 'pending' ? 'This held order will be cancelled. No stock was reserved, so nothing else changes.' : 'Stock for every item goes back on the shelf and any money received is refunded or removed from the customer’s udhaar. This cannot be undone.'}
      >
        <Textarea label="Reason (optional)" rows={2} className="mt-3" value={reason} onChange={(e) => setReason(e.target.value)} />
      </ConfirmDialog>

      {showReturn && <ReturnModal order={order} onClose={() => setShowReturn(false)} onDone={() => { setShowReturn(false); reload(); }} />}
    </div>
  );
}

function ReturnModal({ order, onClose, onDone }) {
  const rows = order.items.filter((i) => i.quantity - i.returnedQty > 0);
  const [qty, setQty] = useState({});
  const [resalable, setResalable] = useState(Object.fromEntries(rows.map((i) => [i._id, true])));
  const [reason, setReason] = useState('');
  const [refundMethod, setRefundMethod] = useState('cash');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const chosen = rows.filter((i) => qty[i._id] > 0);
  const submit = async () => {
    if (!chosen.length) { setError('Enter the quantity being returned for at least one item.'); return; }
    setSaving(true);
    setError('');
    try {
      await api.post(`/orders/${order._id}/returns`, {
        items: chosen.map((i) => ({ orderItemId: i._id, quantity: qty[i._id], resalable: resalable[i._id] })),
        reason: reason.trim() || undefined, refundMethod,
      });
      toast.success('Return recorded.');
      onDone();
    } catch (e) { setError(errorMessage(e)); } finally { setSaving(false); }
  };

  return (
    <Modal
      open onClose={onClose} size="lg" title="Return items" subtitle={`From ${order.orderNumber}. Any unpaid balance is cancelled first; the rest is refunded.`}
      footer={<><Button variant="outline" onClick={onClose} disabled={saving}>Close</Button><Button loading={saving} onClick={submit}>Record return</Button></>}
    >
      <div className="space-y-3">
        {error && <p className="rounded-xl bg-danger-soft px-3 py-2.5 text-sm text-red-800" role="alert">{error}</p>}
        {rows.map((i) => {
          const max = i.quantity - i.returnedQty;
          return (
            <div key={i._id} className="rounded-xl border border-slate-100 p-3">
              <div className="flex items-center justify-between gap-3">
                <div><p className="font-semibold">{i.name}</p><p className="text-xs text-muted">Can return up to {num(max)} {UNIT_LABELS[i.unit]}</p></div>
                <div className="w-28"><NumberInput value={qty[i._id] ?? null} placeholder="0" aria-label={`Return quantity of ${i.name}`}
                  onValue={(v) => setQty((q) => ({ ...q, [i._id]: v === null ? 0 : Math.min(v, max) }))} /></div>
              </div>
              {qty[i._id] > 0 && <Checkbox label="Put back on the shelf (item is in good condition)" hint="Leave unticked for damaged or expired goods: they will not be added back to stock." checked={resalable[i._id]} onChange={(e) => setResalable((r) => ({ ...r, [i._id]: e.target.checked }))} />}
            </div>
          );
        })}
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label="Refund by" value={refundMethod} onChange={(e) => setRefundMethod(e.target.value)}>{PAYMENT_METHODS.filter((m) => m.value !== 'credit').map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</Select>
          <Textarea label="Reason" rows={1} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
      </div>
    </Modal>
  );
}
