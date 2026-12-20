import assert from 'node:assert/strict';
import test from 'node:test';
import { parseForecast } from '../adapters/openMeteo.ts';
import { fogBand } from '../core/fogCurve.ts';
import fixture from '../fixtures/patna.json' with { type: 'json' };
import { handler } from './index.ts';

const { forecast, fetchedAt } = fixture;
const now = Date.parse(fetchedAt);
const hour = new Date(now + 330 * 60000).getUTCHours();
const atHour = (index: number) => forecast.hourly.time[index] + ':00+05:30';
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
  assert.equal(body.reading.validAt, atHour(hour));
  assert.equal(body.reading.value, forecast.hourly.visibility[hour]);
  assert.equal(body.score, 100);
  assert.equal(body.scoreBand, 'Clear run');
  assert.equal(body.sunrise, forecast.daily.sunrise[0] + ':00+05:30');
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
  const hourly = { time: forecast.hourly.time.slice(hour, hour + values.length), visibility: values };
  return parseForecast({ ...forecast, hourly }, place, fetchedAt, 'open-meteo', now);
}

test('null gaps split windows and cannot prove clearance', () => {
  const curve = sample([0, null, 400, 1200]);
  assert.ok(curve);
  assert.deepEqual(curve.points.map(p => p.meters), [0,400,1200]);
  assert.equal(curve.points[1].t, atHour(hour + 2));
  assert.deepEqual(curve.fogWindows.map(w => w.start), [atHour(hour + 2)]);
  assert.equal(curve.clearsAt, null);
  assert.equal(sample([100,200])?.clearsAt, null);
  assert.equal(sample([100,200,1000])?.clearsAt, atHour(hour + 2));
});

test('00:10 IST excludes yesterday and keeps the current hour and future fog', () => {
  const stamp = '2026-12-20T00:10:00+05:30';
  const hourly = {
    time: ['2026-12-19T07:00','2026-12-20T00:00','2026-12-20T06:00','2026-12-22T00:00'],
    visibility: [200,4000,600,100],
  };
  const curve = parseForecast({...forecast,hourly},place,stamp,'open-meteo',Date.parse(stamp));
  assert.deepEqual(curve?.points.map(p => p.meters),[4000,600]);
  assert.deepEqual(curve?.fogWindows.map(w => w.start),['2026-12-20T06:00:00+05:30']);
});

