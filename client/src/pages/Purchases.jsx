import { useCallback, useState } from 'react';
import { Ban, IndianRupee, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, errorMessage } from '../lib/api.js';
import { useCan, useDebounce, useDocumentTitle, useFetch } from '../lib/hooks.js';
import { dateText, inr, isoDate, num, toPaise, toRupees } from '../lib/format.js';
import { PAYMENT_METHODS, UNIT_LABELS, paymentLabel, unitAllowsDecimal } from '../lib/constants.js';
import Button from '../components/ui/Button.jsx';
import Modal, { ConfirmDialog } from '../components/ui/Modal.jsx';
import { Badge, Card, DataTable, EmptyState, KeyValue, PageHeader } from '../components/ui/Display.jsx';
import { FilterBar, FilterSelect, SearchBox } from '../components/ui/Filters.jsx';
import { Field, Input, Select, Textarea } from '../components/ui/Form.jsx';
import NumberInput from '../components/ui/NumberInput.jsx';
import SearchSelect from '../components/ui/SearchSelect.jsx';
import { SupplierForm } from './Suppliers.jsx';

const PAY_TONE = { paid: 'success', partial: 'warning', unpaid: 'danger' };
const PAY_LABEL = { paid: 'Paid', partial: 'Partly paid', unpaid: 'Unpaid' };

export default function Purchases() {
  useDocumentTitle('Purchases');
  const canManage = useCan('manage_purchases');
  const [filters, setFilters] = useState({ search: '', paymentStatus: '', status: '' });
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState(null);
  const q = useDebounce(filters.search);
  const set = (k) => (v) => { setFilters((f) => ({ ...f, [k]: v })); setPage(1); };
  const { data, meta, loading, error, reload } = useFetch(
    () => api.get('/purchases', { params: { search: q || undefined, paymentStatus: filters.paymentStatus || undefined, status: filters.status || undefined, page, limit: 20 } }),
    [q, filters.paymentStatus, filters.status, page],
  );

  const columns = [
    { key: 'purchaseNumber', header: 'Purchase', render: (p) => <span><b className="block">{p.purchaseNumber}</b><span className="text-xs text-muted">{p.supplierInvoice ? `Bill ${p.supplierInvoice}` : ''}</span></span> },
    { key: 'date', header: 'Date', render: (p) => dateText(p.date) },
    { key: 'supplierName', header: 'Supplier', render: (p) => p.supplierName || '—' },
    { key: 'totalPaise', header: 'Total', align: 'right', render: (p) => <b>{inr(p.totalPaise)}</b> },
    { key: 'outstandingPaise', header: 'You owe', align: 'right', render: (p) => (p.outstandingPaise > 0 && p.status === 'received' ? <b className="text-danger">{inr(p.outstandingPaise)}</b> : '—') },
    { key: 'paymentStatus', header: 'Payment', render: (p) => <Badge tone={PAY_TONE[p.paymentStatus]}>{PAY_LABEL[p.paymentStatus]}</Badge> },
    { key: 'status', header: 'Status', render: (p) => <Badge tone={p.status === 'cancelled' ? 'danger' : 'neutral'}>{p.status === 'cancelled' ? 'Cancelled' : 'Received'}</Badge> },
  ];

  return (
    <div>
      <PageHeader title="Purchases" subtitle="Stock you buy. Saving a purchase adds the quantity to inventory." actions={canManage && <Button icon={Plus} onClick={() => setCreating(true)}>New purchase</Button>} />
      <Card padded={false}>
        <FilterBar>
          <SearchBox className="min-w-[200px] flex-1" value={filters.search} onChange={set('search')} placeholder="Purchase no., supplier, bill no." />
          <FilterSelect label="Payment" value={filters.paymentStatus} onChange={set('paymentStatus')} options={[{ value: '', label: 'All' }, ...Object.entries(PAY_LABEL).map(([value, label]) => ({ value, label }))]} />
          <FilterSelect label="Status" value={filters.status} onChange={set('status')} options={[{ value: '', label: 'All' }, { value: 'received', label: 'Received' }, { value: 'cancelled', label: 'Cancelled' }]} />
        </FilterBar>
        <DataTable columns={columns} rows={data} loading={loading} error={error} onRetry={reload} meta={meta} onPage={setPage} onRowClick={(p) => setViewing(p._id)}
          empty={<EmptyState icon={ShoppingBag} title="No purchases yet" message="Record what you buy from suppliers to keep stock and costs accurate." action={canManage && <Button icon={Plus} onClick={() => setCreating(true)}>New purchase</Button>} />} />
      </Card>
      {creating && <PurchaseForm onClose={() => setCreating(false)} onSaved={() => { setCreating(false); reload(); }} />}
      {viewing && <PurchaseDetail id={viewing} canManage={canManage} onClose={() => setViewing(null)} onChanged={reload} />}
    </div>
  );
}

