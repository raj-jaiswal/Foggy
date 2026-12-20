import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchDeparturePreview } from './src/lib/api.ts';
import { INITIAL_DEPARTURE_FORM, initialRoute, manualFallback, validateDepartureForm, watchRoute } from './src/lib/departureForm.ts';
import { createWatch } from './src/lib/watchApi.ts';

const coords = { originLat: 25.5941, originLng: 85.1376, destLat: 24.7955, destLng: 85.0002 };
const form = initialRoute(new URLSearchParams(coords).toString());
const deadline = '2099-12-18T09:00:00+05:30';

test('Mappls defaults for a destination and requires a complete route before requesting', () => {
  assert.equal(initialRoute('').routeSource, 'manual');
  assert.equal(initialRoute('?lat=999&lng=85').routeSource, 'manual');
  const destination = initialRoute('?lat=24.7955&lng=85.0002');
  assert.equal(destination.routeSource, 'mappls');
  assert.equal(watchRoute(destination), null);
  assert.equal(form.routeSource, 'mappls');
  assert.equal(watchRoute({ ...form, coords: { ...form.coords, destLng: '181' } }), null);
});

test('Mappls preview sends both coordinate pairs and omits manual minutes', async t => {
  process.env.NEXT_PUBLIC_API_BASE = 'http://localhost';
  const validated = validateDepartureForm({ ...INITIAL_DEPARTURE_FORM, ...form, deadlineDate: deadline.slice(0, 10) });
  assert.ok(validated.ok);
  const spy = t.mock.method(globalThis, 'fetch', async () => Response.json({ ok: true, routeMinutes: 112 }));
  const result = await fetchDeparturePreview(validated.input);
  assert.equal(result.routeMinutes, 112);
  const params = new URL(spy.mock.calls[0].arguments[0]).searchParams;
  assert.equal(params.get('routeSource'), 'mappls');
  assert.equal(params.has('routeMinutes'), false);
  for (const [key, value] of Object.entries(coords)) assert.equal(params.get(key), String(value));
});

test('Mappls and its coordinates survive serialization into POST /watches', async t => {
  process.env.NEXT_PUBLIC_API_BASE = 'http://localhost';
  const store = new Map();
  const storage = { setItem: store.set.bind(store), getItem: store.get.bind(store), removeItem: store.delete.bind(store) };
  globalThis.window = { crypto: globalThis.crypto, localStorage: storage };
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: storage });
  t.after(() => { delete globalThis.window; delete globalThis.sessionStorage; });
  const spy = t.mock.method(globalThis, 'fetch', async (_, init) => Response.json({
    ok: true, watch: { kind: 'departure', inputs: JSON.parse(init.body) },
  }, { status: 201 }));
  assert.equal(watchRoute(form), null);
  const saved = await createWatch({ kind: 'departure', mode: 'car', deadline, ...watchRoute(form, 112) });
  assert.equal(saved.response.watch.inputs.routeMinutes, 112);
  const [url, init] = spy.mock.calls[0].arguments;
  assert.equal(url, 'http://localhost/watches');
  assert.equal(init.method, 'POST');
  const { requestId, ...body } = JSON.parse(init.body);
  assert.ok(requestId);
  assert.deepEqual(body, { kind: 'departure', mode: 'car', deadline, routeSource: 'mappls', routeId: 'mappls', routeMinutes: 112, ...coords });
});

test('manual fallback requires a fresh input and never selects OSRM', () => {
  const manual = manualFallback(form);
  assert.equal(manual.routeSource, 'manual');
  assert.equal(watchRoute(manual), null);
  assert.equal(watchRoute({ ...manual, routeMinutes: '26' }).routeMinutes, 26);
  assert.equal(watchRoute({ ...form, routeSource: 'osrm' }).routeId, 'osrm');
});
