import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';
import recorded from '../fixtures/railradar/recorded-ddu.json' with {type:'json'};
import { mapLeg, parseRun } from '../adapters/railRadarParser.ts';
import { liveMargin } from './liveConnection.ts';
import { checkTimetable, createRailRadar, railRadar } from '../adapters/railRadar.ts';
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
  assert.match(a.reason,/cancelled/);
  spy.mock.mockImplementation(async (url:string)=>Response.json(url.includes('90002') ? delayed : normal));
  const b = JSON.parse((await post(input)).body);
  assert.match(b.verdictLine,/90001/);
  assert.match(b.reason,/upcoming/);
  for (const r of [a,b]) {
    assert.equal(r.source,'unavailable');
    assert.equal(r.verdict,'unknown');
    assert.equal(r.score,null);
  }
});

test('fixture response bytes match the three aligned DDU snapshots',async t=>{
  process.env.DATA_MODE='fixtures';
  const spy=t.mock.method(globalThis,'fetch',()=>{throw Error('unexpected request');});
  for (const [fixtureCase,hash] of Object.entries({
    safe:'d9b31c1f04df25a8342c1d94a1b507d15e79d9cb8a79501bda57a59354a2bcb5',
    tight:'7176553a8ae806c8a5627371e709f09191447b4b92b128633bec9033e2594b5c',
    blocked:'070d591895739be426a053366c7e72eee66d8addf453a6b2af7216fb5321cfa0',
  })) {
    const response = await post({...input,train1Id:'DEMO-IN',train2Id:'DEMO-OUT',fixtureCase});
    assert.equal(createHash('sha256').update(response.body).digest('hex'),hash);
  }
  assert.equal(spy.mock.callCount(),0);
});

// Unmodified field excerpts from rail.json (12301 live) and ddu.json (DDU station board).
// The board gives the scheduled clock and departure day relative to the train's start date.
function recordedPair(number:string) {
  const {train,board}=recorded;
  const run=parseRun(train,'12301');
  assert.ok(run);
  const arrival=mapLeg(run,run.stops[0].stationCode,board.station,true,Date.parse(board.timestamp));
  assert.ok(arrival?.expectedArrival);
  const row=board.trains.find(x=>x.train.number===number);
  assert.ok(row);
  const date=new Date(Date.parse(row.live.startDate)+(row.stop.departureDay-1)*86400000).toISOString().slice(0,10);
  const onward={id:number,to:row.train.destination,scheduledDeparture:`${date}T${row.stop.departure}:00+05:30`};
  return {
    rejected:checkTimetable(arrival.from,arrival.scheduledArrival,onward),
    arrival:arrival.expectedArrival, departure:row.live.expectedDepartureTime,
    scheduledArrival:arrival.scheduledArrival, scheduledDeparture:onward.scheduledDeparture,
  };
}

test('recorded 12301 to 12302 returns to the incoming origin and is unconfirmed',()=>{
  const pair=recordedPair('12302');
  assert.ok(pair.scheduledArrival<pair.scheduledDeparture);
  assert.deepEqual(pair.rejected,{unconfirmed:'12302'});
});

test('a connection must exist in the timetable, not only because recorded 12141 is hours late',()=>{
  const pair=recordedPair('12141');
  assert.ok(pair.scheduledDeparture<pair.scheduledArrival);
  assert.ok(Date.parse(pair.departure)-Date.parse(pair.arrival)>4*3600000);
  assert.deepEqual(pair.rejected,{unconfirmed:'12141'});
});

test('recorded DDU predictions with seconds display a whole-minute margin in both fields',()=>{
  const pair=recordedPair('12313');
  assert.equal(pair.rejected,null);
  assert.equal(pair.arrival,'2026-12-20T00:46:12+05:30');
  const marginMinutes=(Date.parse(pair.departure)-Date.parse(pair.arrival))/60000-7;
  assert.equal((Date.parse(pair.departure)-Date.parse(pair.arrival))/1000-7*60,1608);
  assert.deepEqual(liveMargin({marginMinutes},recorded.board.station),{
    marginMinutes:27,verdictLine:'27 min spare at DDU.',
  });
});

test('live POST accepts cross-midnight onward transfer and names both dates on mismatch',async t=>{
  process.env.DATA_MODE = 'live';
  process.env.RAILRADAR_API_KEY = randomUUID();
  t.after(()=>{delete process.env.RAILRADAR_API_KEY;});
  const now = Date.parse('2026-12-18T23:30:00+05:30');
  t.mock.method(Date,'now',()=>now);
  const mock = createRailRadar(new RailQuota(':memory:'),{halted:false});
  t.mock.method(railRadar,'resolvePair',mock.resolvePair);
  const lateIn = structuredClone(delayed);
  lateIn.meta.timestamp = '2026-12-18T23:30:00+05:30';
  lateIn.data.lastUpdatedAt = '2026-12-18T23:28:00+05:30';
  Object.assign(lateIn.data.route[2],{
    scheduledArrival:'2026-12-18T23:45:00+05:30',actualArrival:'2026-12-18T23:55:00+05:30',delayArrival:10,
  });
  const nextOut = futureOnward();
  nextOut.meta.timestamp = '2026-12-18T23:30:00+05:30';
  nextOut.data.startDate = '2026-12-19';
  nextOut.data.lastUpdatedAt = '2026-12-18T23:28:00+05:30';
  nextOut.data.route[0].scheduledDeparture = '2026-12-19T00:05:00+05:30';
  Object.assign(nextOut.data.route[2],{
    scheduledArrival:'2026-12-19T00:25:00+05:30',actualArrival:'2026-12-19T00:25:00+05:30',
    scheduledDeparture:'2026-12-19T00:30:00+05:30',actualDeparture:'2026-12-19T00:32:00+05:30',delayDeparture:2,
  });
  nextOut.data.route[3].scheduledArrival = '2026-12-19T05:00:00+05:30';
  t.mock.method(globalThis,'fetch',async (url:string)=>Response.json(url.endsWith('/90002/live') ? lateIn : nextOut));
  const overnight = JSON.parse((await post(input)).body);
  assert.equal(overnight.source,'railradar');
  assert.equal(overnight.marginMinutes,25);
  assert.equal(overnight.leg2.expectedDeparture,'2026-12-19T00:32:00+05:30');
  const wrongDate = JSON.parse((await post({...input,serviceDate:'2026-12-19'})).body);
  assert.equal(wrongDate.source,'unavailable');
  assert.equal(wrongDate.reason,'The arrival date (2026-12-18) differs from the transfer date (2026-12-19).');
});
