import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import test from 'node:test';
import {GetItemCommand,TransactWriteItemsCommand,type AttributeValue} from '@aws-sdk/client-dynamodb';
import { MemoryWatchStore, type WatchStore } from '../storage/watchStore.ts';
import { DynamoWatchStore } from '../storage/dynamoWatchStore.ts';
import { route } from './index.ts';
import { railRadar,createRailRadar } from '../adapters/railRadar.ts';
import { RailQuota } from '../adapters/railQuota.ts';
import delayed from '../fixtures/railradar/railradar-delayed.json' with {type:'json'};
import normal from '../fixtures/railradar/railradar-normal.json' with {type:'json'};
import osrm from '../fixtures/osrm/route.json' with {type:'json'};

const headers = {'x-device-id':randomBytes(32).toString('base64url')};
const now = Date.parse('2026-12-18T06:00:00+05:30');
const input = {train1Id:'DEMO-IN',train2Id:'DEMO-OUT',interchange:'DDU',serviceDate:'2026-12-18',
  walkMinutes:8,boardingBuffer:4,fixtureCase:'blocked',requestId:randomUUID()};
const departure = {kind:'departure',mode:'car',deadline:'2026-12-18T09:00:00+05:30',routeId:'patna-demo',
  requestId:randomUUID()};
process.env.DATA_MODE='fixtures';

function client(store:WatchStore) {
  async function call(routeKey:string,id:string,body:object,status:number,device=headers) {
    const result = await route({routeKey,headers:device,pathParameters:{id},body:JSON.stringify(body)},store);
    assert.equal(result.statusCode,status,result.body);
    return JSON.parse(result.body);
  }
  return {
    create:(body:object=input,status=201)=>call('POST /watches','',body,status),
    read:(id:string)=>call('GET /watches/{id}',id,{},200),
    change:(id:string,train2Id:string,status=200,device=headers)=>
      call('POST /watches/{id}/switch',id,{train2Id},status,device),
    check:(id:string,status=200)=>call('POST /watches/{id}/recheck',id,{},status),
  };
}

const mappls = {...departure,routeId:'mappls',routeSource:'mappls',routeMinutes:10,
  originLat:25.59,originLng:85.13,destLat:25.62,destLng:85.18};

test('Mappls minutes persist through save, reopen and recheck without a routing request',async t=>{
  t.mock.method(Date,'now',()=>now);
  const network=t.mock.method(globalThis,'fetch',async()=>{throw Error('Unexpected network request');});
  for(const store of [new MemoryWatchStore(),mockTable()]){
    const api=client(store);
    const {watch}=await api.create(mappls);
    assert.equal(watch.plan.routeSource,'mappls');
    assert.equal((await api.read(watch.id)).watch.inputs.routeMinutes,10);
    assert.equal((await api.check(watch.id)).watch.plan.estimateMinutes,10);
  }
  assert.equal(network.mock.callCount(),0);
});

test('Mappls requires matching source, valid endpoints and 1 to 1440 whole minutes',async ()=>{
  const api=client(new MemoryWatchStore());
  for(const bad of [{routeId:'manual'},{originLat:91},{destLng:181},{originLng:undefined},{destLat:'25'},
    ...[undefined,0,1.5,1441].map(routeMinutes=>({routeMinutes}))]){
    assert.equal((await api.create({...mappls,...bad,requestId:randomUUID()},400)).error.code,'BAD_INPUT');
  }
});

function mockTable() {
  const rows = new Map<string,Record<string,AttributeValue>>();
  return new DynamoWatchStore('Local',async cmd=>{
    if (cmd instanceof GetItemCommand) return {Item:rows.get(JSON.stringify(cmd.input.Key))};
    assert.ok(cmd instanceof TransactWriteItemsCommand);
    for (const op of cmd.input.TransactItems ?? []) {
      const item = op.Put?.Item;
      assert.ok(item);
      const key = JSON.stringify({pk:item.pk,sk:item.sk});
      if (op.Put?.ExpressionAttributeValues) {
        assert.equal(op.Put.ConditionExpression,'#snapshot = :before');
        assert.equal(op.Put.ExpressionAttributeValues[':before'].S,rows.get(key)?.snapshot.S);
      }
      rows.set(key,item);
    }
    return {};
  });
}

