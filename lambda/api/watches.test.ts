import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import { GetItemCommand, TransactWriteItemsCommand, QueryCommand, type AttributeValue } from '@aws-sdk/client-dynamodb';
import { configuredStore, DynamoWatchStore } from '../storage/dynamoWatchStore.ts';
import { MemoryWatchStore, type WatchStore } from '../storage/watchStore.ts';
import { route } from './index.ts';
import type { ApiEvent } from './watches.ts';

const token = () => randomBytes(32).toString('base64url');
const headers = {'x-device-id':token()};
const body = JSON.stringify({train1Id:'DEMO-IN',train2Id:'DEMO-OUT',serviceDate:'2026-12-18',
  interchange:'DDU',walkMinutes:8,boardingBuffer:4,fixtureCase:'blocked'});
function intent(requestId = randomUUID(), changes = {}) {
  return {routeKey:'POST /watches',headers,body:JSON.stringify({...JSON.parse(body),...changes,requestId})};
}
const create = intent();
const list = {routeKey:'GET /watches',headers};
const read = (id:string) => ({routeKey:'GET /watches/{id}',headers,pathParameters:{id}});
process.env.DATA_MODE = 'fixtures';

async function call(event:ApiEvent,store:WatchStore|null,status=200) {
  const response=await route(event,store);
  assert.equal(response.statusCode,status);
  assert.ok(!response.body.includes(headers['x-device-id']));
  return JSON.parse(response.body);
}

test('create, newest-first bounded listing and replay retain original fixture verdict',async t=>{
  const store=new MemoryWatchStore();
  let now=Date.parse('2026-12-20T09:00Z');
  t.mock.method(Date,'now',()=>now);
  const first=(await call(create,store,201)).watch;
  assert.equal(first.createdAt,new Date(now).toISOString());
  assert.deepEqual(first.inputs,JSON.parse(body));
  assert.equal(first.verdict.score,46);
  assert.equal(first.verdict.id,first.id);
  now+=60000;
  const second=(await call(intent(),store,201)).watch;
  const third=(await call(intent(),store,201)).watch;
  assert.deepEqual((await call(list,store)).watches,[third,second,first]);
  assert.deepEqual((await call({...list,queryStringParameters:{limit:'2'}},store)).watches,[third,second]);
  for (const limit of ['0','51','-1','1.2']) await call({...list,queryStringParameters:{limit}},store,400);
  process.env.DATA_MODE='live';
  try {
    const result=await call(read(first.id),store);
    assert.deepEqual(result.watch,first);
    assert.equal(result.dataMode,'fixtures');
    assert.equal(result.watch.verdict.source,'synthetic fixture');
    assert.equal((await call(list,store)).dataMode,'fixtures');
    await call(intent(),store,422);
    assert.equal((await call(list,store)).watches.length,3);
  } finally {process.env.DATA_MODE='fixtures';}
});

test('invalid bearer encodings fail on every route and another device sees a normal miss',async()=>{
  const store=new MemoryWatchStore();
  const {watch}=await call(create,store,201);
  for(const value of [undefined,'phone',token().slice(1),token().concat('='),`${'A'.repeat(42)}B`]) {
    for(const event of [create,list,read(watch.id)]) {
      await call({...event,headers:{'x-device-id':value}},store,401);
    }
  }
  const other={'x-device-id':token()};
  const miss=await call({...read(watch.id),headers:other},store,404);
  assert.deepEqual(miss,await call(read('missing'),store,404));
  assert.deepEqual((await call({...list,headers:other},store)).watches,[]);
  await call({...create,headers:other},store,201);
  assert.equal((await call(list,store)).watches.length,1);
});

test('invalid inputs, evaluation and preview never write',async()=>{
  const store=new MemoryWatchStore();
  await call({...create,body:'{}'},store,400);
  await call({...create,body,routeKey:'POST /connection/evaluate'},store);
  await call({routeKey:'GET /connection/preview',queryStringParameters:{fixture:'ddu'}},store);
  assert.deepEqual((await call(list,store)).watches,[]);
});

