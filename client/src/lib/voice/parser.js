import {
  CONJUNCTIONS, CURRENCY_WORDS, DECIMAL_UNITS, DELETE_WORDS, EACH_WORDS, EDIT_WORDS, FILLER_PHRASES, FILLER_WORDS, PRICE_WORDS,
  MULTIPLIERS, QUARTER_KG_WORDS, RATE_WORDS, UNIT_LABELS, UNIT_WORDS,
} from './lexicon.js';
import { normalizeDigits, readNumber } from './numbers.js';
import { buildIndex, matchName } from './matcher.js';
import { convertQuantity, rateTotalPaise, round3 } from './units.js';

export { convertQuantity };

// Turns text such as
//   "आटा 5 किलो 445 रुपये, आलू 3 किलो 40 रुपये, एक पैकेट चीनी 75 रुपये।"
// into order lines. It never decides silently: anything it had to guess is attached to the line as a note or problem
// that the shopkeeper must resolve before the order can be saved.

let sequence = 0;
const nextKey = () => `v${Date.now().toString(36)}${(sequence += 1)}`;
const PHRASE_RX = FILLER_PHRASES.slice().sort((a, b) => b.length - a.length)
  .map((p) => new RegExp(`(?<![\\p{L}\\p{M}])${p}(?![\\p{L}\\p{M}])`, 'giu'));

// ---- 1. text -> chunks -> tokens -----------------------------------------------------------------------------------
export function preprocess(text) {
  let s = normalizeDigits(String(text || '')).normalize('NFC').toLowerCase();
  s = s.replace(/(?<!\d)\/|\/(?!\d)/g, ' per '); // "38/kg", "₹/kg" (but not the fraction 1/2)
  s = s.replace(/₹/g, ' ₹ ').replace(/(^|[\s\d])(?:रु|रू)\.?(?=\s|$)/gu, '$1 रुपये ').replace(/\brs\.?(?=\s|\d|$)/g, ' rupees ');
  s = s.replace(/(\d),(\d{3})(?!\d)/g, '$1$2').replace(/(\d),(\d{3})(?!\d)/g, '$1$2'); // 1,500 -> 1500
  s = s.replace(/(\d)([^\d\s.,।;|])/gu, '$1 $2').replace(/([^\d\s.,।;|])(\d)/gu, '$1 $2');
  for (const rx of PHRASE_RX) s = s.replace(rx, ' ');
  s = s.replace(/(?<!\d)\.|\.(?!\d)/g, '|').replace(/[,।;\n|]+/g, '|');
  return s.split('|').map((c) => c.trim()).filter(Boolean);
}

// Typed in Roman letters, "dhai" is just as often dahi (curd) as it is ढाई (2.5).
const ROMAN_DHAI = new Set(['dhai']);

export function tokenize(chunk) {
  const words = chunk.split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{M}\p{N}₹@]+|[^\p{L}\p{M}\p{N}₹@]+$/gu, '')).filter(Boolean);
  const tokens = [];
  for (let i = 0; i < words.length;) {
    const word = words[i];
    // So it only counts as a number when a unit, multiplier or currency word follows ("dhai kilo", "dhai sau").
    const after = words[i + 1];
    const maybeCurd = ROMAN_DHAI.has(word) && !(UNIT_WORDS.has(after) || MULTIPLIERS.has(after) || CURRENCY_WORDS.has(after) || QUARTER_KG_WORDS.has(after));
    const number = maybeCurd ? null : readNumber(words, i);
    if (number) { tokens.push({ t: 'NUM', v: number.value }); i = number.next; continue; }
    i += 1;
    if (QUARTER_KG_WORDS.has(word)) {
      const last = tokens.at(-1);
      if (last?.t === 'NUM') last.v = round3(last.v * 0.25); else tokens.push({ t: 'NUM', v: 0.25 });
      tokens.push({ t: 'UNIT', code: 'kg' });
      if (UNIT_WORDS.get(words[i]) === 'kg') i += 1; // "पाव किलो": the Kg is already implied
    } else if (UNIT_WORDS.has(word)) tokens.push({ t: 'UNIT', code: UNIT_WORDS.get(word) });
    else if (CURRENCY_WORDS.has(word)) tokens.push({ t: 'CUR' });
    else if (CONJUNCTIONS.has(word)) tokens.push({ t: 'CONJ' });
    else if (DELETE_WORDS.has(word)) tokens.push({ t: 'DEL' });
    else if (EDIT_WORDS.has(word)) tokens.push({ t: 'EDIT' });
    else if (RATE_WORDS.has(word)) tokens.push({ t: 'RATEW' });
    else if (EACH_WORDS.has(word)) tokens.push({ t: 'EACHW' });
    else if (PRICE_WORDS.has(word)) tokens.push({ t: 'PRICEW' });
    else if (FILLER_WORDS.has(word)) continue;
    else tokens.push({ t: 'WORD', raw: word });
  }
  return tokens;
}

