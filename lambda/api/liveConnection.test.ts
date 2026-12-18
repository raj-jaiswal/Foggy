import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';
import { createRailRadar, railRadar } from '../adapters/railRadar.ts';
import { RailQuota } from '../adapters/railQuota.ts';
import delayed from '../fixtures/railradar/railradar-delayed.json' with {type:'json'};
import normal from '../fixtures/railradar/railradar-normal.json' with {type:'json'};
import cancelled from '../fixtures/railradar/railradar-cancelled.json' with {type:'json'};
import { handler } from './index.ts';

const input = {train1Id:'90002',train2Id:'90001',serviceDate:'2026-12-18',interchange:'DDU',
  walkMinutes:8,boardingBuffer:4};
const post = (request:object) => handler({routeKey:'POST /connection/evaluate',body:JSON.stringify(request)});

// The supplied normal sample has already arrived and lacks a departure prediction.
// Derive a separate synthetic later service to exercise a confirmed transfer.
function futureOnward() {
  const data = structuredClone(normal.data);
  const stop = data.route[2];
  Object.assign(stop,{status:'upcoming',provenance:'predicted',
    scheduledArrival:'2026-12-18T09:00:00+05:30',actualArrival:'2026-12-18T09:02:00+05:30',
    scheduledDeparture:'2026-12-18T09:05:00+05:30',actualDeparture:'2026-12-18T09:07:00+05:30',
    delayDeparture:2});
  data.nextHalt = delayed.data.nextHalt;
  data.currentLocation = {...delayed.data.currentLocation,delayMinutes:2};
  return {...normal,data};
}

test('live POST uses two reported predictions and ignores fixtureCase entirely',async t=>{
  process.env.DATA_MODE = 'live';
  process.env.RAILRADAR_API_KEY = randomUUID();
  t.after(()=>{delete process.env.RAILRADAR_API_KEY;});
  t.mock.method(Date,'now',()=>Date.parse(delayed.meta.timestamp));
  const mock = createRailRadar(new RailQuota(':memory:'),{halted:false});
  t.mock.method(railRadar,'resolvePair',mock.resolvePair);
  const spy = t.mock.method(globalThis,'fetch',async (url:string)=>
    Response.json(url.endsWith('/90002/live') ? delayed : futureOnward()));
  const bad = await post({fixtureCase:'safe'});
  assert.equal(bad.statusCode,400);
  assert.match(JSON.parse(bad.body).error.message,/real train numbers.*interchange/);
  assert.equal(spy.mock.callCount(),0);
  const answer = await post({...input,fixtureCase:{invalid:true}});
  assert.equal(answer.statusCode,200);
  const r = JSON.parse(answer.body);
  assert.equal(r.provider,'RailRadar');
  assert.equal(r.source,'railradar');
  assert.equal(r.dataMode,'live');
  assert.equal(r.fixtureCase,undefined);
  assert.notEqual(r.verdict,'unknown');
  assert.equal(r.marginMinutes,8);
  assert.equal(r.leg1.expectedArrival,delayed.data.route[2].actualArrival);
  assert.equal(r.leg2.expectedDeparture,'2026-12-18T09:07:00+05:30');
  assert.deepEqual([r.leg1.delayMinutes,r.leg2.delayMinutes],[47,2]);
  assert.deepEqual([r.leg1.platform,r.leg2.platform],['3','1']);
  for (const leg of [r.leg1,r.leg2]) {
    assert.equal(leg.delaySource,'live');
    assert.equal(leg.lastReportAt,delayed.data.lastUpdatedAt);
  }
  assert.equal((await post(input)).body,answer.body);
  assert.equal(spy.mock.callCount(),2);
});

test('live POST names a cancelled incoming or unconfirmed onward train',async t=>{
  process.env.DATA_MODE = 'live';
  process.env.RAILRADAR_API_KEY = randomUUID();
  t.after(()=>{delete process.env.RAILRADAR_API_KEY;});
  t.mock.method(Date,'now',()=>Date.parse(delayed.meta.timestamp));
  const mock = createRailRadar(new RailQuota(':memory:'),{halted:false});
  t.mock.method(railRadar,'resolvePair',mock.resolvePair);
  const spy = t.mock.method(globalThis,'fetch',async (_url:string)=>Response.json(cancelled));
  const a = JSON.parse((await post(input)).body);
  assert.equal(spy.mock.callCount(),1);
  assert.match(a.verdictLine,/90002/);
  spy.mock.mockImplementation(async (url:string)=>Response.json(url.includes('90002') ? delayed : normal));
  const b = JSON.parse((await post(input)).body);
  assert.match(b.verdictLine,/90001/);
  for (const r of [a,b]) {
    assert.equal(r.source,'unavailable');
    assert.equal(r.verdict,'unknown');
    assert.equal(r.score,null);
  }
});

test('fixture response bytes match the three pre-integration hashes',async t=>{
  process.env.DATA_MODE='fixtures';
  const spy=t.mock.method(globalThis,'fetch',()=>{throw Error('unexpected request');});
  for (const [fixtureCase,hash] of Object.entries({
    safe:'91fa3631e4f7cd9c6147d2475aff4a269e15834e497fb435a73535f6f4194ba9',
    tight:'e1ff7709e0545b76d15d04131dd173716025b52187b87eead804733a00124f36',
    blocked:'49882597aa1f8f324fe8bd3fa817ac5b29e125715999354434558159ca537315',
  })) {
    const response = await post({...input,train1Id:'DEMO-IN',train2Id:'DEMO-OUT',fixtureCase});
    assert.equal(createHash('sha256').update(response.body).digest('hex'),hash);
  }
  assert.equal(spy.mock.callCount(),0);
});
