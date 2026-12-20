import assert from 'node:assert/strict';
import test from 'node:test';
import type { DepartureInput } from '../../packages/types/index.ts';
import { previewDeparture } from '../core/departure.ts';
import { handler } from './index.ts';

const input: DepartureInput = {
  deadline: '2026-12-18T09:00:00+05:30', routeMinutes: 26, routeSource: 'fixture',
  bufferMinutes: 10, prepMinutes: 45, parkAndWalkMinutes: 5, fogExtraMinutes: 8,
};
const query = Object.fromEntries(Object.entries(input).map(([key,value]) => [key, String(value)]));
const request = (params: Record<string,string>) =>
  handler({ routeKey: 'GET /departure/preview', queryStringParameters: params });

test('preview itemizes caller assumptions and retains route provenance', () => {
  const result = previewDeparture(input);
  assert.ok(result);
  assert.equal(result.routeSource, 'fixture');
  assert.equal(result.leaveBy, '2026-12-18T08:11:00+05:30');
  assert.equal(result.wakeBy, '2026-12-18T07:26:00+05:30');
  assert.match(result.arithmetic[0], /8 min fog \(assumption\)/);
});

test('overnight rollover across New Year stays in IST and adds no implicit buffers', () => {
  const result = previewDeparture({
    deadline: '2027-01-01T00:20+05:30', routeSource: 'manual',
    routeMinutes: 30, bufferMinutes: 0, prepMinutes: 25,
  });
  assert.equal(result?.leaveBy, '2026-12-31T23:50:00+05:30');
  assert.equal(result?.wakeBy, '2026-12-31T23:25:00+05:30');
  assert.match(result.arithmetic[0], /^00:20 IST - .* = 23:50 IST$/);
  assert.equal(result.arithmetic[1], '23:50 IST - 25 min prep = 23:25 IST');
});

test('invalid dates, offsets, sources and minute counts never produce a time', async () => {
  for (const [key, value] of [
    ['deadline','09:00'], ['deadline','2026-02-29T09:00+05:30'],
    ['deadline','2026-12-18T09:00Z'], ['deadline','2026-12-18T09:00'],
    ['deadline','2026-12-18T24:00+05:30'], ['routeMinutes','0'], ['routeMinutes',''],
    ['routeSource','open-meteo'], ['bufferMinutes','-1'], ['prepMinutes','1.5'],
    ['fogExtraMinutes','NaN'], ['parkAndWalkMinutes','-5'],
  ]) {
    const response = await request({...query, routeSource: 'manual', [key]: value});
    assert.equal(response.statusCode, 400, key);
    assert.equal(JSON.parse(response.body).error.code, 'INVALID_DEPARTURE');
  }
});

test('each missing critical input returns validation error', async () => {
  for (const key of ['deadline','routeMinutes','routeSource','bufferMinutes','prepMinutes']) {
    const params: Record<string,string> = {...query, routeSource: 'manual'};
    delete params[key];
    const response = await request(params);
    assert.equal(response.statusCode, 400, key);
    assert.equal(JSON.parse(response.body).ok, false);
  }
});

test('manual route minutes stop at 1440', async t => {
  t.mock.method(Date,'now',() => Date.parse('2026-12-15T00:00:00+05:30'));
  const manual = {...query,routeSource:'manual'};
  assert.equal((await request({...manual,routeMinutes:'1440'})).statusCode,200);
  for (const routeMinutes of ['1441','999999']) {
    const response = await request({...manual,routeMinutes});
    assert.equal(response.statusCode,400);
    assert.match(JSON.parse(response.body).error.message,/1440 minutes/);
  }
});

test('live manual preview refuses elapsed deadlines but accepts a later time today', async t => {
  process.env.DATA_MODE = 'live';
  t.mock.method(Date,'now',() => Date.parse('2026-12-20T00:30:00+05:30'));
  const manual = {...query,routeSource:'manual',routeMinutes:'30'};
  const past = await request(manual);
  assert.equal(past.statusCode,400);
  assert.match(JSON.parse(past.body).error.message,/future arrival date and time/);
  assert.equal((await request({...manual,deadline:'2026-12-20T09:00:00+05:30'})).statusCode,200);
});

test('fixture preview makes zero network requests and live rejects fixture provenance', async t => {
  const spy = t.mock.method(globalThis, 'fetch', () => { throw Error('Unexpected network'); });
  process.env.DATA_MODE = 'fixtures';
  const response = await request(query);
  assert.equal(response.statusCode, 200);
  assert.deepEqual(JSON.parse(response.body), {ok:true, dataMode:'fixtures', ...previewDeparture(input)});
  process.env.DATA_MODE = 'live';
  assert.equal((await request(query)).statusCode, 400);
  assert.equal(spy.mock.callCount(), 0);
});
