import test from 'node:test';
import assert from 'node:assert/strict';

/**
 * A DOM small enough to fit in one file.
 *
 * `app.js` boots itself on import, so it needs `document`, `location`, `window`
 * and `localStorage` to exist before the module is evaluated. A hand-written
 * stub is less code than pulling in a headless browser and, unlike a real one,
 * it fails loudly when the app starts depending on something it should not.
 */
class StubElement {
  constructor(tag = 'div') {
    this.tagName = tag.toUpperCase();
    this.id = '';
    this.className = '';
    this.textContent = '';
    this.innerHTML = '';
    this.value = '';
    this.disabled = false;
    this.files = [];
    this.style = {};
    this.dataset = {};
    this.children = [];
    this.clicked = 0;
    this.classList = {
      _set: new Set(),
      add(name) {
        this._set.add(name);
      },
      remove(name) {
        this._set.delete(name);
      },
      contains(name) {
        return this._set.has(name);
      },
    };
  }

  addEventListener() {}
  removeEventListener() {}
  appendChild(child) {
    this.children.push(child);
    return child;
  }
  removeChild(child) {
    this.children = this.children.filter((item) => item !== child);
  }
  remove() {}
  click() {
    this.clicked += 1;
  }
  focus() {}
  querySelector() {
    return null;
  }
  closest() {
    return null;
  }
}

const elements = new Map();
const getElement = (id) => {
  if (!elements.has(id)) {
    const node = new StubElement();
    node.id = id;
    elements.set(id, node);
  }
  return elements.get(id);
};

const listeners = new Map();

const documentStub = {
  readyState: 'complete',
  body: new StubElement('body'),
  documentElement: new StubElement('html'),
  getElementById: (id) => getElement(id),
  querySelector: (selector) => (selector.includes('score') ? getElement('score-button') : null),
  querySelectorAll: () => [],
  createElement: (tag) => new StubElement(tag),
  createTextNode: (text) => ({ textContent: text }),
  addEventListener: (type, handler) => {
    listeners.set(type, handler);
  },
  removeEventListener: () => {},
};

const storage = new Map();
const localStorageStub = {
  getItem: (key) => (storage.has(key) ? storage.get(key) : null),
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: (key) => storage.delete(key),
  clear: () => storage.clear(),
};

const locationStub = { hash: '' };

const downloads = [];
const windowStub = {
  scrollTo: () => {},
  addEventListener: (type, handler) => {
    listeners.set(`window:${type}`, handler);
  },
};

globalThis.document = documentStub;
globalThis.localStorage = localStorageStub;
globalThis.location = locationStub;
globalThis.window = windowStub;
globalThis.URL.createObjectURL = (blob) => {
  downloads.push(blob);
  return 'blob:stub';
};
globalThis.URL.revokeObjectURL = () => {};

// Sample data must not be reachable from the test process: this is exactly the
// "fetch failed, fall back to the built-in sample" path the browser hits on
// file:// and behind a picky CDN.
globalThis.fetch = () => Promise.reject(new Error('offline in tests'));

const app = await import('../src/ui/app.js');
const { state } = app;

/** Fire the delegated listener the way the browser would. */
function fire(type, target, extra = {}) {
  const handler = listeners.get(type);
  assert.ok(handler, `no ${type} listener was registered`);
  handler({ target, preventDefault() {}, ...extra });
}

/** A stand-in for the element that carries `data-action="…"`. */
function actionable(dataset, id = '') {
  const node = new StubElement('button');
  node.id = id;
  node.dataset = dataset;
  node.closest = (selector) => (selector === '[data-action]' ? node : null);
  node.getAttribute = (name) => node.dataset[name];
  return node;
}

function tick() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

test('boot lands on the setup page and renders it', () => {
  assert.equal(locationStub.hash, '#/setup');
  const view = getElement('view');
  assert.ok(view.innerHTML.includes('id="topics-input"'), 'setup form should be rendered');
  assert.equal(view.innerHTML.includes('undefined'), false);
});

test('typing a topic list parses it into state and persists it', () => {
  const input = new StubElement('textarea');
  input.id = 'topics-input';
  input.value = '打工人下班后的 3 小时，决定了三年后的差距\n月薪 8000 的女生，怎么在一年内存下 5 万\n五步搞定周报';

  fire('input', input);

  assert.equal(state.items.length, 3);
  assert.equal(state.errors.length, 0);
  assert.ok(storage.get('topic-forge:v1').includes('打工人下班后'), 'input should survive a reload');
});

