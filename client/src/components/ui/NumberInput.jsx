import { useEffect, useState } from 'react';

/**
 * Numeric text field that lets the user type freely ("2.", "0.5") and only reports valid numbers.
 * `value` is a number (or null/''); `onValue(number | null)` fires on every valid change.
 */
export default function NumberInput({ value, onValue, decimals = true, min = 0, className = '', ...rest }) {
  const toText = (v) => (v === null || v === undefined || v === '' || Number.isNaN(v) ? '' : String(v));
  const [text, setText] = useState(toText(value));

  useEffect(() => {
    // Re-sync when the value is changed from outside (voice command, product change) but not while the user is mid-typing.
    setText((current) => (Number(current) === Number(value) && current !== '' ? current : toText(value)));
  }, [value]);

  const onChange = (e) => {
    const raw = e.target.value.replace(',', '.');
    const pattern = decimals ? /^\d*\.?\d{0,3}$/ : /^\d*$/;
    if (!pattern.test(raw)) return;
    setText(raw);
    if (raw === '' || raw === '.') { onValue(null); return; }
    const n = Number(raw);
    if (Number.isFinite(n) && n >= min) onValue(n);
  };

  return <input type="text" inputMode={decimals ? 'decimal' : 'numeric'} value={text} onChange={onChange} onFocus={(e) => e.target.select()} className={`input ${className}`} {...rest} />;
}
