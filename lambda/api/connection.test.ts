import assert from 'node:assert/strict';
import test from 'node:test';
import { previewConnection } from '../core/connection.ts';
import fixture from '../fixtures/connection.json' with { type: 'json' };
import { MemoryWatchStore } from '../storage/watchStore.ts';
import { randomBytes,randomUUID } from 'node:crypto';
import { handler,route } from './index.ts';

test('26 minute interchange gap less 8 walk and 4 boarding leaves 14', () => {
  const result = previewConnection(fixture);
  assert.equal(result.verdict, 'fits');
  assert.equal(result.basis, 'fixture estimates');
  assert.equal(result.gapMinutes, 26);
  assert.equal(result.marginMinutes, 14);
  assert.equal(result.latestArrival, '2026-12-18T08:14:00+05:30');
});

test('simulated 15 minute delay is one minute short without changing the original estimate', () => {
  const result = previewConnection(fixture, 15);
  assert.equal(result.verdict, 'short');
  assert.equal(result.basis, 'simulation');
  assert.equal(result.gapMinutes, 11);
  assert.equal(result.marginMinutes, -1);
  assert.equal(result.backup?.availability, 'unverified');
  assert.equal(fixture.arrival.estimated, '2026-12-18T08:00:00+05:30');
});

test('missing, stale, ambiguous or future reports cannot fall back to scheduled times', () => {
  for (const side of ['arrival', 'departure'] as const) {
    for (const change of [
      { estimated: undefined }, { estimated: '08:00' }, { estimated: '2026-12-18T08:00' },
      { estimated: '2026-02-30T08:00+05:30' }, { station: 'PNBE' }, { station: undefined },
      { reportedAt: undefined }, { reportedAt: '2026-12-18T07:43+05:30' },
      { reportedAt: '2026-12-18T07:51+05:30' },
    ]) {
      const input = { ...fixture, [side]: { ...fixture[side], ...change } };
      const result = previewConnection(input, 15);
      assert.equal(result.verdict, 'cannot confirm');
      assert.equal('marginMinutes' in result, false);
    }
  }
  for (const change of [{interchange: undefined}, {arrival: undefined}, {asOf: undefined},
    {walkMinutes: -1}, {boardingBufferMinutes: NaN}]) {
    assert.equal(previewConnection({...fixture, ...change}).verdict, 'cannot confirm');
  }
});

test('midnight transfer uses calendar dates across New Year', () => {
  const asOf = '2026-12-31T23:45+05:30';
  const result = previewConnection({
    ...fixture, asOf,
    arrival: { station: 'DDU', reportedAt: asOf, estimated: '2026-12-31T23:50+05:30' },
    departure: { station: 'DDU', reportedAt: asOf, estimated: '2027-01-01T00:05+05:30' },
  });
  assert.equal(result.verdict, 'fits');
  assert.equal(result.gapMinutes, 15);
  assert.equal(result.latestArrival, '2026-12-31T23:53:00+05:30');
});

test('backup excludes mismatched, cancelled, infeasible and too early services', () => {
  for (const change of [{from:'BXR'}, {to:'NDLS'}, {cancelled:true}, {infeasible:true},
    {departure:'2026-12-18T08:27+05:30'}, {departure:'08:50'}]) {
    const backups = [{...fixture.backups[0], ...change}];
    const result = previewConnection({...fixture, backups}, 15);
    assert.equal(result.verdict, 'short');
    assert.equal(result.backup, null);
  }
});

test('route labels synthetic estimates, separates schedules and never fetches rail data', async t => {
  const spy = t.mock.method(globalThis, 'fetch', () => { throw Error('Unexpected fetch'); });
  const run = async (queryStringParameters: Record<string,string>) => {
    const response = await handler({routeKey:'GET /connection/preview', queryStringParameters});
    assert.equal(response.statusCode, 200);
    return JSON.parse(response.body);
  };
  process.env.DATA_MODE = 'fixtures';
  const result = await run({fixture:'ddu'});
  assert.equal(result.source, 'synthetic fixture');
  assert.equal(result.timetable.arrival, fixture.arrival.scheduled);
  assert.equal(result.arrival, fixture.arrival.estimated);
  assert.equal((await run({fixture:'ddu', delayMinutes:'15'})).marginMinutes, -1);
  assert.equal((await run({fixture:'ddu', delayMinutes:'-5'})).verdict, 'cannot confirm');
  assert.equal((await run({})).verdict, 'cannot confirm');
  process.env.DATA_MODE = 'live';
  assert.equal((await run({fixture:'ddu'})).verdict, 'cannot confirm');
  assert.equal(spy.mock.callCount(), 0);
});

test('worked DDU example is synthetic in either mode and matches both saved scenarios',async t=>{
  const spy=t.mock.method(globalThis,'fetch',()=>{throw Error('unexpected provider');});
  const store=new MemoryWatchStore();
  const headers={'x-device-id':randomBytes(32).toString('base64url')};
  for (const [delay,margin,fixtureCase] of [[0,14,'safe'],[15,-1,'blocked']] as const) {
    process.env.DATA_MODE='fixtures';
    const body=JSON.stringify({requestId:randomUUID(),train1Id:'DEMO-IN',train2Id:'DEMO-OUT',serviceDate:'2026-12-18',
      interchange:'DDU',walkMinutes:8,boardingBuffer:4,fixtureCase});
    const saved=await route({routeKey:'POST /watches',headers,body},store);
    assert.equal(saved.statusCode,201);
    const {verdict}=JSON.parse(saved.body).watch;
    for (const mode of ['live','fixtures']) {
      process.env.DATA_MODE=mode;
      const queryStringParameters={example:'ddu',delayMinutes:String(delay)};
      const preview=JSON.parse((await handler({routeKey:'GET /connection/preview',queryStringParameters})).body);
      assert.equal(preview.dataMode,'fixtures');
      assert.equal(preview.source,'synthetic fixture');
      assert.equal(preview.marginMinutes,margin);
      assert.equal(preview.timetable.estimatedArrival,fixture.arrival.estimated);
      assert.equal(Date.parse(preview.arrival)-Date.parse(preview.timetable.estimatedArrival),delay*60000);
      assert.equal(preview.marginMinutes,verdict.marginMinutes);
      assert.equal(preview.arrival,verdict.leg1.expectedArrival);
      assert.equal(preview.departure,verdict.leg2.expectedDeparture);
      assert.equal(preview.latestArrival,verdict.impossibleAt);
    }
  }
  assert.equal(spy.mock.callCount(),0);
});
