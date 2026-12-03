import { useCallback, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, Boxes, IndianRupee, PackageX, SlidersHorizontal } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, errorMessage } from '../lib/api.js';
import { useCan, useDebounce, useDocumentTitle, useFetch } from '../lib/hooks.js';
import { dateTimeText, inr, num } from '../lib/format.js';
import { INVENTORY_TYPE_LABELS, UNIT_LABELS, unitAllowsDecimal } from '../lib/constants.js';
import Button from '../components/ui/Button.jsx';
import Modal from '../components/ui/Modal.jsx';
import { Badge, Card, DataTable, EmptyState, PageHeader, StatCard, Tabs } from '../components/ui/Display.jsx';
import { DateInput, FilterBar, FilterSelect, SearchBox } from '../components/ui/Filters.jsx';
import { Field, Select, Textarea } from '../components/ui/Form.jsx';
import NumberInput from '../components/ui/NumberInput.jsx';
import SearchSelect from '../components/ui/SearchSelect.jsx';
import { StockBadge } from './products/Products.jsx';

const ADJUST_TYPES = [
  { value: 'stock_in', label: 'Stock in (received goods)' }, { value: 'stock_out', label: 'Stock out (taken from shelf)' },
  { value: 'adjustment', label: 'Stock count (set to counted quantity)' }, { value: 'damaged', label: 'Damaged' }, { value: 'wasted', label: 'Wasted / expired' },
];

export default function Inventory() {
  useDocumentTitle('Inventory');
  const canAdjust = useCan('manage_inventory');
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState('stock');
  const [stock, setStock] = useState(params.get('stock') || '');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [adjust, setAdjust] = useState(null);
  const q = useDebounce(search);

  const summary = useFetch(() => api.get('/inventory/summary'), []);
  const list = useFetch(() => api.get('/products', { params: { search: q || undefined, stock: stock || undefined, page, limit: 20, status: 'active', sort: 'stockMilli' } }), [q, stock, page], { enabled: tab === 'stock' });

  const [hist, setHist] = useState({ type: '', from: '', to: '' });
  const [hpage, setHpage] = useState(1);
  const history = useFetch(() => api.get('/inventory/transactions', { params: { type: hist.type || undefined, from: hist.from || undefined, to: hist.to || undefined, page: hpage, limit: 25 } }), [hist.type, hist.from, hist.to, hpage], { enabled: tab === 'history' });

  const s = summary.data;
  const refresh = () => { summary.reload(); list.reload(); history.reload(); };
  const setStockFilter = (v) => { setStock(v); setPage(1); if (v) setParams({ stock: v }, { replace: true }); else setParams({}, { replace: true }); };

  const stockColumns = [
    { key: 'name', header: 'Product', render: (p) => <span><b className="block">{p.name}</b><span className="text-xs text-muted">{p.categoryName}</span></span> },
    { key: 'stock', header: 'In stock', render: (p) => <StockBadge product={p} /> },
    { key: 'minStock', header: 'Alert at', align: 'right', render: (p) => `${num(p.minStock)} ${UNIT_LABELS[p.unit]}` },
    { key: 'value', header: 'Stock value', align: 'right', render: (p) => inr(Math.round(p.purchasePricePaise * p.stock)) },
    ...(canAdjust ? [{ key: 'a', header: '', align: 'right', render: (p) => <Button size="sm" variant="outline" icon={SlidersHorizontal} onClick={() => setAdjust(p)}>Adjust</Button> }] : []),
  ];
  const histColumns = [
    { key: 'createdAt', header: 'When', render: (t) => dateTimeText(t.createdAt) },
    { key: 'productName', header: 'Product', render: (t) => <b>{t.productName}</b> },
    { key: 'type', header: 'Type', render: (t) => <Badge tone={t.quantity >= 0 ? 'success' : 'warning'}>{INVENTORY_TYPE_LABELS[t.type] || t.type}</Badge> },
    { key: 'quantity', header: 'Change', align: 'right', render: (t) => <b className={t.quantity >= 0 ? 'text-success' : 'text-danger'}>{t.quantity > 0 ? '+' : ''}{num(t.quantity)} {UNIT_LABELS[t.unit] || t.unit}</b> },
    { key: 'balanceAfter', header: 'Balance', align: 'right', render: (t) => num(t.balanceAfter) },
    { key: 'ref', header: 'Reference', render: (t) => t.reference?.number || t.reason || '—' },
  ];

  return (
    <div>
      <PageHeader title="Inventory" subtitle="Live stock, value and a full history of every change." actions={canAdjust && <Button icon={SlidersHorizontal} onClick={() => setAdjust({})}>Adjust stock</Button>} />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={Boxes} label="Products" value={s ? s.products : '…'} hint={s ? `${num(s.totalUnits)} units in total` : ''} />
        <StatCard icon={IndianRupee} tone="success" label="Stock value (at cost)" value={s ? inr(s.stockValuePaise) : '…'} hint={s ? `Retail ${inr(s.retailValuePaise)}` : ''} />
        <StatCard icon={AlertTriangle} tone="warning" label="Low stock" value={s ? s.lowStock : '…'} onClick={() => { setTab('stock'); setStockFilter('low'); }} />
        <StatCard icon={PackageX} tone="danger" label="Out of stock" value={s ? s.outOfStock : '…'} onClick={() => { setTab('stock'); setStockFilter('out'); }} />
      </div>

      <div className="mb-4"><Tabs value={tab} onChange={setTab} tabs={[{ value: 'stock', label: 'Current stock' }, { value: 'history', label: 'History' }]} /></div>

      {tab === 'stock' ? (
        <Card padded={false}>
          <FilterBar>
            <SearchBox className="min-w-[200px] flex-1" value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search products" />
            <FilterSelect label="Show" value={stock} onChange={setStockFilter} options={[{ value: '', label: 'All' }, { value: 'low', label: 'Low stock' }, { value: 'out', label: 'Out of stock' }, { value: 'in', label: 'In stock' }]} />
          </FilterBar>
          <DataTable columns={stockColumns} rows={list.data} loading={list.loading} error={list.error} onRetry={list.reload} meta={list.meta} onPage={setPage} empty={<EmptyState icon={Boxes} title="No products match" />} />
        </Card>
      ) : (
        <Card padded={false}>
          <FilterBar>
            <FilterSelect label="Type" value={hist.type} onChange={(v) => { setHist((h) => ({ ...h, type: v })); setHpage(1); }} options={[{ value: '', label: 'All' }, ...Object.entries(INVENTORY_TYPE_LABELS).map(([value, label]) => ({ value, label }))]} />
            <DateInput label="From" value={hist.from} onChange={(v) => { setHist((h) => ({ ...h, from: v })); setHpage(1); }} />
            <DateInput label="To" value={hist.to} onChange={(v) => { setHist((h) => ({ ...h, to: v })); setHpage(1); }} />
          </FilterBar>
          <DataTable columns={histColumns} rows={history.data} loading={history.loading} error={history.error} onRetry={history.reload} meta={history.meta} onPage={setHpage} empty={<EmptyState title="No stock movements yet" message="Sales, purchases and adjustments will be listed here." />} />
        </Card>
      )}

      {adjust && <AdjustModal product={adjust._id ? adjust : null} onClose={() => setAdjust(null)} onDone={() => { setAdjust(null); refresh(); }} />}
    </div>
  );
}

