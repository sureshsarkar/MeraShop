import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { Barcode, CheckCircle2, PauseCircle, Plus, RotateCcw, Search, ShoppingBasket } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, errorMessage } from '../../lib/api.js';
import { useCan, useDebounce, useDocumentTitle, useSettings } from '../../lib/hooks.js';
import { applyCommands, buildIndex, buildLines, isLineReady, makeLine, withProduct } from '../../lib/voice/index.js';
import { computeTotals, taxRateOf } from '../../lib/pricing.js';
import { inr, num, toPaise, toRupees } from '../../lib/format.js';
import { PAYMENT_METHODS, UNIT_LABELS } from '../../lib/constants.js';
import {
  addProduct, clearCart, loadOrder, removeLine, replaceLine, setCustomer, setField, setLines,
} from '../../store/cartSlice.js';
import Button from '../../components/ui/Button.jsx';
import Modal, { ConfirmDialog } from '../../components/ui/Modal.jsx';
import { Card, EmptyState, PageHeader } from '../../components/ui/Display.jsx';
import { Field, Input, Select, Textarea } from '../../components/ui/Form.jsx';
import NumberInput from '../../components/ui/NumberInput.jsx';
import CustomerSelect from '../../components/ui/CustomerSelect.jsx';
import InvoiceModal from '../../components/invoice/InvoiceModal.jsx';
import VoicePanel from './VoicePanel.jsx';
import BillLine from './BillLine.jsx';
import QuickProductModal from './QuickProductModal.jsx';

/** When "change prices" is switched off in Order Settings, a spoken price cannot override the catalogue. */
function catalogueOnly(line) {
  if (!line.product || line.priceSource !== 'spoken') return line;
  const amountPaise = Math.round(line.product.sellingPricePaise * line.quantity);
  return { ...line, amountPaise, unitPricePaise: line.product.sellingPricePaise, priceSource: 'catalogue', info: [...(line.info || []), 'Price changes are off: catalogue price used.'] };
}

