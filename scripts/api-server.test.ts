import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import { server } from './api-server.ts';

test('local runner handles JSON preflight and forwards the evaluation body', async t => {
  process.env.DATA_MODE = 'fixtures';
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.close(); });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const url = `http://127.0.0.1:${address.port}/connection/evaluate`;
  const origin = 'http://127.0.0.1:3100';
  const preflight = await fetch(url, {method:'OPTIONS', headers:{
    origin, 'Access-Control-Request-Method':'POST', 'Access-Control-Request-Headers':'content-type',
  }});
  assert.equal(preflight.status,204);
  assert.equal(preflight.headers.get('access-control-allow-origin'),origin);
  assert.equal(preflight.headers.get('access-control-allow-methods'),'POST');
  assert.equal(preflight.headers.get('access-control-allow-headers'),'Content-Type');
  const response = await fetch(url, {method:'POST', headers:{origin,'content-type':'application/json'},
    body:JSON.stringify({train1Id:'DEMO-IN', train2Id:'DEMO-OUT', serviceDate:'2026-12-18',
      interchange:'DDU', walkMinutes:8, boardingBuffer:4, fixtureCase:'blocked'}),
  });
  assert.equal(response.status,200);
  assert.equal((await response.json()).score,46);
  assert.equal((await fetch(url,{method:'POST',headers:{origin:'http://127.0.0.1:3102'}})).status,403);
});

test('local memory JSON create, list, reopen and device preflights',async t=>{
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close();});
  const address=server.address();
  assert.ok(address && typeof address !== 'string');
  const base=`http://127.0.0.1:${address.port}`;
  const health=await (await fetch(`${base}/health`)).json();
  assert.equal(health.storageMode,'memory');
  const origin='http://127.0.0.1:3100';
  const headers={origin,'x-device-id':randomBytes(32).toString('base64url')};
  const url=`${base}/watches`;
  for(const [path,method] of [[`${base}/share`,'POST'],[`${base}/share/card`,'POST'],[url,'POST'],[url,'DELETE'],
    [`${base}/settings`,'GET'],[`${base}/settings`,'PUT'],[`${base}/settings`,'DELETE'],[url,'GET'],[`${url}/id`,'GET']]){
    const pre=await fetch(path,{method:'OPTIONS',headers:{origin,
      'Access-Control-Request-Method':method,'Access-Control-Request-Headers':'content-type,x-device-id'}});
    assert.equal(pre.status,204);
    assert.equal(pre.headers.get('access-control-allow-origin'),origin);
    assert.equal(pre.headers.get('access-control-allow-methods'),method);
    assert.match(pre.headers.get('access-control-allow-headers') ?? '',/x-device-id/i);
  }
  assert.equal((await fetch(url,{headers:{origin}})).status,401);
  const created=await fetch(url,{method:'POST',headers:{...headers,'content-type':'application/json'},
    body:JSON.stringify({train1Id:'DEMO-IN',train2Id:'DEMO-OUT',serviceDate:'2026-12-18',
      interchange:'DDU',walkMinutes:8,boardingBuffer:4,fixtureCase:'tight',requestId:randomUUID()})});
  assert.equal(created.status,201);
  const {watch}=await created.json();
  assert.equal(watch.verdict.score,73);
  const listing=await fetch(`${url}?limit=1`,{headers});
  assert.equal(listing.status,200);
  assert.deepEqual((await listing.json()).watches,[watch]);
  const opened=await fetch(`${url}/${watch.id}`,{headers});
  assert.equal(opened.status,200);
  assert.deepEqual((await opened.json()).watch,watch);
  const target=`${url}/${watch.id}`;
  const switched=await fetch(target+'/switch',{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify({train2Id:'DEMO-B'})});
  assert.equal(switched.status,200);
  const check=()=>fetch(target+'/recheck',{method:'POST',headers});
  const checked=await check();
  assert.equal(checked.status,200);
  assert.equal((await checked.json()).changed,false);
  const refused=await check();
  assert.equal(refused.status,429);
  assert.ok(Number(refused.headers.get('retry-after'))>0);
});
