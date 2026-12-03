import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCommands, buildLines, isLineReady, parseVoiceText, problemsOf, withProduct } from './index.js';
import { readNumber } from './numbers.js';
import { phoneticKey } from './phonetic.js';

const product = (_id, name, unit, sellingPricePaise, stock, aliases = []) => ({ _id, name, unit, sellingPricePaise, stock, aliases });
const catalogue = [
  product('p1', 'Atta', 'kg', 4500, 100, ['आटा', 'aata']),
  product('p2', 'Potato', 'kg', 3000, 50, ['आलू', 'aloo']),
  product('p3', 'Sugar', 'packet', 7000, 20, ['चीनी', 'cheeni']),
  product('p4', 'Tata Salt', 'packet', 2800, 40),
  product('p5', 'Rock Salt', 'packet', 3000, 40),
  product('p6', 'Parle-G Biscuit', 'packet', 1000, 60),
];
const total = (lines) => lines.reduce((n, l) => n + l.amountPaise, 0);

test('phonetic keys: different spellings of the same word agree', () => {
  assert.equal(phoneticKey('आटा'), phoneticKey('atta'));
  assert.equal(phoneticKey('aata'), phoneticKey('Atta'));
  assert.equal(phoneticKey('चीनी'), phoneticKey('cheeni'));
  assert.equal(phoneticKey('आलू'), phoneticKey('aloo'));
  assert.equal(phoneticKey('paneer'), phoneticKey('पनीर'));
  assert.notEqual(phoneticKey('chana'), phoneticKey('chini'));
});

test('number words: Hindi, Hinglish and English', () => {
  const read = (...t) => readNumber(t, 0)?.value;
  assert.equal(read('पांच'), 5);
  assert.equal(read('चार', 'सौ', 'पैंतालीस'), 445);
  assert.equal(read('एक', 'सौ', 'बीस'), 120);
  assert.equal(read('दो', 'हज़ार', 'पांच', 'सौ'), 2500);
  assert.equal(read('twenty', 'five'), 25);
  assert.equal(read('paanch'), 5);
  assert.equal(read('डेढ़'), 1.5);
  assert.equal(read('ढाई', 'सौ'), 250);
  assert.equal(read('सवा', 'सौ'), 125);
  assert.equal(read('साढ़े', 'तीन'), 3.5);
  assert.equal(read('पौने', 'दो'), 1.75);
  assert.equal(read('सवा'), 1.25);
  assert.equal(read('445'), 445);
  assert.equal(read('5', 'सौ'), 500);
  assert.equal(read('पच्चीस'), 25);
});

test('the example from the spec: three items, total Rs 560', () => {
  const { lines } = buildLines('आटा 5 किलो 445 रुपये, आलू 3 किलो 40 रुपये, एक पैकेट चीनी 75 रुपये।', catalogue);
  assert.equal(lines.length, 3);
  assert.deepEqual(lines.map((l) => [l.product?.name, l.quantity, l.product?.unit, l.amountPaise]), [
    ['Atta', 5, 'kg', 44500], ['Potato', 3, 'kg', 4000], ['Sugar', 1, 'packet', 7500],
  ]);
  assert.equal(total(lines), 56000);
  assert.ok(lines.every((l) => isLineReady(l)), 'nothing here needed a guess');
});

test('same order without any punctuation (what speech engines really return)', () => {
  const { lines } = buildLines('आटा 5 किलो 445 रुपये आलू 3 किलो 40 रुपये एक पैकेट चीनी 75 रुपये', catalogue);
  assert.equal(total(lines), 56000);
  assert.equal(lines.length, 3);
});

test('Hinglish and English spellings', () => {
  const hinglish = buildLines('aata 5 kilo 445 rupees aloo 3 kilo 40 rupees ek packet cheeni 75 rupees', catalogue).lines;
  assert.equal(total(hinglish), 56000);
  const english = buildLines('2 kg potato 80 rupees and 1 packet sugar 75 rupees', catalogue).lines;
  assert.deepEqual(english.map((l) => [l.product?.name, l.quantity, l.amountPaise]), [['Potato', 2, 8000], ['Sugar', 1, 7500]]);
});

