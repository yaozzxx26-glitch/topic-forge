/**
 * SVG charts, hand-rolled so the project keeps zero dependencies.
 *
 * Everything returns an HTML string. Numbers are rounded to one decimal before
 * they reach the DOM: a 30% axis label is fine, `33.33333333333333%` is not.
 */

import { escapeHtml, fixed, pct, typeHue } from './format.js';

const round = (value) => Number(Number(value).toFixed(1));

/* -------------------------------------------------------------------- radar */

/**
 * Six-axis radar. Dimensions arrive as `{ name, value, weight }` with value in
 * 0..100. The shape is what people read, so the grid is subtle and the fill is
 * translucent enough to keep the labels legible.
 */
export function radarChart(dimensions, { size = 260, valueKey = 'value' } = {}) {
  const list = dimensions.filter((dimension) => Number.isFinite(Number(dimension[valueKey])));
  if (list.length < 3) return '';

  const padding = 42;
  const center = size / 2;
  const radius = center - padding;
  const step = (Math.PI * 2) / list.length;
  const angleOf = (index) => -Math.PI / 2 + index * step;
  const pointOf = (index, ratio) => [
    round(center + Math.cos(angleOf(index)) * radius * ratio),
    round(center + Math.sin(angleOf(index)) * radius * ratio),
  ];

  const rings = [0.25, 0.5, 0.75, 1]
    .map((ratio) => {
      const points = list.map((_, index) => pointOf(index, ratio).join(',')).join(' ');
      return `<polygon class="radar__ring" points="${points}" />`;
    })
    .join('');

  const spokes = list
    .map((_, index) => {
      const [x, y] = pointOf(index, 1);
      return `<line class="radar__spoke" x1="${center}" y1="${center}" x2="${x}" y2="${y}" />`;
    })
    .join('');

  const shape = list
    .map((dimension, index) => {
      const ratio = Math.max(0, Math.min(100, Number(dimension[valueKey]))) / 100;
      return pointOf(index, ratio).join(',');
    })
    .join(' ');

  const dots = list
    .map((dimension, index) => {
      const ratio = Math.max(0, Math.min(100, Number(dimension[valueKey]))) / 100;
      const [x, y] = pointOf(index, ratio);
      return `<circle class="radar__dot" cx="${x}" cy="${y}" r="2.6"><title>${escapeHtml(
        dimension.name,
      )} ${fixed(dimension[valueKey], 1)}</title></circle>`;
    })
    .join('');

  const labels = list
    .map((dimension, index) => {
      const [x, y] = pointOf(index, 1.17);
      const cos = Math.cos(angleOf(index));
      const anchor = Math.abs(cos) < 0.25 ? 'middle' : cos > 0 ? 'start' : 'end';
      const weight = Number.isFinite(Number(dimension.weight))
        ? ` <tspan class="radar__weight">${pct(dimension.weight, 0)}</tspan>`
        : '';
      return `<text class="radar__label" x="${x}" y="${y + 4}" text-anchor="${anchor}">${escapeHtml(
        dimension.name,
      )}${weight}</text>`;
    })
    .join('');

  return `<svg class="radar" viewBox="0 0 ${size} ${size}" role="img" aria-label="六维评分雷达图">
    <g class="radar__grid">${rings}${spokes}</g>
    <polygon class="radar__shape" points="${shape}" />
    ${dots}
    ${labels}
  </svg>`;
}

/* ------------------------------------------------------------------ bar list */

/**
 * Horizontal bars for the ranking. `rows` are `{ label, value, display, tone,
 * note }`; `display` wins over the formatted number when present.
 */
export function barList(rows, { max, formatValue = (value) => fixed(value, 1), showValue = true } = {}) {
  if (!rows || rows.length === 0) return '<p class="muted">暂无数据。</p>';
  const ceiling = Number.isFinite(Number(max))
    ? Number(max)
    : Math.max(...rows.map((row) => Number(row.value) || 0), 1);

  return `<div class="barlist">${rows
    .map((row) => {
      const value = Number(row.value) || 0;
      const width = Math.max(0, Math.min(100, (value / ceiling) * 100));
      const label = row.display ?? formatValue(value, row);
      return `<div class="barlist__row">
      <span class="barlist__label" title="${escapeHtml(row.label)}">${escapeHtml(row.label)}</span>
      <span class="barlist__track"><span class="barlist__fill barlist__fill--${
        row.tone ?? 'default'
      }" style="width:${width.toFixed(1)}%"></span></span>
      ${showValue ? `<span class="barlist__value">${escapeHtml(label)}</span>` : ''}
    </div>`;
    })
    .join('')}</div>`;
}

