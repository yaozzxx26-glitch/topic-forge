/**
 * App shell: state, routing, persistence, and the event wiring.
 *
 * All interaction goes through one delegated listener on `document`, which
 * keeps the views free of inline handlers and makes them safe to render with
 * `innerHTML`.
 */

import { parseTopics, parseHistory } from '../core/dataset.js';
import { calibrate } from '../core/calibrate.js';
import { DIMENSIONS, DEFAULT_WEIGHTS, scoreTopic, describeTopic } from '../core/score.js';
import { schedule, diversityReport, capacityGap } from '../core/plan.js';
import { buildCSV, buildJSON, buildMarkdown, downloadText, markdownFilename } from './export.js';
import { notFound, renderValidation, viewBoard, viewPlan, viewSetup, viewTabs, viewTopic } from './views.js';

const STORAGE_KEY = 'topic-forge:v1';

const SAMPLE_TOPICS_URL = './data/topics.jsonl';
const SAMPLE_HISTORY_URL = './data/history.csv';

/**
 * Used when `fetch` cannot reach the sample files (file:// or an offline tab).
 * Small on purpose: a fallback that lies about having the real dataset is worse
 * than a short one that is honest about it.
 */
const FALLBACK_TOPICS = `打工人下班后的 3 小时，决定了三年后的差距
月薪 8000 的女生，怎么在一年内存下 5 万
为什么你的复盘总是走个流程
我用这 3 步把周报从 2 小时压到 20 分钟
关于时间管理的一些想法`;

const FALLBACK_HISTORY = `title,completion,format
打工人下班后的 3 小时,0.52,talking-head
月薪 8000 的女生,0.47,talking-head
为什么你的复盘总是走个流程,0.31,talking-head
我用这 3 步把周报从 2 小时压到 20 分钟,0.44,screen
关于时间管理的一些想法,0.15,talking-head`;

const state = {
  topicsText: '',
  historyText: '',
  items: [],
  errors: [],
  history: [],
  historyErrors: [],
  config: {
    perWeek: 4,
    hoursPerWeek: 12,
    startDate: todayISO(),
    weightsMode: 'default',
  },
  report: null,
};

function todayISO() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/* ---------------------------------------------------------------- storage */

function save() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        topicsText: state.topicsText,
        historyText: state.historyText,
        config: state.config,
      }),
    );
  } catch {
    // Storage can be full or blocked; losing persistence is not worth a crash.
  }
}

function restore() {
  let raw = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    return;
  }
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed.topicsText === 'string') state.topicsText = parsed.topicsText;
    if (typeof parsed.historyText === 'string') state.historyText = parsed.historyText;
    if (parsed.config && typeof parsed.config === 'object') {
      state.config = { ...state.config, ...parsed.config };
    }
    reparse();
  } catch {
    // A corrupt entry should not brick the app.
  }
}

/* ------------------------------------------------------------------ parse */

function reparse() {
  const topics = parseTopics(state.topicsText);
  state.items = topics.items;
  state.errors = topics.errors;

  const history = parseHistory(state.historyText);
  state.history = history.items;
  state.historyErrors = history.errors;
}

/* ----------------------------------------------------------------- report */

/**
 * Everything the views need, derived in one pass. Kept as a plain function so
 * tests can call it without touching the DOM.
 */
export function deriveReport(current) {
  const calibration = current.history.length >= 5 ? calibrate(current.history) : { ok: false, reason: '样本不足' };
  const calibrated = current.config.weightsMode === 'calibrated' && calibration.ok;

  const weights = calibrated ? calibration.weights : { ...DEFAULT_WEIGHTS };

  const scored = current.items.map((topic, index) => ({
    ...describeTopic(scoreTopic(topic, { weights }), { suggestions: 3 }),
    index,
  }));

  const ranked = [...scored].sort((a, b) => b.total - a.total);

  const slots = schedule(scored, {
    perWeek: current.config.perWeek,
    startDate: current.config.startDate,
    tolerance: 8,
  });

  const diversity = diversityReport(slots.map((slot) => slot.item));

  const dimensions = Object.fromEntries(
    DIMENSIONS.map((dimension) => {
      const sum = scored.reduce((total, item) => total + item.dimensions[dimension.id].value, 0);
      return [dimension.id, scored.length > 0 ? sum / scored.length : 0];
    }),
  );

  let weakestId = DIMENSIONS[0].id;
  for (const dimension of DIMENSIONS) {
    if (dimensions[dimension.id] < dimensions[weakestId]) weakestId = dimension.id;
  }
  const weakestMeta = DIMENSIONS.find((dimension) => dimension.id === weakestId);

  const totalSum = scored.reduce((sum, item) => sum + item.total, 0);
  const gap = capacityGap(scored, current.config.perWeek, 4);

  return {
    scored,
    ranked,
    weights,
    defaults: { ...DEFAULT_WEIGHTS },
    weightsSource: calibrated ? 'calibrated' : 'default',
    calibration,
    slots,
    diversity,
    capacity: { ...gap, shortfall: Math.max(0, ranked.length - gap.capacity) },
    average: {
      total: scored.length > 0 ? totalSum / scored.length : 0,
      dimensions,
      weakestName: weakestMeta?.name ?? '—',
      weakestValue: dimensions[weakestId] ?? 0,
      strongCount: scored.filter((item) => item.total >= 58).length,
    },
  };
}