// ---- 2. tokens -> spoken items ---------------------------------------------------------------------------------------
const blank = () => ({ nameTokens: [], qty: null, unit: null, price: null, priceKind: null, priceUnit: null, bareQty: false, barePrice: false, pendingPrice: false });

/**
 * Does a price that was just read turn out to be a per-unit rate? Looks at the tokens from `k`:
 *   "per kg", "/kg", "per ek kg", "each"   (a clear marker, always a rate)
 *   "₹ kg", "₹ ek kg"                      (only after a currency word; "ek kg" also needs a quantity already,
 *                                           and must not be the start of the next product: "40 rs 1 kg sugar")
 * Returns { end, unit } (index of the last token used; unit null = "the line's own unit"), or null.
 */
function rateSuffix(tokens, k, { afterCurrency = false, hasQty = false } = {}) {
  const first = tokens[k];
  if (first?.t === 'EACHW') return { end: k, unit: null };
  let j = k;
  const hasMarker = first?.t === 'RATEW';
  if (hasMarker) j += 1;
  const one = tokens[j]?.t === 'NUM' && tokens[j].v === 1 && tokens[j + 1]?.t === 'UNIT';
  if (one && (hasMarker || (afterCurrency && hasQty && tokens[j + 2]?.t !== 'WORD'))) return { end: j + 1, unit: tokens[j + 1].code };
  if (tokens[j]?.t === 'UNIT' && (hasMarker || afterCurrency)) return { end: j, unit: tokens[j].code };
  if (hasMarker && afterCurrency) return { end: k, unit: null }; // "₹40 per" with the unit left out
  return null;
}

export function parseChunk(tokens) {
  const items = [];
  let cur = blank();
  let pendingRate = false;
  const hasContent = () => cur.nameTokens.length || cur.qty != null || cur.price != null || cur.unit;
  const flush = () => { if (hasContent()) items.push({ ...cur, name: cur.nameTokens.join(' ') }); cur = blank(); };

  for (let i = 0; i < tokens.length; i += 1) {
    const tk = tokens[i];
    const next = tokens[i + 1];
    if (tk.t === 'WORD') {
      // A new product starts here, unless this word continues a name we are already reading:
      // "2 किलो अरहर दाल" has the quantity first, and "दाल" belongs to "अरहर".
      if (cur.nameTokens.length && (cur.qty != null || cur.price != null) && tokens[i - 1]?.t !== 'WORD') flush();
      cur.nameTokens.push(tk.raw);
    } else if (tk.t === 'NUM') {
      if (next?.t === 'UNIT') { // "5 किलो"
        if (cur.qty != null) flush();
        cur.qty = tk.v; cur.unit = next.code; i += 1;
      } else if (next?.t === 'CUR') { // "445 रुपये" (optionally "... किलो" = per-unit rate)
        if (cur.price != null) flush();
        cur.price = tk.v; cur.priceKind = pendingRate ? 'rate' : 'amount'; pendingRate = false; i += 1;
        const rate = rateSuffix(tokens, i + 1, { afterCurrency: true, hasQty: cur.qty != null });
        if (rate) { cur.priceKind = 'rate'; cur.priceUnit = rate.unit; i = rate.end; }
      } else if (cur.pendingPrice || pendingRate) { // "₹ 445", "₹38 per kg", "rate 40", "@ 38/kg"
        if (cur.price != null) flush();
        cur.price = tk.v; cur.priceKind = pendingRate ? 'rate' : 'amount'; cur.pendingPrice = false; pendingRate = false;
        const rate = rateSuffix(tokens, i + 1, { hasQty: cur.qty != null });
        if (rate) { cur.priceKind = 'rate'; cur.priceUnit = rate.unit; i = rate.end; }
      } else if (cur.qty != null && rateSuffix(tokens, i + 1)) { // "38 per kg", "35 each": no ₹ said
        if (cur.price != null) flush();
        const rate = rateSuffix(tokens, i + 1);
        cur.price = tk.v; cur.priceKind = 'rate'; cur.priceUnit = rate.unit; i = rate.end;
      } else if (cur.qty == null) { cur.qty = tk.v; cur.bareQty = true; } // a number with no unit: needs confirming
      else if (cur.price == null) { cur.price = tk.v; cur.priceKind = 'amount'; cur.barePrice = true; }
      else { flush(); cur.qty = tk.v; cur.bareQty = true; }
    } else if (tk.t === 'UNIT') {
      if (cur.unit != null) flush();
      cur.unit = tk.code;
    } else if (tk.t === 'CUR') {
      if (next?.t === 'NUM') cur.pendingPrice = true;
    } else if (tk.t === 'RATEW') {
      if (next?.t === 'NUM' || next?.t === 'CUR') pendingRate = true;
    } else if (tk.t === 'PRICEW') {
      if (next?.t === 'NUM') cur.pendingPrice = true;
    } else if (tk.t === 'CONJ') flush();
  }
  flush();
  return items;
}