test('spoken number words and ₹ symbol', () => {
  const { lines } = buildLines('आटा पांच किलो चार सौ पैंतालीस रुपये', catalogue);
  assert.equal(lines[0].quantity, 5);
  assert.equal(lines[0].amountPaise, 44500);
  const symbol = buildLines('potato 2 kg ₹60', catalogue).lines[0];
  assert.equal(symbol.amountPaise, 6000);
});

test('fractions and unit conversion: आधा किलो, डेढ़ किलो, 250 ग्राम', () => {
  assert.equal(buildLines('आधा किलो आलू', catalogue).lines[0].quantity, 0.5);
  assert.equal(buildLines('आलू डेढ़ किलो', catalogue).lines[0].quantity, 1.5);
  const grams = buildLines('250 ग्राम आलू', catalogue).lines[0];
  assert.equal(grams.quantity, 0.25);
  assert.equal(grams.amountPaise, 750); // catalogue price 30/kg
  assert.equal(buildLines('पाव किलो आटा', catalogue).lines[0].quantity, 0.25);
  assert.equal(buildLines('ढाई सौ ग्राम आटा', catalogue).lines[0].quantity, 0.25);
});

test('1.5 kg of rice style decimals work', () => {
  const line = buildLines('atta 1.5 kg', catalogue).lines[0];
  assert.equal(line.quantity, 1.5);
  assert.equal(line.amountPaise, 6750);
});

test('price from catalogue is shown, not hidden', () => {
  const line = buildLines('आटा 2 किलो', catalogue).lines[0];
  assert.equal(line.priceSource, 'catalogue');
  assert.equal(line.amountPaise, 9000);
  assert.ok(line.info.includes('Price from catalogue'));
});

test('rate vs amount: "89 रुपये किलो" is per Kg', () => {
  const line = buildLines('आटा 5 किलो 89 रुपये किलो', catalogue).lines[0];
  assert.equal(line.amountPaise, 44500);
  const amount = buildLines('आटा 5 किलो 89 रुपये', catalogue).lines[0];
  assert.equal(amount.amountPaise, 8900);
});

test('unknown product is detected, never guessed', () => {
  const [line] = buildLines('साबुन 2 पीस 30 रुपये', catalogue).lines;
  assert.equal(line.product, null);
  assert.equal(line.spokenName, 'साबुन');
  assert.ok(problemsOf(line).some((p) => p.code === 'no_product'));
  assert.equal(isLineReady(line), false);
});

test('missing quantity blocks the line', () => {
  const [line] = buildLines('चीनी 75 रुपये', catalogue).lines;
  // "75" has no rupee word problem here: it does, so it is a price, and the quantity is missing
  assert.equal(line.product.name, 'Sugar');
  assert.ok(problemsOf(line).some((p) => p.code === 'no_qty'));
});

test('a bare number is flagged, not silently accepted', () => {
  const [line] = buildLines('आटा 5', catalogue).lines;
  assert.equal(line.quantity, 5);
  assert.ok(line.notes.some((n) => n.code === 'bare_qty'));
  assert.equal(isLineReady(line), false);
  assert.equal(isLineReady({ ...line, acknowledged: true }), true);
});

test('unit that does not fit the product is flagged', () => {
  const [line] = buildLines('आटा 2 पैकेट', catalogue).lines;
  assert.ok(line.notes.some((n) => n.code === 'unit_mismatch'));
  assert.equal(isLineReady(line), false);
});

test('ambiguous product names ask the user to choose', () => {
  const [line] = buildLines('namak 1 packet', catalogue).lines;
  assert.ok(line.notes.some((n) => n.code === 'ambiguous_product'), 'Tata Salt and Rock Salt are both "namak"');
  assert.ok(line.alternatives.length >= 2);
  const fixed = withProduct(line, catalogue[3]);
  assert.equal(fixed.product.name, 'Tata Salt');
  assert.equal(isLineReady(fixed), true);
});