/* ----------------------------------------------------------------- render */

function currentRoute() {
  const hash = (typeof location !== 'undefined' && location.hash) || '';
  const clean = hash.replace(/^#\/?/, '');
  if (!clean) return { name: 'setup' };
  const [head, rest] = clean.split('/');
  if (head === 'topic') return { name: 'topic', id: rest ?? '' };
  if (head === 'board' || head === 'plan' || head === 'setup') return { name: head };
  return { name: 'unknown' };
}

function viewRoot() {
  return document.getElementById('view');
}

export function render() {
  const root = viewRoot();
  if (!root) return;

  const route = currentRoute();
  const hasResult = Boolean(state.report && state.report.ranked.length > 0);

  // Results tabs need a report; a deep link without one falls back to input.
  if ((route.name === 'board' || route.name === 'plan' || route.name === 'topic') && !hasResult) {
    location.hash = '#/setup';
    return;
  }

  switch (route.name) {
    case 'setup':
      root.innerHTML = viewSetup(state);
      break;
    case 'board':
      root.innerHTML = viewBoard(state, state.report);
      break;
    case 'plan':
      root.innerHTML = viewPlan(state, state.report);
      break;
    case 'topic':
      root.innerHTML = viewTopic(state, state.report, route.id);
      break;
    default:
      root.innerHTML = notFound('这个地址不存在。');
  }

  const tabs = document.getElementById('tabs');
  if (tabs) tabs.innerHTML = viewTabs(route.name, { hasResult });

  const meta = document.getElementById('topbar-meta');
  if (meta) {
    meta.textContent = hasResult
      ? `${state.report.ranked.length} 条 · ${
          state.report.weightsSource === 'calibrated' ? '已校准' : '默认权重'
        }`
      : state.items.length > 0
        ? `已录入 ${state.items.length} 条`
        : '数据不出浏览器';
  }

  window.scrollTo?.({ top: 0, behavior: 'instant' });
}

/** Cheap re-render of just the setup page's feedback while typing. */
function refreshSetupFeedback() {
  const box = document.getElementById('topics-validation');
  if (box) box.innerHTML = renderValidation(state.items, state.errors);
  const historyBox = document.getElementById('history-validation');
  if (historyBox) historyBox.innerHTML = renderValidation(state.history, state.historyErrors);

  const start = document.querySelector('[data-action="score"]');
  if (start) {
    start.disabled = state.items.length === 0;
    start.textContent = state.items.length > 0 ? `开始拆解（${state.items.length} 条）` : '开始拆解';
  }

  const meta = document.getElementById('topbar-meta');
  if (meta && !state.report) {
    meta.textContent = state.items.length > 0 ? `已录入 ${state.items.length} 条` : '数据不出浏览器';
  }
}

/* ------------------------------------------------------------------ toast */

let toastTimer = null;

export function toast(message, tone = 'info') {
  const host = document.getElementById('toasts');
  if (!host) return;
  const node = document.createElement('div');
  node.className = `toast toast--${tone}`;
  node.textContent = message;
  host.appendChild(node);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    node.remove();
  }, 3200);
}

/* ---------------------------------------------------------------- actions */

function runScore() {
  if (state.items.length === 0) {
    toast('先输入至少一条选题', 'warn');
    return;
  }
  state.report = deriveReport(state);
  save();
  if (location.hash !== '#/board') location.hash = '#/board';
  else render();
}

function resetAll() {
  state.topicsText = '';
  state.historyText = '';
  state.items = [];
  state.errors = [];
  state.history = [];
  state.historyErrors = [];
  state.report = null;
  save();
  render();
  toast('已清空');
}

async function loadSample(url, target) {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const text = await response.text();
    if (target === 'topics') state.topicsText = text;
    else state.historyText = text;
  } catch {
    if (target === 'topics') state.topicsText = FALLBACK_TOPICS;
    else state.historyText = FALLBACK_HISTORY;
    toast('连不上示例文件，先塞了内置的一小段', 'warn');
  }
  reparse();
  save();
  render();
}

