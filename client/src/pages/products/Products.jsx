import { useRef, useState } from 'react';
import { Download, FileUp, MoreHorizontal, Package, Pencil, Plus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, downloadFile, errorMessage, fileUrl } from '../../lib/api.js';
import { useCan, useDebounce, useDocumentTitle, useFetch } from '../../lib/hooks.js';
import { inr, num } from '../../lib/format.js';
import { UNIT_LABELS } from '../../lib/constants.js';
import Button from '../../components/ui/Button.jsx';
import Modal, { ConfirmDialog } from '../../components/ui/Modal.jsx';
import { Badge, Card, DataTable, EmptyState, PageHeader } from '../../components/ui/Display.jsx';
import { FilterBar, FilterSelect, SearchBox } from '../../components/ui/Filters.jsx';
import NumberInput from '../../components/ui/NumberInput.jsx';
import ProductForm from './ProductForm.jsx';
import ImportModal from './ImportModal.jsx';

export const StockBadge = ({ product }) => (product.stock <= 0 ? <Badge tone="danger">Out of stock</Badge> : product.stock <= product.minStock ? <Badge tone="warning">Low · {num(product.stock)}</Badge> : <Badge tone="success">{num(product.stock)} {UNIT_LABELS[product.unit]}</Badge>);

export default function Products() {
  useDocumentTitle('Products');
  const canEdit = useCan('manage_products');
  const [filters, setFilters] = useState({ search: '', category: '', status: '', stock: '' });
  const [page, setPage] = useState(1);
  const [form, setForm] = useState(null); // null | {} (new) | product
  const [importing, setImporting] = useState(false);
  const [selected, setSelected] = useState(new Set());
  const [toDelete, setToDelete] = useState(null);
  const [bulk, setBulk] = useState(null);
  const search = useDebounce(filters.search);
  const set = (key) => (value) => { setFilters((f) => ({ ...f, [key]: value })); setPage(1); setSelected(new Set()); };

  const cats = useFetch(() => api.get('/categories'), []);
  const { data, meta, loading, error, reload } = useFetch(
    () => api.get('/products', { params: { search: search || undefined, category: filters.category || undefined, status: filters.status || undefined, stock: filters.stock || undefined, page, limit: 20 } }),
    [search, filters.category, filters.status, filters.stock, page],
  );
  const categories = cats.data || [];

  const toggle = (id) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allOnPage = data?.length > 0 && data.every((p) => selected.has(p._id));

  const runBulk = async (body) => {
    try {
      const res = await api.post('/products/bulk', { ids: [...selected], ...body });
      toast.success(`${res.data.modified ?? selected.size} product(s) updated.`);
      setSelected(new Set());
      reload();
    } catch (e) { toast.error(errorMessage(e)); throw e; }
  };

  const remove = async () => {
    try { await api.delete(`/products/${toDelete._id}`); toast.success('Product deleted. Old bills keep their details.'); reload(); } catch (e) { toast.error(errorMessage(e)); throw e; }
  };

  const columns = [
    ...(canEdit ? [{ key: 'sel', header: <input type="checkbox" aria-label="Select all on this page" checked={allOnPage} onChange={() => setSelected(allOnPage ? new Set() : new Set(data.map((p) => p._id)))} />, render: (p) => <input type="checkbox" aria-label={`Select ${p.name}`} checked={selected.has(p._id)} onClick={(e) => e.stopPropagation()} onChange={() => toggle(p._id)} /> }] : []),
    {
      key: 'name', header: 'Product', render: (p) => (
        <span className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-brand-50 text-brand-600">{p.imageUrl ? <img src={fileUrl(p.imageUrl)} alt="" className="h-full w-full object-cover" /> : <Package className="h-5 w-5" />}</span>
          <span className="min-w-0"><span className="block truncate font-semibold">{p.name}</span><span className="block truncate text-xs text-muted">{p.categoryName}{p.sku ? ` · ${p.sku}` : ''}</span></span>
        </span>
      ),
    },
    { key: 'sellingPricePaise', header: 'Price', align: 'right', render: (p) => `${inr(p.sellingPricePaise)} / ${UNIT_LABELS[p.unit]}` },
    { key: 'purchasePricePaise', header: 'Cost', align: 'right', render: (p) => (p.purchasePricePaise == null ? '—' : inr(p.purchasePricePaise)) },
    { key: 'stock', header: 'Stock', render: (p) => <StockBadge product={p} /> },
    { key: 'status', header: 'Status', render: (p) => <Badge tone={p.status === 'active' ? 'success' : 'neutral'}>{p.status === 'active' ? 'Active' : 'Inactive'}</Badge> },
    ...(canEdit ? [{
      key: 'actions', header: '', align: 'right', render: (p) => (
        <span className="inline-flex gap-1" onClick={(e) => e.stopPropagation()}>
          <button type="button" className="icon-btn h-9 w-9" aria-label={`Edit ${p.name}`} onClick={() => setForm(p)}><Pencil className="h-4 w-4" /></button>
          <button type="button" className="icon-btn h-9 w-9 hover:text-danger" aria-label={`Delete ${p.name}`} onClick={() => setToDelete(p)}><Trash2 className="h-4 w-4" /></button>
        </span>
      ),
    }] : []),
  ];

  return (
    <div>
      <PageHeader
        title="Products" subtitle="Your catalogue: prices, units and stock."
        actions={canEdit && (
          <>
            <Button variant="outline" icon={FileUp} onClick={() => setImporting(true)}>Import</Button>
            <Button variant="outline" icon={Download} onClick={() => downloadFile('/products/export', { search: search || undefined }, 'products.xlsx').catch((e) => toast.error(errorMessage(e)))}>Export</Button>
            <Button icon={Plus} onClick={() => setForm({})}>Add product</Button>
          </>
        )}
      />
      <Card padded={false}>
        <FilterBar>
          <SearchBox className="min-w-[200px] flex-1" value={filters.search} onChange={set('search')} placeholder="Name, SKU or barcode" />
          <FilterSelect label="Category" value={filters.category} onChange={set('category')} options={[{ value: '', label: 'All' }, ...categories.filter((c) => !c.parent).map((c) => ({ value: c._id, label: c.name }))]} />
          <FilterSelect label="Stock" value={filters.stock} onChange={set('stock')} options={[{ value: '', label: 'All' }, { value: 'in', label: 'In stock' }, { value: 'low', label: 'Low stock' }, { value: 'out', label: 'Out of stock' }]} />
          <FilterSelect label="Status" value={filters.status} onChange={set('status')} options={[{ value: '', label: 'All' }, { value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} />
        </FilterBar>

        {selected.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 bg-brand-50 px-4 py-2.5 text-sm">
            <b>{selected.size} selected</b>
            <Button size="sm" variant="outline" onClick={() => runBulk({ action: 'activate' })}>Activate</Button>
            <Button size="sm" variant="outline" onClick={() => runBulk({ action: 'deactivate' })}>Deactivate</Button>
            <Button size="sm" variant="outline" icon={MoreHorizontal} onClick={() => setBulk('more')}>More…</Button>
            <Button size="sm" variant="danger" icon={Trash2} onClick={() => setBulk('delete')}>Delete</Button>
          </div>
        )}

        <DataTable
          columns={columns} rows={data} loading={loading} error={error} onRetry={reload} meta={meta} onPage={setPage}
          onRowClick={canEdit ? setForm : undefined}
          empty={<EmptyState icon={Package} title="No products found" message={filters.search || filters.category || filters.stock || filters.status ? 'Try clearing the filters.' : 'Add your first product, or import many at once from Excel.'} action={canEdit && <Button icon={Plus} onClick={() => setForm({})}>Add product</Button>} />}
        />
      </Card>

      {form && <ProductForm product={form._id ? form : null} categories={categories} onClose={() => setForm(null)} onSaved={() => { setForm(null); reload(); }} />}
      {importing && <ImportModal onClose={() => setImporting(false)} onDone={() => { setImporting(false); reload(); }} />}

      <ConfirmDialog open={!!toDelete} onClose={() => setToDelete(null)} onConfirm={remove} title="Delete product?" confirmLabel="Delete"
        message={toDelete ? `${toDelete.name} will be removed from your catalogue. Past orders keep their details.` : ''} />
      <ConfirmDialog open={bulk === 'delete'} onClose={() => setBulk(null)} onConfirm={() => runBulk({ action: 'delete' })} title={`Delete ${selected.size} products?`} confirmLabel="Delete all"
        message="They will be removed from your catalogue. Past orders keep their details." />
      {bulk === 'more' && <BulkMore categories={categories} onClose={() => setBulk(null)} onRun={runBulk} />}
    </div>
  );
}

function BulkMore({ categories, onClose, onRun }) {
  const [categoryId, setCategoryId] = useState('');
  const [minStock, setMinStock] = useState(null);
  const [busy, setBusy] = useState('');
  const run = async (key, body) => { setBusy(key); try { await onRun(body); onClose(); } catch { /* toast already shown */ } finally { setBusy(''); } };
  return (
    <Modal open onClose={onClose} title="More bulk actions" size="sm">
      <div className="space-y-5">
        <div className="space-y-2">
          <label className="label" htmlFor="bulk-cat">Move to category</label>
          <select id="bulk-cat" className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">Choose a category…</option>
            {categories.filter((c) => !c.parent).map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
          </select>
          <Button variant="outline" loading={busy === 'cat'} disabled={!categoryId} onClick={() => run('cat', { action: 'set_category', categoryId })}>Apply category</Button>
        </div>
        <div className="space-y-2">
          <label className="label">Set low-stock alert level</label>
          <NumberInput value={minStock} onValue={setMinStock} />
          <Button variant="outline" loading={busy === 'min'} disabled={minStock === null} onClick={() => run('min', { action: 'set_min_stock', minStock })}>Apply level</Button>
        </div>
      </div>
    </Modal>
  );
}
