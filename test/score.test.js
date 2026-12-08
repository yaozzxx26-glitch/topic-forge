import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DIMENSIONS,
  DEFAULT_WEIGHTS,
  normalizeWeights,
  scoreTopic,
  scoreAll,
  gradeOf,
  weakestDimension,
  adviceFor,
} from '../src/core/score.js';

const STRONG = {
  title: '月薪 8000 的女生，怎么在一年内存下 5 万',
  sector: '财经',
  format: '口播',
  duration: 45,
  scenes: 2,
  talent: true,
  props: 2,
};

const FLAT = {
  title: '关于时间管理的一些想法',
  sector: '效率工具',
  format: '口播',
  duration: 90,
  scenes: 5,
  talent: true,
  props: 5,
};

test('there are six dimensions whose default weights sum to one', () => {
  assert.equal(DIMENSIONS.length, 6);
  const sum = DIMENSIONS.reduce((total, dimension) => total + dimension.weight, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9, `default weights sum to ${sum}`);
  for (const dimension of DIMENSIONS) {
    assert.ok(dimension.id && dimension.name, 'dimension needs id and name');
    assert.ok(typeof dimension.weight === 'number' && dimension.weight > 0);
  }
});

test('normalizeWeights rescales arbitrary numbers into a distribution', () => {
  const weights = normalizeWeights({ hook: 10, resonance: 1, information: 1, retention: 1, feasibility: 1, differentiation: 1 });
  const sum = Object.values(weights).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9);
  assert.ok(weights.hook > 0.6);
});

test('normalizeWeights falls back to defaults for garbage input', () => {
  const weights = normalizeWeights({ hook: -5, resonance: Number.NaN });
  const sum = Object.values(weights).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9);
  assert.ok(weights.hook > 0);
});

test('scoreTopic reports every field the UI reads', () => {
  const scored = scoreTopic(STRONG);
  for (const key of ['title', 'type', 'typeName', 'format', 'stats', 'hooks', 'dimensions', 'weights', 'total', 'grade']) {
    assert.ok(key in scored, `missing ${key}`);
  }
  assert.equal(scored.title, STRONG.title);
  assert.ok(scored.type.name || scored.typeName);
  assert.ok(scored.format.name);
  assert.ok(scored.grade.letter && scored.grade.label);
});

test('every dimension carries a value and evidence', () => {
  const scored = scoreTopic(STRONG);
  for (const dimension of DIMENSIONS) {
    const entry = scored.dimensions[dimension.id];
    assert.ok(entry, `missing dimension ${dimension.id}`);
    assert.ok(entry.value >= 0 && entry.value <= 100, `${dimension.id}=${entry.value}`);
    assert.ok(Array.isArray(entry.evidence), `${dimension.id} evidence must be an array`);
  }
});

test('total is the weighted sum of the six dimensions', () => {
  const scored = scoreTopic(STRONG);
  const expected = DIMENSIONS.reduce(
    (sum, dimension) => sum + scored.dimensions[dimension.id].value * scored.weights[dimension.id],
    0,
  );
  assert.ok(Math.abs(scored.total - expected) < 0.05, `total ${scored.total} vs ${expected}`);
});

test('a concrete, emotionally specific title beats a vague one', () => {
  const strong = scoreTopic(STRONG).total;
  const flat = scoreTopic(FLAT).total;
  assert.ok(strong > flat, `strong=${strong} flat=${flat}`);
  assert.ok(strong - flat > 15, `gap too small: ${strong - flat}`);
});

test('an empty title still scores without throwing', () => {
  const scored = scoreTopic({ title: '' });
  assert.ok(Number.isFinite(scored.total));
  assert.ok(scored.total >= 0 && scored.total <= 100);
});

test('gradeOf uses the documented thresholds', () => {
  assert.equal(gradeOf(78).letter, 'S');
  assert.equal(gradeOf(68).letter, 'A');
  assert.equal(gradeOf(58).letter, 'B');
  assert.equal(gradeOf(48).letter, 'C');
  assert.equal(gradeOf(47.9).letter, 'D');
  assert.equal(gradeOf(100).letter, 'S');
});

test('weakestDimension returns the lowest-scoring dimension', () => {
  const scored = scoreTopic(STRONG);
  const lowest = Math.min(...DIMENSIONS.map((dimension) => scored.dimensions[dimension.id].value));
  const weakest = weakestDimension(scored);
  assert.equal(weakest.value, lowest);
  assert.ok(weakest.name && weakest.id);
});

test('adviceFor speaks about the weakest dimension', () => {
  const scored = scoreTopic(STRONG);
  const advice = adviceFor(scored);
  assert.ok(advice.length > 10);
  assert.ok(advice.includes(String(Math.round(weakestDimension(scored).value))));
});

test('custom weights actually move the total', () => {
  // Hook and feasibility happen to score almost identically on this title, so the
  // contrast has to come from a dimension that genuinely disagrees: differentiation.
  const hookHeavy = normalizeWeights({ hook: 90, resonance: 1, information: 1, retention: 1, feasibility: 1, differentiation: 1 });
  const diffHeavy = normalizeWeights({ hook: 1, resonance: 1, information: 1, retention: 1, feasibility: 1, differentiation: 90 });
  const heavy = scoreTopic(STRONG, { weights: hookHeavy }).total;
  const flat = scoreTopic(STRONG, { weights: diffHeavy }).total;
  assert.notEqual(heavy, flat);
  assert.ok(heavy > flat, `this title is hook-driven (hook ${scoreTopic(STRONG).dimensions.hook.value} vs differentiation ${scoreTopic(STRONG).dimensions.differentiation.value}), so a hook-heavy weighting must score higher`);
});

test('scoreAll keeps input order and scores every topic', () => {
  const scored = scoreAll([STRONG, FLAT, { title: '' }]);
  assert.equal(scored.length, 3);
  assert.equal(scored[0].title, STRONG.title);
  assert.equal(scored[1].title, FLAT.title);
});
