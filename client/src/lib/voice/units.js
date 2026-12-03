import { UNIT_DIMENSIONS } from './lexicon.js';

export const round3 = (n) => Math.round(n * 1000) / 1000;

/** Convert qty between two units of the same kind (Gm->Kg, ML->L, Piece->Dozen). Returns null when not convertible. */
export function convertQuantity(qty, from, to) {
  if (from === to) return qty;
  const a = UNIT_DIMENSIONS[from];
  const b = UNIT_DIMENSIONS[to];
  if (!a || !b || a.dim !== b.dim) return null;
  return round3((qty * a.factor) / b.factor);
}

/**
 * Total price in paise for `qty` of `qtyUnit` bought at `rate` rupees per `rateUnit`.
 * Money is worked out in whole paise and quantity in thousandths, so 0.1 + 0.2 style errors cannot creep in.
 * Returns null when the two units cannot be compared (kg quantity with a per-litre rate).
 */
export function rateTotalPaise(qty, qtyUnit, rate, rateUnit) {
  const inRateUnit = qtyUnit && rateUnit ? convertQuantity(qty, qtyUnit, rateUnit) : qty;
  if (inRateUnit == null) return null;
  return Math.round((Math.round(rate * 100) * Math.round(inRateUnit * 1000)) / 1000);
}
