import { FRACTION_WORDS, MINUS_QUARTER, MULTIPLIERS, NUMBER_WORDS, PLUS_HALF, PLUS_QUARTER } from './lexicon.js';

const DEVANAGARI_DIGITS = '०१२३४५६७८९';

/** ५ -> 5 */
export const normalizeDigits = (text) => String(text).replace(/[०-९]/g, (d) => String(DEVANAGARI_DIGITS.indexOf(d)));

const isDigits = (token) => /^\d+(\.\d+)?$/.test(token || '');
const round3 = (n) => Math.round(n * 1000) / 1000;

/** A single plain number (digits, or one Hindi/English number word) without multipliers: used after साढ़े / सवा / पौने. */
function readBase(tokens, i) {
  const token = tokens[i];
  if (isDigits(token)) return { value: Number(token), next: i + 1 };
  if (NUMBER_WORDS.has(token)) return { value: NUMBER_WORDS.get(token), next: i + 1 };
  return null;
}

function withMultiplier(result, tokens) {
  const m = MULTIPLIERS.get(tokens[result.next]);
  return m ? { value: result.value * m, next: result.next + 1 } : result;
}

/**
 * Read a number starting at tokens[i]. Understands digits ("445"), Hindi / Hinglish / English words
 * ("चार सौ पैंतालीस", "paanch", "twenty five"), fractions ("डेढ़", "ढाई", "सवा दो", "साढ़े तीन", "पौने दो") and
 * multipliers ("दो हज़ार", "सवा सौ"). Returns { value, next } or null when no number starts here.
 */
export function readNumber(tokens, i) {
  const token = tokens[i];
  if (token === undefined) return null;

  if (PLUS_HALF.has(token)) {
    const base = readBase(tokens, i + 1);
    if (!base) return null;
    const r = withMultiplier({ value: base.value + 0.5, next: base.next }, tokens);
    return { value: round3(r.value), next: r.next };
  }
  if (MINUS_QUARTER.has(token)) {
    const base = readBase(tokens, i + 1);
    if (!base) return null;
    const r = withMultiplier({ value: base.value - 0.25, next: base.next }, tokens);
    return { value: round3(r.value), next: r.next };
  }
  if (PLUS_QUARTER.has(token)) {
    const base = readBase(tokens, i + 1);
    const r = withMultiplier(base ? { value: base.value + 0.25, next: base.next } : { value: 1.25, next: i + 1 }, tokens);
    return { value: round3(r.value), next: r.next };
  }
  if (FRACTION_WORDS.has(token)) {
    const r = withMultiplier({ value: FRACTION_WORDS.get(token), next: i + 1 }, tokens);
    return { value: round3(r.value), next: r.next };
  }

  if (isDigits(token)) return withMultiplier({ value: Number(token), next: i + 1 }, tokens);

  if (NUMBER_WORDS.has(token) || MULTIPLIERS.has(token)) {
    let total = 0;
    let current = 0;
    let j = i;
    let lastWasSmall = false;
    while (j < tokens.length) {
      const word = tokens[j];
      if (NUMBER_WORDS.has(word)) {
        const v = NUMBER_WORDS.get(word);
        if (lastWasSmall) {
          // "twenty five" = 25, but "paanch das" is two separate numbers
          if (current >= 20 && current % 10 === 0 && v > 0 && v < 10) current += v;
          else break;
        } else current += v;
        lastWasSmall = true;
      } else if (MULTIPLIERS.has(word)) {
        const m = MULTIPLIERS.get(word);
        if (m === 100) current = (current || 1) * 100;
        else { total += (current || 1) * m; current = 0; }
        lastWasSmall = false;
      } else break;
      j += 1;
    }
    return { value: round3(total + current), next: j };
  }
  return null;
}
