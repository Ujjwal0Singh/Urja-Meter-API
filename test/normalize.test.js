const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanText, parseNumericWithUnit, toFloat, normalizeDate } = require('../src/utils/normalize');

test('cleanText collapses whitespace and treats dashes/N-A as null', () => {
  assert.equal(cleanText('  hello   world  '), 'hello world');
  assert.equal(cleanText('\u00a0\u00a0'), null);
  assert.equal(cleanText('-'), null);
  assert.equal(cleanText('N/A'), null);
  assert.equal(cleanText(null), null);
});

test('parseNumericWithUnit handles thousands separators and units', () => {
  assert.deepEqual(parseNumericWithUnit('1,245.50 kWh'), { value: 1245.5, unit: 'kWh' });
  assert.deepEqual(parseNumericWithUnit('124.50'), { value: 124.5, unit: null });
  assert.deepEqual(parseNumericWithUnit('N/A'), { value: null, unit: null });
});

test('toFloat is a convenience shortcut', () => {
  assert.equal(toFloat('124.50'), 124.5);
  assert.equal(toFloat('-'), null);
});

test('normalizeDate handles DD/MM/YYYY', () => {
  const result = normalizeDate('05/07/2026');
  assert.equal(result.iso, new Date(Date.UTC(2026, 6, 5)).toISOString());
});

test('normalizeDate handles ISO passthrough', () => {
  const result = normalizeDate('2026-07-05');
  assert.equal(result.iso.startsWith('2026-07-05'), true);
});

test('normalizeDate preserves unparseable relative strings without guessing', () => {
  const result = normalizeDate('5 minutes ago');
  assert.equal(result.iso, null);
  assert.equal(result.raw, '5 minutes ago');
});
