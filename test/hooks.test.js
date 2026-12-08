import test from 'node:test';
import assert from 'node:assert/strict';

import {
  HOOKS,
  HOOK_INDEX,
  detectHooks,
  hookIds,
  hookScore,
  coreOf,
  missingHooks,
  suggestHooks,
  hookCoverage,
  formulaRepetition,
  openingReadMs,
} from '../src/core/hooks.js';

const STRONG = '月薪 8000 的女生，怎么在一年内存下 5 万';
const WEAK = '关于时间管理的一些想法';

test('there are twelve hook formulas and all carry a rewrite template', () => {
  assert.equal(HOOKS.length, 12);
  for (const hook of HOOKS) {
    assert.ok(hook.id && hook.name, 'every hook needs an id and a name');
    assert.ok(hook.weight > 0 && hook.weight <= 1, `${hook.id} weight out of range`);
    assert.ok(typeof hook.why === 'string' && hook.why.length > 4, `${hook.id} needs a reason`);
    assert.equal(typeof hook.rewrite, 'function', `${hook.id} needs a rewrite template`);
  }
});

test('HOOK_INDEX resolves every hook id', () => {
  assert.equal(HOOK_INDEX.size, HOOKS.length);
  for (const hook of HOOKS) assert.equal(HOOK_INDEX.get(hook.id).name, hook.name);
});

test('detectHooks finds identity and number signals in a strong title', () => {
  const found = detectHooks(STRONG);
  const ids = found.map((hook) => hook.id);
  assert.ok(ids.includes('identity-call'), `expected identity-call, got ${ids.join(',')}`);
  assert.ok(ids.includes('specific-number'), `expected specific-number, got ${ids.join(',')}`);
});

test('detectHooks marks hits inside the 15-character opening window', () => {
  const found = detectHooks(STRONG);
  for (const hook of found) {
    assert.equal(typeof hook.index, 'number');
    assert.equal(hook.inOpening, hook.index < 15, `${hook.id} opening flag disagrees with index`);
    assert.ok(hook.evidence, `${hook.id} should quote the matched text`);
  }
  assert.equal(found[0].inOpening, true);
});

test('detectHooks is sorted by position', () => {
  const indices = detectHooks(STRONG).map((hook) => hook.index);
  assert.deepEqual(indices, [...indices].sort((a, b) => a - b));
});

test('a title with no hook formula reports nothing', () => {
  assert.deepEqual(hookIds(WEAK), []);
});

test('hookScore separates a strong title from a flat one', () => {
  const strong = hookScore(STRONG);
  const weak = hookScore(WEAK);
  assert.ok(strong > 60, `strong title scored ${strong}`);
  assert.ok(weak < strong);
  assert.equal(weak, 0);
});

test('hookScore stays inside 0..100', () => {
  for (const title of [STRONG, WEAK, '', '99% 的人都不知道的 3 个真相']) {
    const score = hookScore(title);
    assert.ok(score >= 0 && score <= 100, `${title} scored ${score}`);
  }
});

test('coreOf strips the leading qualifier and keeps the phrase short', () => {
  const core = coreOf(STRONG);
  assert.equal(core, '月薪 8000 的女生');
  assert.ok(core.length <= 15, `core too long: ${core}`);
  assert.ok(!core.includes('，'));
});

test('coreOf survives a title with no comma', () => {
  const core = coreOf('三个方法让你不再内耗');
  assert.ok(core.length > 0 && core.length <= 15);
});

test('missingHooks is the complement of what the title already has', () => {
  const found = detectHooks(STRONG).length;
  const missing = missingHooks(STRONG);
  assert.equal(missing.length, HOOKS.length - found);
  assert.ok(missing.length > 0);
  for (const hook of missing) assert.ok(hook.rewrite);
});

test('suggestHooks takes the raw title and returns usable examples', () => {
  const suggestions = suggestHooks(WEAK, 2);
  assert.ok(suggestions.length > 0 && suggestions.length <= 2);
  for (const item of suggestions) {
    assert.ok(item.name && item.why);
    assert.ok(item.example.length > 6, `example too short: ${item.example}`);
  }
  // A title with nothing to fix needs nothing suggested.
  assert.deepEqual(suggestHooks('', 3), []);
});

test('suggestHooks never suggests a formula the title already uses', () => {
  const used = new Set(hookIds(STRONG));
  for (const item of suggestHooks(STRONG, 4)) {
    assert.equal(used.has(item.id), false, `${item.id} is already present`);
  }
});

test('hookCoverage counts how often each formula appears across titles', () => {
  const coverage = hookCoverage([STRONG, WEAK, '三个方法让你不再内耗']);
  assert.equal(coverage.length, HOOKS.length);
  const total = coverage.reduce((sum, row) => sum + row.count, 0);
  assert.ok(total > 0);
  for (const row of coverage) {
    assert.ok(row.share >= 0 && row.share <= 1);
    assert.ok(row.id && row.name);
  }
});

test('formulaRepetition flags titles that lean on one formula', () => {
  const same = [
    { title: 'a', hooks: [{ id: 'specific-number' }] },
    { title: 'b', hooks: [{ id: 'specific-number' }] },
    { title: 'c', hooks: [{ id: 'specific-number' }] },
  ];
  const mixed = [
    { title: 'a', hooks: [{ id: 'specific-number' }] },
    { title: 'b', hooks: [{ id: 'story' }] },
    { title: 'c', hooks: [{ id: 'conflict' }] },
  ];
  assert.ok(formulaRepetition(same) >= formulaRepetition(mixed));
  assert.equal(formulaRepetition([]), 0);
});

test('openingReadMs scales with the opening length', () => {
  const short = openingReadMs('三个方法');
  const long = openingReadMs('月薪 8000 的女生，怎么在一年内存下 5 万还顺便旅游了三次');
  assert.ok(long > short);
  assert.ok(short > 0);
});
