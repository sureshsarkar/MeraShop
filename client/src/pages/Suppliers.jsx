import { useState } from 'react';
import { Pencil, Plus, Trash2, Truck } from 'lucide-react';
import toast from 'react-hot-toast';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { api, errorMessage } from '../lib/api.js';
import { useCan, useDebounce, useDocumentTitle, useFetch } from '../lib/hooks.js';
import { dateText, inr } from '../lib/format.js';
import Button from '../components/ui/Button.jsx';
import Modal, { ConfirmDialog } from '../components/ui/Modal.jsx';
import { Card, DataTable, EmptyState, PageHeader } from '../components/ui/Display.jsx';
import { FilterBar, SearchBox } from '../components/ui/Filters.jsx';
import { Input, Textarea } from '../components/ui/Form.jsx';
import { phoneRule } from './auth/Register.jsx';

const schema = z.object({
  name: z.string().trim().min(1, 'Enter the supplier’s name').max(120),
  phone: phoneRule, contactPerson: z.string().max(120).optional(), email: z.string().trim().refine((v) => !v || z.email().safeParse(v).success, 'Enter a valid email').optional(),
  gstin: z.string().trim().toUpperCase().refine((v) => !v || /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(v), 'Enter a valid 15-character GSTIN').optional(),
  address: z.string().max(400).optional(), notes: z.string().max(600).optional(),
});

export function SupplierForm({ supplier, onClose, onSaved }) {
  const editing = Boolean(supplier?._id);
  const [serverError, setServerError] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { name: supplier?.name || '', phone: supplier?.phone || '', contactPerson: supplier?.business?.contactPerson || '', email: supplier?.business?.email || '', gstin: supplier?.business?.gstin || '', address: supplier?.address || '', notes: supplier?.notes || '' },
  });
  const onSubmit = async (v) => {
    setServerError('');
    const body = { name: v.name, phone: v.phone || undefined, address: v.address || undefined, notes: v.notes || undefined, business: { contactPerson: v.contactPerson || undefined, email: v.email || undefined, gstin: v.gstin || undefined } };
    try {
      const res = editing ? await api.patch(`/suppliers/${supplier._id}`, body) : await api.post('/suppliers', body);
      toast.success(editing ? 'Supplier updated.' : 'Supplier added.');
      onSaved(res.data);
    } catch (e) { setServerError(errorMessage(e)); }
  };
  return (
    <Modal open onClose={onClose} size="md" title={editing ? 'Edit supplier' : 'Add supplier'}
      footer={<><Button variant="outline" onClick={onClose} disabled={isSubmitting}>Cancel</Button><Button loading={isSubmitting} onClick={handleSubmit(onSubmit)}>Save</Button></>}>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {serverError && <p className="rounded-xl bg-danger-soft px-3 py-2.5 text-sm text-red-800" role="alert">{serverError}</p>}
        <Input label="Supplier / company name" required autoFocus error={errors.name} {...register('name')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Phone" type="tel" inputMode="tel" error={errors.phone} {...register('phone')} />
          <Input label="Contact person" error={errors.contactPerson} {...register('contactPerson')} />
          <Input label="Email" type="email" error={errors.email} {...register('email')} />
          <Input label="GSTIN" error={errors.gstin} {...register('gstin')} />
        </div>
        <Input label="Address" error={errors.address} {...register('address')} />
        <Textarea label="Notes" rows={2} error={errors.notes} {...register('notes')} />
      </form>
    </Modal>
  );
}

export default function Suppliers() {
  useDocumentTitle('Suppliers');
  const canManage = useCan('manage_purchases');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [form, setForm] = useState(null);
  const [toDelete, setToDelete] = useState(null);
  const q = useDebounce(search);
  const { data, meta, loading, error, reload } = useFetch(() => api.get('/suppliers', { params: { search: q || undefined, page, limit: 20 } }), [q, page]);

  const remove = async () => {
    try { await api.delete(`/suppliers/${toDelete._id}`); toast.success('Supplier removed.'); reload(); } catch (e) { toast.error(errorMessage(e)); throw e; }
  };

  const columns = [
    { key: 'name', header: 'Supplier', render: (s) => <span><b className="block">{s.name}</b>{s.business?.contactPerson && <span className="text-xs text-muted">{s.business.contactPerson}</span>}</span> },
    { key: 'phone', header: 'Phone', render: (s) => s.phone || '—' },
    { key: 'balancePaise', header: 'You owe', align: 'right', render: (s) => (s.balancePaise > 0 ? <b className="text-danger">{inr(s.balancePaise)}</b> : <span className="text-muted">—</span>) },
    { key: 'createdAt', header: 'Added', render: (s) => dateText(s.createdAt) },
    ...(canManage ? [{
      key: 'x', header: '', align: 'right', render: (s) => (
        <span className="inline-flex gap-1">
          <button type="button" className="icon-btn h-9 w-9" aria-label={`Edit ${s.name}`} onClick={() => setForm(s)}><Pencil className="h-4 w-4" /></button>
          <button type="button" className="icon-btn h-9 w-9 hover:text-danger" aria-label={`Remove ${s.name}`} onClick={() => setToDelete(s)}><Trash2 className="h-4 w-4" /></button>
        </span>
      ),
    }] : []),
  ];

  return (
    <div>
      <PageHeader title="Suppliers" subtitle="Who you buy from, and what you still owe them." actions={canManage && <Button icon={Plus} onClick={() => setForm({})}>Add supplier</Button>} />
      <Card padded={false}>
        <FilterBar><SearchBox className="min-w-[200px] flex-1" value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Name or phone" /></FilterBar>
        <DataTable columns={columns} rows={data} loading={loading} error={error} onRetry={reload} meta={meta} onPage={setPage}
          empty={<EmptyState icon={Truck} title="No suppliers yet" message="Add the wholesalers and distributors you buy stock from." action={canManage && <Button icon={Plus} onClick={() => setForm({})}>Add supplier</Button>} />} />
      </Card>
      {form && <SupplierForm supplier={form} onClose={() => setForm(null)} onSaved={() => { setForm(null); reload(); }} />}
      <ConfirmDialog open={!!toDelete} onClose={() => setToDelete(null)} onConfirm={remove} title="Remove supplier?" confirmLabel="Remove"
        message={toDelete ? (toDelete.balancePaise > 0 ? `You still owe ${toDelete.name} ${inr(toDelete.balancePaise)}. Pay that first.` : `${toDelete.name} will be removed. Past purchases stay in your records.`) : ''} />
    </div>
  );
}
