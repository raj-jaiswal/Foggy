import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
delete process.env.OPENAQ_API_KEY;
import type { StationSnapshot, RailOption } from '../../packages/types/index.ts';
import { MemoryWatchStore } from '../storage/watchStore.ts';
import { route } from './index.ts';

const store = new MemoryWatchStore();
const headers = {'x-device-id':randomBytes(32).toString('base64url')};
const station = async (id?: string) => JSON.parse((await route({
  routeKey:'GET /air/stations', queryStringParameters:id === undefined ? {} : {id},
},store)).body);

test('six synthetic CPCB stations, dominant sub-index, staleness and empty lookup',async t=>{
  process.env.DATA_MODE = 'fixtures';
  const spy = t.mock.method(globalThis,'fetch',()=>{throw Error('unexpected request');});
  const now = Date.parse('2026-12-19T00:15+05:30');
  t.mock.method(Date,'now',()=>now);
  const data = await station();
  assert.equal(data.source,'synthetic fixture');
  assert.equal(data.stations.length,6);
  for (const row of data.stations as StationSnapshot[]) {
    assert.equal(row.scale,'CPCB');
    assert.equal(row.pollutants.length,6);
    assert.equal(row.aqi,Math.max(...row.pollutants.map(p=>p.value)));
    assert.equal(row.pollutants.find(p=>p.name===row.dominant)?.value,row.aqi);
    assert.equal(row.stale,now-Date.parse(row.updatedAt)>3600000);
    assert.deepEqual((await station(row.id)).stations,[row]);
  }
  assert.equal(data.stations[2].stale,false);
  assert.equal(data.stations[3].stale,true);
  assert.deepEqual((await station('missing')).stations,[]);
  const key = process.env.DATA_GOV_IN_API_KEY;
  delete process.env.DATA_GOV_IN_API_KEY;
  t.after(()=>{if(key!==undefined) process.env.DATA_GOV_IN_API_KEY=key;});
  process.env.DATA_MODE = 'live';
  try {
    for (const id of [undefined,'river']) {
      assert.deepEqual(await station(id),{ok:true,dataMode:'live',source:'unavailable',reason:'missing_key',stations:[]});
    }
    assert.equal(spy.mock.callCount(),0);
  } finally { process.env.DATA_MODE = 'fixtures'; }
});

async function save(inputs:object) {
  const body = JSON.stringify({...inputs,requestId:randomUUID()});
  const res = await route({routeKey:'POST /watches',headers,body},store);
  assert.equal(res.statusCode,201);
  return JSON.parse(res.body).watch;
}
const read = async (id:string) => JSON.parse((await route({
  routeKey:'GET /watches/{id}',headers,pathParameters:{id},
},store)).body);

test('saved transfer alternatives use scheduled arrival, order and cancellation status',async()=>{
  const inputs = {train1Id:'DEMO-IN',train2Id:'DEMO-OUT',serviceDate:'2026-12-18',
    interchange:'DDU',walkMinutes:8,boardingBuffer:4,fixtureCase:'blocked'};
  const {alternatives} = await read((await save(inputs)).id);
  assert.equal(alternatives.source,'synthetic fixture');
  const {recommendation,others} = alternatives;
  assert.equal(recommendation.cancelled,false);
  assert.equal(recommendation.deltaMinutes,60);
  assert.deepEqual([recommendation,...others].map((o:RailOption)=>o.arrival.slice(11,16)),['13:00','13:30','14:05']);
  assert.equal(others[0].cancelled,true);
  assert.equal((await read((await save({...inputs,walkMinutes:180})).id)).alternatives,null);
});

test('synthetic wake history is persisted, chained and ends at the saved wake time',async t=>{
  t.mock.method(Date,'now',()=>Date.parse('2026-12-18T06:00+05:30'));
  const saved = await save({kind:'departure',routeId:'patna-demo',deadline:'2026-12-18T09:00:00+05:30',
    mode:'car',parkAndWalkMinutes:5,bufferMinutes:10,prepMinutes:45});
  const result = await read(saved.id);
  assert.equal(result.alternatives,undefined);
  const entries = result.watch.fixtureHistory;
  assert.deepEqual(entries,saved.fixtureHistory);
  assert.equal(entries.length,3);
  assert.equal(entries.at(-1).newWake,saved.plan.wakeBy);
  for (let i=1;i<entries.length;i++) {
    assert.equal(entries[i].previousWake,entries[i-1].newWake);
    assert.equal(Date.parse(entries[i].checkedAt)-Date.parse(entries[i-1].checkedAt),600000);
  }
});

test('Patna synthetic stations never appear under Delhi even by id',async()=>{
  process.env.DATA_MODE='fixtures';
  for (const id of ['', 'river']) {
    const result=await route({routeKey:'GET /air/stations',queryStringParameters:{city:'Delhi',id}},store);
    const data=JSON.parse(result.body);
    assert.deepEqual(data.stations,[]);
    assert.match(data.message,/Delhi/);
  }
});

test('saved wake plan uses device prep and fog threshold, including rechecks and explicit overrides',async t=>{
  const now=Date.parse('2026-12-18T11:00:00+05:30');
  t.mock.method(Date,'now',()=>now);
  process.env.DATA_MODE='fixtures';
  const settings=async (alertThresholdMeters:number)=>{
    const body=JSON.stringify({alertThresholdMeters,defaultPrepMinutes:30,quietHoursStart:'22:00',quietHoursEnd:'06:00'});
    assert.equal((await route({routeKey:'PUT /settings',headers,body},store)).statusCode,200);
  };
  await settings(600);
  const input={kind:'departure',routeId:'patna-demo',mode:'car',deadline:'2026-12-19T09:00:00+05:30'};
  const watch=await save(input);
  assert.ok(Date.parse(watch.plan.computedAt)<=Date.parse(watch.createdAt));
  assert.equal(watch.plan.travelMinutes,26);
  assert.equal(watch.plan.wakeBy.slice(11,16),'07:49');
  await settings(601);
  const checked=await route({routeKey:'POST /watches/{id}/recheck',headers,pathParameters:{id:watch.id}},store);
  const plan=JSON.parse(checked.body).watch.plan;
  assert.equal(plan.travelMinutes,34);
  assert.equal(plan.wakeBy.slice(11,16),'07:41');
  assert.equal((await save({...input,prepMinutes:45})).plan.wakeBy.slice(11,16),'07:26');
});
