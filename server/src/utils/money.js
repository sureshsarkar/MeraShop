// All money is stored and calculated as INTEGER PAISE (1 rupee = 100 paise). Never use floats for balances.

export const assertPaise = (value, label = 'Amount') => {
  if (!Number.isSafeInteger(value) || value < 0) throw Object.assign(new Error(`${label} must be a whole number of paise (0 or more).`), { status: 400 });
  return value;
};

/** Convert a rupee amount ("1,250.50", 1250.5) to integer paise without float drift. Returns NaN when invalid. */
export function rupeesToPaise(value) {
  if (value === null || value === undefined || value === '') return NaN;
  const text = String(value).trim().replace(/[₹,\s]/g, '');
  if (!/^-?\d+(\.\d+)?$/.test(text)) return NaN;
  const negative = text.startsWith('-');
  const [whole, fraction = ''] = text.replace('-', '').split('.');
  const paise = Number(whole) * 100 + Math.round(Number(`0.${fraction}`) * 100 + 1e-9);
  return negative ? -paise : paise;
}

export const paiseToRupees = (paise) => Number(paise || 0) / 100;

/** Split `total` across `weights` so the parts add up exactly (largest-remainder method). */
export function allocate(total, weights) {
  const sum = weights.reduce((n, w) => n + w, 0);
  if (!weights.length) return [];
  if (sum <= 0 || total <= 0) return weights.map(() => 0);
  const raw = weights.map((w) => (total * w) / sum);
  const parts = raw.map(Math.floor);
  let left = total - parts.reduce((n, p) => n + p, 0);
  const order = raw.map((r, i) => ({ i, rem: r - Math.floor(r) })).sort((a, b) => b.rem - a.rem || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    parts[i] += 1;
    left -= 1;
  }
  return parts;
}