function readFile(file, target) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    if (target === 'topics') state.topicsText = String(reader.result ?? '');
    else state.historyText = String(reader.result ?? '');
    reparse();
    save();
    render();
    toast(`已读入 ${file.name}`);
  };
  reader.onerror = () => toast('这个文件读不出来', 'bad');
  reader.readAsText(file, 'utf-8');
}

function exportReport(kind) {
  if (!state.report) return;
  if (kind === 'md') {
    downloadText(markdownFilename(), buildMarkdown(state, state.report), 'text/markdown;charset=utf-8');
    toast('Markdown 报告已下载');
  } else if (kind === 'csv') {
    downloadText(`topic-plan-${Date.now()}.csv`, buildCSV(state.report), 'text/csv;charset=utf-8');
    toast('CSV 已下载');
  } else {
    downloadText(`topic-forge-${Date.now()}.json`, buildJSON(state, state.report), 'application/json');
    toast('JSON 已下载');
  }
}

/* ----------------------------------------------------------------- events */

const CLICK_ACTIONS = {
  score: () => runScore(),
  reset: () => resetAll(),
  'load-sample': () => loadSample(SAMPLE_TOPICS_URL, 'topics'),
  'load-history-sample': () => loadSample(SAMPLE_HISTORY_URL, 'history'),
  'pick-topics': () => document.getElementById('topics-file')?.click(),
  'pick-history': () => document.getElementById('history-file')?.click(),
  'open-topic': (element) => {
    location.hash = `#/topic/${element.dataset.id}`;
  },
  'go-plan': () => {
    location.hash = '#/plan';
  },
  'go-board': () => {
    location.hash = '#/board';
  },
  'back-setup': () => {
    location.hash = '#/setup';
  },
  'export-md': () => exportReport('md'),
  'export-csv': () => exportReport('csv'),
  'export-json': () => exportReport('json'),
};

function onClick(event) {
  const element = event.target.closest?.('[data-action]');
  if (!element) return;
  const action = element.dataset.action;
  const handler = CLICK_ACTIONS[action];
  if (!handler) return;
  event.preventDefault();
  handler(element);
}

function onInput(event) {
  const target = event.target;
  if (!target || !target.id) return;

  if (target.id === 'topics-input') {
    state.topicsText = target.value;
    reparse();
    save();
    refreshSetupFeedback();
  } else if (target.id === 'history-input') {
    state.historyText = target.value;
    reparse();
    save();
    refreshSetupFeedback();
  }
}

function onSettingChange(event) {
  const target = event.target;
  if (!target || !target.id) return;

  if (target.id === 'weights-mode') {
    state.config.weightsMode = target.value;
  } else if (target.id === 'per-week') {
    state.config.perWeek = Math.max(1, Math.min(14, Number(target.value) || 4));
  } else if (target.id === 'hours-per-week') {
    state.config.hoursPerWeek = Math.max(1, Math.min(80, Number(target.value) || 12));
  } else if (target.id === 'start-date') {
    state.config.startDate = target.value || todayISO();
  } else if (target.id === 'topics-file') {
    readFile(target.files?.[0], 'topics');
    return;
  } else if (target.id === 'history-file') {
    readFile(target.files?.[0], 'history');
    return;
  } else {
    return;
  }

  save();
  // Settings change scoring or capacity, so any existing result is now stale.
  if (state.report) {
    state.report = deriveReport(state);
    render();
  }
}

function onDragOver(event) {
  const zone = event.target.closest?.('.dropzone');
  if (!zone) return;
  event.preventDefault();
  zone.classList.add('is-over');
}

function onDragLeave(event) {
  const zone = event.target.closest?.('.dropzone');
  if (!zone) return;
  zone.classList.remove('is-over');
}

function onDrop(event) {
  const zone = event.target.closest?.('.dropzone');
  if (!zone) return;
  event.preventDefault();
  zone.classList.remove('is-over');
  const file = event.dataTransfer?.files?.[0];
  if (!file) return;
  readFile(file, zone.id === 'history-drop' ? 'history' : 'topics');
}

/* ------------------------------------------------------------------- boot */

function boot() {
  restore();
  if (!location.hash) location.hash = '#/setup';
  render();

  document.addEventListener('click', onClick);
  document.addEventListener('input', onInput);
  document.addEventListener('change', onSettingChange);
  document.addEventListener('dragover', onDragOver);
  document.addEventListener('dragleave', onDragLeave);
  document.addEventListener('drop', onDrop);
  window.addEventListener('hashchange', render);
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
}

export { state };
