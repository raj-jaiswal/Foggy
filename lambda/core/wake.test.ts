import assert from 'node:assert/strict';
import test from 'node:test';
import { nextDemoDeadline } from '../../packages/types/demoDeadline.ts';
import { departureFixture } from '../fixtures/departure.ts';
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
    assert.equal(plan.leaveBy,`${date}T08:11:00+05:30`);
    assert.equal(plan.wakeBy,`${date}T07:26:00+05:30`);
  }
});