// Pieces split by a comma may belong together: "आटा 5 किलो, 445 रुपये"  or  "एक पैकेट, चीनी 75 रुपये".
const canMerge = (target, src) => ['qty', 'unit', 'price'].every((f) => src[f] == null || target[f] == null);
function mergeInto(target, src) {
  for (const f of ['qty', 'unit', 'price', 'priceKind', 'priceUnit']) if (target[f] == null && src[f] != null) target[f] = src[f];
  target.bareQty = target.bareQty || src.bareQty;
  target.barePrice = target.barePrice || src.barePrice;
}

function stitch(items) {
  const out = [];
  let carry = null;
  for (const item of items) {
    if (!item.name) {
      if (out.length && canMerge(out.at(-1), item)) mergeInto(out.at(-1), item);
      else { if (carry) out.push(carry); carry = item; }
    } else {
      if (carry && canMerge(item, carry)) { mergeInto(item, carry); carry = null; }
      out.push(item);
    }
  }
  if (carry) out.push(carry);
  return out;
}

/** Split recognised text into new items and edit/delete commands ("आलू हटाओ", "आलू 4 किलो करो"). */
export function parseVoiceText(text) {
  const items = [];
  const commands = [];
  const chunks = preprocess(text);
  for (const chunk of chunks) {
    const tokens = tokenize(chunk);
    if (tokens.some((t) => t.t === 'DEL')) {
      const name = tokens.filter((t) => t.t === 'WORD').map((t) => t.raw).join(' ');
      if (name) commands.push({ type: 'delete', name });
    } else if (tokens.some((t) => t.t === 'EDIT') && tokens.some((t) => t.t === 'NUM')) {
      const [edit] = parseChunk(tokens.filter((t) => t.t !== 'EDIT'));
      if (edit?.name) commands.push({ type: 'edit', name: edit.name, qty: edit.qty, unit: edit.unit, price: edit.price, priceKind: tokens.some((t) => t.t === 'PRICEW') ? 'rate' : edit.priceKind });
    } else items.push(...parseChunk(tokens));
  }
  return { normalized: chunks.join(', '), items: stitch(items), commands };
}

// ---- 3. spoken items -> order lines ----------------------------------------------------------------------------------
const labelOf = (code) => UNIT_LABELS[code] || code;

