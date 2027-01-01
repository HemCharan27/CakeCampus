import type { CakeItem } from './types';

const FILLER = new Set(['a', 'an', 'and', 'the', 'with', 'of', 'for', 'in', 'or', 'pure', 'flavour', 'flavoured', 'flavor', 'flavored']);

const singular = (w: string) => w.length > 3 ? w.replace(/ies?$/, 'y').replace(/([^s])s$/, '$1') : w;
const wordsOf = (text: string): string[] => text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').match(/[\p{L}\p{N}.]+/gu) || [];

/** Typing mistakes between what was typed and the start of a menu word: a letter wrong, missing, added or swapped */
function mistakes(typed: string, word: string): number {
  let before: number[] = [];
  let row = Array.from({ length: word.length + 1 }, (_, j) => j);
  for (let i = 1; i <= typed.length; i++) {
    const next = [i];
    for (let j = 1; j <= word.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (typed[i - 1] === word[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && typed[i - 1] === word[j - 2] && typed[i - 2] === word[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1);
    }
    [before, row] = [row, next];
  }
  return Math.min(...row);
}

/** Items in which every typed word is found. Only when there are none is a small spelling mistake forgiven. */
export function searchMenu(items: CakeItem[], query: string): CakeItem[] {
  const typed = wordsOf(query.toLowerCase()
    .replace(/\b(no|without) eggs?\b|\begg[- ]?free\b/g, 'eggless')
    .replace(/\bnon[- ]?veg(etarian)?\b/g, 'egg')
    .replace(/\bveg(etarian)?\b/g, 'eggless')
    .replace(/(\d)\s+(?=k?g\b)/g, '$1') // "1 kg" is written "1kg" on the menu
  ).map(singular).filter(w => !FILLER.has(w));

  const found = (c: CakeItem, forgiving: boolean) => {
    const egg = c.dietary === 'egg';
    const label = [c.name, c.category, ...c.flavours.map(f => f.key), c.itemType === 'biscuit' ? 'biscuit cookie' : 'cake', egg ? '' : 'eggless'].join(' ');
    const words = wordsOf(label).flatMap(w => [w, singular(w)]);
    const labelText = [...words, label.toLowerCase().replace(/[^a-z0-9]/g, '')].join(' ');
    const otherWords = [...wordsOf(c.description || ''), ...c.weights.map(w => w.key.toLowerCase().replace(/\s/g, ''))];
    return typed.every(t => {
      if (t === 'egg') return egg;
      if (labelText.includes(t) || otherWords.some(w => w.startsWith(t))) return true;
      const allowed = t.length < 4 ? 0 : t.length < 7 ? 1 : 2;
      return forgiving && allowed > 0 && words.some(w => mistakes(t, w) <= allowed);
    });
  };

  const exact = items.filter(c => found(c, false));
  const results = exact.length ? exact : items.filter(c => found(c, true));
  // Every cake comes in several flavours, so the ones named after the search go first
  const named = (c: CakeItem) => typed.every(t => wordsOf(c.name).some(w => w.startsWith(t) || singular(w) === t)) ? 0 : 1;
  return results.sort((a, b) => named(a) - named(b));
}
