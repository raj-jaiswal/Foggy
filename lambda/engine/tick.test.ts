import assert from 'node:assert/strict';
import test from 'node:test';
import {QueryCommand,TransactWriteItemsCommand,type AttributeValue} from '@aws-sdk/client-dynamodb';
import { evaluationResponse } from '../api/evaluateConnection.ts';
import { departurePlan } from '../api/watchActions.ts';
import { MemoryWatchStore, scheduled } from '../storage/watchStore.ts';
import { DynamoWatchStore } from '../storage/dynamoWatchStore.ts';
import type { ConnectionWatch,DepartureWatchInput } from '../../packages/types/index.ts';
import type { Notice } from '../adapters/watchEmail.ts';
import {randomBytes} from 'node:crypto';
import {parameterCache} from '../adapters/providerKey.ts';
import {partitionFor} from '../api/watches.ts';
import {shareResponse} from '../api/share.ts';
import {runTick} from './tick.ts';

const start=Date.parse('2026-12-18T07:20:00+05:30');
const createdAt=new Date(start).toISOString();
const interval=3600000;
const tenMinutes=600000;

for (const [name,offset,age,wait] of [
  ['far cutoff waits until six hours before',9,0,3],
  ['near cutoff checks hourly even for an older watch',2,13,1],
  ['exactly six hours checks hourly',6,0,1],
  ['exactly two hours past still checks hourly',-2,10,1],
  ['more than two hours past stops without history',-2.01,10,365*24],
  ['missing cutoff checks hourly before twelve hours',null,11,1],
  ['missing cutoff stops at twelve hours',null,12,365*24],
  ['invalid cutoff checks hourly before twelve hours','invalid',11,1],
  ['invalid cutoff stops after twelve hours','invalid',13,365*24],
] as const) {
  test(name,t=>{
    t.mock.method(Date,'now',()=>start);
    const watch=connection();
    watch.createdAt=new Date(start-age*interval).toISOString();
    watch.verdict.impossibleAt=typeof offset==='number' ? new Date(start+offset*interval).toISOString() : offset;
    const before=structuredClone(watch);
    assert.deepEqual(scheduled(watch),{...before,nextCheckAt:(start+wait*interval)/1000});
    assert.deepEqual(watch,before);
  });
}
function connection(id='one'):ConnectionWatch {
  const inputs={train1Id:'DEMO-IN',train2Id:'DEMO-OUT',interchange:'DDU',serviceDate:'2026-12-18',
    walkMinutes:8,boardingBuffer:4,fixtureCase:'safe'} as const;
  const verdict=evaluationResponse(JSON.stringify(inputs),'fixtures');
  assert.ok(verdict.ok && verdict.source==='synthetic fixture');
  return {id,kind:'connection',inputs,createdAt,verdict:{...verdict,id,verdict:'tight'}};
}

test('due transition mails once across simultaneous ticks and an unchanged recheck',async t=>{
  let now=start;
  t.mock.method(Date,'now',()=>now);
  const store=new MemoryWatchStore();
  const sent:Notice[]=[];
  const tick=()=>runTick(store,async n=>{sent.push(n);});
  await store.createOrReturn('a','request',connection());
  assert.equal((await tick()).processed,0);
  now+=interval;
  await Promise.all([tick(),tick()]);
  const saved=await store.read('a','one');
  assert.ok(saved?.kind==='connection');
  assert.equal(saved.verdict.verdict,'safe');
  assert.equal(saved.nextCheckAt,now/1000+3600);
  assert.equal(saved.lastNotifiedVerdict,'safe');
  assert.equal(saved.lastNotifiedAt,new Date(now).toISOString());
  assert.equal(sent[0].subject,'Connection at DDU: safe');
  assert.equal(sent[0].body,`${saved.verdict.verdictLine}\n${saved.verdict.reasons[0].detail}`);
  now+=interval;
  await tick();
  assert.equal(sent.length,1);
});