test('Hindi word matches an English product name through synonyms', () => {
  const [line] = buildLines('चीनी 2 packet 140 rupees', [product('x', 'Sugar', 'packet', 7000, 10)]).lines;
  assert.equal(line.product?.name, 'Sugar');
});

test('whole-unit products reject fractions; stock is checked', () => {
  const [half] = buildLines('आधा packet चीनी', catalogue).lines;
  assert.ok(problemsOf(half).some((p) => p.code === 'whole_units'));
  const [many] = buildLines('चीनी 50 packet', catalogue).lines;
  assert.ok(problemsOf(many).some((p) => p.code === 'low_stock'));
  assert.equal(problemsOf(many, { allowNegativeStock: true }).some((p) => p.code === 'low_stock'), false);
});

test('commands: delete and edit by voice', () => {
  const { lines } = buildLines('आटा 5 किलो आलू 3 किलो चीनी 1 पैकेट', catalogue);
  assert.equal(lines.length, 3);
  const { commands } = parseVoiceText('आलू हटाओ');
  assert.deepEqual(commands, [{ type: 'delete', name: 'आलू' }]);

  const afterDelete = applyCommands(lines, commands);
  assert.deepEqual(afterDelete.lines.map((l) => l.product.name), ['Atta', 'Sugar']);

  const edit = parseVoiceText('आटा 8 किलो करो').commands;
  assert.equal(edit[0].type, 'edit');
  const afterEdit = applyCommands(afterDelete.lines, edit);
  assert.equal(afterEdit.lines[0].quantity, 8);
  assert.equal(afterEdit.lines[0].amountPaise, 36000);

  const missing = applyCommands(lines, parseVoiceText('namak hatao').commands);
  assert.equal(missing.messages[0].type, 'warning');
});

test('adding more by voice appends items; price edit by voice', () => {
  const first = buildLines('आटा 2 किलो', catalogue).lines;
  const more = buildLines('चीनी 1 पैकेट 70 रुपये', catalogue).lines;
  assert.equal([...first, ...more].length, 2);
  const priced = applyCommands(first, parseVoiceText('आटा का दाम 50 रुपये करो').commands);
  assert.equal(priced.lines[0].amountPaise, 10000); // 50 per Kg x 2 Kg
});

test('empty and noise input produce no lines', () => {
  assert.deepEqual(buildLines('', catalogue).lines, []);
  assert.deepEqual(buildLines('   ,  . ', catalogue).lines, []);
});

test('orphan pieces split by commas are stitched back together', () => {
  const lines = buildLines('आटा 5 किलो, 445 रुपये, आलू 3 किलो', catalogue).lines;
  assert.equal(lines.length, 2);
  assert.equal(lines[0].amountPaise, 44500);
});

test('a name of several words stays one product when the quantity comes first', () => {
  const dal = [product('d1', 'Arhar Dal', 'kg', 14500, 50, ['अरहर दाल']), product('d2', 'Chana Dal', 'kg', 9600, 50, ['चना दाल']), ...catalogue];
  for (const text of ['2 kg arhar dal', 'दो किलो अरहर दाल', 'arhar dal 2 kg']) {
    const items = parseVoiceText(text).items;
    assert.equal(items.length, 1, text);
    assert.equal(items[0].qty, 2, text);
  }
  const lines = buildLines('2 किलो चना दाल 190 रुपये, 1 पैकेट टाटा नमक', dal).lines;
  assert.equal(lines.length, 2);
  assert.equal(lines[0].product._id, 'd2');
  assert.equal(lines[0].amountPaise, 19000);
});

test('Roman "dhai" is a product (dahi) unless a unit follows it', () => {
  assert.equal(parseVoiceText('dhai 1 kg 60 rupees').items.length, 1);
  assert.equal(parseVoiceText('dhai 1 kg 60 rupees').items[0].name, 'dhai');
  assert.equal(parseVoiceText('dhai kilo aata').items[0].qty, 2.5);
  assert.equal(parseVoiceText('ढाई किलो आटा').items[0].qty, 2.5);
});