function PurchaseForm({ onClose, onSaved }) {
  const [supplier, setSupplier] = useState(null);
  const [supplierName, setSupplierName] = useState('');
  const [newSupplier, setNewSupplier] = useState(false);
  const [date, setDate] = useState(isoDate());
  const [invoice, setInvoice] = useState('');
  const [lines, setLines] = useState([]);
  const [paid, setPaid] = useState(null);
  const [method, setMethod] = useState('cash');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadSuppliers = useCallback(async (query) => (await api.get('/suppliers', { params: { search: query || undefined, limit: 20 } })).data.map((s) => ({ value: s._id, label: s.name, hint: s.phone, supplier: s })), []);
  const loadProducts = useCallback(async (query) => (await api.get('/products', { params: { search: query || undefined, limit: 20, status: 'active' } })).data.map((p) => ({ value: p._id, label: p.name, hint: `${num(p.stock)} ${UNIT_LABELS[p.unit]} in stock · last cost ${inr(p.purchasePricePaise)}`, product: p })), []);

  const total = lines.reduce((n, l) => n + Math.round(toPaise(l.cost || 0) * (l.quantity || 0)), 0);
  const paidPaise = paid === null ? total : Math.min(toPaise(paid), total);

  const addProduct = (option) => {
    if (!option) return;
    const p = option.product;
    setLines((ls) => (ls.some((l) => l.product._id === p._id) ? ls : [...ls, { product: p, quantity: 1, cost: toRupees(p.purchasePricePaise) || null }]));
  };
  const patch = (id, change) => setLines((ls) => ls.map((l) => (l.product._id === id ? { ...l, ...change } : l)));

  const save = async () => {
    if (!lines.length) { setError('Add at least one product.'); return; }
    const bad = lines.find((l) => !(l.quantity > 0) || l.cost === null);
    if (bad) { setError(`Enter the quantity and cost for ${bad.product.name}.`); return; }
    setSaving(true);
    setError('');
    try {
      await api.post('/purchases', {
        supplierId: supplier?._id, supplierName: supplier ? undefined : supplierName.trim() || undefined, supplierInvoice: invoice.trim() || undefined, date,
        items: lines.map((l) => ({ productId: l.product._id, quantity: l.quantity, unitCostPaise: toPaise(l.cost) })),
        paidPaise, paymentMethod: method, notes: notes.trim() || undefined,
      });
      toast.success('Purchase saved. Stock updated.');
      onSaved();
    } catch (e) { setError(errorMessage(e)); } finally { setSaving(false); }
  };

  return (
    <Modal open onClose={onClose} size="xl" title="New purchase" subtitle="Saving adds these quantities to your stock."
      footer={<><span className="mr-auto text-lg font-extrabold">Total {inr(total)}</span><Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button><Button loading={saving} onClick={save}>Save purchase</Button></>}>
      <div className="space-y-4">
        {error && <p className="rounded-xl bg-danger-soft px-3 py-2.5 text-sm text-red-800" role="alert">{error}</p>}
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <SearchSelect label="Supplier" load={loadSuppliers} value={supplier ? { value: supplier._id, label: supplier.name } : null} onChange={(o) => setSupplier(o ? o.supplier : null)} placeholder="Choose supplier…"
              footer={(_q, close) => <button type="button" onClick={() => { close(); setNewSupplier(true); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-brand-600 hover:bg-brand-50"><Plus className="h-4 w-4" /> Add a new supplier</button>} />
          </div>
          <Input label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} max={isoDate()} />
          {!supplier && <Input wrapperClass="sm:col-span-2" label="Or type a supplier name" value={supplierName} onChange={(e) => setSupplierName(e.target.value)} placeholder="Optional" />}
          <Input label="Supplier bill no." value={invoice} onChange={(e) => setInvoice(e.target.value)} placeholder="Optional" />
        </div>

        <SearchSelect label="Add product" load={loadProducts} value={null} onChange={addProduct} placeholder="Search product to add…" clearable={false} />

        {lines.length > 0 && (
          <ul className="space-y-2">
            {lines.map((l) => (
              <li key={l.product._id} className="grid grid-cols-[1fr_auto] items-end gap-3 rounded-xl border border-slate-100 p-3 sm:grid-cols-[1fr_120px_130px_100px_auto]">
                <p className="col-span-2 font-semibold sm:col-span-1">{l.product.name}<span className="block text-xs font-normal text-muted">{num(l.product.stock)} {UNIT_LABELS[l.product.unit]} now</span></p>
                <Field label={`Qty (${UNIT_LABELS[l.product.unit]})`}><NumberInput value={l.quantity} onValue={(v) => patch(l.product._id, { quantity: v })} decimals={unitAllowsDecimal(l.product.unit)} /></Field>
                <Field label="Cost / unit (₹)"><NumberInput value={l.cost} onValue={(v) => patch(l.product._id, { cost: v })} /></Field>
                <p className="pb-3 text-right text-sm font-bold tabular-nums">{inr(Math.round(toPaise(l.cost || 0) * (l.quantity || 0)))}</p>
                <button type="button" className="icon-btn mb-0.5 hover:text-danger" aria-label={`Remove ${l.product.name}`} onClick={() => setLines((ls) => ls.filter((x) => x !== l))}><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        )}

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Paid now (₹)" hint={total - paidPaise > 0 ? `${inr(total - paidPaise)} will stay payable to the supplier` : 'Paid in full'}><NumberInput value={toRupees(paidPaise)} onValue={(v) => setPaid(v ?? 0)} /></Field>
          <Select label="Paid by" value={method} onChange={(e) => setMethod(e.target.value)}>{PAYMENT_METHODS.filter((m) => m.value !== 'credit').map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</Select>
          <Textarea label="Notes" rows={1} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
      </div>
      {newSupplier && <SupplierForm onClose={() => setNewSupplier(false)} onSaved={(s) => { setNewSupplier(false); setSupplier(s); }} />}
    </Modal>
  );
}

function PurchaseDetail({ id, canManage, onClose, onChanged }) {
  const { data: p, loading, error, reload } = useFetch(() => api.get(`/purchases/${id}`), [id]);
  const [paying, setPaying] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [amount, setAmount] = useState(null);
  const [method, setMethod] = useState('cash');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const pay = async () => {
    if (!(amount > 0)) { setErr('Enter the amount.'); return; }
    setBusy(true);
    setErr('');
    try { await api.post(`/purchases/${id}/payments`, { amountPaise: toPaise(amount), method }); toast.success('Payment recorded.'); setPaying(false); setAmount(null); reload(); onChanged(); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };
  const cancel = async () => {
    try { await api.post(`/purchases/${id}/cancel`, {}); toast.success('Purchase cancelled. Stock was taken back out.'); reload(); onChanged(); } catch (e) { toast.error(errorMessage(e)); throw e; }
  };

  return (
    <Modal open onClose={onClose} size="lg" title={p ? `Purchase ${p.purchaseNumber}` : 'Purchase'} subtitle={p ? `${dateText(p.date)} · ${p.supplier?.name || p.supplierName || 'No supplier'}` : ''}
      footer={p && p.status === 'received' && canManage ? (
        <>
          <Button variant="danger" icon={Ban} onClick={() => setCancelling(true)}>Cancel purchase</Button>
          {p.outstandingPaise > 0 && <Button variant="success" icon={IndianRupee} onClick={() => { setAmount(toRupees(p.outstandingPaise)); setPaying(true); }}>Pay supplier</Button>}
        </>
      ) : undefined}>
      {loading && !p ? <p className="py-8 text-center text-sm text-muted">Loading…</p> : error ? <p className="text-sm text-danger">{error}</p> : p && (
        <div className="space-y-4">
          {p.status === 'cancelled' && <p className="rounded-xl bg-danger-soft px-3 py-2 text-sm font-semibold text-red-800">This purchase was cancelled.</p>}
          <div className="table-wrap rounded-xl border border-slate-100">
            <table className="tbl">
              <thead><tr><th>Product</th><th className="text-right">Qty</th><th className="text-right">Cost</th><th className="text-right">Amount</th></tr></thead>
              <tbody>{p.items.map((i) => <tr key={i._id}><td>{i.name}</td><td className="text-right">{num(i.quantity)} {UNIT_LABELS[i.unit]}</td><td className="text-right">{inr(i.unitCostPaise)}</td><td className="text-right font-semibold">{inr(i.totalPaise ?? Math.round(i.unitCostPaise * i.quantity))}</td></tr>)}</tbody>
            </table>
          </div>
          <dl className="rounded-xl bg-slate-50 p-3">
            <KeyValue label="Total"><b>{inr(p.totalPaise)}</b></KeyValue>
            <KeyValue label="Paid">{inr(p.paidPaise)}</KeyValue>
            {p.outstandingPaise > 0 && <KeyValue label="Still owed"><b className="text-danger">{inr(p.outstandingPaise)}</b></KeyValue>}
          </dl>
          {p.payments?.length > 0 && <div><p className="label">Payments</p><ul className="divide-y divide-slate-100 rounded-xl border border-slate-100">{p.payments.map((x) => <li key={x._id} className="flex justify-between px-3 py-2 text-sm"><span>{dateText(x.paidAt)} · {paymentLabel(x.method)}</span><b>{inr(x.amountPaise)}</b></li>)}</ul></div>}
          {p.notes && <p className="text-sm text-muted">{p.notes}</p>}
        </div>
      )}
      <Modal open={paying} onClose={() => setPaying(false)} size="sm" title="Pay supplier" footer={<><Button variant="outline" onClick={() => setPaying(false)}>Cancel</Button><Button loading={busy} onClick={pay}>Record payment</Button></>}>
        <div className="space-y-3">
          {err && <p className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-red-800" role="alert">{err}</p>}
          <Field label="Amount (₹)"><NumberInput value={amount} onValue={setAmount} autoFocus /></Field>
          <Select label="Paid by" value={method} onChange={(e) => setMethod(e.target.value)}>{PAYMENT_METHODS.filter((m) => m.value !== 'credit').map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</Select>
        </div>
      </Modal>
      <ConfirmDialog open={cancelling} onClose={() => setCancelling(false)} onConfirm={cancel} title="Cancel this purchase?" confirmLabel="Cancel purchase"
        message="The quantities are taken back out of stock. This only works if that stock has not already been sold." />
    </Modal>
  );
}