test('failed send retains previous marker, logs, isolates peers and retries on unchanged verdict',async t=>{
  let now=start;
  t.mock.method(Date,'now',()=>now);
  const log=t.mock.method(console,'error',()=>{});
  const store=new MemoryWatchStore();
  for (const id of ['one','two']) await store.createOrReturn('a',id,
    {...connection(id),lastNotifiedVerdict:'tight',lastNotifiedAt:createdAt});
  now+=interval;
  let attempts=0;
  await runTick(store,async()=>{if (++attempts===1) throw Error('offline');});
  assert.equal(attempts,2);
  assert.equal(log.mock.callCount(),1);
  const failed=await store.read('a','one');
  assert.equal(failed?.lastNotifiedVerdict,'tight');
  assert.equal(failed?.lastNotifiedAt,createdAt);
  assert.equal((await store.read('a','two'))?.lastNotifiedVerdict,'safe');
  now+=interval;
  await runTick(store,async()=>{attempts++;});
  assert.equal(attempts,3);
  assert.equal((await store.read('a','one'))?.lastNotifiedVerdict,'safe');
});

test('wake crossing mails once and a failed evaluation still advances the due time',async t=>{
  let now=start;
  t.mock.method(Date,'now',()=>now);
  const store=new MemoryWatchStore();
  const inputs:DepartureWatchInput={kind:'departure',routeId:'patna-demo',mode:'car',deadline:'2026-12-18T09:00:00+05:30'};
  const plan=await departurePlan(inputs,now,'fixtures');
  assert.ok(plan);
  await store.createOrReturn('a','req',{id:'wake',kind:'departure',createdAt,inputs,plan});
  const bad=connection();
  await store.createOrReturn('a','bad',{...bad,inputs:{...bad.inputs,interchange:'XYZ'}});
  const sent:Notice[]=[];
  for (const step of [tenMinutes,interval-tenMinutes]) {
    now+=step;
    await runTick(store,async n=>{sent.push(n);});
    assert.equal((await store.read('a','wake'))?.nextCheckAt,now/1000+600);
  }
  assert.equal((await store.read('a','one'))?.nextCheckAt,now/1000+3600);
  assert.equal(sent.length,1);
  assert.equal(sent[0].subject,'Departure: Wake up');
  assert.match(sent[0].body,/07:26 IST/);
});

test('Dynamo queries only due index ranges and merges at most 25 watches oldest first',async t=>{
  t.mock.method(Date,'now',()=>start);
  const rows:Record<string,AttributeValue>[]=[];
  const store=new DynamoWatchStore('Test',async cmd=>{
    if (cmd instanceof TransactWriteItemsCommand) {
      const row=cmd.input.TransactItems?.[1].Put?.Item;
      assert.ok(row?.nextCheckAt.N);
      rows.push(row);
      return {};
    }
    assert.ok(cmd instanceof QueryCommand);
    assert.equal(cmd.input.IndexName,'DueWatches');
    assert.equal(cmd.input.Limit,25);
    assert.match(cmd.input.KeyConditionExpression ?? '',/nextCheckAt <= :now/);
    const args=cmd.input.ExpressionAttributeValues;
    return {Items:rows.filter(r=>r.kind.S===args?.[':kind'].S && Number(r.nextCheckAt.N)<=Number(args?.[':now'].N)).slice(0,25)};
  });
  for (let i=0;i<27;i++) await store.createOrReturn('a',String(i),connection(String(i)));
  assert.equal((await store.due(0)).length,0);
  assert.equal((await store.due(start/1000+3600)).length,25);
});

test('an ambiguous acknowledgement retries the marker without resending the email',async t=>{
  let now=start;
  t.mock.method(Date,'now',()=>now);
  const store=new MemoryWatchStore();
  await store.createOrReturn('a','request',connection());
  const replace=store.replace.bind(store);
  let interrupted=false;
  t.mock.method(store,'replace',async (...args:Parameters<typeof replace>)=>{
    const ok=await replace(...args);
    if (args[2].lastNotifiedAt && !interrupted) {
      interrupted=true;
      throw Error('Lost write response');
    }
    return ok;
  });
  let sends=0;
  for (let i=0;i<2;i++) {
    now+=interval;
    await runTick(store,async()=>{sends++;});
  }
  assert.ok(interrupted);
  assert.equal(sends,1);
});

