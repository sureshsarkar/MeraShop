import { SYNONYM_GROUPS } from './lexicon.js';
import { keySimilarity, normalizeText, phoneticKey } from './phonetic.js';

// Matches what the shopkeeper SAID ("आटा", "cheeni", "tata namak") to products in the catalogue.
// Strategy, best to worst: identical text, same sound, same meaning in another language (synonyms),
// all spoken words found in the product name, then fuzzy sound-alike. Close calls are reported as ambiguous.

const wordKey = (word) => phoneticKey(word);
const phraseKey = (text) => normalizeText(text).split(' ').filter(Boolean).map(wordKey).join(' ');

// phrase key -> group ids
const GROUPS = new Map();
SYNONYM_GROUPS.forEach((group, id) => {
  for (const phrase of group) {
    const key = phraseKey(phrase);
    if (!GROUPS.has(key)) GROUPS.set(key, new Set());
    GROUPS.get(key).add(id);
  }
});

const groupsOf = (key) => GROUPS.get(key) || new Set();
const intersects = (a, b) => [...a].some((x) => b.has(x));

function describe(text) {
  const norm = normalizeText(text);
  const words = norm.split(' ').filter(Boolean);
  const keys = words.map(wordKey);
  const key = keys.join(' ');
  return { text, norm, key, compact: keys.join(''), tokens: words.map((w, i) => ({ norm: w, key: keys[i], groups: groupsOf(keys[i]) })), groups: groupsOf(key) };
}

/** Pre-compute searchable forms of every product (name + Hindi/Hinglish aliases). Build once per catalogue change. */
export function buildIndex(products) {
  return products.map((product) => ({
    product,
    candidates: [product.name, ...(product.aliases || [])].filter(Boolean).map(describe),
  }));
}

const tokenMatches = (q, c) => q.key === c.key || keySimilarity(q.key, c.key) >= 0.85 || (q.groups.size > 0 && intersects(q.groups, c.groups));

function scoreCandidate(q, c) {
  if (!q.norm || !c.norm) return 0;
  if (q.norm === c.norm) return 1;
  if (q.key === c.key) return 0.97;
  if (q.groups.size && intersects(q.groups, c.groups)) return 0.93;

  const covered = q.tokens.filter((qt) => c.tokens.some((ct) => tokenMatches(qt, ct))).length;
  if (q.tokens.length && covered === q.tokens.length) return 0.9 + 0.04 * (q.tokens.length / c.tokens.length);

  const sim = keySimilarity(q.compact, c.compact);
  if (sim >= 0.8) return sim * 0.95;
  return covered > 0 ? 0.55 * (covered / q.tokens.length) : sim * 0.6;
}

/**
 * Find the product a spoken name refers to.
 * Returns { product, score, alternatives: [{product, score}], ambiguous }.
 * `product` is null when nothing is similar enough; `ambiguous` is true when two products are almost equally likely.
 */
export function matchName(index, spokenName) {
  const q = describe(spokenName);
  const scored = index
    .map(({ product, candidates }) => ({ product, score: Math.max(0, ...candidates.map((c) => scoreCandidate(q, c))) }))
    .filter((s) => s.score >= 0.5)
    .sort((a, b) => b.score - a.score);
  const best = scored[0];
  if (!best || best.score < 0.8) return { product: null, score: best?.score || 0, alternatives: scored.slice(0, 4), ambiguous: false };
  const runnerUp = scored[1];
  const ambiguous = Boolean(runnerUp && runnerUp.score >= 0.8 && best.score - runnerUp.score < 0.02 && best.score < 1);
  return { product: best.product, score: best.score, alternatives: scored.slice(0, 4), ambiguous };
}
