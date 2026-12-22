import { expect, it } from 'vitest';
import { SAMPLE, SAMPLE_QUESTIONS } from './content';
import { findClause } from './search';

const find = (q: string) => findClause(q, SAMPLE.clauses)?.id ?? null;

it('finds the clause for each suggested question', () => {
  expect(SAMPLE_QUESTIONS.map(find)).toEqual(['3.2', '6.1', '4.1']);
});

it('returns nothing when no meaningful word matches', () => {
  expect(find('What is the wifi password?')).toBeNull();
  expect(find('is it the')).toBeNull();
  expect(find('')).toBeNull();
});
