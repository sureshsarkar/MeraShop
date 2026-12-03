import { useState } from 'react';
import toast from 'react-hot-toast';
import Modal from '../../components/ui/Modal.jsx';
import Button from '../../components/ui/Button.jsx';
import { Field, Input, Select } from '../../components/ui/Form.jsx';
import NumberInput from '../../components/ui/NumberInput.jsx';
import { UNITS, unitAllowsDecimal } from '../../lib/constants.js';
import { toPaise, toRupees } from '../../lib/format.js';
import { api, errorMessage } from '../../lib/api.js';

/** Add a product that was spoken but is not in the catalogue yet, without leaving the bill. */
export default function QuickProductModal({ line, open, onClose, onCreated }) {
  const guessUnit = line?.quantity && !Number.isInteger(line.quantity) ? 'kg' : 'piece';
  const rate = line?.quantity > 0 && line?.amountPaise > 0 ? Math.round(line.amountPaise / line.quantity) : 0;
  const [name, setName] = useState(line?.spokenName || '');
  const [unit, setUnit] = useState(guessUnit);
  const [price, setPrice] = useState(rate ? toRupees(rate) : null);
  const [stock, setStock] = useState(line?.quantity || null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    if (!name.trim()) { setError('Enter the product name.'); return; }
    if (!price || price <= 0) { setError('Enter the selling price per unit.'); return; }
    setSaving(true);
    setError('');
    try {
      const res = await api.post('/products', {
        name: name.trim(), unit, sellingPricePaise: toPaise(price), stock: stock || 0,
        aliases: line?.spokenName && line.spokenName.toLowerCase() !== name.trim().toLowerCase() ? [line.spokenName] : undefined,
      });
      toast.success(`${res.data.name} added to your products.`);
      onCreated(res.data);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open} onClose={onClose} title="Add new product" subtitle="Quick add. You can fill in the rest later under Products."
      footer={<><Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button><Button onClick={save} loading={saving}>Save and use</Button></>}
    >
      <div className="space-y-4">
        {error && <p className="rounded-xl bg-danger-soft px-3 py-2.5 text-sm text-red-800" role="alert">{error}</p>}
        <Input label="Product name" required value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        <div className="grid grid-cols-2 gap-3">
          <Select label="Sold in" value={unit} onChange={(e) => setUnit(e.target.value)}>
            {UNITS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
          </Select>
          <Field label="Selling price per unit (₹)" required><NumberInput value={price} onValue={setPrice} /></Field>
        </div>
        <Field label="Stock you have right now" hint="Set what is actually on the shelf. Selling more than this is blocked unless negative stock is allowed.">
          <NumberInput value={stock} onValue={setStock} decimals={unitAllowsDecimal(unit)} />
        </Field>
      </div>
    </Modal>
  );
}
