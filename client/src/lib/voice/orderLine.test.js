import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLines, describeOrderLine, isLineReady, parseOrderLine, problemsOf, rateTotalPaise } from './index.js';
import { preprocess } from './parser.js';

const product = (_id, name, unit, sellingPricePaise, stock = 100) => ({ _id, name, unit, sellingPricePaise, stock, aliases: [] });
const catalogue = [
  product('1', 'Atta', 'kg', 4500), product('2', 'Doodh', 'l', 6000), product('3', 'Anda', 'dozen', 9000), product('4', 'Sabun', 'piece', 3000),
  product('5', 'Tel', 'l', 15000), product('6', 'Cheeni', 'kg', 4600), product('7', 'Chawal', 'kg', 7000),
];
const totalOf = (text) => buildLines(text, catalogue).lines[0].amountPaise / 100;

test('old format: a price with no rate marker is the line total', () => {
  const r = parseOrderLine('Atta 4 kg 124₹');
  assert.deepEqual([r.name, r.qty, r.unit, r.kind, r.total], ['atta', 4, 'kg', 'total', 124]);
  assert.equal(totalOf('Atta 4 kg 124₹'), 124);
  assert.equal(totalOf('Atta 4 kg 124 rupees'), 124);
});

test('"Atta 4 kg 38 ₹ per kg" is a rate: total = 4 x 38', () => {
  const r = parseOrderLine('Atta 4 kg 38 ₹ per kg');
  assert.deepEqual([r.qty, r.unit, r.kind, r.rate, r.rateUnit, r.total], [4, 'kg', 'rate', 38, 'kg', 152]);
});

test('every way of writing a per-unit marker gives the same total', () => {
  for (const text of [
    'Atta 4 kg 38 ₹ per kg', 'Atta 4 kg 38₹ per kg', 'Atta 4 kg ₹38 per kg', 'Atta 4 kg 38 rs/kg', 'Atta 4 Kg 38 Rs per kg', 'Atta 4 kg 38 rupay per kg',
    'Atta 4 kg 38 rupees per kg', 'Atta 4 kg 38/kg', 'Atta 4 kg 38 ₹/kg', 'Atta 4 kg 38 per kg', 'Atta 4 kg @38', 'Atta 4 kg @ 38/kg',
    'Atta 4 kg 38 ₹ kg', 'Atta 4 kg 38 rupees ek kg', 'Atta 4 kg 38 rupees per ek kg', 'आटा 4 किलो 38 रुपये प्रति किलो', 'Atta 4 kg rate 38',
  ]) {
    assert.equal(totalOf(text), 152, text);
    assert.equal(parseOrderLine(text).total, 152, text);
  }
});

test('different units for quantity and rate are converted', () => {
  assert.equal(totalOf('Atta 500 g 38 ₹ per kg'), 19);
  assert.equal(totalOf('Doodh 250 ml 60 ₹ per litre'), 15);
  assert.equal(totalOf('Doodh 500 ml 56 per litre'), 28);
  assert.equal(totalOf('Anda 2 dozen 80 ₹ per dozen'), 160);
  assert.equal(totalOf('Anda 12 pcs 7 ₹ per pcs'), 84);
});

test('other products: rice, oil, soap, sugar with a decimal quantity', () => {
  assert.equal(totalOf('Chawal 5 kg 60 ₹ per kg'), 300);
  assert.equal(totalOf('Tel 2 litre 150 ₹/litre'), 300);
  assert.equal(totalOf('Sabun 3 pcs 35 ₹ each'), 105);
  assert.equal(totalOf('Sabun 3 pcs 35 ₹ per pc'), 105);
  assert.equal(totalOf('Sabun 3 pcs 35 ₹ per piece'), 105);
  assert.equal(totalOf('Cheeni 2.5 kg 44 ₹ per kg'), 110);
});

test('decimals and thousands separators', () => {
  assert.equal(totalOf('Atta 1,200 g 38 ₹ per kg'), 45.6);
  assert.equal(totalOf('Atta 0.5 kg 38 ₹ per kg'), 19);
  assert.equal(totalOf('Atta 3 kg 1,200 ₹'), 1200);
  assert.equal(totalOf('Atta 3 kg 12.5 ₹ per kg'), 37.5);
});