/* ------------------------------------------------------- type distribution */

/** One stacked strip showing how the plan splits across content types. */
export function distributionBar(segments, { total } = {}) {
  const list = (segments ?? []).filter((segment) => segment.count > 0);
  if (list.length === 0) return '<p class="muted">暂无数据。</p>';
  const ceiling = Number(total) || list.reduce((sum, segment) => sum + segment.count, 0);

  const bars = list
    .map((segment) => {
      const share = (segment.count / ceiling) * 100;
      const hue = typeHue(segment.name);
      return `<span class="dist__seg" style="width:${share.toFixed(1)}%;--hue:${hue}" title="${escapeHtml(
        segment.name,
      )} ${segment.count} 条"><span class="dist__seg-label">${escapeHtml(segment.name)}</span></span>`;
    })
    .join('');

  const legend = list
    .map(
      (segment) =>
        `<span class="dist__legend-item"><i style="--hue:${typeHue(segment.name)}"></i>${escapeHtml(
          segment.name,
        )} <b>${segment.count}</b> <span class="muted">${pct(segment.count / ceiling, 0)}</span></span>`,
    )
    .join('');

  return `<div class="dist"><div class="dist__bar">${bars}</div><div class="dist__legend">${legend}</div></div>`;
}

/* ------------------------------------------------------- weight comparison */

/**
 * Default vs calibrated weights. Two thin bars per row, because the interesting
 * information is the movement, not the absolute number.
 */
export function weightCompare(weights, defaults) {
  const ids = Object.keys(weights);
  if (ids.length === 0) return '<p class="muted">暂无数据。</p>';

  return `<div class="weights">${ids
    .map((id) => {
      const now = Number(weights[id]) || 0;
      const before = Number(defaults[id]) || 0;
      const delta = (now - before) * 100;
      const tone = Math.abs(delta) < 0.6 ? 'flat' : delta > 0 ? 'up' : 'down';
      const arrow = tone === 'flat' ? '—' : delta > 0 ? '↑' : '↓';
      return `<div class="weights__row">
      <span class="weights__name">${escapeHtml(id)}</span>
      <span class="weights__bars">
        <span class="weights__bar weights__bar--before" style="width:${(before * 100).toFixed(
          1,
        )}%" title="默认 ${pct(before, 0)}"></span>
        <span class="weights__bar weights__bar--now" style="width:${(now * 100).toFixed(
          1,
        )}%" title="校准后 ${pct(now, 0)}"></span>
      </span>
      <span class="weights__value">${pct(now, 0)}</span>
      <span class="weights__delta weights__delta--${tone}">${arrow} ${Math.abs(delta).toFixed(1)}pt</span>
    </div>`;
    })
    .join('')}</div>`;
}

/* ------------------------------------------------------------------- hooks */

/** Which formulas a batch actually uses, ordered by measured lift. */
export function liftList(rows) {
  if (!rows || rows.length === 0) return '<p class="muted">暂无数据。</p>';
  const ceiling = Math.max(...rows.map((row) => row.lift || 0), 1);
  return `<div class="lift">${rows
    .map(
      (row) => `<div class="lift__row">
      <span class="lift__name">${escapeHtml(row.name)}</span>
      <span class="lift__track"><span class="lift__fill ${
        row.lift >= 1 ? 'is-good' : 'is-bad'
      }" style="width:${((row.lift / ceiling) * 100).toFixed(1)}%"></span></span>
      <span class="lift__value">${Number(row.lift).toFixed(2)}×</span>
      <span class="lift__n muted">${row.count} 条</span>
    </div>`,
    )
    .join('')}</div>`;
}
