import assert from 'node:assert/strict';
import test from 'node:test';
import type { ConnectionEvaluationRequest } from '../../packages/types/index.ts';
import { evaluationResponse } from './evaluateConnection.ts';
import { handler } from './index.ts';

const request: ConnectionEvaluationRequest = {
  train1Id:'DEMO-IN', train2Id:'DEMO-OUT', serviceDate:'2026-12-18',
  interchange:'DDU', walkMinutes:8, boardingBuffer:4,
};
const routeKey = 'POST /connection/evaluate';
const post = (overrides = {}) => handler({routeKey,body:JSON.stringify({...request,...overrides})});
process.env.DATA_MODE = 'fixtures';

test('POST maps the three engine cases to IST legs and a labelled heuristic', async () => {
  for (const [fixtureCase,score,margin,arrival] of [
    ['safe',91,14,'08:00'],['tight',73,6,'08:08'],['blocked',46,-1,'08:15'],
  ]) {
    const response = await post({fixtureCase});
    assert.equal(response.statusCode,200);
    const r = JSON.parse(response.body);
    assert.equal(r.dataMode,'fixtures');
    assert.equal(r.source,'synthetic fixture');
    assert.equal(r.verdict,fixtureCase);
    assert.equal(r.score,score);
    assert.equal(r.chance,score);
    assert.equal(r.chanceSource,'heuristic');
    assert.match(r.scoreLabel,/uncalibrated/i);
    assert.equal(r.marginMinutes,margin);
    assert.equal(r.leg1.expectedArrival,`2026-12-18T${arrival}:00+05:30`);
    assert.equal(r.leg2.expectedDeparture,'2026-12-18T08:26:00+05:30');
    assert.equal(r.impossibleAt,'2026-12-18T08:14:00+05:30');
    assert.equal(r.computedAt,'2026-12-18T07:50+05:30');
    assert.equal(r.leg1.toCode,r.interchange.code);
    assert.equal(r.leg2.fromCode,r.interchange.code);
    for (const leg of [r.leg1,r.leg2]) {
      assert.match(leg.scheduledArrival,/\+05:30$/);
      assert.match(leg.scheduledDeparture,/\+05:30$/);
      assert.equal(leg.platform,null);
      assert.equal(leg.positionNote,null);
      assert.equal(leg.reliability,'unknown');
    }
    assert.equal(r.confidence.level,'unknown');
    assert.equal(r.reasons.length,3);
    assert.equal(r.id,null);
  }
});

test('changed walk and buffer can rule out even the synthetic backup', async () => {
  const first = JSON.parse((await post({fixtureCase:'blocked'})).body);
  assert.equal(first.backups[0].trainNumber,'DEMO-B');
  assert.equal(first.backups[0].availability,'unverified');
  assert.equal(first.backups[0].runningToday,null);
  const second = JSON.parse((await post({fixtureCase:'blocked',walkMinutes:35,boardingBuffer:6})).body);
  assert.equal(second.verdict,'blocked');
  assert.equal(second.marginMinutes,-30);
  assert.deepEqual(second.backups,[]);
  assert.equal(JSON.parse((await post()).body).score,91);
});

test('reject invalid station, pair, dates, allowances, scenario, clock and malformed bodies', async () => {
  for (const change of [{interchange:'PNBE'},{interchange:''},{train1Id:'OTHER'},
    {train1Id:'DEMO-OUT',train2Id:'DEMO-IN'},{train2Id:'DEMO-IN'},
    {serviceDate:'2026-12-19'},{serviceDate:'2026-02-29'},{serviceDate:undefined},
    {walkMinutes:-1},{boardingBuffer:1.5},{walkMinutes:'8'},{fixtureCase:'constructor'},
    {asOf:'2026-12-18T07:50+05:30'}]) {
    assert.equal((await post(change)).statusCode,400);
  }
  for (const body of [undefined,'{','null','[]']) assert.equal((await handler({routeKey,body})).statusCode,400);
  assert.equal((await handler({routeKey:'GET /connection/evaluate'})).statusCode,404);
  const body = Buffer.from(JSON.stringify(request)).toString('base64');
  assert.equal((await handler({routeKey,body,isBase64Encoded:true})).statusCode,200);
});

test('legacy DDU preview keeps both verdicts, original cutoff and simulation labels', async () => {
  for (const delay of [0,15]) {
    const queryStringParameters: Record<string,string> = delay ? {fixture:'ddu',delayMinutes:'15'} : {fixture:'ddu'};
    const r = await handler({routeKey:'GET /connection/preview',queryStringParameters});
    assert.equal(r.statusCode,200);
    const b = JSON.parse(r.body);
    assert.equal(b.verdict,delay ? 'short' : 'fits');
    assert.equal(b.basis,delay ? 'simulation' : 'fixture estimates');
    assert.equal(b.marginMinutes,14-delay);
    assert.equal(b.latestArrival,'2026-12-18T08:14:00+05:30');
  }
});

test('live abstains using server time and neither mode fetches or persists',async t => {
  const spy = t.mock.method(globalThis,'fetch',()=>{throw Error('offline');});
  await post();
  const result = evaluationResponse(JSON.stringify(request),'live',()=>0);
  assert.ok(result.ok);
  assert.equal(result.computedAt,'1970-01-01T00:00:00.000Z');
  process.env.DATA_MODE='live';
  delete process.env.RAILRADAR_API_KEY;
  const demo = await post({fixtureCase:'safe'});
  assert.equal(demo.statusCode,400);
  assert.match(JSON.parse(demo.body).error.message,/real train numbers.*interchange/);
  const r = JSON.parse((await post({train1Id:'90002',train2Id:'90001'})).body);
  assert.match(r.verdictLine,/90002.*90001/);
  assert.equal(r.verdict,'unknown');
  assert.equal(r.source,'unavailable');
  assert.equal(r.score,null);
  assert.equal(r.impossibleAt,null);
  assert.equal(r.leg1,undefined);
  assert.equal((await post({asOf:0})).statusCode,400);
  assert.equal(spy.mock.callCount(),0);
});
