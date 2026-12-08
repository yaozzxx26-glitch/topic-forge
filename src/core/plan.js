/**
 * Planning: turning a scored list into a shooting schedule.
 *
 * Ranking alone is not a plan. A real week has a capacity limit, and a real
 * account cannot publish five "反常识科普" videos in a row without the
 * audience feeling like they are watching a template. So the scheduler does
 * two things a sort cannot: it respects weekly capacity, and it spaces out
 * topics that share a type.
 */
import { DIMENSIONS } from './score.js';
import { hookIds } from './hooks.js';

export const DEFAULT_CAPACITY = { perWeek: 4, hoursPerWeek: 12 };

/** Sort by total, keeping the original index for stable tie-breaking. */
export function rankTopics(scored) {
  return [...scored]
    .map((item, index) => ({ ...item, __index: index }))
    .sort((a, b) => {
      if (b.total !== a.total) return b.total - a.total;
      return a.__index - b.__index;
    })
    .map(({ __index, ...rest }) => rest);
}

/** Group totals so a team can see where the batch is strong or thin. */
export function dimensionProfile(scored) {
  return DIMENSIONS.map((dimension) => {
    const values = scored.map((item) => item.dimensions[dimension.id].value);
    const average = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
    return {
      id: dimension.id,
      name: dimension.name,
      average: Math.round(average * 10) / 10,
      min: values.length ? Math.min(...values) : 0,
      max: values.length ? Math.max(...values) : 0,
      weakest: values.length ? values.indexOf(Math.min(...values)) : -1,
    };
  }).sort((a, b) => a.average - b.average);
}

function addDays(date, days) {
  const next = new Date(date.getTime());
  next.setDate(next.getDate() + days);
  return next;
}

/**
 * Format in local time. `toISOString()` would shift a Monday 00:00 +08:00 slot
 * back to Sunday 16:00 UTC, and a schedule that claims you publish on Sunday
 * is a schedule nobody trusts.
 */
