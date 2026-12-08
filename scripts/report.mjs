// Render the sample dataset into a real Markdown report.
//
// This is the same `deriveReport` → `buildMarkdown` path the browser's export
// button takes, so `examples/sample-report.md` cannot drift away from the real
// output. Handy for eyeballing a change without opening a browser.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseTopics, parseHistory } from '../src/core/dataset.js';
import { deriveReport } from '../src/ui/app.js';
import { buildMarkdown } from '../src/ui/export.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

const topics = parseTopics(readFileSync(join(root, 'data/topics.jsonl'), 'utf8'));
const history = parseHistory(readFileSync(join(root, 'data/history.csv'), 'utf8'));

const state = {
  items: topics.items,
  errors: topics.errors,
  topicsText: '',
  historyText: '',
  history: history.items,
  historyErrors: history.errors,
  config: { perWeek: 4, hoursPerWeek: 12, startDate: '2026-01-05', weightsMode: 'calibrated' },
};

if (topics.errors.length > 0 || history.errors.length > 0) {
  console.warn(`sample data has problems: ${topics.errors.length + history.errors.length} 条`);
}

const report = deriveReport(state);
const markdown = buildMarkdown(state, report);

const outDir = join(root, 'examples');
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'sample-report.md'), markdown, 'utf8');

console.log(
  `wrote examples/sample-report.md · ${report.ranked.length} 条 · ${report.weightsSource} · ${markdown.split('\n').length} 行`,
);
