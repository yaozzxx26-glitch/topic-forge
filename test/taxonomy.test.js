import test from 'node:test';
import assert from 'node:assert/strict';

import {
  TOPIC_TYPES,
  FORMATS,
  FORMAT_INDEX,
  TYPE_INDEX,
  SECTOR_SATURATION,
  DEFAULT_SATURATION,
  detectTypes,
  primaryType,
  normalizeFormat,
  sectorSaturation,
} from '../src/core/taxonomy.js';

test('there are eleven topic types and each is fully described', () => {
  assert.equal(TOPIC_TYPES.length, 11);
  for (const type of TOPIC_TYPES) {
    assert.ok(type.id && type.name, 'type needs id and name');
    assert.ok(type.retentionBase > 0 && type.retentionBase <= 100, `${type.id} retentionBase`);
    assert.ok(type.production >= 0 && type.production <= 1, `${type.id} production cost`);
    assert.ok(type.pattern instanceof RegExp, `${type.id} needs a pattern`);
    assert.ok(type.note, `${type.id} needs a note`);
  }
});

test('general is the last type and is a never-matching fallback', () => {
  const last = TOPIC_TYPES[TOPIC_TYPES.length - 1];
  assert.equal(last.id, 'general');
  assert.equal(last.pattern.test('任何标题'), false);
  assert.equal(TYPE_INDEX.get('general').name, '通用表达');
});

test('primaryType recognises identity-driven titles', () => {
  assert.equal(primaryType('月薪 8000 的女生，怎么在一年内存下 5 万').id, 'identity');
});

test('primaryType recognises information-gap titles', () => {
  assert.equal(primaryType('我裸辞那天才知道的事').id, 'info-gap');
});

test('primaryType recognises comparison reviews', () => {
  assert.equal(primaryType('小米 14 和 iPhone 15 到底选哪个').id, 'review');
});

test('primaryType recognises opinion titles', () => {
  assert.equal(primaryType('劝你别再省这几百块').id, 'opinion');
});

test('primaryType falls back to general instead of guessing', () => {
  assert.equal(primaryType('关于时间管理的一些想法').id, 'general');
  assert.equal(primaryType('').id, 'general');
});

test('detectTypes returns every match, most specific first', () => {
  const types = detectTypes('普通人一年存 5 万的自查表');
  assert.ok(types.length >= 2, `expected multiple matches, got ${types.length}`);
  assert.equal(types[0].id, 'identity');
  assert.equal(types[0].id, primaryType('普通人一年存 5 万的自查表').id);
  // No duplicates.
  assert.equal(new Set(types.map((type) => type.id)).size, types.length);
});

test('detectTypes returns an empty list when nothing matches', () => {
  assert.deepEqual(detectTypes('随便说两句'), []);
});

test('there are six formats, each with a production cost', () => {
  assert.equal(FORMATS.length, 6);
  for (const format of FORMATS) {
    assert.ok(format.id && format.name);
    assert.ok(format.cost >= 0 && format.cost <= 1, `${format.id} cost out of range`);
    assert.equal(FORMAT_INDEX.get(format.id).name, format.name);
  }
});

test('normalizeFormat accepts a Chinese label', () => {
  assert.equal(normalizeFormat('口播').id, 'talking-head');
  assert.equal(normalizeFormat('情景剧').id, 'skit');
  assert.equal(normalizeFormat('屏幕录制').id, 'screen');
});

test('normalizeFormat accepts an English id and falls back safely', () => {
  assert.equal(normalizeFormat('vlog').id, 'vlog');
  assert.equal(normalizeFormat('未知形式').id, 'talking-head');
  assert.equal(normalizeFormat(undefined).id, 'talking-head');
});

test('sectorSaturation returns the table value for a known sector', () => {
  assert.equal(sectorSaturation('职场'), SECTOR_SATURATION.get('职场'));
  assert.equal(sectorSaturation('副业'), 0.9);
});

test('sectorSaturation falls back to the default for anything unknown', () => {
  assert.equal(sectorSaturation('某个新赛道'), DEFAULT_SATURATION);
  assert.equal(sectorSaturation(''), DEFAULT_SATURATION);
  assert.equal(sectorSaturation(undefined), DEFAULT_SATURATION);
});

test('every saturation value sits in a sane band', () => {
  for (const [sector, value] of SECTOR_SATURATION) {
    assert.ok(value > 0.3 && value <= 1, `${sector} saturation ${value}`);
  }
  assert.ok(DEFAULT_SATURATION > 0.3 && DEFAULT_SATURATION <= 1);
});
