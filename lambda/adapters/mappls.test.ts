import assert from 'node:assert/strict';
import test from 'node:test';
import { route } from '../api/index.ts';
import { mapplsMinutes, routeUnavailable } from './mappls.ts';

const pair = { originLat: 25.5941, originLng: 85.1376, destLat: 25.5913, destLng: 85.101 };
const recording = {
  responseCode: 200,
  results: { code: 'Ok', distances: [[0, 5166]], durations: [[0, 577.5]] },
};
const preview = () => route({
  routeKey: 'GET /departure/preview',
  queryStringParameters: {
    deadline: '2026-12-18T09:00:00+05:30', routeSource: 'mappls', routeMinutes: '999',
    bufferMinutes: '10', prepMinutes: '45', originLat: '25.5941', originLng: '85.1376',
    destLat: '25.5913', destLng: '85.101',
  },
}, null);

test('missing or blank Mappls key abstains without fetching', async t => {
  const spy = t.mock.method(globalThis, 'fetch', async () => Response.json(recording));
  delete process.env.MAPPLS_API_KEY;
  assert.equal(await mapplsMinutes(pair), null);
  process.env.MAPPLS_API_KEY = '  ';
  assert.equal(await mapplsMinutes(pair), null);
  const result = await preview();
  assert.equal(result.statusCode, 422);
  assert.equal(JSON.parse(result.body).error.message, routeUnavailable);
  assert.equal(spy.mock.callCount(), 0);
});

test('Mappls rejects non-Ok codes, HTTP failures and invalid durations without caching', async t => {
  process.env.MAPPLS_API_KEY = 'offline';
  const cases = [
    Response.json({ ...recording, results: { ...recording.results, code: 'NoRoute' } }),
    Response.json({ ...recording, responseCode: 400 }),
    Response.json(recording, { status: 429 }),
    new Response('{'),
    ...[[], [[0]], [[0, null]], [[0, '577.5']], [[0, 0]], [[0, -60]], [[0, 29]], [[0, 1e30]]]
      .map(durations => Response.json({ ...recording, results: { code: 'Ok', durations } })),
  ];
  const spy = t.mock.method(globalThis, 'fetch', async () => cases.shift());
  const count = cases.length;
  for (let i = 0; i < count; i++) assert.equal(await mapplsMinutes(pair), null);
  assert.equal(spy.mock.callCount(), count);
});

test('simulated stalled Mappls lookup aborts via the real eight-second signal', async t => {
  process.env.MAPPLS_API_KEY = 'offline';
  let aborted = false;
  t.mock.method(globalThis, 'fetch', (_url: string, { signal }: RequestInit) =>
    new Promise((_resolve, reject) => {
      signal?.addEventListener('abort', () => {
        aborted = true;
        reject(signal.reason);
      }, { once: true });
    }));
  const guard = setTimeout(() => assert.fail('Mappls did not abort'), 12000);
  try {
    const start = performance.now();
    assert.equal(await mapplsMinutes(pair), null);
    assert.ok(aborted);
    assert.ok(performance.now() - start >= 7950);
  } finally {
    clearTimeout(guard);
  }
});

test('recorded Mappls matrix gives 10 minutes, longitude first, shared lookup and directional six-hour cache', async t => {
  process.env.MAPPLS_API_KEY = 'offline';
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const urls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    urls.push(url);
    return Response.json(recording);
  });
  const [minutes, response] = await Promise.all([mapplsMinutes(pair), preview()]);
  assert.equal(minutes, 10);
  assert.equal(response.statusCode, 200);
  const plan = JSON.parse(response.body);
  assert.equal(plan.routeSource, 'mappls');
  assert.equal(plan.routeMinutes, 10);
  assert.deepEqual(urls, [
    'https://route.mappls.com/route/dm/distance_matrix/driving/85.1376,25.5941;85.101,25.5913?rtype=0&region=ind&access_token=offline',
  ]);
  now += 6 * 3600000 - 1;
  assert.equal(await mapplsMinutes(pair), 10);
  assert.equal(urls.length, 1);
  await mapplsMinutes({ originLat: pair.destLat, originLng: pair.destLng, destLat: pair.originLat, destLng: pair.originLng });
  assert.equal(urls.length, 2);
  now++;
  assert.equal(await mapplsMinutes(pair), 10);
  assert.equal(urls.length, 3);
});
