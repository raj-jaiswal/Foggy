import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test, { type TestContext } from 'node:test';
import normal from '../fixtures/railradar/railradar-normal.json' with {type:'json'};
import delayed from '../fixtures/railradar/railradar-delayed.json' with {type:'json'};
import cancelled from '../fixtures/railradar/railradar-cancelled.json' with {type:'json'};
import malformed from '../fixtures/railradar/railradar-malformed.json' with {type:'json'};
import limited from '../fixtures/railradar/railradar-429.json' with {type:'json'};
import { parseRun, mapLeg } from './railRadarParser.ts';
import samples from '../fixtures/railRadarSamples.json' with {type:'json'};
import { createRailRadar } from './railRadar.ts';
import { RailQuota } from './railQuota.ts';
import { evaluateConnection } from '../core/connectionEngine.ts';
import { railEvaluation } from '../api/railEvaluation.ts';

const journey = {
  incoming:{id:'12001'}, onward:{id:'12002'}, origin:'PRYJ', interchange:'DDU', destination:'PNBE',
  transferDate:'2026-12-18', nextDay:false, visibilityMeters:5000, walkMinutes:8, boardingBufferMinutes:4,
};
const base = Date.parse('2026-12-18T07:50:00+05:30');
const key = randomUUID();
const id = createHash('sha256').update(key).digest('hex');
const client = (quota = new RailQuota(':memory:')) => createRailRadar(quota,{halted:false});
const success = (url:string) => Response.json(url.endsWith('/12001/live') ? samples.delayed : samples.normal);

function setup(t:TestContext, response:(url:string)=>Response = success) {
  process.env.RAILRADAR_API_KEY = key;
  t.after(()=>{delete process.env.RAILRADAR_API_KEY;});
  const clock = t.mock.method(Date,'now',()=>base);
  const calls:string[] = [];
  t.mock.method(globalThis,'fetch',async (url:string,init:RequestInit)=>{
    calls.push(url);
    assert.equal(init.method,'GET');
    assert.ok(init.signal);
    assert.equal(init.redirect,'manual');
    assert.ok(new Headers(init.headers).get('authorization') === `Bearer ${key}`);
    return response(url);
  });
  return {clock,calls};
}

test('maps both live stops, shares concurrent loads, expires at three minutes',async t=>{
  const {clock,calls} = setup(t);
  const radar = client();
  const [pair,duplicate] = await Promise.all([radar.verifiedPair(journey),radar.verifiedPair(journey)]);
  assert.ok(pair);
  assert.deepEqual(pair,duplicate);
  assert.deepEqual(calls,['12001','12002'].map(n=>`https://api.railradar.in/v1/trains/${n}/live`));
  assert.equal(pair.incoming.reportedAt,samples.delayed.data.lastUpdatedAt);
  assert.equal(pair.incoming.expectedArrival,'2026-12-18T08:10:00+05:30');
  assert.equal(pair.incoming.delayMinutes,10);
  assert.equal(pair.incoming.platform,'3');
  assert.equal(pair.onward.expectedDeparture,'2026-12-18T08:29:00+05:30');
  assert.equal(pair.onward.delayMinutes,0);
  assert.equal(pair.onward.platform,'1');
  const evaluation = evaluateConnection({...pair,visibilityMeters:40});
  assert.ok(evaluation.verdict !== 'unknown');
  assert.equal(evaluation.expectedArrival,pair.incoming.expectedArrival);
  assert.equal(evaluation.expectedDeparture,pair.onward.expectedDeparture);
  assert.equal(evaluation.marginMinutes,7);
  assert.equal((await radar.checkTrain('12001'))?.expectedDeparture,'2026-12-18T08:15:00+05:30');
  clock.mock.mockImplementation(()=>base+179999);
  assert.ok(await radar.verifiedPair(journey));
  assert.equal(calls.length,2);
  clock.mock.mockImplementation(()=>base+180000);
  assert.ok(await radar.verifiedPair(journey));
  assert.equal(calls.length,4);
  clock.mock.mockImplementation(()=>base+330000);
  assert.equal(await radar.verifiedPair(journey),null);
});