export default function NewOrder() {
  useDocumentTitle('New order');
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const settings = useSettings();
  const cart = useSelector((s) => s.cart);
  const canCreateProduct = useCan('manage_products');
  const allowOverride = settings?.orders?.allowPriceOverride !== false;
  const allowCredit = settings?.orders?.allowCreditSales !== false;

  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [lang, setLang] = useState(settings?.language?.voice || 'hi-IN');
  const [serverSpeech, setServerSpeech] = useState(false);
  const [messages, setMessages] = useState([]);
  const [quickFor, setQuickFor] = useState(null);
  const [saving, setSaving] = useState('');
  const [invoice, setInvoice] = useState(null);
  const [held, setHeld] = useState(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [error, setError] = useState('');

  const index = useMemo(() => buildIndex(products), [products]);
  const byId = useMemo(() => new Map(products.map((p) => [p._id, p])), [products]);
  const ctx = useMemo(() => ({ allowNegativeStock: settings?.stock?.allowNegativeStock }), [settings]);

  const loadCatalogue = useCallback(async () => {
    try {
      const res = await api.get('/products', { params: { all: true } });
      setProducts(res.data);
      setLoadError('');
      return res.data;
    } catch (e) {
      setLoadError(errorMessage(e));
      return [];
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCatalogue();
    api.get('/voice/config').then((r) => setServerSpeech(r.data.serverSpeechAvailable)).catch(() => {});
  }, [loadCatalogue]);

  // A bill restored from the previous visit may hold old stock numbers: point every line at the live product.
  const refreshed = useRef(false);
  useEffect(() => {
    if (!products.length || refreshed.current) return;
    refreshed.current = true;
    if (cart.lines.some((l) => l.product)) {
      dispatch(setLines(cart.lines.map((l) => (l.product && byId.get(l.product._id) ? { ...l, product: byId.get(l.product._id) } : l))));
    }
  }, [products, byId, cart.lines, dispatch]);

  // ---- resume a held order -------------------------------------------------------------------------------------------
  const resume = useCallback(async (id) => {
    try {
      const { data: order } = await api.get(`/orders/${id}`);
      const missing = [];
      const lines = order.items.map((item) => {
        const product = byId.get(String(item.product));
        if (!product) { missing.push(item.name); return null; }
        return makeLine({ product, quantity: item.quantity, amountPaise: item.amountPaise, priceSource: item.amountPaise === Math.round(product.sellingPricePaise * item.quantity) ? 'catalogue' : 'spoken' });
      }).filter(Boolean);
      dispatch(loadOrder({ order, lines }));
      if (missing.length) toast.error(`${missing.join(', ')} can no longer be sold and was left out.`);
      else toast.success(`Resumed ${order.orderNumber}`);
    } catch (e) { toast.error(errorMessage(e)); }
  }, [byId, dispatch]);

  useEffect(() => {
    const id = params.get('resume');
    if (id && products.length) { resume(id); setParams({}, { replace: true }); }
  }, [params, products.length, resume, setParams]);

  // ---- bill maths ----------------------------------------------------------------------------------------------------
  const totals = useMemo(() => computeTotals(
    cart.lines.map((l) => ({ amountPaise: l.amountPaise, taxRate: taxRateOf(l.product, settings) })),
    { discountPaise: cart.discountPaise, taxEnabled: settings?.tax?.enabled, taxMode: settings?.tax?.mode, roundOff: settings?.orders?.roundOffTotal },
  ), [cart.lines, cart.discountPaise, settings]);

  const method = cart.paymentMethod;
  const paidPaise = Math.min(cart.paidPaise ?? (method === 'credit' ? 0 : totals.totalPaise), totals.totalPaise);
  const duePaise = totals.totalPaise - paidPaise;
  const hasCustomer = Boolean(cart.customer || cart.customerName.trim() || cart.customerPhone.trim());
  const blockers = [];
  if (!cart.lines.length) blockers.push('Add at least one item.');
  const unready = cart.lines.filter((l) => !isLineReady(l, ctx));
  if (unready.length) blockers.push(`${unready.length} item${unready.length > 1 ? 's need' : ' needs'} your attention (red or yellow lines).`);
  if (duePaise > 0 && !allowCredit) blockers.push('Credit sales are switched off. Collect the full amount.');
  if (duePaise > 0 && allowCredit && !hasCustomer) blockers.push('Choose or enter the customer for the unpaid amount (udhaar).');
  const ready = blockers.length === 0;

  // ---- actions -------------------------------------------------------------------------------------------------------
  const handleVoice = (text) => {
    const built = buildLines(text, products, { index });
    const added = allowOverride ? built.lines : built.lines.map(catalogueOnly);
    let all = [...cart.lines, ...added];
    const notes = [];
    if (built.commands.length) {
      const result = applyCommands(all, built.commands);
      all = result.lines;
      notes.push(...result.messages);
    }
    if (!added.length && !built.commands.length) {
      notes.push({ type: 'warning', text: `I could not find an item in “${text}”. Say the item, quantity and price, for example “आटा 5 किलो 445 रुपये”.` });
    } else if (added.length) {
      notes.push({ type: 'success', text: `Added ${added.length} item${added.length > 1 ? 's' : ''}. Check every line, then confirm the order.` });
    }
    dispatch(setLines(all));
    if (added.length) dispatch(setField({ field: 'source', value: 'voice' }));
    setMessages(notes);
  };

  const addByQuery = async (query) => {
    const q = query.trim();
    if (!q) return false;
    const exact = products.find((p) => p.barcode === q || p.sku === q);
    if (exact) { dispatch(addProduct(exact)); return true; }
    if (/^\d{6,}$/.test(q)) {
      try { const { data } = await api.get('/products/lookup', { params: { code: q } }); dispatch(addProduct(data)); return true; } catch { toast.error(`No product with barcode ${q}.`); return true; }
    }
    return false;
  };

  const payload = () => ({
    items: cart.lines.map((l) => ({ productId: l.product._id, quantity: l.quantity, amountPaise: l.amountPaise })),
    discountPaise: totals.discountPaise,
    customerId: cart.customer?._id,
    customerName: cart.customerName.trim() || undefined,
    customerPhone: cart.customerPhone.trim() || undefined,
    notes: cart.notes.trim() || undefined,
  });

  const submit = async (status) => {
    if (status === 'completed' && !ready) { setError(blockers[0]); return; }
    if (status === 'pending' && (!cart.lines.length || cart.lines.some((l) => !l.product || !(l.quantity > 0)))) { setError('Fix the items first: every line needs a product and a quantity.'); return; }
    setError('');
    setSaving(status);
    try {
      let order = null;
      if (cart.heldOrderId) {
        await api.put(`/orders/${cart.heldOrderId}`, payload());
        if (status === 'completed') {
          order = (await api.post(`/orders/${cart.heldOrderId}/complete`, { customerId: cart.customer?._id, customerName: cart.customerName.trim() || undefined, customerPhone: cart.customerPhone.trim() || undefined, paidPaise, paymentMethod: method })).data;
        }
      } else {
        const body = { ...payload(), status, source: cart.source, clientRequestId: cart.clientRequestId };
        if (status === 'completed') Object.assign(body, { paidPaise, paymentMethod: method });
        order = (await api.post('/orders', body)).data;
      }
      dispatch(clearCart());
      setMessages([]);
      loadCatalogue();
      if (order) setInvoice(order);
      else toast.success('Order put on hold. Resume it from “Held orders”.');
    } catch (e) {
      const text = errorMessage(e);
      setError(text);
      toast.error(text);
      if (e?.response?.status === 409 || e?.response?.status === 400) loadCatalogue(); // stock may have changed
    } finally {
      setSaving('');
    }
  };

  const openHeld = async () => {
    setHeld({ loading: true, rows: [] });
    try { setHeld({ loading: false, rows: (await api.get('/orders', { params: { status: 'pending', limit: 30 } })).data }); } catch (e) { setHeld(null); toast.error(errorMessage(e)); }
  };

  const onQuickCreated = (product) => {
    setProducts((list) => [...list, product].sort((a, b) => a.name.localeCompare(b.name)));
    const line = cart.lines.find((l) => l.key === quickFor.key);
    if (line) {
      const amountPaise = line.amountPaise;
      const withP = withProduct(line, product);
      dispatch(replaceLine(line.quantity > 0 && amountPaise > 0 ? { ...withP, amountPaise, unitPricePaise: amountPaise / line.quantity, priceSource: 'spoken' } : withP));
    }
    setQuickFor(null);
  };

  const summary = (
    <div className="space-y-1.5 text-sm">
      <div className="flex justify-between"><span className="text-muted">Subtotal ({cart.lines.length} item{cart.lines.length === 1 ? '' : 's'})</span><span className="tabular-nums">{inr(totals.subtotalPaise)}</span></div>
      {totals.discountPaise > 0 && <div className="flex justify-between"><span className="text-muted">Discount</span><span className="tabular-nums">− {inr(totals.discountPaise)}</span></div>}
      {totals.taxPaise > 0 && <div className="flex justify-between"><span className="text-muted">{settings?.tax?.label || 'GST'}{settings?.tax?.mode === 'inclusive' ? ' (included)' : ''}</span><span className="tabular-nums">{inr(totals.taxPaise)}</span></div>}
      {totals.roundOffPaise !== 0 && <div className="flex justify-between"><span className="text-muted">Round off</span><span className="tabular-nums">{inr(totals.roundOffPaise, { sign: true })}</span></div>}
      <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-xl font-extrabold"><span>Total</span><span className="tabular-nums text-brand-600">{inr(totals.totalPaise)}</span></div>
    </div>
  );

  return (
    <div className="pb-28 lg:pb-0">
      <PageHeader
        title="New order"
        subtitle={cart.heldOrderId ? 'Editing a held order' : 'Speak or add items, review the bill, then confirm.'}
        actions={(
          <>
            <Button variant="outline" size="sm" icon={PauseCircle} onClick={openHeld}>Held orders</Button>
            {cart.lines.length > 0 && <Button variant="ghost" size="sm" icon={RotateCcw} onClick={() => setConfirmClear(true)}>Clear</Button>}
          </>
        )}
      />

      {loadError && <p className="mb-4 rounded-xl bg-danger-soft px-4 py-3 text-sm text-red-800" role="alert">Could not load your products: {loadError} <button type="button" className="font-semibold underline" onClick={loadCatalogue}>Retry</button></p>}
      {!loading && !loadError && products.length === 0 && (
        <div className="mb-4 rounded-xl bg-warning-soft px-4 py-3 text-sm text-amber-900">
          You have no products yet, so voice orders cannot be matched. <button type="button" className="font-semibold underline" onClick={() => navigate('/products')}>Add your products first</button>.
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-5">
        <div className="space-y-5 lg:col-span-2">
          <VoicePanel lang={lang} onLang={setLang} serverSpeech={serverSpeech} onSubmit={handleVoice} messages={messages} onDismissMessages={() => setMessages([])} busy={loading} />
          <ProductPicker products={products} loading={loading} onAdd={(p) => dispatch(addProduct(p))} onCode={addByQuery} />
        </div>

        <div className="space-y-5 lg:col-span-3">
          <Card title="Bill" subtitle={cart.source === 'voice' ? 'Started by voice — review every line' : undefined} padded={false}>
            {cart.lines.length === 0 ? (
              <EmptyState icon={ShoppingBasket} title="The bill is empty" message="Tap the microphone and say what the customer wants, or search a product on the left." />
            ) : (
              <ul className="space-y-2.5 p-3 sm:p-4">
                {cart.lines.map((line) => (
                  <BillLine
                    key={line.key} line={line} products={products} ctx={ctx} allowOverride={allowOverride}
                    canCreateProduct={canCreateProduct}
                    onChange={(next) => dispatch(replaceLine(next))} onRemove={() => dispatch(removeLine(line.key))} onCreateProduct={setQuickFor}
                  />
                ))}
              </ul>
            )}
          </Card>

          {cart.lines.length > 0 && (
            <Card title="Payment">
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Discount (₹)">
                    <NumberInput value={cart.discountPaise ? toRupees(cart.discountPaise) : null} placeholder="0" onValue={(v) => dispatch(setField({ field: 'discountPaise', value: toPaise(v ?? 0) }))} />
                  </Field>
                  <Select label="Payment method" value={method} onChange={(e) => { dispatch(setField({ field: 'paymentMethod', value: e.target.value })); dispatch(setField({ field: 'paidPaise', value: null })); }}>
                    {PAYMENT_METHODS.filter((m) => m.value !== 'credit' || allowCredit).map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                  </Select>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Amount received (₹)" hint={duePaise > 0 ? undefined : 'Paid in full'}>
                    <NumberInput value={toRupees(paidPaise)} onValue={(v) => dispatch(setField({ field: 'paidPaise', value: toPaise(v ?? 0) }))} />
                  </Field>
                  <div className={`flex flex-col justify-center rounded-xl px-4 py-2.5 ${duePaise > 0 ? 'bg-warning-soft' : 'bg-success-soft'}`}>
                    <span className="text-xs font-semibold text-slate-600">{duePaise > 0 ? 'Balance (udhaar)' : 'Balance'}</span>
                    <span className={`text-lg font-extrabold tabular-nums ${duePaise > 0 ? 'text-amber-800' : 'text-emerald-800'}`}>{inr(duePaise)}</span>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <CustomerSelect value={cart.customer} onChange={(c) => dispatch(setCustomer(c))} label={duePaise > 0 ? 'Customer (required for udhaar)' : 'Customer (optional)'} />
                    {cart.customer?.balancePaise > 0 && <p className="mt-1 text-xs text-amber-800">This customer already owes {inr(cart.customer.balancePaise)}.</p>}
                  </div>
                  {!cart.customer && (
                    <>
                      <Input label="Or type a name" value={cart.customerName} onChange={(e) => dispatch(setField({ field: 'customerName', value: e.target.value }))} placeholder="Walk-in customer" />
                      <Input label="Phone" type="tel" inputMode="tel" value={cart.customerPhone} onChange={(e) => dispatch(setField({ field: 'customerPhone', value: e.target.value }))} placeholder="Optional" />
                    </>
                  )}
                </div>
                <Textarea label="Note" rows={2} value={cart.notes} onChange={(e) => dispatch(setField({ field: 'notes', value: e.target.value }))} placeholder="Optional" />

                <div className="rounded-xl bg-slate-50 p-4">{summary}</div>

                {(error || (!ready && cart.lines.length > 0)) && (
                  <ul className="space-y-1 rounded-xl bg-danger-soft px-4 py-3 text-sm text-red-800" role="alert">
                    {error ? <li>{error}</li> : blockers.map((b) => <li key={b}>• {b}</li>)}
                  </ul>
                )}

                <div className="hidden gap-3 lg:flex">
                  <Button variant="outline" size="lg" icon={PauseCircle} loading={saving === 'pending'} disabled={!!saving} onClick={() => submit('pending')}>Hold</Button>
                  <Button size="lg" icon={CheckCircle2} className="flex-1" loading={saving === 'completed'} disabled={!!saving || !ready} onClick={() => submit('completed')}>
                    Confirm order · {inr(totals.totalPaise)}
                  </Button>
                </div>
              </div>
            </Card>
          )}
        </div>
      </div>

      {/* phones: the total and the confirm button stay in reach */}
      {cart.lines.length > 0 && (
        <div className="no-print fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 px-3 py-3 shadow-pop backdrop-blur lg:hidden">
          <div className="mx-auto flex max-w-xl items-center gap-2">
            <Button variant="outline" icon={PauseCircle} aria-label="Hold order" loading={saving === 'pending'} disabled={!!saving} onClick={() => submit('pending')} />
            <Button className="flex-1" size="lg" loading={saving === 'completed'} disabled={!!saving} onClick={() => submit('completed')}>
              Confirm · {inr(totals.totalPaise)}
            </Button>
          </div>
          {!ready && <p className="mx-auto mt-1.5 max-w-xl text-center text-xs text-danger">{error || blockers[0]}</p>}
        </div>
      )}

      {quickFor && <QuickProductModal key={quickFor.key} line={quickFor} open onClose={() => setQuickFor(null)} onCreated={onQuickCreated} />}

      <ConfirmDialog
        open={confirmClear} onClose={() => setConfirmClear(false)} title="Clear this bill?" confirmLabel="Clear bill"
        message="All items on the bill will be removed. Nothing has been saved yet."
        onConfirm={() => { dispatch(clearCart()); setMessages([]); setError(''); }}
      />

      <Modal open={!!held} onClose={() => setHeld(null)} title="Held orders" subtitle="Orders saved for later. Stock is not reduced until you confirm them.">
        {held?.loading ? <p className="py-6 text-center text-sm text-muted">Loading…</p> : !held?.rows.length ? (
          <EmptyState icon={PauseCircle} title="No held orders" message="Use “Hold” on the bill to save an order for later." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {held.rows.map((o) => (
              <li key={o._id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-semibold">{o.orderNumber} · {inr(o.totalPaise)}</p>
                  <p className="truncate text-xs text-muted">{o.itemCount} items{o.customerName ? ` · ${o.customerName}` : ''}</p>
                </div>
                <Button size="sm" onClick={() => { setHeld(null); resume(o._id); }}>Resume</Button>
              </li>
            ))}
          </ul>
        )}
      </Modal>

      <InvoiceModal
        order={invoice} open={!!invoice} onClose={() => setInvoice(null)} title={invoice ? `Order ${invoice.orderNumber} saved` : ''}
        footer={<><Button variant="outline" onClick={() => navigate(`/orders/${invoice._id}`)}>View order</Button><Button variant="secondary" icon={Plus} onClick={() => setInvoice(null)}>New order</Button></>}
      />
    </div>
  );
}

/** Manual add: type to search the catalogue, or scan a barcode and press Enter. */
function ProductPicker({ products, loading, onAdd, onCode }) {
  const [query, setQuery] = useState('');
  const debounced = useDebounce(query, 150);
  const results = useMemo(() => {
    const q = debounced.trim().toLowerCase();
    if (!q) return [];
    return products.filter((p) => `${p.name} ${(p.aliases || []).join(' ')} ${p.sku || ''} ${p.barcode || ''}`.toLowerCase().includes(q)).slice(0, 8);
  }, [products, debounced]);

  const onKeyDown = async (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (await onCode(query)) { setQuery(''); return; }
    if (results[0]) { onAdd(results[0]); setQuery(''); }
  };

  return (
    <Card title="Add manually" subtitle="Search by name, or scan a barcode" padded>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <input className="input pl-9 pr-10" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onKeyDown} placeholder={loading ? 'Loading products…' : 'Product name, SKU or barcode'} aria-label="Search products" />
        <Barcode className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
      </div>
      {debounced.trim() && (
        <ul className="mt-2 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-100">
          {results.length === 0 ? <li className="px-3 py-3 text-sm text-muted">No product matches “{debounced}”.</li> : results.map((p) => (
            <li key={p._id}>
              <button type="button" disabled={p.stock <= 0} onClick={() => { onAdd(p); setQuery(''); }} className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-brand-50 disabled:opacity-50">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{p.name}</span>
                  <span className="block text-xs text-muted">{p.stock > 0 ? `${num(p.stock)} ${UNIT_LABELS[p.unit]} in stock` : 'Out of stock'}</span>
                </span>
                <span className="shrink-0 text-sm font-bold tabular-nums">{inr(p.sellingPricePaise)}<span className="text-xs font-normal text-muted">/{UNIT_LABELS[p.unit]}</span></span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
