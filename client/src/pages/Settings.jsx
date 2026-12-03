import { useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Download, ImagePlus, Upload } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, downloadFile, errorMessage, fileUrl, TOKEN_KEY } from '../lib/api.js';
import { useCan, useDocumentTitle } from '../lib/hooks.js';
import { setFormatTimeZone } from '../lib/format.js';
import { setSettings, setShop, setUser } from '../store/authSlice.js';
import Button from '../components/ui/Button.jsx';
import Modal from '../components/ui/Modal.jsx';
import { Card, PageHeader, Tabs } from '../components/ui/Display.jsx';
import { Field, Input, Select, Switch, Textarea } from '../components/ui/Form.jsx';
import NumberInput from '../components/ui/NumberInput.jsx';
import { PAYMENT_METHODS } from '../lib/constants.js';
import { passwordRule } from './auth/Register.jsx';

const TIMEZONES = ['Asia/Kolkata', 'Asia/Dubai', 'Asia/Kathmandu', 'Asia/Dhaka', 'Asia/Colombo', 'Asia/Karachi', 'Asia/Singapore', 'Europe/London', 'America/New_York'];

/** Save one section of settings and refresh the app-wide copy. */
function useSectionSave(section) {
  const dispatch = useDispatch();
  const [saving, setSaving] = useState(false);
  const save = async (values) => {
    setSaving(true);
    try {
      const res = await api.patch('/settings', { [section]: values });
      dispatch(setSettings(res.data));
      toast.success('Settings saved.');
    } catch (e) { toast.error(errorMessage(e)); } finally { setSaving(false); }
  };
  return [save, saving];
}

export default function Settings() {
  useDocumentTitle('Settings');
  const canSettings = useCan('manage_settings');
  const [tab, setTab] = useState(canSettings ? 'shop' : 'account');
  const tabs = [
    ...(canSettings ? [{ value: 'shop', label: 'Shop' }, { value: 'invoice', label: 'Invoice' }, { value: 'tax', label: 'Tax' }, { value: 'orders', label: 'Orders & stock' }, { value: 'language', label: 'Language & voice' }, { value: 'alerts', label: 'Alerts' }] : []),
    { value: 'account', label: 'My account' },
    ...(canSettings ? [{ value: 'data', label: 'Backup' }] : []),
  ];
  return (
    <div>
      <PageHeader title="Settings" subtitle="Set MeraShop up the way your shop works." />
      <div className="mb-5"><Tabs value={tab} onChange={setTab} tabs={tabs} /></div>
      <div className="max-w-3xl">
        {tab === 'shop' && <ShopTab />}
        {tab === 'invoice' && <InvoiceTab />}
        {tab === 'tax' && <TaxTab />}
        {tab === 'orders' && <OrdersTab />}
        {tab === 'language' && <LanguageTab />}
        {tab === 'alerts' && <AlertsTab />}
        {tab === 'account' && <AccountTab />}
        {tab === 'data' && <DataTab />}
      </div>
    </div>
  );
}

function ShopTab() {
  const dispatch = useDispatch();
  const shop = useSelector((s) => s.auth.shop);
  const [v, setV] = useState({ name: shop.name || '', address: shop.address || '', phone: shop.phone || '', email: shop.email || '', gstin: shop.gstin || '', timezone: shop.timezone || 'Asia/Kolkata' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const logo = useRef(null);
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }));

  const save = async () => {
    if (!v.name.trim()) { setError('Enter your shop name.'); return; }
    setSaving(true);
    setError('');
    try {
      const res = await api.patch('/shop', { ...v, address: v.address || undefined, phone: v.phone || undefined, email: v.email || '', gstin: v.gstin || '' });
      dispatch(setShop(res.data));
      setFormatTimeZone(res.data.timezone);
      toast.success('Shop details saved.');
    } catch (e) { setError(errorMessage(e)); } finally { setSaving(false); }
  };
  const upload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { toast.error('Logo is too big. Use a picture under 2 MB.'); return; }
    const form = new FormData();
    form.append('image', file);
    try { dispatch(setShop((await api.post('/shop/logo', form)).data)); toast.success('Logo updated.'); } catch (err) { toast.error(errorMessage(err)); }
  };

  return (
    <Card title="Shop profile" subtitle="Printed on every bill.">
      <div className="space-y-4">
        {error && <p className="rounded-xl bg-danger-soft px-3 py-2.5 text-sm text-red-800" role="alert">{error}</p>}
        <div className="flex items-center gap-4">
          <button type="button" onClick={() => logo.current?.click()} className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50 text-muted hover:border-brand-300" aria-label="Change logo">
            {shop.logoUrl ? <img src={fileUrl(shop.logoUrl)} alt="Shop logo" className="h-full w-full object-contain" /> : <ImagePlus className="h-6 w-6" />}
          </button>
          <input ref={logo} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={upload} />
          <p className="text-sm text-muted">Shop logo (shown on invoices).<br />PNG or JPG, under 2 MB.</p>
        </div>
        <Input label="Shop name" required value={v.name} onChange={set('name')} />
        <Textarea label="Address" rows={2} value={v.address} onChange={set('address')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Phone" type="tel" value={v.phone} onChange={set('phone')} />
          <Input label="Email" type="email" value={v.email} onChange={set('email')} />
          <Input label="GSTIN" value={v.gstin} onChange={set('gstin')} hint="Optional. 15 characters." />
          <Select label="Time zone" value={v.timezone} onChange={set('timezone')}>{TIMEZONES.map((z) => <option key={z}>{z}</option>)}</Select>
        </div>
        <div className="flex justify-end"><Button loading={saving} onClick={save}>Save shop details</Button></div>
      </div>
    </Card>
  );
}

