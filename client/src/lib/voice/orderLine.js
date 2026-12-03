import { UNIT_LABELS } from './lexicon.js';
import { parseVoiceText } from './parser.js';
import { rateTotalPaise } from './units.js';

const money = (paise) => `₹${(paise / 100).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')}`;
const label = (unit) => UNIT_LABELS[unit] || unit || '';

/**
 * Read ONE typed or spoken order line, with no catalogue involved:
 *   "Atta 4 kg 124₹"          -> total 124            (a price on its own is the line total)
 *   "Atta 4 kg 38 ₹ per kg"   -> rate 38/kg, total 152 (qty x rate, converted when the units differ)
 *   "Atta 500 g 38 per kg"    -> total 19
 * Returns { name, qty, unit, rate, rateUnit, total, totalPaise, kind, error }.
 * `total` is in rupees, `kind` is 'rate' | 'total' | null, and `error` explains why no total could be worked out
 * (the caller must then ask for the amount, never guess one).
 */
export function parseOrderLine(text) {
  return fromItem(parseVoiceText(text).items[0]);
}

function fromItem(item) {
  const out = { name: '', qty: null, unit: null, rate: null, rateUnit: null, total: null, totalPaise: null, kind: null, error: null };
  if (!item) return out;
  out.name = item.name;
  out.qty = item.qty;
  out.unit = item.unit;
  if (item.price == null) return out;

  if (item.priceKind !== 'rate') {
    out.kind = 'total';
    out.totalPaise = Math.round(item.price * 100);
    out.total = out.totalPaise / 100;
    return out;
  }

  out.kind = 'rate';
  out.rate = item.price;
  out.rateUnit = item.priceUnit || item.unit;
  if (item.qty == null || !(item.qty > 0)) { out.error = 'Quantity is missing, so the total cannot be worked out.'; return out; }
  if (!out.rateUnit) { out.error = 'Say the unit for the rate, for example “per kg”.'; return out; }
  const paise = rateTotalPaise(item.qty, item.unit, item.price, out.rateUnit);
  if (paise == null) { out.error = `The quantity is in ${label(item.unit)} but the rate is per ${label(out.rateUnit)}. Enter the amount yourself.`; return out; }
  out.totalPaise = paise;
  out.total = paise / 100;
  return out;
}

/** One-line preview for the order box, e.g. "Atta · 4 Kg × ₹38/Kg = ₹152". Returns null while there is nothing to show. */
export function describeOrderLine(text) {
  const rows = parseVoiceText(text).items.map(fromItem).filter((r) => r.name || r.qty != null || r.kind);
  if (!rows.length) return null;
  return rows.map((r) => {
    const qty = r.qty != null ? `${r.qty} ${label(r.unit)}`.trim() : '';
    const name = r.name ? r.name[0].toUpperCase() + r.name.slice(1) : '';
    const head = [name, qty].filter(Boolean).join(' · ');
    if (r.error) return { text: head || 'Item', error: r.error };
    if (r.kind === 'rate') return { text: `${head} × ${money(Math.round(r.rate * 100))}/${label(r.rateUnit)} = ${money(r.totalPaise)}` };
    if (r.kind === 'total') return { text: `${head} = ${money(r.totalPaise)}` };
    return { text: head };
  });
}