function mockDynamo() {
  const rows = new Map<string,Record<string,AttributeValue>>();
  return new DynamoWatchStore('TestTable', async cmd => {
    assert.ok(!JSON.stringify(cmd.input).includes(headers['x-device-id']));
    if (cmd instanceof TransactWriteItemsCommand) {
      const puts = cmd.input.TransactItems?.map(op => {
        assert.equal(op.Put?.TableName,'TestTable');
        assert.equal(op.Put?.ConditionExpression,'attribute_not_exists(pk)');
        const item = op.Put?.Item;
        assert.ok(item);
        assert.match(item.pk.S ?? '',/^USER#[0-9a-f]{64}$/);
        return item;
      });
      assert.equal(puts?.length,2);
      assert.ok(puts);
      assert.match(puts[0].sk.S ?? '',/^REQUEST#/);
      assert.match(puts[1].sk.S ?? '',/^WATCH#/);
      assert.deepEqual(puts[0].pk,puts[1].pk);
      const key = (item:typeof puts[number]) => JSON.stringify([item.pk,item.sk]);
      if (puts.some(item=>rows.has(key(item)))) {
        throw Object.assign(Error('Duplicate'),{name:'TransactionCanceledException'});
      }
      for (const item of puts) rows.set(key(item),item);
      return {};
    }
    assert.equal(cmd.input.TableName,'TestTable');
    assert.equal(cmd.input.ConsistentRead,true);
    if(cmd instanceof GetItemCommand) {
      const k=cmd.input.Key;
      return {Item:rows.get(JSON.stringify([k?.pk,k?.sk]))};
    }
    assert.ok(cmd instanceof QueryCommand);
    assert.equal(cmd.input.ScanIndexForward,false);
    assert.equal(cmd.input.KeyConditionExpression,'pk = :device AND begins_with(sk, :prefix)');
    const values=cmd.input.ExpressionAttributeValues;
    assert.equal(values?.[':prefix'].S,'WATCH#');
    return {Items:[...rows.values()].filter(item=>item.pk.S===values?.[':device'].S &&
      item.sk.S?.startsWith('WATCH#')).reverse().slice(0,cmd.input.Limit)};
  });
}

for (const store of [new MemoryWatchStore(),mockDynamo()]) {
  test(`${store.mode}: concurrent replay, conflict, independent device and deliberate new save`,async()=>{
    const id=randomUUID();
    const same=intent(id);
    const responses=await Promise.all(Array.from({length:8},()=>route(same,store)));
    assert.equal(responses.filter(r=>r.statusCode===201).length,1);
    assert.equal(responses.filter(r=>r.statusCode===200).length,7);
    const first=JSON.parse(responses[0].body).watch;
    for(const r of responses) assert.deepEqual(JSON.parse(r.body).watch,first);
    assert.deepEqual((await call(list,store)).watches,[first]);
    const reversed=JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(same.body)).reverse()));
    assert.deepEqual((await call({...same,body:reversed},store)).watch,first);
    const conflict=await call(intent(id,{walkMinutes:9}),store,409);
    assert.equal(conflict.error.code,'REQUEST_ID_CONFLICT');
    await call(intent(id,{train2Id:'OTHER'}),store,409);
    process.env.DATA_MODE='live';
    try {
      const replay=await call(same,store);
      assert.equal(replay.dataMode,'fixtures');
      assert.deepEqual(replay.watch,first);
    } finally {process.env.DATA_MODE='fixtures';}
    const other={'x-device-id':token()};
    const independent=await call({...same,headers:other},store,201);
    assert.notEqual(independent.watch.id,first.id);
    await call({...read(first.id),headers:other},store,404);
    const second=(await call(intent(),store,201)).watch;
    assert.notEqual(second.id,first.id);
    assert.deepEqual((await call(list,store)).watches,[second,first]);
  });
}

test('missing and invalid request IDs never save',async()=>{
  const store=new MemoryWatchStore();
  await call({...create,body},store,400);
  await call({...create,body:JSON.stringify({...JSON.parse(body),requestId:'bad'})},store,400);
  assert.deepEqual((await call(list,store)).watches,[]);
});

test('missing deployed config and failing table never switch to memory or leak errors',async()=>{
  const health={routeKey:'GET /health'};
  const store=new DynamoWatchStore('TestTable',async()=>{throw Error('private detail');});
  assert.equal((await call(health,store)).storageMode,'dynamodb');
  assert.equal(configuredStore('TestTable')?.mode,'dynamodb');
  assert.equal(configuredStore(undefined),null);
  assert.equal(configuredStore(''),null);
  await call(health,null,503);
  for(const event of [create,list,read(`${'1'.repeat(13)}-000000-${'a'.repeat(36)}`)]){
    assert.equal((await call(event,null,503)).error.code,'STORE_NOT_CONFIGURED');
    const result=await call(event,store,503);
    assert.equal(result.error.code,'STORE_UNAVAILABLE');
    assert.ok(!JSON.stringify(result).includes('private detail'));
    assert.equal(result.watch,undefined);
  }
});
