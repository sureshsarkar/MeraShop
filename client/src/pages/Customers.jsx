import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Trash2, Users } from 'lucide-react';
import toast from 'react-hot-toast';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { api, errorMessage } from '../lib/api.js';
import { useCan, useDebounce, useDocumentTitle, useFetch } from '../lib/hooks.js';
import { dateText, inr, toPaise } from '../lib/format.js';
import Button from '../components/ui/Button.jsx';
import Modal, { ConfirmDialog } from '../components/ui/Modal.jsx';
import { Card, DataTable, EmptyState, PageHeader } from '../components/ui/Display.jsx';
import { FilterBar, FilterSelect, SearchBox } from '../components/ui/Filters.jsx';
import { Input, Textarea } from '../components/ui/Form.jsx';
import { phoneRule } from './auth/Register.jsx';

const schema = z.object({
  name: z.string().trim().min(1, 'Enter the customer’s name').max(120),
  phone: phoneRule, address: z.string().max(400).optional(), notes: z.string().max(600).optional(),
  opening: z.string().optional().refine((v) => !v || (!Number.isNaN(Number(v)) && Number(v) >= 0), 'Enter a valid amount'),
});

export function CustomerForm({ customer, onClose, onSaved }) {
  const editing = Boolean(customer?._id);
  const [serverError, setServerError] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { name: customer?.name || '', phone: customer?.phone || '', address: customer?.address || '', notes: customer?.notes || '', opening: '' },
  });
  const onSubmit = async (v) => {
    setServerError('');
    try {
      const body = { name: v.name, phone: v.phone || undefined, address: v.address || undefined, notes: v.notes || undefined };
      if (!editing && v.opening) body.openingBalancePaise = toPaise(Number(v.opening));
      const res = editing ? await api.patch(`/customers/${customer._id}`, body) : await api.post('/customers', body);
      toast.success(editing ? 'Customer updated.' : 'Customer added.');
      onSaved(res.data);
    } catch (e) { setServerError(errorMessage(e)); }
  };
  return (
    <Modal open onClose={onClose} size="md" title={editing ? 'Edit customer' : 'Add customer'}
      footer={<><Button variant="outline" onClick={onClose} disabled={isSubmitting}>Cancel</Button><Button loading={isSubmitting} onClick={handleSubmit(onSubmit)}>Save</Button></>}>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {serverError && <p className="rounded-xl bg-danger-soft px-3 py-2.5 text-sm text-red-800" role="alert">{serverError}</p>}
        <Input label="Name" required autoFocus error={errors.name} {...register('name')} />
        <Input label="Phone" type="tel" inputMode="tel" error={errors.phone} {...register('phone')} />
        <Input label="Address" error={errors.address} {...register('address')} />
        {!editing && <Input label="Old udhaar balance (₹)" inputMode="decimal" hint="If they already owe you money from before, enter it here." error={errors.opening} {...register('opening')} />}
        <Textarea label="Notes" rows={2} error={errors.notes} {...register('notes')} />
      </form>
    </Modal>
  );
}

export default function Customers() {
  useDocumentTitle('Customers');
  const navigate = useNavigate();
  const canManage = useCan('manage_customers');
  const [search, setSearch] = useState('');
  const [due, setDue] = useState('');
  const [page, setPage] = useState(1);
  const [form, setForm] = useState(null);
  const [toDelete, setToDelete] = useState(null);
  const q = useDebounce(search);
  const { data, meta, loading, error, reload } = useFetch(() => api.get('/customers', { params: { search: q || undefined, due: due || undefined, page, limit: 20 } }), [q, due, page]);

  const remove = async () => {
    try { await api.delete(`/customers/${toDelete._id}`); toast.success('Customer removed.'); reload(); } catch (e) { toast.error(errorMessage(e)); throw e; }
  };

  const columns = [
    { key: 'name', header: 'Customer', render: (c) => <span><b className="block">{c.name}</b><span className="text-xs text-muted">{c.phone || 'No phone'}</span></span> },
    { key: 'totalOrders', header: 'Orders', align: 'right' },
    { key: 'totalPurchasePaise', header: 'Total bought', align: 'right', render: (c) => inr(c.totalPurchasePaise) },
    { key: 'balancePaise', header: 'Udhaar due', align: 'right', render: (c) => (c.balancePaise > 0 ? <b className="text-danger">{inr(c.balancePaise)}</b> : <span className="text-muted">—</span>) },
    { key: 'lastOrderAt', header: 'Last order', render: (c) => dateText(c.lastOrderAt) },
    ...(canManage ? [{ key: 'x', header: '', align: 'right', render: (c) => <button type="button" className="icon-btn h-9 w-9 hover:text-danger" aria-label={`Remove ${c.name}`} onClick={(e) => { e.stopPropagation(); setToDelete(c); }}><Trash2 className="h-4 w-4" /></button> }] : []),
  ];

  return (
    <div>
      <PageHeader title="Customers" subtitle="People you sell to, and what they owe." actions={canManage && <Button icon={Plus} onClick={() => setForm({})}>Add customer</Button>} />
      <Card padded={false}>
        <FilterBar>
          <SearchBox className="min-w-[200px] flex-1" value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Name or phone" />
          <FilterSelect label="Show" value={due} onChange={(v) => { setDue(v); setPage(1); }} options={[{ value: '', label: 'All customers' }, { value: 'true', label: 'Owing money' }]} />
        </FilterBar>
        <DataTable columns={columns} rows={data} loading={loading} error={error} onRetry={reload} meta={meta} onPage={setPage}
          onRowClick={canManage ? (c) => navigate(`/customers/${c._id}`) : undefined}
          empty={<EmptyState icon={Users} title="No customers yet" message="Customers are added when you name them on a bill, or you can add them here." action={canManage && <Button icon={Plus} onClick={() => setForm({})}>Add customer</Button>} />} />
      </Card>
      {form && <CustomerForm customer={form} onClose={() => setForm(null)} onSaved={() => { setForm(null); reload(); }} />}
      <ConfirmDialog open={!!toDelete} onClose={() => setToDelete(null)} onConfirm={remove} title="Remove customer?" confirmLabel="Remove"
        message={toDelete ? (toDelete.balancePaise > 0 ? `${toDelete.name} still owes ${inr(toDelete.balancePaise)}. Collect or settle that first.` : `${toDelete.name} will be removed. Their past bills stay in your records.`) : ''} />
    </div>
  );
}