export function isoLocal(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function startOfWeek(date) {
  const next = new Date(date.getTime());
  const day = next.getDay();
  // Monday-first weeks, which is how content calendars are actually drawn.
  next.setDate(next.getDate() - ((day + 6) % 7));
  next.setHours(0, 0, 0, 0);
  return next;
}

/**
 * Build a schedule.
 *
 * `maxSameType` is the guard against a monotone feed: once the same type has
 * already filled `maxSameType` slots in a row, the next pick prefers a
 * different type within `tolerance` points (two tiers, so a shallow candidate
 * pool still gets some variety). A small hit on score buys a lot of variety.
 */
export function schedule(scored, options = {}) {
  const perWeek = Math.max(1, Math.floor(Number(options.perWeek) || DEFAULT_CAPACITY.perWeek));
  const startDate = options.startDate ? new Date(options.startDate) : new Date();
  const maxSameType = Number.isFinite(options.maxSameType) ? options.maxSameType : 2;
  const tolerance = Number.isFinite(options.tolerance) ? options.tolerance : 8;

  const ranked = rankTopics(scored);
  const queue = [...ranked];
  const slots = [];
  const weekStart = startOfWeek(startDate);

  let runType = null;
  let runLength = 0;
  let cursor = 0;

  while (queue.length > 0) {
    let pickIndex = 0;
    const candidate = queue[0];
    // `general` is the fallback bucket: it means "no type matched", not "this
    // is a genre". Three unidentified topics in a row is a gap in the
    // classifier, so it must not trip the variety guard (or break it either).
    const candidateIsGeneral = candidate.type.id === 'general';
    const repeatsTooMuch =
      maxSameType > 0 && runType && !candidateIsGeneral && candidate.type.id === runType && runLength >= maxSameType;
    if (repeatsTooMuch) {
      const better = (limit) =>
        queue.findIndex(
          (item, index) => index > 0 && item.type.id !== runType && candidate.total - item.total <= limit,
        );
      // Three tiers: prefer a near-equal swap, then one just past the tolerance,
      // then any other type at all. A score gap of ten points is nothing next to
      // three identical openings in a row — and the ordering promise only means
      // anything if it holds at the tail of the list too.
      let alternative = better(tolerance);
      if (alternative === -1) alternative = better(tolerance * 2);
      if (alternative === -1) {
        alternative = queue.findIndex((item, index) => index > 0 && item.type.id !== runType);
      }
      if (alternative !== -1) pickIndex = alternative;
    }
    const [chosen] = queue.splice(pickIndex, 1);

    const week = Math.floor(cursor / perWeek);
    const dayInWeek = cursor % perWeek;
    // Two publish slots per week feel much more human than all-in-one-day.
    const weekdayOffset = perWeek <= 2 ? dayInWeek * 3 : dayInWeek * 2;
    const date = addDays(weekStart, week * 7 + weekdayOffset);

    slots.push({
      slot: cursor + 1,
      week: week + 1,
      date: isoLocal(date),
      item: chosen,
      swappedForVariety: pickIndex !== 0,
    });

    if (chosen.type.id === 'general') {
      runType = null;
      runLength = 0;
    } else if (chosen.type.id === runType) runLength += 1;
    else {
      runType = chosen.type.id;
      runLength = 1;
    }
    cursor += 1;
  }

  return slots;
}

/**
 * Where the plan is unbalanced: dominant types, repeated formulas, and the
 * longest run of one type. All of it is a proxy for "观众会觉得你只有一招".
 */
export function diversityReport(scored) {
  const byType = new Map();
  const byHook = new Map();
  for (const item of scored) {
    byType.set(item.typeName, (byType.get(item.typeName) ?? 0) + 1);
    for (const id of new Set(hookIds(item.title))) {
      byHook.set(id, (byHook.get(id) ?? 0) + 1);
    }
  }

  let longestRun = 0;
  let longestRunEnd = 0;
  let longestRunType = null;
  let currentRun = 0;
  let previous = null;
  scored.forEach((item, index) => {
    // Unidentified topics break a run instead of extending one — otherwise five
    // unrelated topics would look like five of the same thing.
    if (item.type.id === 'general' || item.type.id !== previous) currentRun = item.type.id === 'general' ? 0 : 1;
    else currentRun += 1;
    previous = item.type.id === 'general' ? null : item.type.id;
    if (currentRun > longestRun) {
      longestRun = currentRun;
      longestRunEnd = index + 1;
      longestRunType = item.typeName;
    }
  });
  const longestRunRange = longestRun > 0 ? { start: longestRunEnd - longestRun + 1, end: longestRunEnd } : null;

  const total = scored.length;
  const types = [...byType.entries()]
    .map(([name, count]) => ({ name, count, share: total ? count / total : 0 }))
    .sort((a, b) => b.count - a.count);
  const hooks = [...byHook.entries()]
    .map(([id, count]) => ({ id, count, share: total ? count / total : 0 }))
    .sort((a, b) => b.count - a.count);

  const warnings = [];
  if (types.length > 0 && types[0].share > 0.5 && total >= 4) {
    warnings.push(`「${types[0].name}」占了 ${Math.round(types[0].share * 100)}%，这个周计划太单一了。`);
  }
  if (longestRun >= 3) {
    const range = longestRunRange.start === longestRunRange.end
      ? `第 ${longestRunRange.start} 条`
      : `第 ${longestRunRange.start}–${longestRunRange.end} 条`;
    warnings.push(`${range}连续 ${longestRun} 条都是「${longestRunType}」，建议穿插一条不同类型的。`);
  }
  const unusedFormulas = 12 - hooks.length;
  if (total >= 6 && unusedFormulas >= 8) {
    warnings.push(`12 条钩子公式只用了 ${hooks.length} 条，还有 ${unusedFormulas} 条从没试过。`);
  }

  return { types, hooks, longestRun, longestRunRange, longestRunType, warnings, total };
}

/** What you give up by cutting the batch to your real capacity. */
export function capacityGap(scored, perWeek = DEFAULT_CAPACITY.perWeek, weeks = 4) {
  const ranked = rankTopics(scored);
  const capacity = perWeek * weeks;
  const keeps = ranked.slice(0, capacity);
  const drops = ranked.slice(capacity);
  return {
    capacity,
    weeks,
    perWeek,
    keeps,
    drops,
    averageKept: keeps.length ? keeps.reduce((sum, item) => sum + item.total, 0) / keeps.length : 0,
    averageDropped: drops.length ? drops.reduce((sum, item) => sum + item.total, 0) / drops.length : 0,
  };
}
