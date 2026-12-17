import assert from 'node:assert/strict';
import test from 'node:test';
import { parseForecast } from '../adapters/openMeteo.ts';
import { fogBand } from '../core/fogCurve.ts';
import fixture from '../fixtures/patna.json' with { type: 'json' };
import { handler } from './index.ts';

const { forecast, fetchedAt } = fixture;
const now = Date.parse(fetchedAt);
const place = { lat: 25.5941, lng: 85.1376, label: 'Patna' };
const event = { routeKey: 'GET /fog/curve', queryStringParameters: { lat: '25.5941', lng: '85.1376' } };

test('fixture returns 48 IST hours in metres without fetching', async t => {
  process.env.DATA_MODE = 'fixtures';
  const spy = t.mock.method(globalThis, 'fetch', () => { throw Error('Unexpected request'); });
  const response = await handler(event);
  assert.equal(response.statusCode, 200);
  const body = JSON.parse(response.body);
  assert.equal(body.dataMode, 'fixtures');
  assert.equal(body.reading.source, 'fixture');
  assert.equal(body.reading.fetchedAt, fetchedAt);
  assert.equal(body.reading.validAt, '2026-12-17T20:00:00+05:30');
  assert.equal(body.reading.value, 5820);
  assert.equal(body.sunrise, '2026-12-17T06:29:00+05:30');
  assert.equal(body.clearsAt, null);
  assert.equal(body.points.length, 48);
  for (const [i, point] of body.points.entries()) {
    assert.equal(point.t, `${forecast.hourly.time[i]}:00+05:30`);
    assert.equal(point.meters, forecast.hourly.visibility[i]);
  }
  assert.equal((await handler({ ...event, queryStringParameters: {lat:'0',lng:'0'} })).statusCode, 503);
  assert.equal(spy.mock.callCount(), 0);
});

test('rejects invalid coordinates', async () => {
  assert.equal((await handler({ ...event, queryStringParameters: {lat:'91',lng:'0'} })).statusCode, 400);
});

test('bands use inclusive thresholds in metres', () => {
  assert.deepEqual([0,49,50,199,200,499,500,999,1000,1999,2000,4999,5000].map(fogBand),
    ['very_dense','very_dense','dense','dense','moderate','moderate','fog','fog',
      'mist','mist','mist','mist','clear']);
});

function sample(values: (number | null)[]) {
  const hourly = { time: forecast.hourly.time.slice(20, 20 + values.length), visibility: values };
  return parseForecast({ ...forecast, hourly }, place, fetchedAt, 'open-meteo', now);
}

test('null gaps split windows and cannot prove clearance', () => {
  const curve = sample([0, null, 400, 1200]);
  assert.ok(curve);
  assert.deepEqual(curve.points.map(p => p.meters), [0,400,1200]);
  assert.equal(curve.points[1].t, '2026-12-17T22:00:00+05:30');
  assert.equal(curve.fogWindows.length, 2);
  assert.equal(curve.clearsAt, null);
  assert.equal(sample([100,200])?.clearsAt, null);
  assert.equal(sample([100,200,1000])?.clearsAt, '2026-12-17T22:00:00+05:30');
});

test('missing current hour stays null even with future coverage', () => {
  const curve = sample([null, 500]);
  assert.ok(curve);
  assert.equal(curve.reading.value, null);
  assert.equal(curve.reading.validAt, null);
  assert.equal(curve.reading.source, 'open-meteo');
  assert.match(curve.reading.note ?? '', /Partial/);
  assert.equal(sample([null,null]), null);
});

test('rejects incorrect units, wrong offset and expired live forecasts', () => {
  for (const change of [{hourly_units:{visibility:'km'}}, {utc_offset_seconds:0}]) {
    assert.equal(parseForecast({...forecast,...change}, place, fetchedAt, 'open-meteo', now), null);
  }
  assert.equal(parseForecast(forecast, place, fetchedAt, 'open-meteo', now + 48*3600000), null);
});

test('freshness follows fetch age while forecast validity advances hourly', () => {
  const read = (age: number) => parseForecast(forecast, place, fetchedAt, 'open-meteo', now + age)?.reading;
  assert.equal(read(5400000)?.stale, false);
  assert.equal(read(5400001)?.stale, true);
  assert.equal(read(5400001)?.validAt, '2026-12-17T22:00:00+05:30');
});

test('live timeout and empty provider data return unavailable without fixture fallback', async t => {
  process.env.DATA_MODE = 'live';
  const spy = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const query = new URL(url).searchParams;
    assert.equal(query.get('timezone'), 'Asia/Kolkata');
    assert.ok(init?.signal); assert.ok(typeof url === "string");
    throw new DOMException('timeout', 'TimeoutError');
  });
  for (const attempt of [1,2]) {
    const response = await handler(event);
    assert.equal(response.statusCode, 503);
    assert.equal(JSON.parse(response.body).error.source, 'open-meteo');
    assert.equal(spy.mock.callCount(), attempt);
    spy.mock.mockImplementation(async () => Response.json({}));
  }
});

test('live route uses the requested grid and retains live provenance on partial coverage', async t => {
  process.env.DATA_MODE = 'live';
  t.mock.method(Date, 'now', () => now);
  const visibility: (number | null)[] = [...forecast.hourly.visibility];
  visibility[20] = null;
  const spy = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ ...forecast, hourly: { ...forecast.hourly, visibility } }));
  const result = await handler(event);
  assert.equal(result.statusCode, 200);
  const [url, init] = spy.mock.calls[0].arguments;
  assert.ok(init?.signal);
  assert.ok(typeof url === "string");
  const params = new URL(url).searchParams;
  assert.equal(params.get('latitude'), '25.5941');
  assert.equal(params.get('longitude'), '85.1376');
  assert.equal(params.get('timezone'), 'Asia/Kolkata');
  assert.equal(params.get('hourly'), 'visibility');
  const body = JSON.parse(result.body);
  assert.equal(body.dataMode, 'live');
  assert.equal(body.reading.source, 'open-meteo');
  assert.equal(body.reading.value, null);
  assert.equal(body.points.length, 47);
});