test('missing credentials abstain even with cached data, invalid pairs spend nothing',async t=>{
  const {calls} = setup(t);
  const radar = client();
  for (const change of [{origin:'DDU'},{incoming:journey.onward},{incoming:{id:'../1'}},{transferDate:'bad'}]) {
    assert.equal(await radar.verifiedPair({...journey,...change}),null);
  }
  delete process.env.RAILRADAR_API_KEY;
  assert.equal((await railEvaluation({mode:'live',journey})).verdict,'unknown');
  process.env.RAILRADAR_API_KEY = '  ';
  assert.equal(await radar.verifiedPair(journey),null);
  assert.equal(calls.length,0);
});

test('reject malformed, cancelled, simulated, ambiguous, incomplete, expired and future runs',async t=>{
  let value:unknown;
  const {calls} = setup(t,()=>Response.json(value));
  const d = samples.delayed.data;
  const stop = d.route[1];
  const badStop = (change:object) => ({route:[d.route[0],{...stop,...change},d.route[2]]});
  const invalid = [
    samples.cancelled,samples.malformed,{success:false},null,
    ...[{isLive:false},{trackingMode:'simulated'},{exceptions:[{type:'CANCELLED'}]},
      {trainNumber:'12003'},{lastUpdatedAt:undefined},{lastUpdatedAt:'2026-12-18T07:51:00+05:30'},
      {lastUpdatedAt:'2026-12-18T07:43:59+05:30'},{route:[...d.route,{...stop,sequence:4}]},
      ...[{status:'cancelled'},{isHalt:false},{stationCode:'XYZ'},{provenance:'observed'},
        {platform:null},{actualArrival:null},{delayArrival:null},{delayArrival:2},{scheduledArrival:null},
      ].map(badStop),
    ].map(change=>({...samples.delayed,data:{...d,...change}})),
  ];
  for (value of invalid) assert.equal(await client().verifiedPair(journey),null);
  assert.equal(calls.length,invalid.length);
});

test('no retries for 4xx, redirects or invalid JSON',async t=>{
  let status = 0;
  const {calls} = setup(t,()=>new Response('{',{status}));
  for (status of [400,401,403,404,422,429,302,200]) {
    assert.equal(await client().verifiedPair(journey),null);
  }
  assert.equal(calls.length,8);
});

test('synthetic documented TOO_MANY_REQUESTS 429 stops later evaluations including cached responses and other trains',async t=>{
  const {calls} = setup(t,url=>url.includes('12001') ? success(url) : Response.json(limited,{status:429}));
  const radar = client();
  assert.equal(await radar.verifiedPair(journey),null);
  assert.equal(await radar.checkTrain('12001'),null);
  assert.equal(await radar.verifiedPair(journey),null);
  assert.equal(calls.length,2);
});

test('retry only network failures and 5xx within the two-attempt cap',async t=>{
  let attempt = 0;
  const responses = [
    ()=>new Response(null,{status:503}),
    ()=>{throw new TypeError('network');},
    ()=>{throw new DOMException('timeout','TimeoutError');},
  ];
  const {calls} = setup(t,url=>attempt++ % 3 === 0 ? responses[Math.floor((attempt-1)/3)]() : success(url));
  const timeout = t.mock.method(AbortSignal,'timeout',()=>new AbortController().signal);
  for (const _ of responses) {
    const radar = client();
    const count = calls.length;
    assert.equal(await radar.verifiedPair(journey),null);
    assert.equal(calls.length-count,2);
    assert.ok(await radar.verifiedPair(journey));
    assert.equal(calls.length-count,3);
  }
  assert.ok(timeout.mock.calls.every(c=>c.arguments[0] === 2000));
});

test('count failures, stop at 460 across clients and expire old reservations',async t=>{
  const {clock,calls} = setup(t,()=>new Response(null,{status:500}));
  const quota = new RailQuota(':memory:');
  for (let i=0;i<459;i++) assert.ok(quota.reserve(id,base));
  assert.equal(await client(quota).verifiedPair(journey),null);
  assert.equal(await client(quota).verifiedPair(journey),null);
  assert.equal(calls.length,1);
  clock.mock.mockImplementation(()=>base+31*86400000);
  assert.equal(await client(quota).verifiedPair(journey),null);
  assert.equal(calls.length,3);
});

test('provider quota headers can only raise the local usage floor',async t=>{
  const {calls} = setup(t,()=>Response.json(samples.delayed,{headers:{'X-RateLimit-Remaining-Month':'40'}}));
  const radar = client();
  assert.equal(await radar.verifiedPair(journey),null);
  assert.equal(await radar.verifiedPair(journey),null);
  assert.equal(calls.length,1);
});