function InvoiceTab() {
  const s = useSelector((st) => st.auth.settings.invoice);
  const [v, setV] = useState({ ...s });
  const [save, saving] = useSectionSave('invoice');
  return (
    <Card title="Invoice & printing">
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Invoice number prefix" value={v.prefix} maxLength={10} onChange={(e) => setV({ ...v, prefix: e.target.value })} hint="e.g. INV → INV-000123" />
          <Input label="Order number prefix" value={v.orderPrefix} maxLength={10} onChange={(e) => setV({ ...v, orderPrefix: e.target.value })} />
          <Select label="Default bill size" value={v.layout} onChange={(e) => setV({ ...v, layout: e.target.value })}><option value="thermal">Thermal receipt</option><option value="a4">A4 invoice</option></Select>
          <Select label="Thermal paper width" value={v.thermalWidth} onChange={(e) => setV({ ...v, thermalWidth: Number(e.target.value) })}><option value={80}>80 mm</option><option value={58}>58 mm</option></Select>
        </div>
        <Textarea label="Footer message" rows={2} value={v.footerNote} onChange={(e) => setV({ ...v, footerNote: e.target.value })} />
        <Textarea label="Terms & conditions" rows={3} value={v.terms || ''} onChange={(e) => setV({ ...v, terms: e.target.value })} />
        <Switch checked={v.showLogo} onChange={(x) => setV({ ...v, showLogo: x })} label="Show logo on invoice" />
        <div className="flex justify-end"><Button loading={saving} onClick={() => save({ prefix: v.prefix.trim() || 'INV', orderPrefix: v.orderPrefix.trim() || 'ORD', footerNote: v.footerNote, terms: v.terms || '', showLogo: v.showLogo, layout: v.layout, thermalWidth: v.thermalWidth })}>Save invoice settings</Button></div>
      </div>
    </Card>
  );
}

function TaxTab() {
  const s = useSelector((st) => st.auth.settings.tax);
  const [v, setV] = useState({ ...s });
  const [save, saving] = useSectionSave('tax');
  return (
    <Card title="Tax (GST)" subtitle="Leave off if your shop does not charge tax on bills.">
      <div className="space-y-4">
        <Switch checked={v.enabled} onChange={(x) => setV({ ...v, enabled: x })} label="Charge tax on bills" />
        {v.enabled && (
          <div className="grid gap-4 sm:grid-cols-3">
            <Input label="Tax name" value={v.label} maxLength={12} onChange={(e) => setV({ ...v, label: e.target.value })} />
            <Field label="Default rate (%)" hint="Used when a product has no rate of its own"><NumberInput value={v.defaultRate} onValue={(x) => setV({ ...v, defaultRate: Math.min(x ?? 0, 100) })} /></Field>
            <Select label="Prices are" value={v.mode} onChange={(e) => setV({ ...v, mode: e.target.value })}><option value="exclusive">Without tax (tax added on top)</option><option value="inclusive">With tax included</option></Select>
          </div>
        )}
        <p className="text-xs text-muted">Currency is Indian Rupee (₹) with Indian number formatting.</p>
        <div className="flex justify-end"><Button loading={saving} onClick={() => save({ enabled: v.enabled, label: v.label.trim() || 'GST', defaultRate: v.defaultRate, mode: v.mode })}>Save tax settings</Button></div>
      </div>
    </Card>
  );
}

