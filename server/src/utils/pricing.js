import { allocate } from './money.js';

/**
 * Compute bill totals from line amounts (pre-discount, pre-tax for exclusive tax; tax-inclusive for inclusive mode).
 *
 * lines: [{ amountPaise, taxRate }]   taxRate is a percentage (0, 5, 12, 18 ...)
 * options: { discountPaise, taxEnabled, taxMode: 'exclusive'|'inclusive', roundOff: boolean }
 *
 * Returns per-line { discountPaise, taxPaise, totalPaise } plus order totals. Everything is integer paise.
 */
export function computeTotals(lines, { discountPaise = 0, taxEnabled = false, taxMode = 'exclusive', roundOff = false } = {}) {
  const subtotalPaise = lines.reduce((n, l) => n + l.amountPaise, 0);
  if (discountPaise < 0 || discountPaise > subtotalPaise) {
    throw Object.assign(new Error('Discount cannot be more than the bill subtotal.'), { status: 400 });
  }
  const discounts = allocate(discountPaise, lines.map((l) => l.amountPaise));

  let taxPaise = 0;
  let taxablePaise = 0;
  let sumTotals = 0;
  const computed = lines.map((line, i) => {
    const net = line.amountPaise - discounts[i];
    const rate = taxEnabled ? Number(line.taxRate) || 0 : 0;
    let tax = 0;
    let total = net;
    if (rate > 0) {
      if (taxMode === 'inclusive') {
        tax = Math.round(net - net / (1 + rate / 100));
      } else {
        tax = Math.round((net * rate) / 100);
        total = net + tax;
      }
    }
    taxPaise += tax;
    taxablePaise += taxMode === 'inclusive' ? net - tax : net;
    sumTotals += total;
    return { discountPaise: discounts[i], taxRate: rate, taxPaise: tax, totalPaise: total };
  });

  const roundOffPaise = roundOff ? Math.round(sumTotals / 100) * 100 - sumTotals : 0;
  return {
    lines: computed,
    subtotalPaise,
    discountPaise,
    taxablePaise,
    taxPaise,
    roundOffPaise,
    totalPaise: sumTotals + roundOffPaise,
  };
}

/** Payment status from amounts. `dueNow` is what the customer still owes after returns/refunds. */
export function paymentStatusOf({ dueNow, netPaid }) {
  if (dueNow <= 0) return 'paid';
  return netPaid > 0 ? 'partial' : 'unpaid';
}

/** What the customer still owes on an order. */
export function dueOf(order) {
  if (order.status === 'cancelled' || order.status === 'pending') return 0;
  const netPaid = (order.paidPaise || 0) - (order.refundedPaise || 0);
  return Math.max(0, order.totalPaise - (order.returnedPaise || 0) - netPaid);
}
