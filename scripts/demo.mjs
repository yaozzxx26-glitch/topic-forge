#!/usr/bin/env node
/**
 * Headless run: calibration + scorecard + schedule, straight to the terminal.
 *
 *   node scripts/demo.mjs [--limit 6] [--weeks 4] [--no-calibrate]
 *
 * Same `src/core/` code the browser runs. Useful for eyeballing the algorithm
 * without clicking, and for pasting a real result into a weekly report.
 */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { parseTopics, parseHistory } from '../src/core/dataset.js';
import { scoreTopic, scoreAll, adviceFor, DIMENSIONS } from '../src/core/score.js';
import { calibrate, unusedHooks } from '../src/core/calibrate.js';
import { rankTopics, schedule, diversityReport, dimensionProfile } from '../src/core/plan.js';
import { suggestHooks, detectHooks } from '../src/core/hooks.js';

const argv = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i === -1 ? fallback : argv[i + 1];
};
const LIMIT = Number(flag('limit', 5));
const WEEKS = Number(flag('weeks', 3));
const NO_CAL = argv.includes('--no-calibrate');

const read = (path) => readFile(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

const topicsText = await read('../data/topics.jsonl');
const historyText = await read('../data/history.csv');

const topics = parseTopics(topicsText);
const history = parseHistory(historyText);

const line = (char = '─', width = 74) => char.repeat(width);
const pad = (text, width) => {
  const value = String(text ?? '');
  const length = [...value].length;
  return value + ' '.repeat(Math.max(0, width - length));
};
const bar = (value, width = 18) => {
  const filled = Math.round((Math.max(0, Math.min(100, value)) / 100) * width);
  return '█'.repeat(filled) + '░'.repeat(width - filled);
};

console.log('');
console.log('🎬  Topic Forge —— 选题拆解台 (headless)');
console.log(line('═'));

/* ------------------------------------------------------------ calibration */

const calibration = NO_CAL
  ? { ok: false, reason: '已跳过（--no-calibrate）', weights: null, sampleSize: history.items.length }
  : calibrate(history.items);

console.log('');
console.log('① 用你自己的历史数据校准权重');
console.log(line());
console.log(`   历史样本 ${history.items.length} 条（解析错误 ${history.errors.length} 条）`);

if (calibration.ok) {
  console.log(`   基线中位完播 ${(calibration.base * 100).toFixed(1)}% · 区间 ${(calibration.spread.min * 100).toFixed(0)}%–${(calibration.spread.max * 100).toFixed(0)}% · 置信度 ${calibration.confidence}`);
  console.log('');
  console.log(`   ${pad('维度', 12)}${pad('默认', 8)}${pad('校准后', 10)}${pad('|ρ|', 8)}变化`);
  for (const dimension of DIMENSIONS) {
    const weight = calibration.weights[dimension.id];
    const base = calibration.defaults[dimension.id];
    const rho = calibration.correlations[dimension.id].strength;
    const delta = weight - base;
    const mark = Math.abs(delta) < 0.02 ? '  ' : delta > 0 ? '↑ ' : '↓ ';
    console.log(
      `   ${pad(dimension.name, 12)}${pad((base * 100).toFixed(0) + '%', 8)}${pad(
        (weight * 100).toFixed(0) + '%',
        10,
      )}${pad(Number.isFinite(rho) ? rho.toFixed(2) : '—', 8)}${mark}${(delta * 100).toFixed(1)}pt`,
    );
  }
  console.log('');
  console.log('   钩子公式实测表现（完播中位数 / 基线 1.00 倍）：');
  for (const entry of calibration.byHook.slice(0, 5)) {
    const lift = Number.isFinite(entry.lift) ? entry.lift.toFixed(2) + '×' : '—';
    console.log(`     ${pad(entry.name, 14)}${pad(entry.count + ' 条', 8)}${pad(lift, 8)}中位 ${(entry.median * 100).toFixed(1)}%`);
  }
  console.log('');
  for (const note of calibration.notes) console.log(`   · ${note}`);
  const unused = unusedHooks(history.items);
  if (unused.length > 0) {
    console.log(`   · 还有 ${unused.length} 条公式你从没用过：${unused.slice(0, 5).map((hook) => hook.name).join('、')}…`);
  }
} else {
  console.log(`   校准未启用：${calibration.reason}`);
  console.log('   下面的评分使用默认权重。');
}

/* -------------------------------------------------------------- scorecard */

const weights = calibration.ok ? calibration.weights : undefined;
const scored = scoreAll(topics.items, { weights });
const ranked = rankTopics(scored);

console.log('');
console.log('② 选题评分排行');
console.log(line());
console.log(`   ${pad('#', 4)}${pad('分', 6)}${pad('级', 4)}${pad('钩子', 6)}${pad('共鸣', 6)}${pad('信息', 6)}${pad('完播', 6)}${pad('可执行', 7)}${pad('差异', 6)}标题`);
for (const [index, item] of ranked.entries()) {
  const dims = item.dimensions;
  console.log(
    `   ${pad(index + 1, 4)}${pad(item.total.toFixed(1), 6)}${pad(item.grade.letter, 4)}` +
      `${pad(dims.hook.value, 6)}${pad(dims.resonance.value, 6)}${pad(dims.information.value, 6)}` +
      `${pad(dims.retention.value, 6)}${pad(dims.feasibility.value, 7)}${pad(dims.differentiation.value, 6)}` +
      `${item.title.slice(0, 22)}`,
  );
}

const profile = dimensionProfile(scored);
console.log('');
console.log(`   整批最弱维度：${profile[0].name}（均分 ${profile[0].average}）`);
console.log(`   整批最强维度：${profile[profile.length - 1].name}（均分 ${profile[profile.length - 1].average}）`);

/* ------------------------------------------------------------- deep dives */

console.log('');
console.log('③ 逐条拆解（前 ' + Math.min(LIMIT, ranked.length) + ' 条）');
for (const item of ranked.slice(0, Math.min(LIMIT, ranked.length))) {
  console.log('');
  console.log(line('-', 74));
  console.log(`   ${item.total.toFixed(1)} 分 · ${item.grade.letter} · ${item.grade.label}`);
  console.log(`   ${item.title}`);
  console.log(`   类型 ${item.typeName} · 形式 ${item.format.name} · 字数 ${item.stats.chars}`);
  const hooks = detectHooks(item.title);
  console.log(
    `   命中钩子：${hooks.length > 0 ? hooks.map((hook) => hook.name + (hook.inOpening ? '(开头)' : `(第${hook.index}字)`)).join('、') : '无'}`,
  );
  console.log(`   最该改：${adviceFor(item)}`);
  const rewrites = suggestHooks(item.title, 2);
  if (rewrites.length > 0) {
    console.log('   改写参考：');
    for (const rewrite of rewrites) console.log(`     · [${rewrite.name}] ${rewrite.example}`);
  }
}

/* ---------------------------------------------------------------- schedule */

const slots = schedule(ranked, { perWeek: 4, startDate: '2026-01-05', tolerance: 8 });
// Judge variety on the order you will actually publish in, not on the score
// ranking: "four in a row of one type" only matters if it lands in your feed.
const diversity = diversityReport(slots.map((slot) => slot.item));

console.log('');
console.log('④ 排期（每周 4 条，周一开工）');
console.log(line());
console.log(`   ${pad('槽位', 6)}${pad('日期', 14)}${pad('分', 6)}类型 / 标题`);
for (const slot of slots.slice(0, 12)) {
  const mark = slot.swappedForVariety ? ' ⇄' : '  ';
  console.log(
    `   ${pad(slot.slot, 6)}${pad(slot.date, 14)}${pad(slot.item.total.toFixed(1), 6)}${slot.item.typeName} / ${slot.item.title.slice(0, 20)}${mark}`,
  );
}
console.log('');
console.log(`   排期类型分布：${diversity.types.map((type) => `${type.name}×${type.count}`).join('  ')}`);
if (diversity.warnings.length > 0) {
  for (const warning of diversity.warnings) console.log(`   ⚠ ${warning}`);
}
console.log('');
console.log(line('═'));
console.log('数据来自 src/core/，与浏览器里运行的完全同一套代码。');
console.log('');
