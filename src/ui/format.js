/**
 * Display helpers. Everything here is pure string/format work so the views stay
 * readable and the tests can assert on generated markup without a DOM.
 */

const ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[&<>"']/g, (char) => ESCAPES[char]);
}

/** 0.734 → "73%"; pass digits=1 for "73.4%". */
export function pct(value, digits = 0) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '—';
  return `${(number * 100).toFixed(digits)}%`;
}

export function fixed(value, digits = 1) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '—';
  return number.toFixed(digits);
}

export function signed(value, digits = 1) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '—';
  const text = number.toFixed(digits);
  return number > 0 ? `+${text}` : text;
}

export function truncate(text, limit) {
  const value = String(text ?? '');
  if (value.length <= limit) return value;
  return `${value.slice(0, Math.max(0, limit - 1))}…`;
}

/** Grade → CSS suffix, kept in one place so views never invent new classes. */
export function gradeClass(grade) {
  switch (grade) {
    case 'S':
      return 's';
    case 'A':
      return 'a';
    case 'B':
      return 'b';
    case 'C':
      return 'c';
    default:
      return 'd';
  }
}

export function gradeLabel(grade) {
  switch (grade) {
    case 'S':
      return 'S · 直接开拍';
    case 'A':
      return 'A · 可拍，开头再改一版';
    case 'B':
      return 'B · 选题成立，缺一个强钩子';
    case 'C':
      return 'C · 需要重写标题';
    default:
      return 'D · 建议先放着';
  }
}

export function scoreTone(total) {
  if (total >= 78) return 's';
  if (total >= 68) return 'a';
  if (total >= 58) return 'b';
  if (total >= 48) return 'c';
  return 'd';
}

/** 0..100 → width style. Clamped so a bad score never breaks the layout. */
export function barWidth(value) {
  const clamped = Math.max(0, Math.min(100, Number(value) || 0));
  return `width:${clamped.toFixed(1)}%`;
}

/** A dimension's raw 0..100 becomes a human verdict, not just a number. */
export function dimensionVerdict(value) {
  if (value >= 80) return '强';
  if (value >= 60) return '够用';
  if (value >= 40) return '偏弱';
  if (value >= 20) return '弱';
  return '缺失';
}

export function durationText(seconds) {
  const total = Math.round(Number(seconds) || 0);
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  if (minutes === 0) return `${rest} 秒`;
  if (rest === 0) return `${minutes} 分钟`;
  return `${minutes} 分 ${rest} 秒`;
}

export function chips(items, { className = 'chip' } = {}) {
  if (!items || items.length === 0) return '';
  return items.map((item) => `<span class="${className}">${escapeHtml(item)}</span>`).join('');
}

/** Bars need a stable per-type colour without a stylesheet explosion. */
export function typeHue(name) {
  let hash = 0;
  for (let index = 0; index < name.length; index += 1) {
    hash = (hash * 31 + name.charCodeAt(index)) % 360;
  }
  return hash;
}

export function switcher(items, activeId, key = 'type') {
  return items
    .map(
      (item) =>
        `<button class="chip chip--toggle${item.id === activeId ? ' is-on' : ''}" data-action="filter" data-key="${escapeHtml(
          key,
        )}" data-value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</button>`,
    )
    .join('');
}