for (const store of [new MemoryWatchStore(),mockTable()]) {
  test(`${store.mode}: switch retains ID, history, saved mode and original request intent`,async t=>{
    t.mock.method(Date,'now',()=>now);
    const spy = t.mock.method(globalThis,'fetch',()=>{throw Error('offline');});
    const api = client(store);
    const original = (await api.create()).watch;
    const {id} = original;
    await api.change('missing','DEMO-B',404);
    await api.check('missing',404);
    await api.change(id,'DEMO-B',404,{'x-device-id':randomBytes(32).toString('base64url')});
    await api.change(id,'DEMO-B',401,{'x-device-id':''});
    await api.change((await api.create(departure)).watch.id,'DEMO-B',400);
    await api.change(id,'DEMO-OUT',400);
    assert.match((await api.change(id,'DEMO-C',422)).error.message,/cancelled/);
    await api.change(id,'UNKNOWN',422);
    assert.deepEqual((await api.read(id)).watch,original);
    process.env.DATA_MODE='live';
    try {
      const {watch} = await api.change(id,'DEMO-B');
      assert.equal(watch.id,id);
      assert.equal(watch.createdAt,original.createdAt);
      assert.equal(watch.inputs.train2Id,'DEMO-B');
      assert.equal(watch.verdict.leg2.trainNumber,'DEMO-B');
      assert.equal(watch.verdict.marginMinutes,28);
      assert.deepEqual(watch.history,[{action:'switch',at:new Date(now).toISOString(),fromService:'DEMO-OUT',
        toService:'DEMO-B',previousVerdict:'blocked',newVerdict:'safe',previousMargin:-1,newMargin:28}]);
      assert.deepEqual((await api.read(id)).watch,watch);
      assert.deepEqual((await api.create(input,200)).watch,watch);
      const check = await api.check(id);
      assert.equal(check.changed,false);
      assert.equal(check.message,'Nothing moved.');
      assert.deepEqual(check.watch.history,watch.history);
      assert.equal((await api.check(id,429)).error.retryAfterSeconds,180);
      assert.equal(spy.mock.callCount(),0);
    } finally { process.env.DATA_MODE='fixtures'; }
  });
}

test('simultaneous re-checks reserve one interval, including the final fractional second',async t=>{
  let clock=now;
  t.mock.method(Date,'now',()=>clock);
  const store = new MemoryWatchStore();
  const api = client(store);
  const {id} = (await api.create()).watch;
  const results = await Promise.all([1,2,3].map(()=>route({routeKey:'POST /watches/{id}/recheck',
    headers,pathParameters:{id}},store)));
  assert.deepEqual(results.map(r=>r.statusCode).sort(),[200,429,429]);
  clock += 179001;
  assert.equal((await api.check(id,429)).error.retryAfterSeconds,1);
  clock += 999;
  assert.equal((await api.check(id)).watch.history,undefined);
});

test('wake re-check records only a changed wake and preserves the synthetic examples',async t=>{
  let clock=now-5*3600000; // Expire the six-hour route cache before the saved 09:00 deadline.
  t.mock.method(Date,'now',()=>clock);
  let seconds=406;
  t.mock.method(globalThis,'fetch',async()=>Response.json({...osrm.body,routes:[{duration:seconds}]}));
  const api = client(new MemoryWatchStore());
  const {watch} = await api.create({...departure,routeId:'osrm',routeSource:'osrm',
    originLat:25.5941,originLng:85.1376,destLat:25.5913,destLng:85.101});
  assert.equal((await api.check(watch.id)).changed,false);
  clock += 6*3600000;
  seconds=900;
  const moved = await api.check(watch.id);
  assert.equal(moved.changed,true);
  assert.deepEqual(moved.watch.fixtureHistory,watch.fixtureHistory);
  assert.equal(moved.watch.history[0].previousWake,watch.plan.wakeBy);
  assert.equal(moved.watch.history[0].newWake,moved.watch.plan.wakeBy);
  clock += 180000;
  assert.equal((await api.check(watch.id)).watch.history.length,1);
});

test('live re-check refreshes both trains, records margin-only change and guards failed attempts',async t=>{
  process.env.DATA_MODE='live';
  process.env.RAILRADAR_API_KEY=randomUUID();
  t.after(()=>{process.env.DATA_MODE='fixtures';delete process.env.RAILRADAR_API_KEY;});
  let clock=Date.parse(delayed.meta.timestamp);
  t.mock.method(Date,'now',()=>clock);
  const mock=createRailRadar(new RailQuota(':memory:'),{halted:false});
  t.mock.method(railRadar,'resolvePair',mock.resolvePair);
  const onward=structuredClone(normal);
  const stop=onward.data.route[2];
  Object.assign(stop,{status:'upcoming',provenance:'predicted',scheduledArrival:'2026-12-18T09:00:00+05:30',
    actualArrival:'2026-12-18T09:02:00+05:30',scheduledDeparture:'2026-12-18T09:05:00+05:30',
    actualDeparture:'2026-12-18T09:07:00+05:30',delayDeparture:2});
  const fetch=t.mock.method(globalThis,'fetch',async(url:string)=>Response.json(url.includes('90002')?delayed:onward));
  const api=client(new MemoryWatchStore());
  const {watch}=await api.create({...input,train1Id:'90002',train2Id:'90001'});
  assert.equal(watch.verdict.source,'railradar');
  process.env.DATA_MODE='fixtures';
  Object.assign(stop,{actualDeparture:'2026-12-18T09:08:00+05:30',delayDeparture:3});
  const moved=await api.check(watch.id);
  assert.equal(moved.watch.history.length,1);
  assert.equal(moved.watch.history[0].previousMargin,8);
  assert.equal(moved.watch.history[0].newMargin,9);
  assert.equal(moved.watch.verdict.verdict,watch.verdict.verdict);
  await api.check(watch.id,429);
  assert.equal(fetch.mock.callCount(),4);
  clock+=180000;
  delete process.env.RAILRADAR_API_KEY;
  await api.check(watch.id,422);
  await api.check(watch.id,429);
  assert.deepEqual((await api.read(watch.id)).watch.verdict,moved.watch.verdict);
});
