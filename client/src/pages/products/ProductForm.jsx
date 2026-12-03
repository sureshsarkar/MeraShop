import { useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ImagePlus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import Modal from '../../components/ui/Modal.jsx';
import Button from '../../components/ui/Button.jsx';
import { Field, Input, Select, Textarea } from '../../components/ui/Form.jsx';
import NumberInput from '../../components/ui/NumberInput.jsx';
import { UNITS, unitAllowsDecimal } from '../../lib/constants.js';
import { toPaise, toRupees } from '../../lib/format.js';
import { api, errorMessage, fileUrl } from '../../lib/api.js';
import { useSettings } from '../../lib/hooks.js';

const schema = z.object({
  name: z.string().trim().min(1, 'Enter the product name').max(160),
  aliases: z.string().optional(),
  sku: z.string().trim().max(60).optional(),
  barcode: z.string().trim().max(60).optional(),
  categoryId: z.string().optional(),
  subcategoryId: z.string().optional(),
  unit: z.string(),
  purchase: z.number({ error: 'Enter a number' }).min(0).nullable().optional(),
  selling: z.number({ error: 'Enter the selling price' }).min(0, 'Price cannot be negative'),
  taxRate: z.number().min(0).max(100).nullable().optional(),
  stock: z.number().min(0).nullable().optional(),
  minStock: z.number().min(0).nullable().optional(),
  description: z.string().max(1000).optional(),
  status: z.enum(['active', 'inactive']),
});

/** Add / edit a product. Opening stock is only editable when creating: afterwards use Inventory so every change is logged. */
export default function ProductForm({ product, categories, onClose, onSaved }) {
  const editing = Boolean(product);
  const settings = useSettings();
  const [image, setImage] = useState(product?.imageUrl || '');
  const [file, setFile] = useState(null);
  const [serverError, setServerError] = useState('');
  const fileInput = useRef(null);
  const roots = categories.filter((c) => !c.parent);

  const { register, control, handleSubmit, watch, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      name: product?.name || '', aliases: (product?.aliases || []).join(', '), sku: product?.sku || '', barcode: product?.barcode || '',
      categoryId: product?.category?._id || product?.category || '', subcategoryId: product?.subcategory?._id || product?.subcategory || '',
      unit: product?.unit || 'piece', purchase: product ? toRupees(product.purchasePricePaise) : null, selling: product ? toRupees(product.sellingPricePaise) : null,
      taxRate: product?.taxRate ?? null, stock: editing ? null : 0, minStock: product ? product.minStock : settings?.stock?.defaultMinStock ?? 5,
      description: product?.description || '', status: product?.status || 'active',
    },
  });
  const unit = watch('unit');
  const categoryId = watch('categoryId');
  const subcategories = categories.filter((c) => c.parent && String(c.parent) === String(categoryId));

  const onSubmit = async (v) => {
    setServerError('');
    const body = {
      name: v.name, aliases: (v.aliases || '').split(',').map((a) => a.trim()).filter(Boolean), sku: v.sku || null, barcode: v.barcode || null,
      categoryId: v.categoryId || null, subcategoryId: v.subcategoryId || null, unit: v.unit,
      purchasePricePaise: toPaise(v.purchase ?? 0), sellingPricePaise: toPaise(v.selling),
      taxRate: v.taxRate ?? null, minStock: v.minStock ?? 0, description: v.description || null, status: v.status,
      ...(editing ? {} : { stock: v.stock ?? 0 }),
    };
    try {
      const res = editing ? await api.patch(`/products/${product._id}`, body) : await api.post('/products', body);
      let saved = res.data;
      if (file) {
        const form = new FormData();
        form.append('image', file);
        try { saved = (await api.post(`/products/${saved._id}/image`, form)).data; } catch (e) { toast.error(`Product saved, but the picture failed: ${errorMessage(e)}`); }
      }
      toast.success(editing ? 'Product updated.' : 'Product added.');
      onSaved(saved);
    } catch (e) {
      setServerError(errorMessage(e));
    }
  };

  const pick = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > 3 * 1024 * 1024) { toast.error('Picture is too big. Use one under 3 MB.'); return; }
    setFile(f);
    setImage(URL.createObjectURL(f));
  };

  return (
    <Modal
      open onClose={onClose} size="lg" title={editing ? 'Edit product' : 'Add product'}
      footer={<><Button variant="outline" onClick={onClose} disabled={isSubmitting}>Cancel</Button><Button loading={isSubmitting} onClick={handleSubmit(onSubmit)}>{editing ? 'Save changes' : 'Add product'}</Button></>}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {serverError && <p className="rounded-xl bg-danger-soft px-3 py-2.5 text-sm text-red-800" role="alert">{serverError}</p>}

        <div className="flex items-center gap-4">
          <button type="button" onClick={() => fileInput.current?.click()} className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50 text-muted hover:border-brand-300" aria-label="Choose product picture">
            {image ? <img src={file ? image : fileUrl(image)} alt="" className="h-full w-full object-cover" /> : <ImagePlus className="h-6 w-6" />}
          </button>
          <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={pick} />
          <div className="flex-1"><Input label="Product name" required error={errors.name} {...register('name')} autoFocus /></div>
          {image && <button type="button" className="icon-btn" aria-label="Remove picture" onClick={() => { setImage(''); setFile(null); }}><Trash2 className="h-4 w-4" /></button>}
        </div>

        <Input label="Other names (Hindi / Hinglish, comma separated)" placeholder="आटा, aata, gehu ka atta" hint="Voice ordering uses these to recognise the product." error={errors.aliases} {...register('aliases')} />

        <div className="grid gap-4 sm:grid-cols-3">
          <Select label="Sold in" {...register('unit')}>{UNITS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}</Select>
          <Field label="Selling price (₹) per unit" required error={errors.selling}>
            <Controller control={control} name="selling" render={({ field }) => <NumberInput value={field.value} onValue={field.onChange} />} />
          </Field>
          <Field label="Purchase price (₹) per unit" error={errors.purchase}>
            <Controller control={control} name="purchase" render={({ field }) => <NumberInput value={field.value} onValue={field.onChange} />} />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          {!editing && (
            <Field label="Opening stock" hint="Stock you have right now" error={errors.stock}>
              <Controller control={control} name="stock" render={({ field }) => <NumberInput value={field.value} onValue={field.onChange} decimals={unitAllowsDecimal(unit)} />} />
            </Field>
          )}
          <Field label="Low-stock alert at" error={errors.minStock}>
            <Controller control={control} name="minStock" render={({ field }) => <NumberInput value={field.value} onValue={field.onChange} decimals={unitAllowsDecimal(unit)} />} />
          </Field>
          {settings?.tax?.enabled && (
            <Field label={`${settings.tax.label || 'GST'} rate (%)`} hint={`Blank = shop default (${settings.tax.defaultRate}%)`} error={errors.taxRate}>
              <Controller control={control} name="taxRate" render={({ field }) => <NumberInput value={field.value} onValue={field.onChange} />} />
            </Field>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Category" {...register('categoryId')}>
            <option value="">Uncategorised</option>
            {roots.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
          </Select>
          <Select label="Subcategory" disabled={!subcategories.length} {...register('subcategoryId')}>
            <option value="">None</option>
            {subcategories.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
          </Select>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="SKU" error={errors.sku} {...register('sku')} />
          <Input label="Barcode" inputMode="numeric" error={errors.barcode} {...register('barcode')} />
        </div>
        <Textarea label="Description" rows={2} error={errors.description} {...register('description')} />
        <Select label="Status" {...register('status')}><option value="active">Active (can be sold)</option><option value="inactive">Inactive (hidden from billing)</option></Select>
      </form>
    </Modal>
  );
}
