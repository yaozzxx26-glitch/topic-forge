import test from 'node:test';
import assert from 'node:assert/strict';

import {
  charCount,
  sentences,
  clauses,
  firstChars,
  numberTokens,
  countHits,
  describe,
  clamp,
  soften,
  PAIN_WORDS,
  IDENTITY_WORDS,
} from '../src/core/text.js';

test('charCount counts code points and keeps spaces (they are part of length)', () => {
  assert.equal(charCount('打工人'), 3);
  assert.equal(charCount('打工人 下班后'), 7);
  assert.equal(charCount(''), 0);
  assert.equal(charCount('ab c'), 4);
});

test('charCount is safe on non-strings', () => {
  assert.equal(charCount(null), 0);
  assert.equal(charCount(undefined), 0);
});

test('sentences splits on Chinese terminal punctuation', () => {
  const parts = sentences('第一句话。第二句话！第三句？');
  assert.equal(parts.length, 3);
  assert.equal(parts[1], '第二句话');
});

test('sentences keeps a title without punctuation whole', () => {
  assert.deepEqual(sentences('月薪 8000 的女生怎么存下 5 万'), ['月薪 8000 的女生怎么存下 5 万']);
});

test('clauses also splits on spaces, because titles are spaced that way', () => {
  const parts = clauses('打工人下班后的 3 小时，决定了三年后的差距');
  assert.equal(parts.length, 4);
  assert.equal(parts[0], '打工人下班后的');
  assert.equal(parts[1], '3');
});

test('clauses drops empty fragments', () => {
  assert.deepEqual(clauses('，。，，'), []);
});

test('firstChars is a code-point slice', () => {
  assert.equal(firstChars('一二三四五', 3), '一二三');
  assert.equal(firstChars('一二三', 99), '一二三');
  assert.equal(firstChars('', 5), '');
});

test('numberTokens finds Arabic numbers and keeps percentages', () => {
  const tokens = numberTokens('月薪 8000 的女生，用 3 小时存下 5 万，涨了 40%');
  assert.ok(tokens.includes('8000'));
  assert.ok(tokens.includes('40%'));
  assert.equal(tokens.length, 4);
});

test('numberTokens also recognises Chinese numerals with a unit', () => {
  const tokens = numberTokens('三个方法，两年时间');
  assert.ok(tokens.some((token) => token.startsWith('三个')));
  assert.ok(tokens.some((token) => token.includes('两年')));
});

test('countHits counts every occurrence and returns positions', () => {
  const result = countHits('你越努力越焦虑，你越想躺平', ['你', '焦虑']);
  assert.equal(result.count, 3);
  assert.equal(result.hits.length, 3);
  assert.ok(result.hits.every((hit) => typeof hit.index === 'number' && hit.word));
  // Sorted by position so callers can talk about "opening" reliably.
  const indices = result.hits.map((hit) => hit.index);
  assert.deepEqual(indices, [...indices].sort((a, b) => a - b));
});

test('countHits returns an empty shape for empty input', () => {
  assert.deepEqual(countHits('', ['a']), { count: 0, hits: [] });
  assert.equal(countHits('任何文本', []).count, 0);
});

test('describe exposes every feature the scorer relies on', () => {
  const stats = describe('打工人下班后的 3 小时，决定了三年后的差距');
  for (const key of [
    'chars',
    'sentences',
    'clauses',
    'avgClause',
    'numbers',
    'numberTokens',
    'questions',
    'exclamations',
    'ellipsis',
    'punctuationDensity',
    'pain',
    'identity',
    'emotion',
    'contrast',
    'time',
    'action',
    'scene',
    'opening',
  ]) {
    assert.ok(key in stats, `missing feature: ${key}`);
  }
  assert.equal(stats.questions, 0);
  assert.ok(stats.identity >= 1, '打工人 should register as an identity word');
  assert.equal(stats.opening.length > 0, true);
});

test('describe flags questions and exclamations separately', () => {
  const stats = describe('你真的会休息吗？我试了三天！');
  assert.equal(stats.questions, 1);
  assert.equal(stats.exclamations, 1);
});

test('describe handles an empty title without throwing', () => {
  const stats = describe('');
  assert.equal(stats.chars, 0);
  assert.equal(stats.numbers, 0);
  assert.equal(stats.clauses, 0);
  assert.equal(stats.avgClause, 0);
});

test('describe recognises identity words from the dictionary', () => {
  const stats = describe(`这条是给${IDENTITY_WORDS[0]}看的`);
  assert.ok(stats.identity >= 1, `expected a hit for ${IDENTITY_WORDS[0]}`);
});

test('pain dictionary matches the words it claims to hold', () => {
  assert.ok(PAIN_WORDS.length > 0);
  const stats = describe(`每天都在${PAIN_WORDS[0]}，真的很${PAIN_WORDS[0]}`);
  assert.ok(stats.pain >= 2);
  assert.equal(stats.painWords.length, stats.pain);
});

test('clamp bounds values without rounding them', () => {
  assert.equal(clamp(-5), 0);
  assert.equal(clamp(105), 100);
  assert.equal(clamp(42.6), 42.6);
  assert.equal(clamp(Number.NaN), 0);
});

test('soften damps counts with diminishing returns', () => {
  const one = soften(1);
  const two = soften(2);
  const four = soften(4);
  assert.equal(soften(0), 0);
  assert.ok(two > one && four > two);
  assert.ok(four < 100);
  // The 2nd hit must add at least as much as the 4th.
  assert.ok(four - two <= two - one + 1e-9);
});