function OrdersTab() {
  const { orders, stock } = useSelector((st) => st.auth.settings);
  const dispatch = useDispatch();
  const [o, setO] = useState({ ...orders });
  const [k, setK] = useState({ ...stock });
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      const res = await api.patch('/settings', { orders: o, stock: { allowNegativeStock: k.allowNegativeStock, defaultMinStock: k.defaultMinStock, updateCostOnPurchase: k.updateCostOnPurchase } });
      dispatch(setSettings(res.data));
      toast.success('Settings saved.');
    } catch (e) { toast.error(errorMessage(e)); } finally { setSaving(false); }
  };
  return (
    <Card title="Orders & stock rules">
      <div className="space-y-2 divide-y divide-slate-100">
        <Switch checked={o.allowCreditSales} onChange={(x) => setO({ ...o, allowCreditSales: x })} label="Allow credit (udhaar) sales" hint="Let customers take goods now and pay later." />
        <Switch checked={o.allowPriceOverride} onChange={(x) => setO({ ...o, allowPriceOverride: x })} label="Allow changing prices on a bill" hint="Needed for voice orders where you say a custom price." />
        <Switch checked={o.allowCancelCompleted} onChange={(x) => setO({ ...o, allowCancelCompleted: x })} label="Allow cancelling completed orders" />
        <Switch checked={o.roundOffTotal} onChange={(x) => setO({ ...o, roundOffTotal: x })} label="Round bill total to the nearest rupee" />
        <Switch checked={k.allowNegativeStock} onChange={(x) => setK({ ...k, allowNegativeStock: x })} label="Allow selling more than the stock you have" hint="Off by default: stock can never go below zero." />
        <Switch checked={k.updateCostOnPurchase} onChange={(x) => setK({ ...k, updateCostOnPurchase: x })} label="Update product cost price on every purchase" />
        <div className="grid gap-4 pt-4 sm:grid-cols-2">
          <Select label="Default payment method" value={o.defaultPaymentMethod} onChange={(e) => setO({ ...o, defaultPaymentMethod: e.target.value })}>{PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</Select>
          <Field label="Default low-stock alert level"><NumberInput value={k.defaultMinStock} onValue={(x) => setK({ ...k, defaultMinStock: x ?? 0 })} /></Field>
        </div>
      </div>
      <div className="mt-4 flex justify-end"><Button loading={saving} onClick={save}>Save rules</Button></div>
    </Card>
  );
}

function LanguageTab() {
  const s = useSelector((st) => st.auth.settings.language);
  const [v, setV] = useState({ ...s });
  const [save, saving] = useSectionSave('language');
  return (
    <Card title="Language & voice">
      <div className="space-y-4">
        <Select label="App language" value={v.ui} onChange={(e) => setV({ ...v, ui: e.target.value })} hint="Menus and main buttons. Product names always stay as you typed them."><option value="en">English</option><option value="hi">हिन्दी (Hindi)</option></Select>
        <Select label="Voice order language" value={v.voice} onChange={(e) => setV({ ...v, voice: e.target.value })} hint="Which language the microphone listens for by default. Hinglish works best with Hindi."><option value="hi-IN">Hindi / Hinglish</option><option value="en-IN">English (India)</option></Select>
        <div className="flex justify-end"><Button loading={saving} onClick={() => save(v)}>Save language</Button></div>
      </div>
    </Card>
  );
}

function AlertsTab() {
  const s = useSelector((st) => st.auth.settings.notifications);
  const [v, setV] = useState({ ...s });
  const [save, saving] = useSectionSave('notifications');
  const row = (key, label, hint) => <Switch key={key} checked={v[key]} onChange={(x) => setV({ ...v, [key]: x })} label={label} hint={hint} />;
  return (
    <Card title="Alerts" subtitle="Choose which notifications you want.">
      <div className="divide-y divide-slate-100">
        {row('lowStock', 'Low stock')}
        {row('outOfStock', 'Out of stock')}
        {row('fastSelling', 'Fast-selling products')}
        {row('stockAdjustment', 'Stock adjustments')}
        {row('purchaseUpdate', 'Purchase updates')}
        {row('dailySummary', 'Daily sales summary')}
        {row('pendingPayment', 'Unpaid udhaar reminders')}
      </div>
      <div className="mt-3 max-w-xs"><Field label="Remind about udhaar older than (days)"><NumberInput value={v.pendingPaymentDays} decimals={false} onValue={(x) => setV({ ...v, pendingPaymentDays: Math.max(x ?? 1, 1) })} /></Field></div>
      <div className="mt-4 flex justify-end"><Button loading={saving} onClick={() => save(v)}>Save alerts</Button></div>
    </Card>
  );
}

