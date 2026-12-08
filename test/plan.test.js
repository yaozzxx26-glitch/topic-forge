import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseTopics } from '../src/core/dataset.js';
import { scoreAll } from '../src/core/score.js';
import {
  DEFAULT_CAPACITY,
  isoLocal,
  rankTopics,
  dimensionProfile,
  schedule,
  diversityReport,
  capacityGap,
} from '../src/core/plan.js';

const here = dirname(fileURLToPath(import.meta.url));
const scored = () => scoreAll(parseTopics(readFileSync(join(here, '..', 'data', 'topics.jsonl'), 'utf8')).items);

test('isoLocal formats a local date without shifting the day', () => {
  // new Date(2026, 0, 5) is local midnight; toISOString would call it 2026-01-04.
  assert.equal(isoLocal(new Date(2026, 0, 5)), '2026-01-05');
  assert.equal(isoLocal(new Date(2026, 11, 31)), '2026-12-31');
});

test('isoLocal zero-pads month and day', () => {
  assert.equal(isoLocal(new Date(2026, 0, 9)), '2026-01-09');
});

test('rankTopics sorts by total, best first', () => {
  const ranked = rankTopics(scored());
  assert.equal(ranked.length, 20);
  for (let index = 1; index < ranked.length; index += 1) {
    assert.ok(ranked[index - 1].total >= ranked[index].total, `order broke at ${index}`);
  }
});

test('dimensionProfile summarises each dimension across the set', () => {
  const profile = dimensionProfile(scored());
  assert.equal(profile.length, 6);
  for (const entry of profile) {
    assert.ok(entry.id && entry.name);
    assert.ok(entry.average >= 0 && entry.average <= 100);
    assert.ok(entry.min <= entry.average && entry.max >= entry.average);
    assert.ok(entry.weakest >= 0 && entry.weakest <= 100);
  }
});

test('schedule produces one slot per topic with sequential numbers', () => {
  const slots = schedule(scored(), { perWeek: 4, startDate: '2026-01-05' });
  assert.equal(slots.length, 20);
  assert.deepEqual(slots.map((slot) => slot.slot), Array.from({ length: 20 }, (_, index) => index + 1));
});

test('schedule keeps every topic and never duplicates one', () => {
  const source = scored();
  const slots = schedule(source, { perWeek: 4, startDate: '2026-01-05' });
  const titles = slots.map((slot) => slot.item.title);
  assert.equal(new Set(titles).size, source.length);
  assert.deepEqual([...titles].sort(), source.map((item) => item.title).sort());
});

test('schedule dates only go forward', () => {
  const slots = schedule(scored(), { perWeek: 4, startDate: '2026-01-05' });
  for (let index = 1; index < slots.length; index += 1) {
    assert.ok(slots[index].date >= slots[index - 1].date, `date went backwards at slot ${index + 1}`);
  }
});

test('schedule starts on the requested Monday', () => {
  const slots = schedule(scored(), { perWeek: 4, startDate: '2026-01-05' });
  assert.equal(slots[0].date, '2026-01-05');
});

test('schedule fills each week before moving to the next', () => {
  const slots = schedule(scored(), { perWeek: 4, startDate: '2026-01-05' });
  const week1 = slots.filter((slot) => slot.week === 1);
  assert.equal(week1.length, 4);
  assert.ok(slots[4].week >= 2);
});

test('schedule avoids more than two of the same type in a row', () => {
  const slots = schedule(scored(), { perWeek: 4, startDate: '2026-01-05', maxSameType: 2 });
  let run = 1;
  for (let index = 1; index < slots.length; index += 1) {
    const current = slots[index].item.type.id;
    // `general` means "no type matched", so a run of them is a classifier gap,
    // not a monotone feed — it must neither extend nor break the guard.
    const same = current === slots[index - 1].item.type.id && current !== 'general';
    run = same ? run + 1 : 1;
    assert.ok(run <= 2, `three ${current} topics in a row at slot ${index + 1}`);
  }
});

test('schedule marks the topics it moved for variety', () => {
  const slots = schedule(scored(), { perWeek: 4, startDate: '2026-01-05' });
  for (const slot of slots) assert.equal(typeof slot.swappedForVariety, 'boolean');
});

test('a tiny perWeek still spreads the posts out', () => {
  const slots = schedule(scored(), { perWeek: 1, startDate: '2026-01-05' });
  assert.equal(slots.length, 20);
  // One post per week: every slot lands in its own week.
  const weeks = slots.map((slot) => slot.week);
  assert.deepEqual(weeks, Array.from({ length: 20 }, (_, index) => index + 1));
});

test('diversityReport reports shares that add up to one', () => {
  const slots = schedule(scored(), { perWeek: 4, startDate: '2026-01-05' });
  const report = diversityReport(slots.map((slot) => slot.item));
  assert.equal(report.total, 20);
  const share = report.types.reduce((sum, row) => sum + row.share, 0);
  assert.ok(Math.abs(share - 1) < 1e-9, `shares add up to ${share}`);
  assert.equal(report.types.reduce((sum, row) => sum + row.count, 0), 20);
});

test('diversityReport names the longest same-type run', () => {
  const slots = schedule(scored(), { perWeek: 4, startDate: '2026-01-05' });
  const report = diversityReport(slots.map((slot) => slot.item));
  assert.ok(report.longestRun >= 1);
  assert.ok(report.longestRunType);
  assert.ok(report.longestRunRange.start >= 1 && report.longestRunRange.end >= report.longestRunRange.start);
});

test('diversityReport warns when one type dominates', () => {
  const same = Array.from({ length: 8 }, () => scored()[0]);
  const report = diversityReport(same);
  assert.ok(report.warnings.length > 0);
  assert.equal(report.longestRun, 8);
});

test('diversityReport is quiet on a well mixed plan', () => {
  const slots = schedule(scored(), { perWeek: 4, startDate: '2026-01-05' });
  const report = diversityReport(slots.map((slot) => slot.item));
  assert.equal(report.warnings.length, 0);
});

test('capacityGap splits the list into what fits and what does not', () => {
  const source = scored();
  const gap = capacityGap(source, 4, 4);
  assert.equal(gap.capacity, 16);
  assert.equal(gap.keeps.length, 16);
  assert.equal(gap.drops.length, source.length - 16);
  assert.equal(gap.weeks, 4);
  assert.equal(gap.perWeek, 4);
  assert.ok(gap.averageKept > gap.averageDropped);
});

test('capacityGap handles a capacity larger than the list', () => {
  const gap = capacityGap(scored(), 10, 10);
  assert.equal(gap.keeps.length, 20);
  assert.equal(gap.drops.length, 0);
});

test('the default capacity is a sane weekly plan', () => {
  assert.ok(DEFAULT_CAPACITY.perWeek > 0 && DEFAULT_CAPACITY.perWeek <= 14);
  assert.ok(DEFAULT_CAPACITY.hoursPerWeek > 0);
});