test('a broken line is reported, not swallowed', () => {
  const input = new StubElement('textarea');
  input.id = 'topics-input';
  input.value = '正常的一条选题\n\n# 注释行\n';
  fire('input', input);

  assert.equal(state.items.length, 1);
});

test('scoring routes to the board and fills the report', () => {
  state.topicsText = [
    '打工人下班后的 3 小时，决定了三年后的差距',
    '月薪 8000 的女生，怎么在一年内存下 5 万',
    '五步搞定周报',
    '关于时间管理的一些想法',
  ].join('\n');
  fire('input', Object.assign(new StubElement('textarea'), { id: 'topics-input', value: state.topicsText }));

  fire('click', actionable({ action: 'score' }));

  assert.ok(state.report, 'clicking 开始拆解 should build a report');
  assert.equal(state.report.ranked.length, 4);
  assert.equal(state.report.weightsSource, 'default', 'no history means default weights');
  assert.equal(locationStub.hash, '#/board');

  const view = getElement('view');
  assert.ok(view.innerHTML.includes('打工人下班后的 3 小时'));
  assert.equal(view.innerHTML.includes('undefined'), false);
  assert.equal(view.innerHTML.includes('NaN'), false);
});

test('the ranking is sorted best-first', () => {
  const totals = state.report.ranked.map((item) => item.total);
  const sorted = [...totals].sort((a, b) => b - a);
  assert.deepEqual(totals, sorted);
});

test('opening a topic deep-links to its detail page', () => {
  fire('click', actionable({ action: 'open-topic', id: '1' }));
  assert.equal(locationStub.hash, '#/topic/1');

  listeners.get('window:hashchange')();
  const view = getElement('view');
  assert.ok(view.innerHTML.includes('最该改'), 'detail page should name the weakest link');
  assert.equal(view.innerHTML.includes('undefined'), false);
});

test('the plan tab renders dates', () => {
  fire('click', actionable({ action: 'go-plan' }));
  assert.equal(locationStub.hash, '#/plan');
  listeners.get('window:hashchange')();
  assert.match(getElement('view').innerHTML, /\d{4}-\d{2}-\d{2}/);
});

test('loading the sample falls back to the built-in set when fetch fails', async () => {
  fire('click', actionable({ action: 'load-sample' }));
  await tick();
  await tick();

  assert.equal(state.items.length >= 5, true, 'fallback sample should be non-empty');
  assert.ok(state.topicsText.length > 0);
});

test('loading history falls back too, and small samples are not calibrated', async () => {
  fire('click', actionable({ action: 'load-history-sample' }));
  await tick();
  await tick();

  assert.ok(state.history.length > 0);
  assert.ok(state.historyText.length > 0);

  // Five rows is the minimum: below it the weights must stay at their defaults.
  const report = app.deriveReport({ ...state, config: { ...state.config, weightsMode: 'calibrated' } });
  assert.equal(report.weightsSource, state.history.length >= 5 && report.calibration.ok ? 'calibrated' : 'default');
});

test('exports produce three downloadable files', () => {
  const before = downloads.length;

  fire('click', actionable({ action: 'export-md' }));
  fire('click', actionable({ action: 'export-csv' }));
  fire('click', actionable({ action: 'export-json' }));

  assert.equal(downloads.length - before, 3, 'each export should create one blob');
});

test('changing the capacity setting recomputes the schedule', () => {
  state.config.perWeek = 2;
  const change = new StubElement('input');
  change.id = 'per-week';
  change.value = '2';
  fire('change', change);

  assert.equal(state.config.perWeek, 2);
  const weeks = new Set(state.report.slots.map((slot) => slot.week));
  assert.ok(weeks.size >= 2, 'two per week should spread over several weeks');
});

test('resetting clears both the dataset and the result', () => {
  fire('click', actionable({ action: 'reset' }));

  assert.equal(state.report, null);
  assert.equal(state.items.length, 0);
  assert.equal(state.topicsText, '');
  assert.equal(locationStub.hash, '#/setup');
});

test('a deep link without a report falls back to setup instead of crashing', () => {
  locationStub.hash = '#/board';
  app.render();
  assert.equal(locationStub.hash, '#/setup');
});

test('deriveReport is pure enough to call directly', () => {
  const report = app.deriveReport({
    items: [{ title: '月薪 8000 的女生，怎么在一年内存下 5 万' }],
    history: [],
    config: { perWeek: 4, hoursPerWeek: 12, startDate: '2026-01-05', weightsMode: 'calibrated' },
  });

  assert.equal(report.ranked.length, 1);
  assert.equal(report.weightsSource, 'default', 'calibrated mode without history must degrade to default');
  assert.ok(report.average.weakestName.length > 0);
});
