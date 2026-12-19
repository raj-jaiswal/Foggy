import assert from 'node:assert/strict';
import test from 'node:test';
import { railEvaluation } from '../api/railEvaluation.ts';
import { syntheticRailCases as cases } from '../fixtures/railCases.ts';
import { estimate, evaluateConnection } from './connectionEngine.ts';
import { fogEffect } from './fogBand.ts';

const { safe, blocked } = cases;

test('inclusive fog boundaries and invalid visibility', () => {
  for (const [min,max,band,multiplier] of [
    [0,49,'very_dense',2], [50,199,'dense',1.75], [200,499,'moderate',1.5],
    [500,999,'fog',1.3], [1000,4999,'mist',1.1], [5000,9000,'clear',1],
  ]) {
    for (const meters of [min,max]) assert.deepEqual(fogEffect(meters),{band,multiplier});
  }
  for (const value of [null,undefined,NaN,Infinity,-1,'50']) {
    assert.deepEqual(fogEffect(value),{band:'unknown',multiplier:null});
  }
  assert.equal(evaluateConnection({...safe,visibilityMeters:null}).score,null);
});

test('scores clamp, sigma scales and verdict thresholds use rounded scores', () => {
  assert.equal(estimate(-999,0).score,1);
  assert.equal(estimate(999,0).score,99);
  assert.equal(estimate(0,48).sigma,12);
  for (const [score,verdict] of [[54,'blocked'],[55,'tight'],[79,'tight'],[80,'safe']] as const) {
    assert.deepEqual(estimate(6*Math.log(score/(100-score)),10),{sigma:6,score,verdict});
  }
});

test('fixture cases adjust only the incoming delay and share the same IST cutoff', async () => {
  for (const [scenario,delay,margin,score] of [
    ['safe',5,14,91], ['tight',13,6,73], ['blocked',20,-1,46],
  ] as const) {
    const result = await railEvaluation({mode:'fixtures',scenario});
    assert.equal(result.source,'synthetic fixture');
    assert.equal(result.verdict,scenario);
    assert.equal(result.expectedIncomingDelay,delay);
    assert.equal(result.expectedDeparture,'2026-12-18T08:26:00+05:30');
    assert.equal(result.impossibleAt,'2026-12-18T08:14:00+05:30');
    assert.equal(result.marginMinutes,margin);
    assert.equal(result.score,score);
    assert.equal(result.reasons.length,3);
  }
});

test('invalid direction, terminus, mismatched date and duplicate service abstain', () => {
  for (const change of [{from:'PNBE',to:'DDU'},{to:'DDU'},{from:'BXR'},
    {id:safe.incoming.id},{serviceDate:'2026-12-19'},{cancelled:true},
    {scheduledDeparture:'2026-12-18T07:54+05:30'},{scheduledDeparture:'08:29'}]) {
    assert.equal(evaluateConnection({...safe,onward:{...safe.onward,...change}}).verdict,'unknown');
  }
  assert.equal(evaluateConnection({...safe,origin:'PNBE'}).score,null);
  assert.equal(evaluateConnection({...safe,incoming:{...safe.incoming,to:'BXR'}}).score,null);
});

test('midnight transfer requires explicit next day and matching service date', () => {
  const asOf='2026-12-31T23:40+05:30';
  const overnight = {...safe,asOf,transferDate:'2026-12-31',
    incoming:{...safe.incoming,delayMinutes:10,reportedAt:asOf,serviceDate:'2026-12-31',
      scheduledDeparture:'2026-12-31T21:00+05:30',scheduledArrival:'2026-12-31T23:50+05:30'},
    onward:{...safe.onward,delayMinutes:2,reportedAt:asOf,serviceDate:'2027-01-01',
      scheduledDeparture:'2027-01-01T00:07+05:30',scheduledArrival:'2027-01-01T03:00+05:30'}};
  assert.equal(evaluateConnection(overnight).verdict,'unknown');
  const result=evaluateConnection({...overnight,nextDay:true});
  assert.equal(result.impossibleAt,'2026-12-31T23:57:00+05:30');
  assert.equal(result.verdict,'blocked');
  assert.equal(result.expectedArrival,'2027-01-01T00:00:00+05:30');
});

test('missing or stale reports abstain without fixture fallback in live mode', async t => {
  const spy=t.mock.method(globalThis,'fetch',()=>{throw Error('network');});
  assert.equal((await railEvaluation({mode:'live',journey:safe})).verdict,'unknown');
  assert.equal(spy.mock.callCount(),0);
  assert.equal(evaluateConnection(null).score,null);
  assert.equal(evaluateConnection({...safe,incoming:{...safe.incoming,delayMinutes:null}}).score,null);
  for (const leg of ['incoming','onward'] as const) {
    for (const reportedAt of [undefined,'2026-12-18T07:43+05:30','2026-12-18T07:51+05:30']) {
      const result=evaluateConnection({...safe,[leg]:{...safe[leg],reportedAt}});
      assert.equal(result.verdict,'unknown');
      assert.equal(result.impossibleAt,null);
    }
  }
});

test('fixture history mean is rounded and assumed onward punctuality is explicit', () => {
  const result=evaluateConnection({...cases.tight,historyMeanMinutes:5,
    incoming:{...safe.incoming,delayMinutes:null},onward:{...safe.onward,delayMinutes:null}});
  assert.equal(result.verdict,'safe');
  assert.equal(result.expectedIncomingDelay,7);
  assert.match(result.reasons[1],/history mean.*assumed on time/);
});

test('backup requires a feasible later fixture service to the same destination', () => {
  assert.equal(evaluateConnection(blocked).backup?.availability,'unverified');
  assert.equal(evaluateConnection({...blocked,backups:[]}).backup,null);
  for (const change of [{from:'BXR'},{to:'DDU'},{to:'BXR'},{cancelled:true},{infeasible:true},
    {serviceDate:'2026-12-19'},{scheduledDeparture:'2026-12-18T08:19+05:30'},
    {scheduledDeparture:'2026-12-18T08:27+05:30'},{id:blocked.onward.id}]) {
    assert.equal(evaluateConnection({...blocked,backups:[{...blocked.backups[0],...change}]}).backup,null);
  }
});
