import assert from 'node:assert/strict';
import test from 'node:test';
import { MemoryWatchStore } from '../storage/watchStore.ts';
import { handler, route } from './index.ts';

test('public health returns fixture mode without credentials', async () => {
  process.env.DATA_MODE = 'fixtures';
  const response = await route({ routeKey: 'GET /health' }, new MemoryWatchStore());
  assert.equal(response.statusCode, 200);
  assert.equal(response.headers['content-type'], 'application/json');
  assert.deepEqual(JSON.parse(response.body), { ok: true, dataMode: 'fixtures', storageMode: 'memory' });
});

test('unrecognized routes never report healthy', async () => {
  for (const routeKey of ['POST /health', 'GET /other']) {
    const response = await handler({ routeKey });
    assert.equal(response.statusCode, 404);
    assert.equal(JSON.parse(response.body).ok, false);
  }
});
