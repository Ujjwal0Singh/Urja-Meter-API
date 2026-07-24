const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseMeterListHtml,
  parseConsumptionHtml,
  looksLikeLoginPage,
  extractCsrfToken,
} = require('../src/adapter/htmlParser');

const METER_LIST_FIXTURE = `
<table>
  <thead>
    <tr><th>Meter ID</th><th>Name</th><th>Location</th><th>Status</th><th>Last Reading</th></tr>
  </thead>
  <tbody>
    <tr data-id="MTR-001">
      <td>MTR-001</td><td>Block A Meter</td><td>Sector 12</td><td>Active</td><td>1,245.50 kWh</td>
    </tr>
    <tr data-id="MTR-002">
      <td>MTR-002</td><td>Block B Meter</td><td>-</td><td>Inactive</td><td>N/A</td>
    </tr>
    <tr><td colspan="5">Some unrelated footer note</td></tr>
  </tbody>
</table>
`;

const CONSUMPTION_FIXTURE = `
<table class="consumption">
  <thead><tr><th>Date</th><th>Consumption (kWh)</th><th>Cost</th></tr></thead>
  <tbody>
    <tr><td>01/07/2026</td><td>12.30</td><td>150.00</td></tr>
    <tr><td>02/07/2026</td><td>10.10</td><td>120.00</td></tr>
  </tbody>
</table>
`;

test('parseMeterListHtml extracts rows and normalizes numeric/text fields', () => {
  const result = parseMeterListHtml(METER_LIST_FIXTURE);
  assert.equal(result.meters.length, 2);
  const [first, second] = result.meters;
  assert.equal(first.id, 'MTR-001');
  assert.equal(first.name, 'Block A Meter');
  assert.equal(first.lastReading, 1245.5);
  assert.equal(second.location, null); // "-" normalized to null
  assert.equal(second.lastReading, null); // "N/A" normalized to null
});

test('parseMeterListHtml does not silently drop unclassifiable rows', () => {
  const result = parseMeterListHtml(METER_LIST_FIXTURE);
  assert.equal(result._meta.unparsedRows.length, 1);
  assert.match(result._meta.unparsedRows[0].cells[0], /unrelated footer/);
});

test('parseConsumptionHtml normalizes dates and numbers', () => {
  const result = parseConsumptionHtml(CONSUMPTION_FIXTURE);
  assert.equal(result.readings.length, 2);
  assert.equal(result.readings[0].consumptionKwh, 12.3);
  assert.equal(result.readings[0].cost, 150);
  assert.ok(result.readings[0].date.iso.startsWith('2026-07-01'));
});

test('looksLikeLoginPage detects marker strings', () => {
  assert.equal(looksLikeLoginPage('<form>Sign in</form>', ['Sign in']), true);
  assert.equal(looksLikeLoginPage('<div>Dashboard</div>', ['Sign in']), false);
});

test('extractCsrfToken reads a hidden input value', () => {
  const html = '<input type="hidden" name="_csrf" value="abc123">';
  assert.equal(extractCsrfToken(html, 'input[name="_csrf"]'), 'abc123');
});