/** Problems that BLOCK saving (must be fixed by editing). Recomputed whenever the line changes. */
export function problemsOf(line, ctx = {}) {
  const problems = [];
  if (!line.product) problems.push({ code: 'no_product', message: line.spokenName ? `No product found for “${line.spokenName}”. Choose one or add it.` : 'Choose a product.' });
  if (!(line.quantity > 0)) problems.push({ code: 'no_qty', message: 'Quantity is missing.' });
  if (line.product && line.quantity > 0) {
    if (!DECIMAL_UNITS.has(line.product.unit) && !Number.isInteger(line.quantity)) problems.push({ code: 'whole_units', message: `${line.product.name} is sold in whole ${labelOf(line.product.unit)}s only.` });
    if (!ctx.allowNegativeStock && line.product.stock < line.quantity) problems.push({ code: 'low_stock', message: `Only ${line.product.stock} ${labelOf(line.product.unit)} in stock.` });
  }
  if (line.rateConflict) problems.push({ code: 'rate_unit_mismatch', message: line.rateConflict });
  else if (line.product && line.amountPaise === 0) problems.push({ code: 'zero_price', message: 'Price is ₹0. Enter the amount.' });
  return problems;
}

/** A line can be saved when it has no problems and every "please confirm" note has been acknowledged. */
export const isLineReady = (line, ctx) => problemsOf(line, ctx).length === 0 && (!line.notes?.length || line.acknowledged);

export function makeLine({ product = null, quantity = 1, amountPaise, priceSource = 'catalogue', spokenName = '', notes = [], info = [], voice = false, raw = '', alternatives = [] }) {
  const qty = quantity;
  const amount = amountPaise ?? (product && qty ? Math.round(product.sellingPricePaise * qty) : 0);
  return {
    key: nextKey(), product, productId: product?._id, name: product?.name || spokenName, unit: product?.unit, quantity: qty,
    amountPaise: amount, unitPricePaise: qty ? amount / qty : product?.sellingPricePaise || 0, priceSource,
    spokenName, notes, info, acknowledged: notes.length === 0, voice, raw, alternatives,
  };
}

/** Change a line's quantity; price follows the catalogue rate unless the price was spoken/overridden. */
export function withQuantity(line, quantity) {
  const amountPaise = Math.round(line.unitPricePaise * quantity);
  return { ...line, quantity, amountPaise };
}

export function withProduct(line, product) {
  const quantity = line.quantity > 0 ? line.quantity : null;
  const keepSpoken = line.priceSource === 'spoken' && quantity;
  const amountPaise = keepSpoken ? line.amountPaise : Math.round(product.sellingPricePaise * (quantity || 0));
  return {
    ...line, product, productId: product._id, name: product.name, unit: product.unit, amountPaise, rateConflict: undefined,
    unitPricePaise: quantity ? amountPaise / quantity : product.sellingPricePaise,
    priceSource: keepSpoken ? 'spoken' : 'catalogue',
    notes: line.notes.filter((n) => !['ambiguous_product', 'low_confidence'].includes(n.code)), acknowledged: true,
  };
}

