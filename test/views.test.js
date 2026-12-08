import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseTopics, parseHistory } from '../src/core/dataset.js';
import { scoreAll, describeTopic, DIMENSIONS, DEFAULT_WEIGHTS } from '../src/core/score.js';
import { calibrate } from '../src/core/calibrate.js';
import { schedule, diversityReport, capacityGap, rankTopics } from '../src/core/plan.js';
import {
  viewSetup,
  viewBoard,
  viewPlan,
  viewTopic,
  viewTabs,
  renderValidation,
  notFound,
} from '../src/ui/views.js';
import { radarChart, barList, distributionBar, weightCompare, liftList } from '../src/ui/charts.js';
import { escapeHtml, pct, gradeClass, scoreTone } from '../src/ui/format.js';

const here = dirname(fileURLToPath(import.meta.url));
const read = (name) => readFileSync(join(here, '..', 'data', name), 'utf8');

function setup() {
  const topics = parseTopics(read('topics.jsonl'));
  const history = parseHistory(read('history.csv'));
  const items = topics.items;
  const calibration = calibrate(history.items);
  const weights = calibration.weights;
  const scored = scoreAll(items, { weights }).map((item, index) => ({
    ...describeTopic(item, { suggestions: 3 }),
    index,
  }));
  const ranked = rankTopics(scored);
  const slots = schedule(scored, { perWeek: 4, startDate: '2026-01-05' });
  const dimensions = Object.fromEntries(
    DIMENSIONS.map((dimension) => [
      dimension.id,
      scored.reduce((sum, item) => sum + item.dimensions[dimension.id].value, 0) / scored.length,
    ]),
  );
  const weakest = DIMENSIONS.reduce((worst, dimension) =>
    dimensions[dimension.id] < dimensions[worst.id] ? dimension : worst,
  );
  const state = {
    topicsText: 'x',
    historyText: 'y',
    items,
    errors: [],
    history: history.items,
    historyErrors: [],
    config: { perWeek: 4, hoursPerWeek: 12, startDate: '2026-01-05', weightsMode: 'calibrated' },
  };
  const report = {
    scored,
    ranked,
    slots,
    weights,
    defaults: { ...DEFAULT_WEIGHTS },
    weightsSource: 'calibrated',
    calibration,
    diversity: diversityReport(slots.map((slot) => slot.item)),
    capacity: { ...capacityGap(scored, 4, 4), shortfall: 0 },
    average: {
      total: ranked.reduce((sum, item) => sum + item.total, 0) / ranked.length,
      dimensions,
      weakestName: weakest.name,
      weakestValue: dimensions[weakest.id],
      strongCount: ranked.filter((item) => item.total >= 58).length,
    },
  };
  return { state, report };
}

/** A rendered view must never leak a missing field into the page. */
function assertClean(html, label) {
  assert.ok(typeof html === 'string' && html.length > 0, `${label} rendered nothing`);
  assert.equal(html.includes('undefined'), false, `${label} leaked "undefined"`);
  assert.equal(html.includes('NaN'), false, `${label} leaked "NaN"`);
  assert.equal(html.includes('[object Object]'), false, `${label} leaked an object`);
}

test('format helpers produce display-safe strings', () => {
  assert.equal(pct(0.4567, 1), '45.7%');
  assert.equal(gradeClass('S'), 's');
  assert.equal(scoreTone(80), 's');
  assert.equal(scoreTone(40), 'd');
  assert.equal(escapeHtml('<b>&"'), '&lt;b&gt;&amp;&quot;');
});

test('viewSetup renders the input forms with stable ids', () => {
  const { state } = setup();
  const html = viewSetup(state);
  assertClean(html, 'viewSetup');
  for (const id of ['topics-input', 'history-input', 'per-week', 'start-date', 'weights-mode']) {
    assert.ok(html.includes(`id="${id}"`), `missing #${id}`);
  }
  assert.ok(html.includes('data-action="score"'));
});

test('viewSetup disables scoring until there is something to score', () => {
  const { state } = setup();
  const empty = viewSetup({ ...state, items: [], errors: [] });
  assert.match(empty, /data-action="score"[^>]*disabled|disabled[^>]*data-action="score"/);
});

test('viewSetup survives a completely fresh state', () => {
  const fresh = {
    topicsText: '',
    historyText: '',
    items: [],
    errors: [],
    history: [],
    historyErrors: [],
    config: { perWeek: 4, hoursPerWeek: 12, startDate: '2026-01-05', weightsMode: 'default' },
  };
  assertClean(viewSetup(fresh), 'viewSetup(fresh)');
});

test('renderValidation lists each error with its line number', () => {
  const html = renderValidation([], [{ line: 3, message: '标题重复' }]);
  assertClean(html, 'renderValidation');
  assert.ok(html.includes('标题重复'));
  assert.ok(html.includes('3'));
});

