/**
 * Calibration: replace the default weights with ones derived from the
 * account's own history.
 *
 * This is the part that makes the tool more than a checklist. The defaults in
 * score.js are somebody's opinion about what works on short video in general;
 * if you have twenty past videos, you can ask a sharper question — "在这二十条
 * 里，哪个维度真的跟完播率相关？" — and let the answer reweight the scorecard.
 *
 * Two deliberate restrictions:
 *   1. We rank-correlate (Spearman), not regress. Completion distributions are
 *      heavy-tailed and non-linear; a rank correlation survives the viral
 *      outliers that would drag a least-squares fit.
 *   2. We refuse to be confident on small samples. Under 15 rows the output
 *      still computes, but it reports low confidence and the UI says so.
 */
import { describe } from './text.js';
import { detectHooks, HOOKS } from './hooks.js';
import { primaryType, normalizeFormat } from './taxonomy.js';
import { DIMENSIONS } from './score.js';

/** Accept 0.32, 32 and "32%" as the same thing. */
export function normalizeRate(value) {
  if (typeof value === 'string' && value.trim().endsWith('%')) {
    const percent = Number(value.trim().slice(0, -1));
    return Number.isFinite(percent) && percent >= 0 ? Math.min(1, percent / 100) : null;
  }
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return null;
  if (number > 1.5) return Math.min(1, number / 100);
  return number;
}

function median(values) {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function mean(values) {
  if (values.length === 0) return NaN;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** Ranks with ties averaged — the input to Spearman. */
export function ranks(values) {
  const indexed = values.map((value, index) => ({ value, index }));
  indexed.sort((a, b) => a.value - b.value);
  const out = new Array(values.length);
  let i = 0;
  while (i < indexed.length) {
    let j = i;
    while (j + 1 < indexed.length && indexed[j + 1].value === indexed[i].value) j += 1;
    const averageRank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k += 1) out[indexed[k].index] = averageRank;
    i = j + 1;
  }
  return out;
}

/** Spearman's rho. Returns NaN when either side is constant. */
export function spearman(xs, ys) {
  if (xs.length !== ys.length || xs.length < 3) return NaN;
  const rx = ranks(xs);
  const ry = ranks(ys);
  const mx = mean(rx);
  const my = mean(ry);
  let numerator = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < rx.length; i += 1) {
    const ax = rx[i] - mx;
    const ay = ry[i] - my;
    numerator += ax * ay;
    dx += ax * ax;
    dy += ay * ay;
  }
  if (dx === 0 || dy === 0) return NaN;
  return numerator / Math.sqrt(dx * dy);
}

/**
 * Feature vector for one historical row. Every entry is something we can also
 * compute for a *new* topic, which is the whole point — a feature we cannot
 * reproduce at scoring time is useless for calibration.
 */
export function featuresOf(row) {
  const title = String(row?.title ?? '');
  const stats = describe(title);
  const hooks = detectHooks(title);
  const type = primaryType(title);
  const format = normalizeFormat(row?.format);

  const opening = describe(stats.opening);
  return {
    hook: hooks.filter((hook) => hook.inOpening).length * 2 + hooks.length,
    resonance: stats.pain + stats.identity + stats.emotion + (title.match(/你|您/g) ?? []).length,
    information: stats.numbers * 2 + stats.action + (type.id === 'tutorial' ? 2 : 0),
    retention: (stats.ellipsis > 0 ? 1 : 0) + (stats.questions > 0 ? 1 : 0) + (opening.chars > 0 && opening.chars <= 18 ? 1 : 0),
    feasibility: 1 - format.cost,
    differentiation: 1 - (Number.isFinite(Number(row?.saturation)) ? Number(row.saturation) : 0.65),
    hookIds: hooks.map((hook) => hook.id),
    typeId: type.id,
    typeName: type.name,
    formatId: format.id,
    chars: stats.chars,
  };
}

/** Aggregate completion per hook formula and per topic type, vs the baseline. */
export function breakdown(rows) {
  const base = median(rows.map((row) => row.completion));

  const byHook = HOOKS.map((hook) => {
    const withHook = rows.filter((row) => row.features.hookIds.includes(hook.id));
    const without = rows.filter((row) => !row.features.hookIds.includes(hook.id));
    const withMedian = median(withHook.map((row) => row.completion));
    const withoutMedian = median(without.map((row) => row.completion));
    const lift =
      Number.isFinite(withMedian) && Number.isFinite(withoutMedian) && withoutMedian > 0
        ? withMedian / withoutMedian
        : NaN;
    return {
      id: hook.id,
      name: hook.name,
      count: withHook.length,
      median: withMedian,
      baseline: withoutMedian,
      lift,
      delta: Number.isFinite(withMedian) ? withMedian - base : NaN,
    };
  })
    .filter((entry) => entry.count > 0)
    .sort((a, b) => (Number.isFinite(b.lift) ? b.lift : 0) - (Number.isFinite(a.lift) ? a.lift : 0));

  const typeIds = [...new Set(rows.map((row) => row.features.typeId))];
  const byType = typeIds
    .map((id) => {
      const group = rows.filter((row) => row.features.typeId === id);
      return {
        id,
        name: group[0].features.typeName,
        count: group.length,
        median: median(group.map((row) => row.completion)),
        delta: median(group.map((row) => row.completion)) - base,
      };
    })
    .sort((a, b) => b.median - a.median);

  return { base, byHook, byType };
}

