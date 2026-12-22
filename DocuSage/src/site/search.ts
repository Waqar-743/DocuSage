import type { Clause } from './content';

const COMMON = new Set(
  'a an and any are as at be can do does for from how i if in is it its long many me much my of on or the there this to was what when where which who will with you your'.split(' '),
);

const words = (text: string) => (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => !COMMON.has(w));

/** Treats "return", "returned" and "returns" as the same word. */
function same(a: string, b: string): boolean {
  if (a === b) return true;
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  return short.length >= 3 && long.startsWith(short) && /^(s|es|d|ed|ing|al|ment|ments)$/.test(long.slice(short.length));
}

/** The best clause for a question, or null when no word matches. Rare words count for more. */
export function findClause(question: string, clauses: Clause[]): Clause | null {
  const asked = [...new Set(words(question))];
  const texts = clauses.map((c) => words(c.text));
  let best: Clause | null = null;
  let top = 0;
  clauses.forEach((clause, i) => {
    const score = asked.reduce((sum, q) => {
      if (!texts[i].some((w) => same(q, w))) return sum;
      return sum + 1 / texts.filter((t) => t.some((w) => same(q, w))).length;
    }, 0);
    if (score > top) {
      top = score;
      best = clause;
    }
  });
  return best;
}