test('money is exact: no floating point crumbs', () => {
  assert.equal(rateTotalPaise(3, 'kg', 0.1, 'kg'), 30);
  assert.equal(rateTotalPaise(0.3, 'kg', 0.7, 'kg'), 21);
  assert.equal(rateTotalPaise(1.1, 'kg', 19.99, 'kg'), 2199);
  assert.equal(rateTotalPaise(750, 'gm', 33.33, 'kg'), 2500);
  for (const paise of [totalOf('Atta 3 kg 0.1 ₹ per kg') * 100, totalOf('Atta 1.1 kg 19.99 ₹ per kg') * 100]) assert.ok(Number.isInteger(Math.round(paise)));
});

test('units that cannot be compared never produce a total', () => {
  const r = parseOrderLine('Atta 4 kg 38 ₹ per litre');
  assert.equal(r.total, null);
  assert.match(r.error, /Kg.*per L/);
  const line = buildLines('Atta 4 kg 38 ₹ per litre', catalogue).lines[0];
  assert.equal(line.amountPaise, 0);
  assert.ok(problemsOf(line).some((p) => p.code === 'rate_unit_mismatch'), 'blocks saving');
  assert.equal(isLineReady(line), false);
});

test('a rate without a quantity asks for the quantity instead of guessing', () => {
  const r = parseOrderLine('Atta 38 ₹ per kg');
  assert.equal(r.kind, 'rate');
  assert.equal(r.total, null);
  assert.match(r.error, /Quantity/);
  const line = buildLines('Atta 38 ₹ per kg', catalogue).lines[0];
  assert.equal(isLineReady(line), false);
});

test('"ek kg" after a price is only a rate when it is not the next product', () => {
  assert.equal(totalOf('Atta 4 kg 40 rupees ek kg'), 160);
  const lines = buildLines('Atta 4 kg 40 rupees 1 kg cheeni', catalogue).lines;
  assert.equal(lines.length, 2);
  assert.equal(lines[0].amountPaise, 4000);
  const first = buildLines('Atta 40 rupees 1 kg', catalogue).lines;
  assert.equal(first.length, 1);
  assert.equal(first[0].amountPaise, 4000, 'price said before the quantity stays a total');
});

test('the slash in a fraction is not turned into "per"', () => {
  assert.ok(!preprocess('Atta 1/2 kg 20 rupees').join(' ').includes('per'));
  assert.ok(preprocess('Atta 38/kg').join(' ').includes('per kg'));
});

test('several items on one line each get their own rate or total', () => {
  const lines = buildLines('Atta 4 kg 38 ₹ per kg, Sabun 3 pcs 35 each, Tel 1 litre 140', catalogue).lines;
  assert.deepEqual(lines.map((l) => l.amountPaise / 100), [152, 105, 140]);
  assert.equal(lines.reduce((n, l) => n + l.amountPaise, 0) / 100, 397);
});

test('the rate is kept on the line', () => {
  const line = buildLines('Atta 4 kg 38 ₹ per kg', catalogue).lines[0];
  assert.deepEqual(line.rate, { price: 38, unit: 'kg' });
  assert.equal(line.unitPricePaise, 3800);
});

test('live preview text', () => {
  assert.equal(describeOrderLine('Atta 4 kg 38 ₹ per kg')[0].text, 'Atta · 4 Kg × ₹38/Kg = ₹152');
  assert.equal(describeOrderLine('Atta 4 kg 124₹')[0].text, 'Atta · 4 Kg = ₹124');
  assert.equal(describeOrderLine('Cheeni 2.5 kg 44.5 ₹ per kg')[0].text, 'Cheeni · 2.5 Kg × ₹44.5/Kg = ₹111.25');
  assert.ok(describeOrderLine('Atta 4 kg 38 ₹ per litre')[0].error);
  assert.equal(describeOrderLine(''), null);
});
