import assert from 'node:assert/strict';
import test from 'node:test';
import { parseAirForecast } from '../adapters/openMeteoAir.ts';
import { rankAirWindows } from '../core/airWindow.ts';
import fixture from '../fixtures/patna-air.json' with { type: 'json' };
import { handler } from './index.ts';

const fetchedAt = '2026-12-31T23:00:00+05:30';
const clock = Date.parse(fetchedAt);
const hours = Array.from({length: 13}, (_, i) => ({
  validAt: new Date(clock + i * 3600000).toISOString(), fetchedAt, pm25: 10,
}));

test('partial hours weight by minutes and roll into the next IST year', () => {
  const samples = [hours[0], {...hours[1], pm25: 40}];
  const [first, second] = rankAirWindows(samples, 90, clock);
  assert.equal(first.averagePm25, 20);
  assert.equal(second.averagePm25, 30);
  assert.equal(first.end, '2027-01-01T00:30:00.000+05:30');
  assert.deepEqual(first.contributions.map(c => c.minutes), [60,30]);
  const [partial] = rankAirWindows(samples, 90, clock + 15 * 60000);
  assert.equal(partial.averagePm25, 25);
});

test('equal concentrations prefer earlier starts and only return three', () => {
  const slots = rankAirWindows(hours, 60, clock);
  assert.deepEqual(slots.map(s => Date.parse(s.start) - clock), [0,1800000,3600000]);
  assert.equal(slots[0].contributions.length, 1);
});

test('exact 12 hour boundary included, later forecasts excluded', () => {
  assert.equal(rankAirWindows(hours,720,clock).length, 1);
  assert.equal(rankAirWindows(hours,721,clock).length, 0);
  const result = rankAirWindows([...hours.slice(0,12), {...hours[12], pm25:0}],60,clock);
  assert.equal(result[0].averagePm25,10);
});

test('no interpolation across missing or stale hours, 90 minute freshness inclusive', () => {
  assert.deepEqual(rankAirWindows([hours[0],hours[2]],90,clock), []);
  const middle = (age: number) => ({...hours[1],fetchedAt:new Date(clock-age).toISOString()});
  assert.deepEqual(rankAirWindows([hours[0],middle(5400001),hours[2]],90,clock), []);
  assert.equal(rankAirWindows([hours[0],middle(5400000)],90,clock).length,2);
});

test('adapter accepts both micro symbols, skips nulls and rejects incorrect units and offsets', () => {
  const data = {...fixture.forecast, hourly: {
    time: fixture.forecast.hourly.time.slice(0,3), pm2_5:[0,null,12],
  }};
  for (const unit of ['\u00b5g/m\u00b3','\u03bcg/m\u00b3']) {
    const decoded = parseAirForecast({...data,hourly_units:{pm2_5:unit}}, fetchedAt);
    assert.deepEqual(decoded.map(s => s.pm25),[0,12]);
    assert.equal(decoded[1].validAt,'2026-12-17T02:00:00+05:30');
  }
  assert.deepEqual(parseAirForecast({...data,hourly_units:{pm2_5:'AQI'}},fetchedAt),[]);
  assert.deepEqual(parseAirForecast({...data,utc_offset_seconds:0},fetchedAt),[]);
});

const request = (extra:Record<string,string> = {}) => handler({
  routeKey:'GET /air/window', queryStringParameters:{lat:'25.5941',lng:'85.1376',...extra},
});

test('Patna fixture defaults to 90 minutes, validates duration and never fetches', async t => {
  process.env.DATA_MODE = 'fixtures';
  const spy = t.mock.method(globalThis,'fetch',()=>{throw Error('offline');});
  const result = JSON.parse((await request()).body);
  assert.equal(result.source,'synthetic fixture');
  assert.equal(result.durationMinutes,90);
  assert.equal(result.windows[0].averagePm25,123.07);
  assert.equal(result.windows.length,3);
  assert.equal((await request({durationMinutes:'0'})).statusCode,400);
  assert.equal(JSON.parse((await request({durationMinutes:'60'})).body).durationMinutes,60);
  assert.equal(JSON.parse((await request({lat:'0'})).body).message,'not enough forecast data');
  assert.equal(spy.mock.callCount(),0);
});

test('provider failure returns no ranked windows or fixture fallback', async t => {
  process.env.DATA_MODE = 'live';
  t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:503}));
  const result = JSON.parse((await request()).body);
  assert.equal(result.source,'open-meteo-air');
  assert.equal(result.message,'not enough forecast data');
  assert.deepEqual(result.windows,[]);
});
