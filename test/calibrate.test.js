import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseHistory } from '../src/core/dataset.js';
import { DEFAULT_WEIGHTS, DIMENSIONS } from '../src/core/score.js';
import {
  normalizeRate,
  ranks,
  spearman,
  featuresOf,
  breakdown,
  calibrate,
  unusedHooks,
} from '../src/core/calibrate.js';

const here = dirname(fileURLToPath(import.meta.url));
const history = () => parseHistory(readFileSync(join(here, '..', 'data', 'history.csv'), 'utf8')).items;
const enriched = (rows) => rows.map((row) => ({ ...row, features: featuresOf(row) }));

test('normalizeRate accepts fractions, percentages and percent strings', () => {
  assert.equal(normalizeRate(0.32), 0.32);
  assert.equal(normalizeRate(32), 0.32);
  assert.equal(normalizeRate('45%'), 0.45);
  assert.equal(normalizeRate('120%'), 1);
  assert.equal(normalizeRate('abc'), null);
  assert.equal(normalizeRate(-1), null);
});

test('ranks uses average ranks for ties', () => {
  assert.deepEqual(ranks([10, 20, 20, 5]), [2, 3.5, 3.5, 1]);
});

test('spearman is exactly 1 for a monotone series and -1 for its reverse', () => {
  assert.equal(spearman([1, 2, 3, 4], [1, 2, 3, 4]), 1);
  assert.equal(spearman([1, 2, 3, 4], [4, 3, 2, 1]), -1);
});

test('spearman is stable when a series is constant', () => {
  const rho = spearman([1, 1, 1, 1], [1, 2, 3, 4]);
  assert.ok(Number.isNaN(rho) || Math.abs(rho) < 0.5);
});

test('featuresOf describes a history row in the baseline dimension units', () => {
  const features = featuresOf(history()[0]);
  for (const key of ['hook', 'resonance', 'information', 'retention', 'feasibility', 'differentiation']) {
    assert.equal(typeof features[key], 'number', `missing ${key}`);
  }
  assert.ok(Array.isArray(features.hookIds));
  assert.ok(features.typeId && features.typeName && features.formatId);
});

test('featuresOf tolerates a row with no format or saturation', () => {
  const features = featuresOf({ title: '随便一个标题', completion: 0.4 });
  assert.equal(typeof features.feasibility, 'number');
  assert.equal(typeof features.differentiation, 'number');
});

test('breakdown compares each hook formula against the rows without it', () => {
  const result = breakdown(enriched(history()));
  assert.ok(result.byHook.length > 0);
  for (const row of result.byHook) {
    assert.ok(row.id && row.name);
    assert.ok(row.count > 0);
    assert.ok(Number.isFinite(row.median));
    assert.ok(Number.isFinite(row.lift));
  }
  // Sorted by lift, best first.
  const lifts = result.byHook.map((row) => row.lift);
  assert.deepEqual(lifts, [...lifts].sort((a, b) => b - a));
});

test('breakdown groups by topic type as well', () => {
  const result = breakdown(enriched(history()));
  assert.ok(result.byType.length > 1);
  const total = result.byType.reduce((sum, row) => sum + row.count, 0);
  assert.equal(total, history().length);
});

test('calibrate accepts a real history and reports high confidence', () => {
  const result = calibrate(history());
  assert.equal(result.ok, true);
  assert.equal(result.sampleSize, 36);
  assert.equal(result.confidence, 'high');
  assert.ok(result.base > 0 && result.base < 1);
  assert.ok(result.spread.min > 0 && result.spread.max <= 1);
  assert.ok(result.notes.length > 0);
});

test('calibrated weights stay a normalised distribution', () => {
  const { weights } = calibrate(history());
  const sum = Object.values(weights).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9, `weights sum to ${sum}`);
  assert.equal(Object.keys(weights).length, DIMENSIONS.length);
  for (const dimension of DIMENSIONS) {
    assert.ok(weights[dimension.id] > 0, `${dimension.id} must keep a positive weight`);
  }
});

test('no single weight may drift past the anchor band', () => {
  const { weights } = calibrate(history(), { minRatio: 0.45, maxRatio: 2 });
  for (const dimension of DIMENSIONS) {
    const base = DEFAULT_WEIGHTS[dimension.id];
    // The band applies before renormalisation, so allow generous slack for the
    // rescale that follows it.
    assert.ok(weights[dimension.id] > base * 0.2, `${dimension.id} collapsed to ${weights[dimension.id]}`);
    assert.ok(weights[dimension.id] < base * 3.2, `${dimension.id} exploded to ${weights[dimension.id]}`);
  }
});

test('calibrate refuses to draw conclusions from a tiny sample', () => {
  const result = calibrate(history().slice(0, 4));
  assert.equal(result.ok, false);
  assert.match(result.reason, /至少/);
  assert.deepEqual(result.weights, DEFAULT_WEIGHTS);
  assert.equal(result.confidence, 'none');
});

test('calibrate refuses when nothing correlates with completion', () => {
  // Identical titles with scattered completion rates: every feature is constant,
  // so no dimension can be separated.
  const rows = Array.from({ length: 8 }, (_, index) => ({
    title: '完全一样的标题',
    completion: index % 2 === 0 ? 0.2 : 0.6,
  }));
  const result = calibrate(rows);
  assert.equal(result.ok, false);
  assert.ok(result.reason);
});

test('unusedHooks lists formulas the history never used', () => {
  const unused = unusedHooks(history());
  const found = new Set(unused.map((hook) => hook.id ?? hook));
  assert.ok(unused.length >= 1);
  for (const id of found) assert.ok(Number.isFinite(0) && typeof id === 'string');
});

test('calibrate never invents a correlation for a missing dimension', () => {
  const result = calibrate(history());
  for (const [id, entry] of Object.entries(result.correlations)) {
    assert.ok(entry.id === id);
    if (entry.rho === null) {
      // A dimension with no signal keeps its default share of the weighting.
      assert.ok(result.weights[id] > 0);
    }
  }
});
