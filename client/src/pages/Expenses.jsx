import { useState } from 'react';
import { Pencil, Plus, Trash2, Wallet } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, errorMessage } from '../lib/api.js';
import { useCan, useDebounce, useDocumentTitle, useFetch } from '../lib/hooks.js';
import { dateText, inr, isoDate, toPaise, toRupees } from '../lib/format.js';
import { EXPENSE_CATEGORIES, PAYMENT_METHODS, paymentLabel } from '../lib/constants.js';
import Button from '../components/ui/Button.jsx';
import Modal, { ConfirmDialog } from '../components/ui/Modal.jsx';
import { Badge, Card, DataTable, EmptyState, PageHeader, StatCard } from '../components/ui/Display.jsx';
import { DateInput, FilterBar, FilterSelect, SearchBox } from '../components/ui/Filters.jsx';
import { Field, Input, Select, Textarea } from '../components/ui/Form.jsx';
import NumberInput from '../components/ui/NumberInput.jsx';

export default function Expenses() {
  useDocumentTitle('Expenses');
  const canManage = useCan('manage_expenses');
  const [filters, setFilters] = useState({ search: '', category: '', from: '', to: '' });
  const [page, setPage] = useState(1);
  const [form, setForm] = useState(null);
  const [toDelete, setToDelete] = useState(null);
  const q = useDebounce(filters.search);
  const set = (k) => (v) => { setFilters((f) => ({ ...f, [k]: v })); setPage(1); };
  const { data, meta, loading, error, reload } = useFetch(
    () => api.get('/expenses', { params: { search: q || undefined, category: filters.category || undefined, from: filters.from || undefined, to: filters.to || undefined, page, limit: 20 } }),
    [q, filters.category, filters.from, filters.to, page],
  );

  const remove = async () => {
    try { await api.delete(`/expenses/${toDelete._id}`); toast.success('Expense deleted.'); reload(); } catch (e) { toast.error(errorMessage(e)); throw e; }
  };

  const columns = [
    { key: 'date', header: 'Date', render: (x) => dateText(x.date) },
    { key: 'title', header: 'Expense', render: (x) => <span><b className="block">{x.title}</b>{x.notes && <span className="text-xs text-muted">{x.notes}</span>}</span> },
    { key: 'category', header: 'Category', render: (x) => <Badge tone="brand">{x.category}</Badge> },
    { key: 'paymentMethod', header: 'Paid by', render: (x) => paymentLabel(x.paymentMethod) },
    { key: 'amountPaise', header: 'Amount', align: 'right', render: (x) => <b>{inr(x.amountPaise)}</b> },
    ...(canManage ? [{
      key: 'a', header: '', align: 'right', render: (x) => (
        <span className="inline-flex gap-1">
          <button type="button" className="icon-btn h-9 w-9" aria-label={`Edit ${x.title}`} onClick={() => setForm(x)}><Pencil className="h-4 w-4" /></button>
          <button type="button" className="icon-btn h-9 w-9 hover:text-danger" aria-label={`Delete ${x.title}`} onClick={() => setToDelete(x)}><Trash2 className="h-4 w-4" /></button>
        </span>
      ),
    }] : []),
  ];

  return (
    <div>
      <PageHeader title="Expenses" subtitle="Rent, electricity, salaries and other running costs. They reduce your net profit." actions={canManage && <Button icon={Plus} onClick={() => setForm({})}>Add expense</Button>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={Wallet} tone="danger" label="Total (filtered)" value={data ? inr(data.totalPaise) : '…'} />
        {(data?.byCategory || []).slice(0, 3).map((c) => <StatCard key={c.category} icon={Wallet} tone="neutral" label={c.category} value={inr(c.totalPaise)} />)}
      </div>
      <Card padded={false}>
        <FilterBar>
          <SearchBox className="min-w-[200px] flex-1" value={filters.search} onChange={set('search')} placeholder="Search expenses" />
          <FilterSelect label="Category" value={filters.category} onChange={set('category')} options={[{ value: '', label: 'All' }, ...EXPENSE_CATEGORIES.map((c) => ({ value: c, label: c }))]} />
          <DateInput label="From" value={filters.from} onChange={set('from')} />
          <DateInput label="To" value={filters.to} onChange={set('to')} />
        </FilterBar>
        <DataTable columns={columns} rows={data?.items} loading={loading} error={error} onRetry={reload} meta={meta} onPage={setPage}
          empty={<EmptyState icon={Wallet} title="No expenses recorded" message="Add shop rent, electricity, salaries and more to see your true profit." action={canManage && <Button icon={Plus} onClick={() => setForm({})}>Add expense</Button>} />} />
      </Card>
      {form && <ExpenseForm expense={form} onClose={() => setForm(null)} onSaved={() => { setForm(null); reload(); }} />}
      <ConfirmDialog open={!!toDelete} onClose={() => setToDelete(null)} onConfirm={remove} title="Delete expense?" confirmLabel="Delete" message={toDelete ? `${toDelete.title} (${inr(toDelete.amountPaise)}) will be removed from your records.` : ''} />
    </div>
  );
}

function ExpenseForm({ expense, onClose, onSaved }) {
  const editing = Boolean(expense._id);
  const [title, setTitle] = useState(expense.title || '');
  const [category, setCategory] = useState(expense.category || EXPENSE_CATEGORIES[0]);
  const [amount, setAmount] = useState(expense.amountPaise ? toRupees(expense.amountPaise) : null);
  const [date, setDate] = useState(expense.date ? isoDate(new Date(expense.date)) : isoDate());
  const [method, setMethod] = useState(expense.paymentMethod || 'cash');
  const [notes, setNotes] = useState(expense.notes || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    if (!title.trim()) { setError('Enter what the expense was for.'); return; }
    if (!(amount > 0)) { setError('Enter the amount.'); return; }
    setSaving(true);
    setError('');
    try {
      const body = { title: title.trim(), category, amountPaise: toPaise(amount), date, paymentMethod: method, notes: notes.trim() || undefined };
      if (editing) await api.patch(`/expenses/${expense._id}`, body); else await api.post('/expenses', body);
      toast.success('Expense saved.');
      onSaved();
    } catch (e) { setError(errorMessage(e)); } finally { setSaving(false); }
  };

  return (
    <Modal open onClose={onClose} size="sm" title={editing ? 'Edit expense' : 'Add expense'}
      footer={<><Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button><Button loading={saving} onClick={save}>Save</Button></>}>
      <div className="space-y-4">
        {error && <p className="rounded-xl bg-danger-soft px-3 py-2.5 text-sm text-red-800" role="alert">{error}</p>}
        <Input label="What was it for?" required autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. December shop rent" />
        <Select label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>{EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount (₹)" required><NumberInput value={amount} onValue={setAmount} /></Field>
          <Input label="Date" type="date" value={date} max={isoDate()} onChange={(e) => setDate(e.target.value)} />
        </div>
        <Select label="Paid by" value={method} onChange={(e) => setMethod(e.target.value)}>{PAYMENT_METHODS.filter((m) => m.value !== 'credit').map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</Select>
        <Textarea label="Notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
    </Modal>
  );
}