function AdjustModal({ product, onClose, onDone }) {
  const [selected, setSelected] = useState(product || null);
  const [type, setType] = useState('stock_in');
  const [quantity, setQuantity] = useState(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(async (query) => (await api.get('/products', { params: { search: query || undefined, limit: 15, status: 'active' } })).data.map((p) => ({ value: p._id, label: p.name, hint: `${num(p.stock)} ${UNIT_LABELS[p.unit]} in stock`, product: p })), []);
  const needsReason = ['adjustment', 'damaged', 'wasted'].includes(type);

  const save = async () => {
    if (!selected) { setError('Choose a product.'); return; }
    if (type !== 'adjustment' && !(quantity > 0)) { setError('Enter a quantity.'); return; }
    if (quantity === null) { setError('Enter the counted quantity.'); return; }
    if (needsReason && !reason.trim()) { setError('Please give a reason.'); return; }
    setSaving(true);
    setError('');
    try {
      await api.post('/inventory/adjust', { productId: selected._id, type, quantity, reason: reason.trim() });
      toast.success('Stock updated.');
      onDone();
    } catch (e) { setError(errorMessage(e)); } finally { setSaving(false); }
  };

  return (
    <Modal open onClose={onClose} title="Adjust stock" size="sm" footer={<><Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button><Button loading={saving} onClick={save}>Update stock</Button></>}>
      <div className="space-y-4">
        {error && <p className="rounded-xl bg-danger-soft px-3 py-2.5 text-sm text-red-800" role="alert">{error}</p>}
        <SearchSelect label="Product" required load={load} placeholder="Search product…" value={selected ? { value: selected._id, label: selected.name } : null} onChange={(o) => setSelected(o ? (o.product || selected) : null)} />
        {selected?.stock !== undefined && <p className="-mt-2 text-xs text-muted">Currently {num(selected.stock)} {UNIT_LABELS[selected.unit]} in stock.</p>}
        <Select label="What happened?" value={type} onChange={(e) => setType(e.target.value)}>{ADJUST_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</Select>
        <Field label={type === 'adjustment' ? 'Counted quantity' : 'Quantity'} required>
          <NumberInput value={quantity} onValue={setQuantity} decimals={selected ? unitAllowsDecimal(selected.unit) : true} />
        </Field>
        <Textarea label={needsReason ? 'Reason' : 'Note (optional)'} required={needsReason} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
        {['damaged', 'wasted'].includes(type) && <p className="rounded-lg bg-warning-soft px-3 py-2 text-xs text-amber-900">Damaged and wasted stock is written off at cost and counted as a loss in your profit report.</p>}
      </div>
    </Modal>
  );
}
