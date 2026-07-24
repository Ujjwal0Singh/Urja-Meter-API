const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createApp } = require('../src/app');

/** Fake legacy client so this test needs no network access at all. */
function makeFakeClient() {
  return {
    login: async () => true,
    getMeters: async () => ({
      meters: [{ id: 'MTR-001', name: 'Block A Meter', lastReading: 1245.5 }],
      _meta: { source: 'html' },
    }),
    getMeterById: async (id) => ({ detail: { id, name: 'Block A Meter' }, _meta: { source: 'html' } }),
    getConsumption: async () => ({ readings: [{ date: { iso: '2026-07-01T00:00:00.000Z' }, consumptionKwh: 12.3 }], _meta: { source: 'html' } }),
    getHierarchy: async () => ({ tree: [{ label: 'Root', children: [] }], _meta: { source: 'html' } }),
  };
}

function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, () => resolve(server));
  });
}

function get(server, path) {
  const { port } = server.address();
  return new Promise((resolve, reject) => {
    http.get(`http://127.0.0.1:${port}${path}`, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => resolve({ status: res.statusCode, body }));
    }).on('error', reject);
  });
}

test('GET /health returns ok', async () => {
  const app = createApp({ legacyClient: makeFakeClient() });
  const server = await listen(app);
  const res = await get(server, '/health');
  assert.equal(res.status, 200);
  assert.deepEqual(JSON.parse(res.body), { status: 'ok' });
  server.close();
});

test('GET /api/v1/meters returns list from adapter', async () => {
  const app = createApp({ legacyClient: makeFakeClient() });
  const server = await listen(app);
  const res = await get(server, '/api/v1/meters');
  assert.equal(res.status, 200);
  const json = JSON.parse(res.body);
  assert.equal(json.data[0].id, 'MTR-001');
  server.close();
});

test('GET /api/v1/meters/:id validates id format', async () => {
  const app = createApp({ legacyClient: makeFakeClient() });
  const server = await listen(app);
  const res = await get(server, '/api/v1/meters/bad%20id%20with%20spaces');
  assert.equal(res.status, 400);
  server.close();
});

test('GET /api/v1/meters/:id/consumption works', async () => {
  const app = createApp({ legacyClient: makeFakeClient() });
  const server = await listen(app);
  const res = await get(server, '/api/v1/meters/MTR-001/consumption');
  assert.equal(res.status, 200);
  const json = JSON.parse(res.body);
  assert.equal(json.data[0].consumptionKwh, 12.3);
  server.close();
});

test('GET /api/v1/hierarchy works', async () => {
  const app = createApp({ legacyClient: makeFakeClient() });
  const server = await listen(app);
  const res = await get(server, '/api/v1/hierarchy');
  assert.equal(res.status, 200);
  const json = JSON.parse(res.body);
  assert.equal(json.data[0].label, 'Root');
  server.close();
});

test('GET /docs serves swagger UI', async () => {
  const app = createApp({ legacyClient: makeFakeClient() });
  const server = await listen(app);
  const res = await get(server, '/docs/');
  assert.equal(res.status, 200);
  assert.match(res.body, /swagger/i);
  server.close();
});

test('unknown route returns 404 JSON', async () => {
  const app = createApp({ legacyClient: makeFakeClient() });
  const server = await listen(app);
  const res = await get(server, '/api/v1/nope');
  assert.equal(res.status, 404);
  server.close();
});