function AccountTab() {
  const dispatch = useDispatch();
  const user = useSelector((s) => s.auth.user);
  const [p, setP] = useState({ name: user.name, phone: user.phone || '' });
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [busy, setBusy] = useState('');

  const saveProfile = async () => {
    if (!p.name.trim()) { toast.error('Enter your name.'); return; }
    setBusy('profile');
    try { const res = await api.patch('/auth/me', { name: p.name.trim(), phone: p.phone || undefined }); dispatch(setUser(res.data)); toast.success('Profile saved.'); } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(''); }
  };
  const changePassword = async () => {
    const check = passwordRule.safeParse(pw.newPassword);
    if (!pw.currentPassword) { toast.error('Enter your current password.'); return; }
    if (!check.success) { toast.error(check.error.issues[0].message); return; }
    setBusy('password');
    try {
      const res = await api.post('/auth/change-password', pw);
      if (res.data.token) localStorage.setItem(TOKEN_KEY, res.data.token);
      setPw({ currentPassword: '', newPassword: '' });
      toast.success('Password changed. Other devices were signed out.');
    } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(''); }
  };

  return (
    <div className="space-y-5">
      <Card title="My profile">
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Name" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} />
            <Input label="Phone" type="tel" value={p.phone} onChange={(e) => setP({ ...p, phone: e.target.value })} />
          </div>
          <Input label="Email" value={user.email} disabled hint="Your sign-in email cannot be changed." />
          <div className="flex justify-end"><Button loading={busy === 'profile'} onClick={saveProfile}>Save profile</Button></div>
        </div>
      </Card>
      <Card title="Change password">
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Current password" type="password" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />
            <Input label="New password" type="password" autoComplete="new-password" hint="8+ characters, a letter and a number" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} />
          </div>
          <div className="flex justify-end"><Button loading={busy === 'password'} onClick={changePassword}>Change password</Button></div>
        </div>
      </Card>
    </div>
  );
}

function DataTab() {
  const [restore, setRestore] = useState(false);
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try { await downloadFile('/backup', undefined, 'merashop-backup.json'); toast.success('Backup downloaded. Keep it somewhere safe.'); } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-5">
      <Card title="Back up your data" subtitle="A copy of your products, orders, customers and settings (staff accounts are not included).">
        <Button icon={Download} loading={busy} onClick={download}>Download backup</Button>
        <p className="mt-3 text-xs text-muted">Reports, product lists and invoices can be exported from their own pages as Excel or PDF.</p>
      </Card>
      <Card title="Restore from a backup" subtitle="Replaces everything in this shop with the contents of a backup file.">
        <Button variant="danger" icon={Upload} onClick={() => setRestore(true)}>Restore backup…</Button>
      </Card>
      {restore && <RestoreModal onClose={() => setRestore(false)} />}
    </div>
  );
}

function RestoreModal({ onClose }) {
  const input = useRef(null);
  const [file, setFile] = useState(null);
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async () => {
    setBusy(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('confirm', confirm);
      await api.post('/backup/restore', form, { timeout: 180000 });
      toast.success('Backup restored. Reloading…');
      setTimeout(() => window.location.assign('/'), 800);
    } catch (e) { setError(errorMessage(e)); setBusy(false); }
  };
  return (
    <Modal open onClose={busy ? undefined : onClose} size="sm" title="Restore backup" dismissible={!busy}
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button variant="danger" loading={busy} disabled={!file || confirm !== 'RESTORE'} onClick={run}>Replace my data</Button></>}>
      <div className="space-y-4">
        <p className="rounded-xl bg-danger-soft px-3 py-2.5 text-sm text-red-800"><b>This deletes everything currently in your shop</b> (products, orders, customers, expenses) and replaces it with the backup. It cannot be undone — download a fresh backup first.</p>
        {error && <p className="rounded-xl bg-warning-soft px-3 py-2.5 text-sm text-amber-900" role="alert">{error}</p>}
        <button type="button" onClick={() => input.current?.click()} className="w-full rounded-xl border-2 border-dashed border-slate-200 px-4 py-6 text-sm font-medium hover:border-brand-300">{file ? file.name : 'Choose backup file (.json)'}</button>
        <input ref={input} type="file" accept=".json,application/json" className="hidden" onChange={(e) => setFile(e.target.files?.[0] || null)} />
        <Input label="Type RESTORE to confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" />
      </div>
    </Modal>
  );
}
