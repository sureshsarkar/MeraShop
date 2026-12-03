import test from 'node:test';
import assert from 'node:assert/strict';
import { allocate, rupeesToPaise } from '../../src/utils/money.js';
import { fromMilli, lineAmount, proRata, toMilli } from '../../src/utils/qty.js';
import { computeTotals, dueOf, paymentStatusOf } from '../../src/utils/pricing.js';

test('rupeesToPaise avoids floating point drift', () => {
  assert.equal(rupeesToPaise('1.005'), 101); // 100.5 paise rounds half up
  assert.equal(rupeesToPaise(0.1 + 0.2), 30);
  assert.equal(rupeesToPaise('₹1,250.50'), 125050);
  assert.equal(rupeesToPaise('19.99'), 1999);
  assert.ok(Number.isNaN(rupeesToPaise('abc')));
  assert.ok(Number.isNaN(rupeesToPaise('')));
});

test('quantities are exact thousandths', () => {
  assert.equal(toMilli(1.5), 1500);
  assert.equal(toMilli(0.1) + toMilli(0.2), toMilli(0.3));
  assert.equal(fromMilli(2750), 2.75);
  assert.equal(toMilli('0.001'), 1);
});

test('line amount: 1.5 Kg of rice at Rs 60/Kg = Rs 90', () => {
  assert.equal(lineAmount(6000, toMilli(1.5)), 9000);
  assert.equal(lineAmount(1333, toMilli(3)), 3999);
});

test('the 50 Kg stock - 5 Kg sold example stays exact', () => {
  assert.equal(fromMilli(toMilli(50) - toMilli(5)), 45);
  assert.equal(fromMilli(toMilli(0.3) - toMilli(0.1) - toMilli(0.2)), 0);
});

test('allocate splits a discount exactly across lines', () => {
  const parts = allocate(100, [3333, 3333, 3334]);
  assert.equal(parts.reduce((n, p) => n + p, 0), 100);
  assert.deepEqual(allocate(0, [1, 2]), [0, 0]);
  assert.deepEqual(allocate(10, [0, 0]), [0, 0]);
  assert.equal(allocate(1, [1, 1, 1]).reduce((n, p) => n + p, 0), 1);
});

test('proRata returns a share of a line', () => {
  assert.equal(proRata(10000, 1000, 4000), 2500);
});

test('totals without tax: voice example Rs 445 + 40 + 75 = Rs 560', () => {
  const t = computeTotals([{ amountPaise: 44500 }, { amountPaise: 4000 }, { amountPaise: 7500 }]);
  assert.equal(t.totalPaise, 56000);
  assert.equal(t.taxPaise, 0);
});

test('totals with exclusive GST and a discount', () => {
  const t = computeTotals([{ amountPaise: 10000, taxRate: 18 }, { amountPaise: 5000, taxRate: 5 }], { discountPaise: 1500, taxEnabled: true });
  // discount 1500 split 1000 / 500 -> nets 9000 and 4500 -> tax 1620 and 225
  assert.equal(t.subtotalPaise, 15000);
  assert.equal(t.taxPaise, 1845);
  assert.equal(t.totalPaise, 13500 + 1845);
  assert.equal(t.lines.reduce((n, l) => n + l.totalPaise, 0), t.totalPaise);
});

test('totals with inclusive GST do not add tax on top', () => {
  const t = computeTotals([{ amountPaise: 11800, taxRate: 18 }], { taxEnabled: true, taxMode: 'inclusive' });
  assert.equal(t.totalPaise, 11800);
  assert.equal(t.taxPaise, 1800);
  assert.equal(t.taxablePaise, 10000);
});

test('tax is ignored when tax is disabled', () => {
  const t = computeTotals([{ amountPaise: 10000, taxRate: 18 }], { taxEnabled: false });
  assert.equal(t.totalPaise, 10000);
});

test('round-off rounds the total to a whole rupee', () => {
  const t = computeTotals([{ amountPaise: 10049 }], { roundOff: true });
  assert.equal(t.totalPaise, 10000);
  assert.equal(t.roundOffPaise, -49);
});

test('a discount larger than the subtotal is rejected', () => {
  assert.throws(() => computeTotals([{ amountPaise: 1000 }], { discountPaise: 2000 }), /Discount/);
});

test('udhaar example: bill Rs 1000, paid Rs 600, owes Rs 400', () => {
  const order = { status: 'completed', totalPaise: 100000, paidPaise: 60000, refundedPaise: 0, returnedPaise: 0 };
  assert.equal(dueOf(order), 40000);
  assert.equal(paymentStatusOf({ dueNow: 40000, netPaid: 60000 }), 'partial');
  assert.equal(paymentStatusOf({ dueNow: 40000, netPaid: 0 }), 'unpaid');
  assert.equal(paymentStatusOf({ dueNow: 0, netPaid: 100000 }), 'paid');
});

test('returns first cancel out unpaid udhaar, only the rest is refunded', () => {
  // total 1000, paid 600 -> due 400. Return worth 700: 400 reduces due, 300 handed back.
  const order = { status: 'partially_returned', totalPaise: 100000, paidPaise: 60000, refundedPaise: 30000, returnedPaise: 70000 };
  assert.equal(dueOf(order), 0);
});

test('pending and cancelled orders owe nothing', () => {
  assert.equal(dueOf({ status: 'pending', totalPaise: 5000, paidPaise: 0 }), 0);
  assert.equal(dueOf({ status: 'cancelled', totalPaise: 5000, paidPaise: 5000, refundedPaise: 5000 }), 0);
});
