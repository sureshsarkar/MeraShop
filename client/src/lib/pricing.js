// Mirror of server/src/utils/pricing.js so the bill on screen always equals what the server will save.
// The server is the source of truth and recalculates everything; money is integer paise.

export function allocate(total, weights) {
  const sum = weights.reduce((n, w) => n + w, 0);
  if (!weights.length || sum <= 0 || total <= 0) return weights.map(() => 0);
  const raw = weights.map((w) => (total * w) / sum);
  const parts = raw.map(Math.floor);
  let left = total - parts.reduce((n, p) => n + p, 0);
  raw.map((r, i) => ({ i, rem: r - Math.floor(r) })).sort((a, b) => b.rem - a.rem || a.i - b.i).forEach(({ i }) => {
    if (left > 0) { parts[i] += 1; left -= 1; }
  });
  return parts;
}

/** lines: [{ amountPaise, taxRate }]  options: { discountPaise, taxEnabled, taxMode, roundOff } */
export function computeTotals(lines, { discountPaise = 0, taxEnabled = false, taxMode = 'exclusive', roundOff = false } = {}) {
  const subtotalPaise = lines.reduce((n, l) => n + (l.amountPaise || 0), 0);
  const discount = Math.min(Math.max(discountPaise, 0), subtotalPaise);
  const discounts = allocate(discount, lines.map((l) => l.amountPaise || 0));
  let taxPaise = 0;
  let sum = 0;
  lines.forEach((line, i) => {
    const net = (line.amountPaise || 0) - discounts[i];
    const rate = taxEnabled ? Number(line.taxRate) || 0 : 0;
    let tax = 0;
    let total = net;
    if (rate > 0) {
      if (taxMode === 'inclusive') tax = Math.round(net - net / (1 + rate / 100));
      else { tax = Math.round((net * rate) / 100); total = net + tax; }
    }
    taxPaise += tax;
    sum += total;
  });
  const roundOffPaise = roundOff ? Math.round(sum / 100) * 100 - sum : 0;
  return { subtotalPaise, discountPaise: discount, taxPaise, roundOffPaise, totalPaise: sum + roundOffPaise };
}

/** Tax rate that applies to a catalogue product under the shop's tax settings. */
export const taxRateOf = (product, settings) => (settings?.tax?.enabled ? product?.taxRate ?? settings.tax.defaultRate ?? 0 : 0);