test('a slow evaluation leaves unclaimed watches due after twenty seconds',async t=>{
  let now=start;
  t.mock.method(Date,'now',()=>now);
  const log=t.mock.method(console,'warn',()=>{});
  const store=new MemoryWatchStore();
  const inputs:DepartureWatchInput={kind:'departure',routeId:'patna-demo',mode:'car',deadline:'2026-12-18T09:00:00+05:30'};
  const plan=await departurePlan(inputs,now,'fixtures');
  assert.ok(plan);
  const fetch=t.mock.method(globalThis,'fetch',async()=>{
    now+=20000;
    return new Response(null,{status:503});
  });
  await store.createOrReturn('a','slow',{id:'slow',kind:'departure',createdAt,plan,inputs:{
    ...inputs,routeId:'osrm',routeSource:'osrm',originLat:25,originLng:85,destLat:25.2,destLng:85.1,
  }});
  const queued=await store.createOrReturn('a','next',connection());
  now+=interval;
  const result=await runTick(store,async()=>{throw Error('Unexpected email');});
  assert.equal(fetch.mock.callCount(),1);
  assert.deepEqual(result,{processed:1,skipped:1});
  assert.deepEqual(log.mock.calls[0].arguments[1],{skipped:1});
  assert.deepEqual(await store.read('a','one'),queued);
  assert.deepEqual((await store.due(now/1000)).map(d=>d.watch.id),['one']);
});

test('the newest share pageUrl is stored and included in the notification',async t=>{
  let now=start;
  t.mock.method(Date,'now',()=>now);
  const store=new MemoryWatchStore();
  process.env.SITE_URL='https://example.org';
  t.after(()=>{delete process.env.SITE_URL;});
  const headers={'x-device-id':randomBytes(32).toString('base64url')};
  const owner=partitionFor(headers);
  assert.ok(owner);
  await store.createOrReturn(owner,'request',connection());
  const create=async()=>JSON.parse((await shareResponse({
    routeKey:'POST /share',headers,body:JSON.stringify({watchId:'one'}),
  },store)).body).pageUrl;
  const first=await create();
  const url=await create();
  assert.notEqual(first,url);
  assert.equal((await store.read(owner,'one'))?.pageUrl,url);
  now+=interval;
  const messages:Notice[]=[];
  await runTick(store,async notice=>{messages.push(notice);});
  assert.equal(messages.length,1);
  assert.equal(messages[0].body.split('\n').at(-1),url);
  assert.ok(!messages[0].body.includes(first));
});

test('SecureString reads use decryption, coalesce and cache only successful values',async()=>{
  const calls:string[]=[];
  const key=parameterCache(async input=>{
    assert.equal(input.WithDecryption,true);
    calls.push(input.Name);
    if (calls.length===1) throw Error('unavailable');
    return ' value ';
  });
  assert.equal(await key('OPENAQ_API_KEY'),undefined);
  assert.deepEqual(await Promise.all([key('OPENAQ_API_KEY'),key('OPENAQ_API_KEY')]),['value','value']);
  assert.equal(await key('OPENAQ_API_KEY'),'value');
  assert.equal(await key('MAPPLS_API_KEY'),'value');
  assert.deepEqual(calls,['/foggy/providers/OPENAQ_API_KEY','/foggy/providers/OPENAQ_API_KEY','/foggy/providers/MAPPLS_API_KEY']);
});

test('overnight IST quiet hours hold both changes until the end and release them once',async t=>{
  let now=start;
  t.mock.method(Date,'now',()=>now);
  const store=new MemoryWatchStore();
  await store.writeSettings('a',{quietHoursStart:'22:00',quietHoursEnd:'09:20',defaultPrepMinutes:45,alertThresholdMeters:1000});
  const inputs:DepartureWatchInput={kind:'departure',routeId:'patna-demo',mode:'car',deadline:'2026-12-18T09:00:00+05:30'};
  const plan=await departurePlan(inputs,now,'fixtures');
  assert.ok(plan);
  await store.createOrReturn('a','wake',{kind:'departure',id:'wake',createdAt,plan,inputs});
  await store.createOrReturn('a','one',connection());
  const sent:Notice[]=[];
  for (const expected of [0,2,2]) {
    now+=interval;
    await runTick(store,async n=>{sent.push(n);});
    assert.equal(sent.length,expected);
    if (!expected) assert.equal((await store.read('a','one'))?.lastNotifiedAt,undefined);
  }
  assert.deepEqual(sent.map(n=>n.verdict).sort(),['Wake up','safe']);
});
