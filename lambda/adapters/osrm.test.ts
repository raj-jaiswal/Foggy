import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test, { type TestContext } from 'node:test';
import { route } from '../api/index.ts';
import { MemoryWatchStore } from '../storage/watchStore.ts';
import recording from '../fixtures/osrm/route.json' with { type:'json' };
import { osrmMinutes } from './osrm.ts';

// Only the HTTP 200 is a recording. All failure modes below are simulated offline.
const pair = {originLat:25.5941,originLng:85.1376,destLat:25.5913,destLng:85.101};
const deadline = '2026-12-18T09:00:00+05:30';
const query = {deadline,routeSource:'osrm',routeMinutes:'999',bufferMinutes:'10',prepMinutes:'45',
  originLat:'25.5941',originLng:'85.1376',destLat:'25.5913',destLng:'85.1010'};
const preview = (changes = {}) => route({
  routeKey:'GET /departure/preview',queryStringParameters:{...query,...changes},
},null);

async function abstains(t:TestContext, response:(url:string,init:RequestInit)=>Promise<Response>) {
  const spy = t.mock.method(globalThis,'fetch',response);
  const [minutes,result] = await Promise.all([osrmMinutes(pair),preview()]);
  assert.equal(minutes,null);
  assert.equal(result.statusCode,422);
  const data = JSON.parse(result.body);
  assert.equal(data.ok,false);
  assert.equal(data.error.code,'ROUTE_UNAVAILABLE');
  assert.match(data.error.message,/OSRM/);
  assert.equal(data.wakeBy,undefined);
  assert.equal(spy.mock.callCount(),1);
}

test('simulated HTTP 429 with empty body abstains',async t=>{
  await abstains(t,async()=>new Response(null,{status:429}));
});

test('simulated malformed truncated JSON abstains',async t=>{
  await abstains(t,async()=>new Response(JSON.stringify(recording.body).slice(0,-3)));
});

test('simulated well-formed response with empty routes abstains',async t=>{
  await abstains(t,async()=>Response.json({...recording.body,routes:[]}));
});

test('simulated stalled fetch aborts via the real eight-second signal',async t=>{
  const start = performance.now();
  // AbortSignal.timeout uses an unreferenced timer. Keep this test alive until it fires.
  const guard = setTimeout(()=>assert.fail('OSRM did not abort'),12000);
  try {
    await abstains(t,(_url,init)=>new Promise((_resolve,reject)=>{
      const signal = init.signal;
      assert.ok(signal instanceof AbortSignal);
      signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
    }));
    assert.ok(performance.now()-start >= 7950);
  } finally { clearTimeout(guard); }
});

test('manual and invalid coordinates never contact OSRM',async t=>{
  const spy = t.mock.method(globalThis,'fetch',()=>{throw Error('unexpected request');});
  const manual = JSON.parse((await preview({routeSource:'manual',routeMinutes:'26'})).body);
  assert.equal(manual.routeMinutes,26);
  assert.equal(manual.routeSource,'manual');
  for (const invalid of [{originLat:''},{originLng:'181'},{destLat:'91'},{destLng:'Infinity'}]) {
    assert.equal((await preview(invalid)).statusCode,400);
  }
  assert.equal(spy.mock.callCount(),0);
});

test('recorded Patna HTTP 200: seconds round to seven minutes, cache is directional for six hours',async t=>{
  const start = Date.parse('2026-12-18T06:00:00+05:30');
  let now = start;
  t.mock.method(Date,'now',()=>now);
  const calls:string[] = [];
  t.mock.method(globalThis,'fetch',async(url:string,init:RequestInit)=>{
    calls.push(url);
    assert.equal(init.method,'GET');
    if (url !== recording.url) return new Response(null,{status:429});
    return Response.json(recording.body,{status:recording.status});
  });
  assert.equal(recording.body.routes[0].duration,406.5);
  assert.equal(await osrmMinutes(pair),7);
  const result = JSON.parse((await preview()).body);
  assert.equal(result.routeMinutes,7);
  assert.equal(result.routeSource,'osrm');
  assert.equal(result.leaveBy,'2026-12-18T08:43:00+05:30');
  now += 6*3600000-1;
  assert.equal(await osrmMinutes(pair),7);
  assert.deepEqual(calls,[recording.url]);
  now++;
  assert.equal(await osrmMinutes(pair),7);
  assert.equal(calls.length,2);
  assert.equal(await osrmMinutes({originLat:pair.destLat,originLng:pair.destLng,
    destLat:pair.originLat,destLng:pair.originLng}),null);
  assert.equal(calls.length,3);
});

test('saved departure uses selected estimate and replay preserves it after cache expiry',async t=>{
  process.env.DATA_MODE='fixtures';
  let now = Date.parse('2026-12-19T06:00:00+05:30');
  const deadline = '2026-12-19T09:00:00+05:30';
  t.mock.method(Date,'now',()=>now);
  const spy = t.mock.method(globalThis,'fetch',async()=>Response.json(recording.body));
  const headers = {'x-device-id':randomBytes(32).toString('base64url')};
  const store = new MemoryWatchStore();
  const save = (inputs:object) => route({routeKey:'POST /watches',headers,body:JSON.stringify(inputs)},store);
  const base = {kind:'departure',requestId:randomUUID(),deadline,mode:'car',routeId:'manual',
    routeSource:'manual',routeMinutes:19};
  const manual = JSON.parse((await save(base)).body).watch;
  assert.equal(manual.plan.routeSource,'manual');
  assert.equal(manual.plan.estimateMinutes,19);
  assert.equal(spy.mock.callCount(),0);
  const inputs = {...pair,kind:'departure',requestId:randomUUID(),deadline,mode:'car',routeId:'osrm',routeSource:'osrm'};
  const first = await save(inputs);
  assert.equal(first.statusCode,201);
  const watch = JSON.parse(first.body).watch;
  assert.equal(watch.plan.routeSource,'osrm');
  assert.equal(watch.plan.estimateMinutes,7);
  now += 7*3600000;
  const replay = await save(inputs);
  assert.equal(replay.statusCode,200);
  assert.deepEqual(JSON.parse(replay.body).watch,watch);
  assert.equal(spy.mock.callCount(),1);
});
