import assert from 'node:assert/strict';
import test from 'node:test';
import { nextDemoDeadline } from '../../packages/types/demoDeadline.ts';
import { departureFixture } from '../fixtures/departure.ts';
import { randomBytes, randomUUID } from 'node:crypto';
import { watchResponse } from '../api/watches.ts';
import { departurePlan } from '../api/watchActions.ts';
import { MemoryWatchStore } from '../storage/watchStore.ts';
import { calculateWake } from './wake.ts';

const fixture = departureFixture(Date.parse('2026-12-18T06:00:00+05:30'));
const inputs = {kind:'departure', routeId:'patna-demo', deadline:'2026-12-18T09:00+05:30',mode:'car'} as const;

test('mode adjustment precedes fog and first save has no prior wake or delta',()=>{
  for (const [mode,base,travel] of [['car',26,34],['auto',30,39],['two-wheeler',22,29]] as const) {
    const plan=calculateWake({...inputs,mode},fixture);
    assert.ok(plan);
    assert.equal(plan.baseMinutes,base);
    assert.equal(plan.travelMinutes,travel);
    assert.equal(plan.fogExtraMinutes,travel-base);
    assert.equal(plan.previousWakeBy,null);
    assert.equal(plan.deltaMinutes,null);
  }
  const plan=calculateWake(inputs,fixture);
  assert.equal(plan?.leaveBy,'2026-12-18T08:11:00+05:30');
  assert.equal(plan?.wakeBy,'2026-12-18T07:26:00+05:30');
});

test('dated IST rollover and unsupported hours',()=>{
  const plan=calculateWake({...inputs,deadline:'2026-12-18T00:30+05:30'},fixture);
  assert.equal(plan?.leaveBy,'2026-12-17T23:41:00+05:30');
  assert.equal(plan?.wakeBy,'2026-12-17T22:56:00+05:30');
  for(const deadline of ['09:00','2026-12-18T09:00Z','2026-12-18T16:00+05:30']) {
    assert.equal(calculateWake({...inputs,deadline},fixture),null);
  }
});

test('499/500 m boundary uses departure hour, earliest consistent choice or abstention',()=>{
  const request={...inputs,deadline:'2026-12-18T08:49+05:30'};
  const compute=(early:number,late:number)=>calculateWake(request,{...fixture,hours:[
    {validAt:'2026-12-18T08:00:00+05:30',meters:late},
    {validAt:'2026-12-18T07:00:00+05:30',meters:early},
  ]});
  assert.equal(compute(500,500)?.leaveBy,'2026-12-18T08:00:00+05:30');
  assert.equal(compute(499,500)?.leaveBy,'2026-12-18T07:55:00+05:30');
  assert.equal(compute(499,500)?.fogBand,'moderate');
  assert.equal(compute(500,499),null);
});

test('next IST deadline rolls at 09:00 and keeps the default wake arithmetic', () => {
  for (const [instant, date] of [
    ['2027-12-31T03:29:59.999Z', '2027-12-31'],
    ['2027-12-31T03:30:00Z', '2028-01-01'],
    ['2028-02-28T18:31:00Z', '2028-02-29'],
    ['2028-02-29T04:00:00Z', '2028-03-01'],
  ]) {
    const now = Date.parse(instant);
    const deadline = nextDemoDeadline(now);
    assert.equal(deadline, `${date}T09:00:00+05:30`);
    const forecast = departureFixture(now);
    assert.deepEqual(forecast.hours.map(h => [(Date.parse(deadline)-Date.parse(h.validAt))/3600000,h.meters]),
      [[10,600],[9,600],[2,600],[1,600],[0,1200]]);
    const plan = calculateWake({...inputs,deadline},forecast);
    assert.ok(plan);
    assert.deepEqual([plan.baseMinutes,plan.fogBand,plan.fogMultiplier,plan.travelMinutes],[26,'fog',1.3,34]);
    assert.match(plan.arithmetic[2],/^09:00 IST - .* = 08:11 IST$/);
    assert.equal(plan.arithmetic[3],'08:11 IST - 45 min prep = 07:26 IST');
    assert.equal(plan.leaveBy,`${date}T08:11:00+05:30`);
    assert.equal(plan.wakeBy,`${date}T07:26:00+05:30`);
  }
});

const liveInput = {...inputs,routeId:'manual',routeSource:'manual',routeMinutes:26,
  destLat:25.5941,destLng:85.1376} as const;
const now = Date.parse('2026-12-18T06:00:00+05:30');
const save = (store:MemoryWatchStore) => watchResponse({
  routeKey:'POST /watches',headers:{'x-device-id':randomBytes(32).toString('base64url')},
  body:JSON.stringify({...liveInput,requestId:randomUUID()}),
},store,'live');

test('live wake save uses the destination forecast hour and Open-Meteo provenance',async t=>{
  t.mock.timers.enable({apis:['Date'],now});
  const calls:URL[]=[];
  t.mock.method(globalThis,'fetch',async (url:string)=>{
    calls.push(new URL(url));
    return Response.json({timezone:'Asia/Kolkata',utc_offset_seconds:19800,hourly_units:{visibility:'m'},
      hourly:{time:['2026-12-18T06:00','2026-12-18T08:00'],visibility:[6000,340]}});
  });
  const result=await save(new MemoryWatchStore());
  assert.equal(result.statusCode,201);
  assert.equal(calls.length,1);
  assert.equal(calls[0].searchParams.get('latitude'),'25.5941');
  assert.equal(calls[0].searchParams.get('longitude'),'85.1376');
  const {watch}=JSON.parse(result.body);
  const {plan}=watch;
  assert.equal(watch.fixtureHistory,undefined);
  assert.equal(plan.source,'open-meteo');
  assert.equal(plan.dataMode,'live');
  assert.equal(plan.visibilityAtDeparture.source,'open-meteo');
  assert.equal(plan.visibilityAtDeparture.assumed,false);
  assert.equal(plan.visibilityAtDeparture.validAt,'2026-12-18T08:00:00+05:30');
  assert.equal(plan.visibilityAtDeparture.value,340);
  assert.equal(plan.travelMinutes,39);
  assert.equal(plan.wakeBy,'2026-12-18T07:21:00+05:30');
});

test('live forecast failure returns null without a fixture fallback',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:503}));
  const input={...liveInput,destLat:26};
  assert.equal(await departurePlan(input,now,'live'),null);
  assert.equal(fetch.mock.callCount(),1);
});

test('wake arithmetic distinguishes forecast fog from assumed fog',()=>{
  const live=calculateWake(inputs,fixture,{
    source:'open-meteo',dataMode:'live',fetchedAt:fixture.asOf,note:'Hourly visibility forecast.',
  });
  const demo=calculateWake(inputs,fixture);
  assert.ok(live && demo);
  assert.match(live.arithmetic[1],/min forecast fog/);
  assert.match(demo.arithmetic[1],/min assumed fog/);
});