function resolveItem(item, index, text) {
  const notes = [];
  const info = [];
  const match = item.name ? matchName(index, item.name) : { product: null, score: 0, alternatives: [], ambiguous: false };
  const product = match.product;
  let quantity = item.qty;

  if (product) {
    if (match.ambiguous) notes.push({ code: 'ambiguous_product', message: `“${item.name}” could be ${match.alternatives.slice(0, 3).map((a) => a.product.name).join(' or ')}. Matched ${product.name}.` });
    else if (match.score < 0.9) notes.push({ code: 'low_confidence', message: `Not sure: matched “${item.name}” to ${product.name}.` });
  }

  let spokenQty = quantity;
  if (quantity != null && product) {
    if (item.unit && item.unit !== product.unit) {
      const converted = convertQuantity(quantity, item.unit, product.unit);
      if (converted == null) {
        notes.push({ code: 'unit_mismatch', message: `${product.name} is sold in ${labelOf(product.unit)}, but you said ${labelOf(item.unit)}. Check the quantity.` });
      } else {
        info.push(`${quantity} ${labelOf(item.unit)} = ${converted} ${labelOf(product.unit)}`);
        quantity = converted;
      }
    } else if (!item.unit) {
      notes.push({ code: 'bare_qty', message: `No unit said for ${quantity}: using ${labelOf(product.unit)}.` });
    }
  }

  let amountPaise;
  let rate = null;
  let rateConflict = null;
  let priceSource = 'catalogue';
  if (item.price != null) {
    priceSource = 'spoken';
    if (item.priceKind === 'rate' && spokenQty != null) {
      const rateUnit = item.priceUnit || item.unit || product?.unit;
      const total = rateTotalPaise(spokenQty, item.unit, item.price, rateUnit);
      rate = { price: item.price, unit: rateUnit };
      if (total == null) { // 4 kg at "₹38 per litre": never guess a total
        amountPaise = 0;
        rateConflict = `You gave ₹${item.price} per ${labelOf(rateUnit)} but the quantity is in ${labelOf(item.unit)}. Enter the amount yourself.`;
      } else {
        amountPaise = total;
        info.push(`₹${item.price} per ${labelOf(rateUnit)}`);
      }
    } else {
      amountPaise = Math.round(item.price * 100);
      if (item.barePrice) notes.push({ code: 'bare_price', message: `₹${item.price} was taken as the price for this line (no “rupees” said).` });
    }
  } else if (product && quantity > 0) {
    amountPaise = Math.round(product.sellingPricePaise * quantity);
    info.push('Price from catalogue');
  }

  const line = makeLine({ product, quantity: quantity > 0 ? quantity : null, amountPaise, priceSource, spokenName: item.name, notes, info, voice: true, raw: text, alternatives: match.alternatives.map((a) => a.product) });
  if (!product && !quantity && amountPaise == null) line.amountPaise = 0;
  if (rate) line.rate = rate;
  if (rateConflict) line.rateConflict = rateConflict;
  return line;
}

/**
 * Parse recognised speech into lines. `products` is the active catalogue ({ _id, name, aliases, unit, stock, sellingPricePaise }).
 * Returns { lines, commands, normalized }.
 */
export function buildLines(text, products, { index } = {}) {
  const parsed = parseVoiceText(text);
  const idx = index || buildIndex(products);
  return { normalized: parsed.normalized, commands: parsed.commands, lines: parsed.items.map((item) => resolveItem(item, idx, text)) };
}

// ---- 4. voice commands on the existing bill --------------------------------------------------------------------------
function findLine(lines, name) {
  const named = lines.filter((l) => l.product);
  if (!named.length) return null;
  const idx = buildIndex(named.map((l) => ({ ...l.product, aliases: [...(l.product.aliases || []), l.spokenName].filter(Boolean), _line: l.key })));
  const match = matchName(idx, name);
  return match.product ? lines.find((l) => l.key === match.product._line) : null;
}

/** Apply "remove X" / "change X to 4 kg" to the bill. Returns { lines, messages }. */
export function applyCommands(lines, commands) {
  let current = lines;
  const messages = [];
  for (const command of commands) {
    const target = findLine(current, command.name);
    if (!target) { messages.push({ type: 'warning', text: `Could not find “${command.name}” in this order.` }); continue; }
    if (command.type === 'delete') {
      current = current.filter((l) => l.key !== target.key);
      messages.push({ type: 'success', text: `Removed ${target.name}.` });
      continue;
    }
    let updated = target;
    if (command.qty != null) {
      const converted = command.unit ? convertQuantity(command.qty, command.unit, target.product.unit) : command.qty;
      if (converted == null) { messages.push({ type: 'warning', text: `${target.name} is sold in ${labelOf(target.product.unit)}; “${labelOf(command.unit)}” does not fit.` }); continue; }
      updated = withQuantity(updated, converted);
      messages.push({ type: 'success', text: `${target.name}: quantity ${converted} ${labelOf(target.product.unit)}.` });
    }
    if (command.price != null) {
      const amountPaise = command.priceKind === 'rate' ? Math.round(command.price * 100 * (updated.quantity || 1)) : Math.round(command.price * 100);
      updated = { ...updated, amountPaise, unitPricePaise: updated.quantity ? amountPaise / updated.quantity : amountPaise, priceSource: 'spoken' };
      messages.push({ type: 'success', text: `${target.name}: price ₹${amountPaise / 100}.` });
    }
    current = current.map((l) => (l.key === target.key ? updated : l));
  }
  return { lines: current, messages };
}
