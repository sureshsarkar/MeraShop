import { useMemo } from 'react';
import { AlertTriangle, Check, Mic, PackagePlus, Trash2 } from 'lucide-react';
import { problemsOf, withProduct, withQuantity } from '../../lib/voice/index.js';
import { inr, toPaise, toRupees, num } from '../../lib/format.js';
import { UNIT_LABELS, unitAllowsDecimal } from '../../lib/constants.js';
import NumberInput from '../../components/ui/NumberInput.jsx';
import SearchSelect from '../../components/ui/SearchSelect.jsx';

export const productOption = (p) => ({ value: p._id, label: p.name, hint: `${num(p.stock)} ${UNIT_LABELS[p.unit] || p.unit} in stock · ${inr(p.sellingPricePaise)}/${UNIT_LABELS[p.unit] || p.unit}`, search: `${(p.aliases || []).join(' ')} ${p.sku || ''} ${p.barcode || ''}`, product: p });

/** One editable bill line. Voice lines arrive with `notes` that must be acknowledged and `problems` that must be fixed. */
export default function BillLine({ line, products, ctx, allowOverride, canCreateProduct, onChange, onRemove, onCreateProduct }) {
  const options = useMemo(() => products.map(productOption), [products]);
  const problems = problemsOf(line, ctx);
  const unit = line.product?.unit;
  const blocked = problems.length > 0;
  const needsConfirm = !blocked && line.notes?.length > 0 && !line.acknowledged;

  // The matched product is usually in `alternatives` too; only other products are worth suggesting.
  const others = (line.alternatives || []).filter((p) => p._id !== line.product?._id).slice(0, 4);

  const choose = (option) => { if (option) onChange(withProduct(line, option.product)); };

  const setQuantity = (quantity) => onChange({ ...withQuantity(line, quantity ?? 0), quantity: quantity ?? 0 });
  const setAmount = (rupees) => {
    const amountPaise = toPaise(rupees ?? 0);
    onChange({ ...line, amountPaise, unitPricePaise: line.quantity ? amountPaise / line.quantity : amountPaise, priceSource: 'spoken', rateConflict: undefined });
  };

  const tone = blocked ? 'border-danger/40 bg-danger-soft/40' : needsConfirm ? 'border-warning/50 bg-warning-soft/50' : 'border-slate-100 bg-white';

  return (
    <li className={`rounded-2xl border p-3 ${tone}`}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          {line.product ? (
            <p className="flex items-center gap-1.5 truncate font-semibold">
              {line.voice && <Mic className="h-3.5 w-3.5 shrink-0 text-brand-500" aria-label="Added by voice" />}
              <span className="truncate">{line.product.name}</span>
            </p>
          ) : (
            <p className="mb-1 text-sm font-semibold text-danger">Not found: “{line.spokenName || '—'}”</p>
          )}
          {line.product && <p className="text-xs text-muted">{num(line.product.stock)} {UNIT_LABELS[unit]} in stock · catalogue {inr(line.product.sellingPricePaise)}/{UNIT_LABELS[unit]}</p>}
        </div>
        <button type="button" onClick={onRemove} className="icon-btn -mr-1 -mt-1 h-9 w-9 text-muted hover:text-danger" aria-label={`Remove ${line.name || 'line'}`}><Trash2 className="h-4 w-4" /></button>
      </div>

      {(!line.product || others.length > 0) && (
        <div className="mt-2 space-y-2">
          {others.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-muted">Did you mean:</span>
              {others.map((p) => (
                <button key={p._id} type="button" onClick={() => onChange(withProduct(line, p))} className="rounded-full border border-brand-200 bg-white px-2.5 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-50">{p.name}</button>
              ))}
            </div>
          )}
          {!line.product && (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <div className="flex-1"><SearchSelect placeholder="Choose the right product…" options={options} value={null} onChange={choose} clearable={false} /></div>
              {canCreateProduct && (
                <button type="button" onClick={() => onCreateProduct(line)} className="btn btn-secondary btn-sm"><PackagePlus className="h-4 w-4" /> Add as new product</button>
              )}
            </div>
          )}
        </div>
      )}

      {line.product && (
        <div className="mt-2.5 grid grid-cols-[1fr_1fr_auto] items-end gap-2">
          <div>
            <label className="label !mb-1">Quantity ({UNIT_LABELS[unit]})</label>
            <NumberInput value={line.quantity} onValue={setQuantity} decimals={unitAllowsDecimal(unit)} aria-label={`Quantity of ${line.product.name}`} />
          </div>
          <div>
            <label className="label !mb-1">Amount (₹){line.priceSource === 'spoken' ? ' · custom' : ''}</label>
            <NumberInput value={line.amountPaise ? toRupees(line.amountPaise) : line.amountPaise === 0 ? 0 : null} onValue={setAmount} readOnly={!allowOverride} aria-label={`Amount for ${line.product.name}`} aria-invalid={Boolean(line.rateConflict)} className={line.rateConflict ? 'ring-2 ring-danger' : undefined} />
          </div>
          <p className="pb-3 text-right text-xs text-muted">{line.quantity > 0 ? `${inr(Math.round(line.amountPaise / line.quantity))}/${UNIT_LABELS[unit]}` : ''}</p>
        </div>
      )}

      {line.info?.length > 0 && !blocked && <p className="mt-1.5 text-xs text-muted">{line.info.join(' · ')}</p>}

      {problems.map((p) => (
        <p key={p.code} className="mt-2 flex items-start gap-1.5 text-xs font-medium text-danger" role="alert"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{p.message}</p>
      ))}

      {!blocked && line.notes?.length > 0 && (
        <div className={`mt-2 rounded-lg px-2.5 py-2 text-xs ${line.acknowledged ? 'bg-slate-50 text-slate-600' : 'bg-white text-amber-900 ring-1 ring-warning/40'}`}>
          {line.notes.map((n) => <p key={n.code}>{n.message}</p>)}
          {!line.acknowledged && (
            <button type="button" onClick={() => onChange({ ...line, acknowledged: true })} className="mt-1.5 inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-brand-600 px-3 font-semibold text-white"><Check className="h-3.5 w-3.5" /> This is correct</button>
          )}
        </div>
      )}
    </li>
  );
}