test('incorrect service date, missing departure prediction and wrong direction abstain',async t=>{
  const broken = structuredClone(samples.normal);
  delete broken.data.route[1].actualDeparture;
  const {calls} = setup(t,url=>url.includes('12002') ? Response.json(broken) : success(url));
  const radar = client();
  assert.equal(await radar.verifiedPair({...journey,transferDate:'2026-12-19'}),null);
  assert.equal(await radar.verifiedPair({...journey,origin:'PNBE',destination:'PRYJ'}),null);
  assert.equal(calls.length,1);
  assert.equal(await radar.verifiedPair(journey),null);
  assert.equal(calls.length,2);
});

test('key removal blocks cached responses',async t=>{
  const {calls} = setup(t);
  const radar = client();
  assert.ok(await radar.verifiedPair(journey));
  delete process.env.RAILRADAR_API_KEY;
  assert.equal(await radar.verifiedPair(journey),null);
  assert.equal(await radar.checkTrain('12001'),null);
  assert.equal(calls.length,2);
});

test('quota storage failures fail closed without a request',async t=>{
  const {calls} = setup(t);
  const quota = new RailQuota(':memory:');
  t.mock.method(quota,'reserve',()=>{throw Error('unavailable');});
  assert.equal(await client(quota).verifiedPair(journey),null);
  assert.equal(calls.length,0);
});

test('synthetic normal HTTP 200: retain DDU observation without inventing a prediction',async t=>{
  const {calls,clock} = setup(t,()=>Response.json(normal));
  const now = Date.parse(normal.meta.timestamp);
  clock.mock.mockImplementation(()=>now);
  const number = normal.data.trainNumber;
  const run = parseRun(normal,number);
  assert.ok(run);
  assert.equal(run.reportedAt,'2026-12-18T08:05:00+05:30');
  const stop = run.stops.find(s=>s.stationCode==='DDU');
  assert.equal(stop?.provenance,'observed');
  assert.equal(stop?.delayArrival,2);
  assert.equal(stop?.platform,'1');
  assert.equal(stop?.actualArrival,'2026-12-18T08:02:00+05:30');
  assert.equal(stop?.actualDeparture,undefined);
  assert.equal(mapLeg(run,'PNBE','DDU',true,now),null);
  assert.equal(mapLeg(run,'DDU','BXR',false,now),null);
  const radar = client();
  assert.equal(await radar.verifiedPair({...journey,origin:'PNBE',destination:'BXR',incoming:{id:number}}),null);
  assert.equal(await radar.checkTrain(number),null);
  assert.equal(calls.length,1);
});

test('synthetic delayed HTTP 200: DDU predictions map to a 47-minute delay on platform 3',async t=>{
  const {calls,clock} = setup(t,()=>Response.json(delayed));
  clock.mock.mockImplementation(()=>Date.parse(delayed.meta.timestamp));
  const pair = await client().checkTrain('90002');
  assert.deepEqual(pair,{
    train:'90002',interchange:'DDU',platform:'3',reportedAt:'2026-12-18T08:05:00+05:30',
    expectedArrival:'2026-12-18T08:47:00+05:30',expectedDeparture:'2026-12-18T08:52:00+05:30',
    arrivalDelayMinutes:47,departureDelayMinutes:47,
  });
  assert.equal(calls.length,1);
});

test('inferred synthetic cancelled HTTP 200: mid-journey cancellation, not a 422 non-running day',async t=>{
  const {calls} = setup(t,()=>Response.json(cancelled));
  const stop = cancelled.data.route[2];
  assert.equal(stop.status,'cancelled');
  assert.ok(!('actualDeparture' in stop) && !('actualArrival' in stop));
  assert.equal(parseRun(cancelled,'90002'),null);
  const route = structuredClone(normal.data.route);
  route[2].status = 'cancelled';
  assert.equal(parseRun({...normal,data:{...normal.data,route}},'90001'),null);
  assert.equal(await client().checkTrain('90002'),null);
  assert.equal(calls.length,1);
});

test('inferred synthetic malformed HTTP 200: incomplete run abstains without retry',async t=>{
  const {calls} = setup(t,()=>Response.json(malformed));
  assert.equal(parseRun(malformed,'90003'),null);
  assert.equal(await client().checkTrain('90003'),null);
  assert.equal(calls.length,1);
});