test('renderValidation says something useful when there is nothing to report', () => {
  const html = renderValidation([{ id: 't1', title: '标题' }], []);
  assertClean(html, 'renderValidation(ok)');
});

test('viewBoard renders the ranking with grades and weakest dimensions', () => {
  const { state, report } = setup();
  const html = viewBoard(state, report);
  assertClean(html, 'viewBoard');
  assert.ok(html.includes(report.ranked[0].title));
  assert.ok(html.includes('grade'));
  assert.ok(html.includes('data-action="open-topic"'), 'rows must be clickable');
});

test('viewBoard shows the calibration source so the numbers stay auditable', () => {
  const { state, report } = setup();
  const html = viewBoard(state, report);
  assert.ok(/校准|默认权重/.test(html));
});

test('viewBoard copes with default weights and no history', () => {
  const { state, report } = setup();
  const html = viewBoard(state, {
    ...report,
    weightsSource: 'default',
    calibration: { ok: false, reason: '样本不足' },
  });
  assertClean(html, 'viewBoard(default)');
});

test('viewPlan renders the schedule with dates', () => {
  const { state, report } = setup();
  const html = viewPlan(state, report);
  assertClean(html, 'viewPlan');
  assert.ok(html.includes(report.slots[0].date));
});

test('viewPlan reports the capacity gap', () => {
  const { state, report } = setup();
  const html = viewPlan(state, report);
  assert.ok(/拍|产能|条/.test(html));
});

test('viewTopic renders one topic in full', () => {
  const { state, report } = setup();
  const target = report.ranked[0];
  const html = viewTopic(state, report, target.index);
  assertClean(html, 'viewTopic');
  assert.ok(html.includes(target.title));
  // Evidence must be visible: a score without a reason is just another opinion.
  assert.ok(html.includes(target.dimensions.hook.evidence[0]));
});

test('viewTopic returns the not-found page for an unknown id', () => {
  const { state, report } = setup();
  const html = viewTopic(state, report, 999);
  assertClean(html, 'viewTopic(missing)');
  assert.match(html, /走错地方|不在当前结果/);
});

test('notFound is a standalone page', () => {
  assertClean(notFound('这个地址不存在。'), 'notFound');
});

test('viewTabs marks the active tab and hides the rest behind the result gate', () => {
  const withResult = viewTabs('board', { hasResult: true });
  assert.match(withResult, /class="tab is-active" href="#\/board"/);
  const withoutResult = viewTabs('setup', { hasResult: false });
  assertClean(withoutResult, 'viewTabs');
});

test('radarChart draws a polygon per dimension', () => {
  const { report } = setup();
  const item = report.ranked[0];
  // radarChart wants a dimension array (name/value), not the raw score map.
  const dimensions = DIMENSIONS.map((dimension) => ({
    name: dimension.name,
    value: item.dimensions[dimension.id].value,
    weight: item.weights[dimension.id],
  }));
  const svg = radarChart(dimensions, { size: 240 });
  assert.ok(svg.startsWith('<svg'));
  assert.ok(svg.includes('polygon'));
  assert.equal(svg.includes('undefined'), false);
  assert.equal(svg.includes('NaN'), false);
});

test('radarChart refuses to draw a degenerate chart', () => {
  assert.equal(radarChart([], {}), '');
  assert.equal(radarChart([{ name: '只有一个维度', value: 60 }]), '');
});

test('barList orders rows and prints their values', () => {
  const svg = barList(
    [
      { label: '甲', value: 70 },
      { label: '乙', value: 40 },
    ],
    { formatValue: (value) => Math.round(value) },
  );
  assert.ok(svg.includes('甲') && svg.includes('乙'));
  assert.equal(svg.includes('NaN'), false);
});

test('distributionBar renders a segment per type', () => {
  const { report } = setup();
  const svg = distributionBar(report.diversity.types, { total: report.diversity.total });
  assert.ok(svg.length > 0);
  assert.equal(svg.includes('undefined'), false);
});

test('weightCompare shows both the default and the calibrated share', () => {
  const { report } = setup();
  const html = weightCompare(report.weights, report.defaults);
  assert.equal(html.includes('undefined'), false);
  assert.equal(html.includes('NaN'), false);
});

test('liftList renders hook lift values', () => {
  const { report } = setup();
  const html = liftList(report.calibration.byHook);
  assert.ok(html.length > 0);
  assert.equal(html.includes('NaN'), false);
});

test('a title containing markup cannot break out of the page', () => {
  const { state, report } = setup();
  const nasty = { ...report.ranked[0], title: '<img src=x onerror=alert(1)>' };
  const html = viewTopic({ ...state }, { ...report, ranked: [nasty, ...report.ranked.slice(1)] }, nasty.index);
  assert.equal(html.includes('<img src=x'), false);
  assert.ok(html.includes('&lt;img'));
});
