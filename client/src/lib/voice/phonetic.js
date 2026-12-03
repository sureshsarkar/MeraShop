// Phonetic keys let "आटा", "aata", "atta" and "Atta" compare as equal, and "cheeni" ~ "चीनी" ~ "chini".

const CONSONANTS = {
  क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'n', च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'n', ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n',
  त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n', प: 'p', फ: 'ph', ब: 'b', भ: 'bh', म: 'm', य: 'y', र: 'r', ल: 'l', व: 'v', श: 'sh', ष: 'sh',
  स: 's', ह: 'h', ळ: 'l',
};
const NUKTA_FORMS = { ड: 'r', ढ: 'r', ज: 'j', फ: 'f', ख: 'kh', ग: 'g', क: 'k' };
const VOWELS = { अ: 'a', आ: 'aa', इ: 'i', ई: 'ee', उ: 'u', ऊ: 'oo', ऋ: 'ri', ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au', ऑ: 'o', ऍ: 'e' };
const MATRAS = { 'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'o', 'ॅ': 'e' };
const VIRAMA = '्';
const NUKTA = '़';
const isDevanagari = (ch) => ch >= 'ऀ' && ch <= 'ॿ';

/** Devanagari -> rough Latin transliteration (schwa dropped at the end of a word). Non-Devanagari text is returned unchanged. */
export function devanagariToRoman(text) {
  const chars = [...text.normalize('NFC')];
  let out = '';
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    if (!isDevanagari(ch)) { out += ch; continue; }
    let roman = CONSONANTS[ch];
    if (roman !== undefined) {
      if (ch === 'क' && chars[i + 1] === VIRAMA && chars[i + 2] === 'ष') { roman = 'ksh'; i += 2; }
      else if (ch === 'ज' && chars[i + 1] === VIRAMA && chars[i + 2] === 'ञ') { roman = 'gy'; i += 2; }
      else if (chars[i + 1] === NUKTA) { roman = NUKTA_FORMS[ch] || roman; i += 1; }
      out += roman;
      const next = chars[i + 1];
      if (next === VIRAMA) i += 1; // conjunct: no vowel
      else if (MATRAS[next]) { out += MATRAS[next]; i += 1; }
      else if (next && isDevanagari(next) && next !== 'ः') out += 'a'; // inherent vowel, dropped at word end
      continue;
    }
    if (VOWELS[ch]) out += VOWELS[ch];
    else if (MATRAS[ch]) out += MATRAS[ch];
    else if (ch === 'ं') out += 'n';
    // chandrabindu, visarga, nukta, danda etc. carry no sound we need
  }
  return out;
}

const DIGRAPHS = [['chh', 'c'], ['ch', 'c'], ['sh', 's'], ['kh', 'k'], ['gh', 'g'], ['jh', 'j'], ['th', 't'], ['dh', 'd'], ['bh', 'b'], ['ph', 'f'], ['ck', 'k'], ['ng', 'n'], ['ksh', 'ks']];
const VOWEL_CLASSES = [['aa', 'a'], ['ee', 'i'], ['ii', 'i'], ['oo', 'u'], ['uu', 'u'], ['ai', 'e'], ['ei', 'e'], ['au', 'o'], ['ou', 'o'], ['ay', 'e'], ['ey', 'e']];

/** Sound-alike key for ONE word. Equal keys mean "probably the same word, spelled differently". */
export function phoneticKey(word) {
  let s = devanagariToRoman(String(word)).toLowerCase().replace(/[^a-z]/g, '');
  if (!s) return '';
  s = s.replace(/w/g, 'v').replace(/z/g, 'j').replace(/q/g, 'k').replace(/x/g, 'ks').replace(/c(?=[ei])/g, 's');
  for (const [from, to] of DIGRAPHS) s = s.split(from).join(to);
  for (const [from, to] of VOWEL_CLASSES) s = s.split(from).join(to);
  s = s.replace(/h$/, '').replace(/(.)\1+/g, '$1'); // trailing aspirate, doubled letters (atta -> ata)
  return s;
}

export const normalizeText = (text) =>
  String(text || '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

export function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    for (let j = 1; j <= b.length; j += 1) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** 0..1 similarity of two phonetic keys. Very short keys must match exactly. */
export function keySimilarity(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (Math.min(a.length, b.length) <= 2) return 0;
  return 1 - levenshtein(a, b) / Math.max(a.length, b.length);
}
