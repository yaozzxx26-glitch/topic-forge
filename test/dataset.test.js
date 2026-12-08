import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  TOPIC_ALIASES,
  detectFormat,
  parseCSV,
  parseTopics,
  parseHistory,
  topicsToCSV,
  topicsToJSONL,
} from '../src/core/dataset.js';

const here = dirname(fileURLToPath(import.meta.url));
const data = (name) => readFileSync(join(here, '..', 'data', name), 'utf8');

test('parseCSV honours quoted cells and escaped quotes', () => {
  const rows = parseCSV('a,b\n"x,1","y""2"\n');
  assert.deepEqual(rows[0], ['a', 'b']);
  assert.deepEqual(rows[1], ['x,1', 'y"2']);
});

test('parseCSV tolerates CRLF line endings', () => {
  const rows = parseCSV('a,b\r\n1,2\r\n');
  assert.deepEqual(rows[1], ['1', '2']);
});

test('detectFormat recognises a header row as CSV', () => {
  assert.equal(detectFormat('title,completion\n月薪 8000,0.4'), 'csv');
  assert.equal(detectFormat('标题,完播率\n某个标题,0.4'), 'csv');
});

test('detectFormat treats a bare list as one title per line', () => {
  assert.equal(detectFormat('第一个标题\n第二个标题'), 'plain');
  // Chinese commas inside a title must not be mistaken for CSV columns.
  assert.equal(detectFormat('月薪 8000 的女生，怎么存 5 万'), 'plain');
});

test('detectFormat recognises JSONL, JSON arrays and empty input', () => {
  assert.equal(detectFormat('[{"title":"a"}]'), 'jsonl-or-array');
  assert.equal(detectFormat('{"title":"a"}'), 'jsonl-or-array');
  assert.equal(detectFormat('   '), 'empty');
});

test('the bundled topic file parses cleanly', () => {
  const result = parseTopics(data('topics.jsonl'));
  assert.equal(result.format, 'jsonl');
  assert.equal(result.items.length, 20);
  assert.equal(result.errors.length, 0);
  const first = result.items[0];
  assert.ok(first.id === 't1' && first.title);
  assert.ok(first.sector && first.format);
});

test('the bundled history file parses cleanly', () => {
  const result = parseHistory(data('history.csv'));
  assert.equal(result.format, 'csv');
  assert.equal(result.items.length, 36);
  assert.equal(result.errors.length, 0);
  for (const row of result.items) {
    assert.ok(row.title);
    assert.ok(row.completion > 0 && row.completion <= 1, `${row.title} completion=${row.completion}`);
  }
});

test('parseTopics reads a plain one-per-line list', () => {
  const result = parseTopics('第一个标题\n月薪 8000 的女生，怎么存 5 万\n\n# 注释行\n第三个');
  assert.equal(result.format, 'plain');
  assert.equal(result.items.length, 3);
  assert.equal(result.errors.length, 0);
  assert.equal(result.items[1].title, '月薪 8000 的女生，怎么存 5 万');
});

test('plain rows accept optional pipe-separated columns', () => {
  const result = parseTopics('第三个 | 财经 | 口播 | 45 | 2');
  const item = result.items[0];
  assert.equal(item.title, '第三个');
  assert.equal(item.sector, '财经');
  assert.equal(item.duration, 45);
  assert.equal(item.scenes, 2);
});

test('parseTopics removes duplicate titles and reports them', () => {
  const result = parseTopics('同一个标题\n同一个标题\n另一个');
  assert.equal(result.items.length, 2);
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0].message, /重复/);
});

test('parseTopics numbers ids sequentially after de-duplication', () => {
  const result = parseTopics('甲\n乙\n甲\n丙');
  assert.deepEqual(result.items.map((item) => item.id), ['t1', 't2', 't3']);
});

test('parseTopics keeps snake_case aliases working', () => {
  const result = parseTopics('{"标题":"某个标题","时长":30,"出镜":true}');
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].title, '某个标题');
  assert.equal(result.items[0].duration, 30);
  assert.equal(result.items[0].talent, true);
});

test('parseTopics reports the offending line for a broken row', () => {
  const result = parseTopics('title,duration\n好的标题,30\n,45');
  assert.equal(result.items.length, 1);
  assert.equal(result.errors.length, 1);
  assert.equal(result.errors[0].line, 3);
});

test('a JSON array with a non-object entry is reported, not thrown', () => {
  const result = parseTopics('[{"title":"甲"},42,{"没有标题":1}]');
  assert.equal(result.items.length, 1);
  assert.equal(result.errors.length, 2);
});

test('broken JSON is reported as an error instead of throwing', () => {
  const result = parseTopics('[{"title":"甲"');
  assert.equal(result.items.length, 0);
  assert.ok(result.errors.length >= 1);
});

test('an empty dataset is an explicit empty result', () => {
  const result = parseTopics('   ');
  assert.equal(result.format, 'empty');
  assert.equal(result.items.length, 0);
});

test('history without a header asks for one instead of guessing', () => {
  const result = parseHistory('随便一行标题');
  assert.equal(result.items.length, 0);
  assert.match(result.errors[0].message, /表头/);
});

test('history rows missing a completion rate are skipped with a reason', () => {
  const result = parseHistory('title,completion,plays\n有完播,0.4,100\n没有完播,,50');
  assert.equal(result.items.length, 1);
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0].message, /完播率/);
});

test('completion rates accept both 0.4 and 40', () => {
  const result = parseHistory('title,completion\n甲,0.4\n乙,40');
  assert.equal(result.items[0].completion, 0.4);
  // "40" is read as a percentage-ish value, normalised to 40 (not 0.4) — the scorer
  // compares rows against each other, so a uniform scale is what matters.
  assert.equal(result.items[1].completion, 40);
});

test('topicsToJSONL round-trips through parseTopics', () => {
  const source = parseTopics(data('topics.jsonl')).items;
  const again = parseTopics(topicsToJSONL(source));
  assert.equal(again.items.length, source.length);
  assert.deepEqual(again.items.map((item) => item.title), source.map((item) => item.title));
});

test('topicsToCSV round-trips through parseTopics', () => {
  const source = parseTopics(data('topics.jsonl')).items.slice(0, 5);
  const csv = topicsToCSV(source);
  assert.match(csv.split('\n')[0], /^title,/);
  const again = parseTopics(csv);
  assert.equal(again.items.length, 5);
  assert.deepEqual(again.items.map((item) => item.sector), source.map((item) => item.sector));
});

test('topicsToCSV survives a Chinese comma inside a title', () => {
  // A full-width ，is not a CSV delimiter, so it needs no quoting — but the value
  // must still come back unchanged.
  const title = '月薪 8000 的女生，怎么存 5 万';
  const csv = topicsToCSV([{ title }]);
  assert.equal(parseTopics(csv).items[0].title, title);
});

test('topicsToCSV quotes a title that contains a real delimiter', () => {
  const title = '第一个,第二个';
  const csv = topicsToCSV([{ title }]);
  assert.match(csv, /"第一个,第二个"/);
  assert.equal(parseTopics(csv).items[0].title, title);
});

test('topic aliases cover the obvious Chinese field names', () => {
  assert.ok(TOPIC_ALIASES.title.includes('标题'));
  assert.ok(TOPIC_ALIASES.sector.includes('赛道'));
  assert.ok(TOPIC_ALIASES.duration.includes('时长'));
});
