import { useState } from 'react';
import toast from 'react-hot-toast';
import Modal from '../components/ui/Modal.jsx';
import Button from '../components/ui/Button.jsx';
import { Field, Select, Textarea } from '../components/ui/Form.jsx';
import NumberInput from '../components/ui/NumberInput.jsx';
import { PAYMENT_METHODS } from '../lib/constants.js';
import { inr, toPaise, toRupees } from '../lib/format.js';
import { api, errorMessage } from '../lib/api.js';

/** Receive money against a customer's udhaar. The server applies it to the oldest unpaid bills first. */
export default function CollectPaymentModal({ customer, onClose, onDone }) {
  const [amount, setAmount] = useState(toRupees(customer.balancePaise));
  const [method, setMethod] = useState('cash');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const paise = toPaise(amount || 0);

  const save = async () => {
    if (paise <= 0) { setError('Enter the amount received.'); return; }
    if (paise > customer.balancePaise) { setError(`This customer only owes ${inr(customer.balancePaise)}.`); return; }
    setSaving(true);
    setError('');
    try {
      await api.post(`/customers/${customer._id}/payments`, { amountPaise: paise, method, note: note.trim() || undefined });
      toast.success(`${inr(paise)} received from ${customer.name}.`);
      onDone();
    } catch (e) { setError(errorMessage(e)); } finally { setSaving(false); }
  };

  return (
    <Modal open onClose={onClose} size="sm" title="Receive payment" subtitle={`${customer.name} owes ${inr(customer.balancePaise)}`}
      footer={<><Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button><Button variant="success" loading={saving} onClick={save}>Receive {inr(paise)}</Button></>}>
      <div className="space-y-4">
        {error && <p className="rounded-xl bg-danger-soft px-3 py-2.5 text-sm text-red-800" role="alert">{error}</p>}
        <Field label="Amount received (₹)" required><NumberInput value={amount} onValue={setAmount} autoFocus /></Field>
        <Select label="Received by" value={method} onChange={(e) => setMethod(e.target.value)}>{PAYMENT_METHODS.filter((m) => m.value !== 'credit').map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</Select>
        <Textarea label="Note (optional)" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
        <p className="text-xs text-muted">The payment is applied to the oldest unpaid bills first.</p>
      </div>
    </Modal>
  );
}