/**
 * Recompute dimension weights from the history.
 *
 * Steps: build the feature matrix → take |Spearman(feature, completion)| per
 * dimension → add a floor so a dimension the data cannot see does not vanish,
 * and a cap so one lucky correlation cannot own the whole scorecard.
 */
export function calibrate(history, options = {}) {
  const rows = [];
  const skipped = [];
  for (const row of history) {
    const completion = normalizeRate(row?.completion ?? row?.completion_rate ?? row?.完播率);
    if (completion === null) {
      skipped.push({ row, reason: '缺少可用的完播率字段' });
      continue;
    }
    rows.push({ ...row, completion, features: featuresOf(row) });
  }

  const sampleSize = rows.length;
  const completions = rows.map((row) => row.completion);
  const { base, byHook, byType } = breakdown(rows);

  const correlations = {};
  for (const dimension of DIMENSIONS) {
    const xs = rows.map((row) => row.features[dimension.id]);
    const rho = spearman(xs, completions);
    correlations[dimension.id] = {
      id: dimension.id,
      name: dimension.name,
      rho,
      strength: Number.isFinite(rho) ? Math.abs(rho) : null,
    };
  }

  const observed = DIMENSIONS.map((dimension) => correlations[dimension.id].strength ?? 0);
  const observedTotal = observed.reduce((sum, value) => sum + value, 0);

  // Nothing measurable: keep the defaults and say so rather than inventing weights.
  if (sampleSize < 5 || !Number.isFinite(observedTotal) || observedTotal <= 0) {
    return {
      ok: false,
      reason:
        sampleSize < 5
          ? `样本只有 ${sampleSize} 条，至少 5 条才能看出任何规律`
          : '特征与完播率完全没有秩相关，数据不足以校准（可能完播率几乎是同一个值）',
      sampleSize,
      skipped,
      weights: Object.fromEntries(DIMENSIONS.map((dimension) => [dimension.id, dimension.weight])),
      correlations,
      byHook,
      byType,
      base,
      confidence: 'none',
    };
  }

  // A dimension the history cannot see keeps its default weight: refusing to
  // move is more honest than inventing a number, and it stops one flat feature
  // from collapsing to zero and silently deleting that dimension from scoring.
  const minRatio = Number.isFinite(options.minRatio) ? options.minRatio : 0.45;
  const maxRatio = Number.isFinite(options.maxRatio) ? options.maxRatio : 2.0;

  let weights = Object.fromEntries(
    DIMENSIONS.map((dimension, index) => {
      const rho = correlations[dimension.id].rho;
      if (!Number.isFinite(rho)) return [dimension.id, dimension.weight];
      const raw = observed[index] / observedTotal;
      const bounded = Math.min(maxRatio * dimension.weight, Math.max(minRatio * dimension.weight, raw));
      return [dimension.id, bounded];
    }),
  );
  let total = Object.values(weights).reduce((sum, value) => sum + value, 0);
  weights = Object.fromEntries(Object.entries(weights).map(([key, value]) => [key, value / total]));

  const confidence = sampleSize >= 30 ? 'high' : sampleSize >= 15 ? 'medium' : 'low';
  const strongHook = byHook.find((entry) => entry.count >= 3 && Number.isFinite(entry.lift) && entry.lift > 1.08);
  const weakHook = [...byHook].reverse().find((entry) => entry.count >= 3 && Number.isFinite(entry.lift) && entry.lift < 0.92);
  const bestType = byType.find((entry) => entry.count >= 3);

  return {
    ok: true,
    sampleSize,
    skipped,
    weights,
    defaults: Object.fromEntries(DIMENSIONS.map((dimension) => [dimension.id, dimension.weight])),
    correlations,
    byHook,
    byType,
    base,
    spread: { min: Math.min(...completions), max: Math.max(...completions) },
    confidence,
    notes: buildNotes({ confidence, sampleSize, strongHook, weakHook, bestType }),
  };
}

function buildNotes({ confidence, sampleSize, strongHook, weakHook, bestType }) {
  const notes = [];
  if (confidence === 'low') {
    notes.push(`只有 ${sampleSize} 条样本，权重会明显受个别视频影响；攒到 15 条以上再信这组数字。`);
  }
  if (strongHook) {
    notes.push(`「${strongHook.name}」在 ${strongHook.count} 条视频里把完播率抬到基线的 ${strongHook.lift.toFixed(2)} 倍，这是你的账号最该复用的开头。`);
  }
  if (weakHook) {
    notes.push(`「${weakHook.name}」用了 ${weakHook.count} 次，完播只有基线的 ${weakHook.lift.toFixed(2)} 倍，考虑停用。`);
  }
  if (bestType) {
    notes.push(`内容类型里「${bestType.name}」中位完播最高（${(bestType.median * 100).toFixed(1)}%）。`);
  }
  if (notes.length === 0) notes.push('数据没有呈现明显偏向，先按默认权重继续积累样本。');
  return notes;
}

/** Formulas never used in the history — free upside, not a weakness signal. */
export function unusedHooks(history) {
  const used = new Set();
  for (const row of history) {
    for (const id of detectHooks(String(row?.title ?? '')).map((hook) => hook.id)) used.add(id);
  }
  return HOOKS.filter((hook) => !used.has(hook.id));
}
