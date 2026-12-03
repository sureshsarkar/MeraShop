import { useState } from 'react';
import { useSelector } from 'react-redux';
import { KeyRound, Pencil, Plus, ShieldCheck, UserCog } from 'lucide-react';
import toast from 'react-hot-toast';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { api, errorMessage } from '../lib/api.js';
import { useDocumentTitle, useFetch } from '../lib/hooks.js';
import { dateTimeText } from '../lib/format.js';
import { PERMISSION_LABELS, ROLES, roleLabel } from '../lib/constants.js';
import Button from '../components/ui/Button.jsx';
import Modal from '../components/ui/Modal.jsx';
import { Badge, Card, DataTable, EmptyState, PageHeader, Tabs } from '../components/ui/Display.jsx';
import { Input, Select, Switch } from '../components/ui/Form.jsx';
import { passwordRule, phoneRule } from './auth/Register.jsx';

export default function Staff() {
  useDocumentTitle('Staff');
  const me = useSelector((s) => s.auth.user);
  const [tab, setTab] = useState('team');
  const [form, setForm] = useState(null);
  const [resetFor, setResetFor] = useState(null);
  const [ap, setAp] = useState(1);
  const staff = useFetch(() => api.get('/staff'), []);
  const roles = useFetch(() => api.get('/staff/roles'), []);
  const audit = useFetch(() => api.get('/audit-logs', { params: { page: ap, limit: 30 } }), [ap], { enabled: tab === 'activity' });

  const columns = [
    { key: 'name', header: 'Name', render: (u) => <span><b className="block">{u.name}{u._id === me._id && <span className="ml-2 text-xs font-normal text-muted">(you)</span>}</b><span className="text-xs text-muted">{u.email}</span></span> },
    { key: 'role', header: 'Role', render: (u) => <Badge tone={u.role === 'owner' ? 'brand' : 'neutral'}>{roleLabel(u.role)}</Badge> },
    { key: 'active', header: 'Status', render: (u) => <Badge tone={u.active ? 'success' : 'danger'}>{u.active ? 'Active' : 'Switched off'}</Badge> },
    { key: 'lastLoginAt', header: 'Last sign-in', render: (u) => (u.lastLoginAt ? dateTimeText(u.lastLoginAt) : 'Never') },
    { key: 'a', header: '', align: 'right', render: (u) => u.role === 'owner' ? null : (
      <span className="inline-flex gap-1">
        <button type="button" className="icon-btn h-9 w-9" aria-label={`Edit ${u.name}`} onClick={() => setForm(u)}><Pencil className="h-4 w-4" /></button>
        <button type="button" className="icon-btn h-9 w-9" aria-label={`Reset password for ${u.name}`} onClick={() => setResetFor(u)}><KeyRound className="h-4 w-4" /></button>
      </span>
    ) },
  ];
  const auditColumns = [
    { key: 'createdAt', header: 'When', render: (a) => dateTimeText(a.createdAt) },
    { key: 'userName', header: 'Who', render: (a) => a.userName || '—' },
    { key: 'action', header: 'Action', render: (a) => <Badge>{a.action}</Badge> },
    { key: 'summary', header: 'Details', render: (a) => a.summary || '—' },
  ];

  return (
    <div>
      <PageHeader title="Staff" subtitle="Give your team their own sign-in with only the access they need." actions={<Button icon={Plus} onClick={() => setForm({})}>Add staff</Button>} />
      <div className="mb-4"><Tabs value={tab} onChange={setTab} tabs={[{ value: 'team', label: 'Team' }, { value: 'roles', label: 'What each role can do' }, { value: 'activity', label: 'Activity log' }]} /></div>

      {tab === 'team' && <Card padded={false}><DataTable columns={columns} rows={staff.data} loading={staff.loading} error={staff.error} onRetry={staff.reload} empty={<EmptyState icon={UserCog} title="No staff yet" />} /></Card>}

      {tab === 'roles' && (
        <div className="grid gap-4 md:grid-cols-2">
          {ROLES.map((r) => (
            <Card key={r.value} title={r.label} subtitle={r.hint}>
              <ul className="space-y-1.5 text-sm">
                {(roles.data?.[r.value] || []).map((p) => <li key={p} className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-success" />{PERMISSION_LABELS[p] || p}</li>)}
              </ul>
            </Card>
          ))}
        </div>
      )}

      {tab === 'activity' && <Card padded={false}><DataTable columns={auditColumns} rows={audit.data} loading={audit.loading} error={audit.error} onRetry={audit.reload} meta={audit.meta} onPage={setAp} empty={<EmptyState title="No activity yet" />} /></Card>}

      {form && <StaffForm member={form} onClose={() => setForm(null)} onSaved={() => { setForm(null); staff.reload(); }} />}
      {resetFor && <ResetPassword member={resetFor} onClose={() => setResetFor(null)} />}
    </div>
  );
}

const createSchema = z.object({ name: z.string().trim().min(1, 'Enter a name'), email: z.string().trim().pipe(z.email('Enter a valid email')), password: passwordRule, role: z.string(), phone: phoneRule });

function StaffForm({ member, onClose, onSaved }) {
  const editing = Boolean(member._id);
  const [active, setActive] = useState(member.active ?? true);
  const [serverError, setServerError] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(editing ? createSchema.omit({ password: true, email: true }) : createSchema),
    defaultValues: { name: member.name || '', email: member.email || '', phone: member.phone || '', role: member.role || 'cashier', password: '' },
  });
  const onSubmit = async (v) => {
    setServerError('');
    try {
      if (editing) await api.patch(`/staff/${member._id}`, { name: v.name, phone: v.phone || undefined, role: v.role, active });
      else await api.post('/staff', { name: v.name, email: v.email, password: v.password, role: v.role, phone: v.phone || undefined });
      toast.success(editing ? 'Staff member updated.' : 'Staff member added. Share their email and password with them.');
      onSaved();
    } catch (e) { setServerError(errorMessage(e)); }
  };
  return (
    <Modal open onClose={onClose} size="md" title={editing ? 'Edit staff member' : 'Add staff member'}
      footer={<><Button variant="outline" onClick={onClose} disabled={isSubmitting}>Cancel</Button><Button loading={isSubmitting} onClick={handleSubmit(onSubmit)}>Save</Button></>}>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {serverError && <p className="rounded-xl bg-danger-soft px-3 py-2.5 text-sm text-red-800" role="alert">{serverError}</p>}
        <Input label="Name" required autoFocus error={errors.name} {...register('name')} />
        {!editing && <Input label="Email (used to sign in)" required type="email" error={errors.email} {...register('email')} />}
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Role" {...register('role')}>{ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</Select>
          <Input label="Phone" type="tel" error={errors.phone} {...register('phone')} />
        </div>
        {!editing && <Input label="Password" required type="password" autoComplete="new-password" hint="8+ characters, a letter and a number" error={errors.password} {...register('password')} />}
        {editing && <Switch checked={active} onChange={setActive} label="Can sign in" hint="Switch off to stop this person using MeraShop without deleting their history." />}
      </form>
    </Modal>
  );
}

function ResetPassword({ member, onClose }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const check = passwordRule.safeParse(password);
    if (!check.success) { setError(check.error.issues[0].message); return; }
    setBusy(true);
    setError('');
    try { await api.post(`/staff/${member._id}/password`, { password }); toast.success(`Password changed for ${member.name}.`); onClose(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} size="sm" title={`New password for ${member.name}`} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Change password</Button></>}>
      <div className="space-y-3">
        {error && <p className="rounded-xl bg-danger-soft px-3 py-2.5 text-sm text-red-800" role="alert">{error}</p>}
        <Input label="New password" type="password" autoComplete="new-password" autoFocus hint="8+ characters, a letter and a number. They will be signed out everywhere." value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
    </Modal>
  );
}