test('00:30 IST keeps exactly 48 hourly slots and only the fog in that interval', () => {
  const stamp = '2026-12-20T00:30:00+05:30';
  const time = Array.from({length:96}, (_,i) => new Date(Date.UTC(2026,11,19,i)).toISOString().slice(0,16));
  const visibility = time.map((_,i) => [7,30,31,72].includes(i) ? 500 : 5000);
  const curve = parseForecast({...forecast,hourly:{time,visibility}},place,stamp,'open-meteo',Date.parse(stamp));
  assert.ok(curve);
  assert.equal(curve.points.length,48);
  assert.equal(curve.points[0].t,'2026-12-20T00:00:00+05:30');
  assert.equal(curve.points[47].t,'2026-12-21T23:00:00+05:30');
  assert.deepEqual(curve.fogWindows.map(w => [w.start,w.end]),[[curve.points[6].t,curve.points[7].t]]);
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

test('recorded fixtures stay fresh when replayed hours later', () => {
  const replay = parseForecast(forecast, place, fetchedAt, 'fixture', now + 12 * 3600000);
  assert.equal(replay?.reading.stale, false);
  assert.equal(replay?.reading.fetchedAt, fetchedAt);
});

test('freshness follows fetch age while forecast validity advances hourly', () => {
  const read = (age: number) => parseForecast(forecast, place, fetchedAt, 'open-meteo', now + age)?.reading;
  assert.equal(read(5400000)?.stale, false);
  assert.equal(read(5400001)?.stale, true);
  assert.equal(read(5400001)?.validAt, atHour(Math.floor((now + 5400001 - Date.parse(atHour(0))) / 3600000)));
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
  visibility[hour] = null;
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
  assert.equal(params.get('forecast_days'), '4');
  assert.equal(params.get('timezone'), 'Asia/Kolkata');
  assert.equal(params.get('hourly'), 'visibility,wind_speed_10m');
  assert.equal(params.get('wind_speed_unit'), 'kmh');
  const body = JSON.parse(result.body);
  assert.equal(body.dataMode, 'live');
  assert.equal(body.reading.source, 'open-meteo');
  assert.equal(body.reading.value, null);
  assert.equal(body.score, null);
  assert.equal(body.scoreBand, null);
  assert.equal(body.points.length, 47 - hour);
});

test('wind matches the current forecast hour across a visibility gap and requires km/h', () => {
  const visibility: (number | null)[] = [...forecast.hourly.visibility];
  visibility[hour - 1] = null;
  visibility[hour] = 6000;
  const winds = visibility.map((_,i) => i === hour ? 1 : 9);
  for (const unit of ['km/h','m/s']) {
    const curve = parseForecast({
      ...forecast, hourly: {...forecast.hourly, visibility, wind_speed_10m: winds},
      hourly_units: {...forecast.hourly_units, wind_speed_10m: unit},
    }, place, fetchedAt, 'fixture', now);
    assert.equal(curve?.score, unit === 'km/h' ? 92 : 100);
  }
});

for (const mode of ['fixtures', 'live']) {
  test(`dense synthetic fog follows the IST clock in ${mode} mode without a provider`, async t => {
    process.env.DATA_MODE = mode;
    let clock = 0;
    t.mock.method(Date, 'now', () => clock);
    const spy = t.mock.method(globalThis, 'fetch', () => { throw Error('Unexpected request'); });
    for (let hour = 0; hour < 24; hour++) {
      const start = Date.parse('2027-01-02T00:00:00+05:30') + hour * 3600000;
      clock = start + 15 * 60000;
      const response = await handler({ ...event, queryStringParameters: { lat: '25.7000', lng: '85.2000' } });
      assert.equal(response.statusCode, 200);
      const curve = JSON.parse(response.body);
      assert.equal(curve.place.label, 'Fog demo (synthetic)');
      assert.equal(curve.reading.assumed, true);
      assert.equal(curve.reading.source, 'fixture');
      assert.equal(curve.reading.note, 'Synthetic fog demo. Not a real forecast.');
      assert.equal(curve.reading.fetchedAt, new Date(clock).toISOString());
      assert.equal(curve.points.length, 48);
      assert.equal(curve.reading.value, 190);
      assert.equal(curve.points[0].band, 'dense');
      assert.equal(Date.parse(curve.points[0].t), start);
      assert.equal(Date.parse(curve.points[47].t), start + 47 * 3600000);
      assert.deepEqual(curve.points.slice(0, 5).map((p: {meters: number}) => p.meters), [190, 140, 100, 100, 100]);
      assert.equal(curve.fogWindows.length, 1);
      assert.deepEqual(curve.fogWindows[0], {
        start: curve.points[0].t, end: curve.points[8].t, worstAt: curve.points[2].t, worstMeters: 100,
      });
      assert.equal(Date.parse(curve.clearsAt), start + 9 * 3600000);
      assert.equal(curve.score, 30);
      assert.equal(curve.scoreBand, 'Heavy');
    }
    assert.equal(spy.mock.callCount(), 0);
  });
}

test('Srinagar uses the live Open-Meteo grid and never the synthetic scenario', async t => {
  process.env.DATA_MODE = 'live';
  t.mock.method(Date, 'now', () => now);
  const spy = t.mock.method(globalThis, 'fetch', async (_url: string) => Response.json(forecast));
  const response = await handler({...event, queryStringParameters:{lat:'34.0857',lng:'74.8055'}});
  const url = new URL(String(spy.mock.calls[0].arguments[0]));
  assert.equal(url.hostname, 'api.open-meteo.com');
  assert.equal(url.searchParams.get('latitude'), '34.0857');
  assert.equal(url.searchParams.get('longitude'), '74.8055');
  const curve = JSON.parse(response.body);
  assert.equal(curve.place.label, 'Srinagar');
  assert.equal(curve.reading.assumed, false);
  assert.equal(curve.reading.source, 'open-meteo');
});
