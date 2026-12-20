import assert from 'node:assert/strict';
import test from 'node:test';
import { randomBytes, randomUUID } from 'node:crypto';
import { MemoryWatchStore } from '../storage/watchStore.ts';
import { handler, route } from './index.ts';

test('public health returns fixture mode without credentials', async () => {
  process.env.DATA_MODE = 'fixtures';
  const response = await route({ routeKey: 'GET /health' }, new MemoryWatchStore());
  assert.equal(response.statusCode, 200);
  assert.equal(response.headers['content-type'], 'application/json');
  assert.deepEqual(JSON.parse(response.body), { ok: true, dataMode: 'fixtures', storageMode: 'memory' });
});

const pair = {train1Id:'DEMO-IN',train2Id:'DEMO-OUT',serviceDate:'2026-12-18',
  interchange:'DDU',walkMinutes:8,boardingBuffer:4,fixtureCase:'tight'};
const preview = {routeKey:'GET /connection/preview',queryStringParameters:{fixture:'ddu'}};
const demo = {queryStringParameters:{demo:'1'}};

test('demo=1 selects fixture preview and evaluation on a live server without switching health',async t=>{
  process.env.DATA_MODE='live';
  t.after(()=>{process.env.DATA_MODE='fixtures';});
  const store=new MemoryWatchStore();
  const result=await route({...preview,queryStringParameters:{fixture:'ddu',demo:'1'}},store);
  assert.equal(JSON.parse(result.body).dataMode,'fixtures');
  assert.equal(JSON.parse(result.body).marginMinutes,14);
  const evaluated=await route({...demo,routeKey:'POST /connection/evaluate',body:JSON.stringify(pair)},store);
  assert.equal(JSON.parse(evaluated.body).verdict,'tight');
  assert.equal(JSON.parse(evaluated.body).dataMode,'fixtures');
  const health=await route({...demo,routeKey:'GET /health'},store);
  assert.equal(JSON.parse(health.body).dataMode,'live');
});

test('the same pair and preview without demo keep live behaviour',async t=>{
  process.env.DATA_MODE='live';
  t.after(()=>{process.env.DATA_MODE='fixtures';});
  const store=new MemoryWatchStore();
  const result=JSON.parse((await route(preview,store)).body);
  assert.equal(result.dataMode,'live');
  assert.equal(result.source,'unavailable');
  assert.equal((await route({routeKey:'POST /connection/evaluate',body:JSON.stringify(pair)},store)).statusCode,400);
});

test('device can save and reopen a demo watch by id on a live server',async t=>{
  process.env.DATA_MODE='live';
  t.after(()=>{process.env.DATA_MODE='fixtures';});
  const store=new MemoryWatchStore();
  const headers={'x-device-id':randomBytes(32).toString('base64url')};
  const created=await route({...demo,headers,routeKey:'POST /watches',
    body:JSON.stringify({...pair,requestId:randomUUID()})},store);
  assert.equal(created.statusCode,201);
  const saved=JSON.parse(created.body);
  assert.equal(saved.dataMode,'fixtures');
  const read=await route({...demo,headers,routeKey:'GET /watches/{id}',pathParameters:{id:saved.watch.id}},store);
  assert.equal(read.statusCode,200);
  assert.equal(JSON.parse(read.body).dataMode,'fixtures');
  assert.deepEqual(JSON.parse(read.body).watch,saved.watch);
});

test('unrecognized routes never report healthy', async () => {
  for (const routeKey of ['POST /health', 'GET /other']) {
    const response = await handler({ routeKey });
    assert.equal(response.statusCode, 404);
    assert.equal(JSON.parse(response.body).ok, false);
  }
});
