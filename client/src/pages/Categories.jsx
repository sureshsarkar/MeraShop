import { useState } from 'react';
import { ChevronRight, CornerDownRight, Pencil, Plus, Tags, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, errorMessage } from '../lib/api.js';
import { useDocumentTitle, useFetch } from '../lib/hooks.js';
import Button from '../components/ui/Button.jsx';
import Modal, { ConfirmDialog } from '../components/ui/Modal.jsx';
import { Card, EmptyState, ErrorState, PageHeader, TableSkeleton } from '../components/ui/Display.jsx';
import { Input } from '../components/ui/Form.jsx';

export default function Categories() {
  useDocumentTitle('Categories');
  const { data, loading, error, reload } = useFetch(() => api.get('/categories'), []);
  const [editing, setEditing] = useState(null); // { id?, name, parentId? }
  const [toDelete, setToDelete] = useState(null);
  const list = data || [];
  const roots = list.filter((c) => !c.parent);
  const childrenOf = (id) => list.filter((c) => String(c.parent) === String(id));

  const remove = async () => {
    try { await api.delete(`/categories/${toDelete._id}`); toast.success('Category deleted.'); reload(); } catch (e) { toast.error(errorMessage(e)); throw e; }
  };

  const row = (c, child = false) => (
    <li key={c._id} className={`flex items-center gap-3 px-4 py-3 sm:px-5 ${child ? 'bg-slate-50/60 pl-10 sm:pl-12' : ''}`}>
      {child ? <CornerDownRight className="h-4 w-4 shrink-0 text-muted" /> : <ChevronRight className="h-4 w-4 shrink-0 text-brand-500" />}
      <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{c.name}</span><span className="text-xs text-muted">{c.productCount} product{c.productCount === 1 ? '' : 's'}</span></span>
      {!child && <Button size="sm" variant="ghost" icon={Plus} onClick={() => setEditing({ name: '', parentId: c._id })}>Subcategory</Button>}
      <button type="button" className="icon-btn h-9 w-9" aria-label={`Rename ${c.name}`} onClick={() => setEditing({ id: c._id, name: c.name, parentId: c.parent || undefined })}><Pencil className="h-4 w-4" /></button>
      <button type="button" className="icon-btn h-9 w-9 hover:text-danger" aria-label={`Delete ${c.name}`} onClick={() => setToDelete(c)}><Trash2 className="h-4 w-4" /></button>
    </li>
  );

  return (
    <div>
      <PageHeader title="Categories" subtitle="Group products so they are easy to find and report on." actions={<Button icon={Plus} onClick={() => setEditing({ name: '' })}>Add category</Button>} />
      <Card padded={false}>
        {loading && !data ? <TableSkeleton rows={5} cols={2} /> : error ? <ErrorState message={error} onRetry={reload} /> : roots.length === 0 ? (
          <EmptyState icon={Tags} title="No categories" message="Add categories like Grocery, Dairy or Snacks." action={<Button icon={Plus} onClick={() => setEditing({ name: '' })}>Add category</Button>} />
        ) : (
          <ul className="divide-y divide-slate-100">{roots.map((c) => [row(c), ...childrenOf(c._id).map((s) => row(s, true))])}</ul>
        )}
      </Card>
      {editing && <CategoryForm initial={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
      <ConfirmDialog open={!!toDelete} onClose={() => setToDelete(null)} onConfirm={remove} title="Delete category?" confirmLabel="Delete"
        message={toDelete ? (toDelete.productCount ? `${toDelete.name} still has ${toDelete.productCount} product(s). Move them to another category first.` : `${toDelete.name} will be deleted.`) : ''} />
    </div>
  );
}

function CategoryForm({ initial, onClose, onSaved }) {
  const [name, setName] = useState(initial.name);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const save = async (e) => {
    e?.preventDefault();
    if (!name.trim()) { setError('Enter a name.'); return; }
    setSaving(true);
    setError('');
    try {
      const body = { name: name.trim(), parentId: initial.parentId || undefined };
      if (initial.id) await api.patch(`/categories/${initial.id}`, body); else await api.post('/categories', body);
      toast.success('Saved.');
      onSaved();
    } catch (err) { setError(errorMessage(err)); } finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} size="sm" title={initial.id ? 'Rename category' : initial.parentId ? 'Add subcategory' : 'Add category'}
      footer={<><Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button><Button loading={saving} onClick={save}>Save</Button></>}>
      <form onSubmit={save} className="space-y-3">
        {error && <p className="rounded-xl bg-danger-soft px-3 py-2.5 text-sm text-red-800" role="alert">{error}</p>}
        <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={80} />
      </form>
    </Modal>
  );
}
