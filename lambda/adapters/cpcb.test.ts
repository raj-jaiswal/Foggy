import assert from 'node:assert/strict';
import test from 'node:test';
delete process.env.OPENAQ_API_KEY;
import { createCpcb,groupStations } from './cpcb.ts';
import capture from '../fixtures/cpcb.json' with {type:'json'};
import { MemoryWatchStore } from '../storage/watchStore.ts';
import { route } from '../api/index.ts';

const {records}=capture;
function filtered(city:string) {
  const rows=records.filter(r=>r.city===city);
  return {...capture,records:rows,count:rows.length,total:rows.length};
}
const page=filtered('Patna');
process.env.DATA_GOV_IN_API_KEY='offline';
test('recorded CPCB page groups across rows and skips NA without guessing units',()=>{
  const groups=groupStations(records);
  assert.ok(groups);
  const first=groups.find(g=>g.name===records[0].station);
  assert.ok(first);
  assert.deepEqual(Object.fromEntries([...first.values].map(([key,r])=>[key,r.value])),{NH3:4,O3:29,'PM2.5':114});
  assert.deepEqual(first.values.get('NH3'),{name:'NH3',min:4,value:4,max:4});
  assert.equal(first.updatedAt,'2026-12-18T14:00:00+05:30');
  assert.equal(groups.reduce((n,g)=>n+g.values.size,0),records.filter(r=>r.avg_value!=='NA').length);
});

test('recording replay split across pages, coalesced calls, 15 minute expiry, live list and detail',async t=>{
  let now=Date.parse('2026-12-18T14:30:00+05:30');
  t.mock.method(Date,'now',()=>now);
  const offsets:number[]=[];
  t.mock.method(globalThis,'fetch',async(url:URL)=>{
    const offset=Number(url.searchParams.get('offset'));
    assert.equal(url.searchParams.has('filters[city]'),false);
    offsets.push(offset);
    const cityPage=filtered('Bhagalpur');
    return Response.json({...cityPage,offset,count:2,records:cityPage.records.slice(offset,offset+2)});
  });
  const read=createCpcb();
  const [{stations:list}]=await Promise.all([read('Bhagalpur'),read('Bhagalpur')]);
  assert.ok(list);
  assert.equal(list[0].age,'30 min ago');
  now+=899999;
  await read('Bhagalpur');
  assert.deepEqual(offsets,[0,2]);
  now++;
  await read('Bhagalpur');
  assert.deepEqual(offsets,[0,2,0,2]);
  now=0; // Expire the route singleton before the next test restores the real clock.
  process.env.DATA_MODE='live';
  const result=JSON.parse((await route({routeKey:'GET /air/stations',queryStringParameters:{city:"Bhagalpur",id:list[0].id}},new MemoryWatchStore())).body);
  assert.equal(result.source,'CPCB');
  assert.equal(result.stations.length,1);
  assert.equal(result.stations[0].aqi,null);
  assert.equal(result.stations[0].dominant,null);
  assert.deepEqual(result.stations[0].pollutants[0],{name:'NH3',min:4,value:4,max:4,subIndex:null,band:null});
});

test('a shared national download matches only the requested city across mixed pages',async t=>{
  const rows=[...page.records,...filtered('Bhagalpur').records];
  const offsets:number[]=[];
  t.mock.method(globalThis,'fetch',async(url:URL)=>{
    assert.equal(url.searchParams.has('filters[city]'),false);
    const offset=Number(url.searchParams.get('offset'));
    offsets.push(offset);
    const records=offset ? rows.slice(1) : rows.slice(0,1);
    return Response.json({...capture,records,offset,total:rows.length,count:records.length});
  });
  const read=createCpcb();
  const [patna,other]=await Promise.all([read(),read('Bhagalpur')]);
  assert.ok(patna.stations.length && other.stations.length);
  assert.deepEqual(patna.stations.map(s=>s.name),[...new Set(page.records.map(r=>r.station))]);
  assert.ok(other.stations.every(s=>filtered('Bhagalpur').records.some(r=>r.station===s.name)));
  assert.deepEqual(await read(' pAtNa '),patna);
  assert.deepEqual(await read('Bhagalpur'),other);
  assert.equal((await read('Mumbai')).reason,'no_records');
  assert.deepEqual(offsets,[0,1]);
});

test('empty city names the place without a national retry',async t=>{
  process.env.DATA_MODE='live';
  const spy=t.mock.method(globalThis,'fetch',async(url:URL)=>{
    assert.equal(url.searchParams.has('filters[city]'),false);
    return Response.json(filtered('Empty City'));
  });
  const result=JSON.parse((await route({routeKey:'GET /air/stations',queryStringParameters:{city:'Empty City'}},new MemoryWatchStore())).body);
  assert.equal(result.source,'unavailable');
  assert.equal(result.reason,'no_records');
  assert.deepEqual(result.stations,[]);
  assert.match(result.message,/Empty City/);
  assert.equal(spy.mock.callCount(),1);
});

test('no key, transport, HTTP, malformed JSON, bad status, incomplete pages or no usable readings abstain',async t=>{
  const read=createCpcb();
  let response=()=>Response.json(page);
  const spy=t.mock.method(globalThis,'fetch',async()=>response());
  process.env.DATA_GOV_IN_API_KEY=' ';
  assert.equal((await read()).reason,'missing_key');
  assert.equal(spy.mock.callCount(),0);
  process.env.DATA_GOV_IN_API_KEY='offline';
  for(const fail of [()=>{throw Error();},()=>new Response('',{status:429}),()=>new Response('{'),
    ...[{status:'error'},{total:9000},{offset:'1'},{records:[]},{count:1},{records:page.records.map(r=>({...r,avg_value:'?'}))}
    ].map(fields=>()=>Response.json({...page,...fields}))]){
    response=fail;
    assert.ok((await read()).reason);
  }
  response=()=>Response.json({...page,records:page.records.map(r=>({...r,city:null}))});
  assert.equal((await read()).reason,'city_mismatch');
});

const [co,ozone,solo]=page.records;
for (const field of ['min_value','avg_value','max_value']) {
  test(`non-numeric ${field} drops only the affected pollutant`,()=>{
    assert.deepEqual(groupStations([{...co,[field]:'?'},ozone]),groupStations([ozone]));
  });
}

test('missing fields and invalid timestamps skip only the malformed row',()=>{
  for(const bad of [{avg_value:undefined},{min_value:undefined},{station:''},{last_update:'invalid'},{pollutant_id:''}]){
    assert.deepEqual(groupStations([{...co,...bad},ozone]),groupStations([ozone]));
  }
});

test('duplicate pollutant keeps the first usable reading',()=>{
  const duplicate={...co,min_value:'1',avg_value:'2',max_value:'3'};
  assert.deepEqual(groupStations([co,duplicate,ozone]),groupStations([co,ozone]));
});

test('min above average or average above max drops just that pollutant',()=>{
  for(const bounds of [{min_value:'60'},{max_value:'58'}]){
    assert.deepEqual(groupStations([{...co,...bounds},ozone]),groupStations([ozone]));
  }
});

test('stations with no usable readings disappear, including the last station',()=>{
  const invalid={...solo,avg_value:'NA'};
  assert.deepEqual(groupStations([co,invalid]),groupStations([co]));
  assert.equal(groupStations([invalid]),null);
});

test('one bad record in the city preserves all stations with good readings',async t=>{
  const rows=[{...co,max_value:'NA'},...page.records.slice(1)];
  t.mock.method(globalThis,'fetch',async()=>Response.json({...page,records:rows}));
  const {stations}=await createCpcb()('Patna');
  assert.ok(stations);
  assert.deepEqual(stations.map(s=>s.name),[...new Set(page.records.map(r=>r.station))]);
  assert.deepEqual(stations[0].pollutants.map(p=>p.name),['O3']);
  assert.equal(stations.flatMap(s=>s.pollutants).length,rows.length-1);
});


test('second page gets a fresh timeout even after first signal expires',async t=>{
  const controllers:AbortController[]=[];
  const budgets:number[]=[];
  t.mock.method(AbortSignal,'timeout',(ms:number)=>{
    budgets.push(ms);
    const controller=new AbortController();
    controllers.push(controller);
    return controller.signal;
  });
  const signals:AbortSignal[]=[];
  t.mock.method(globalThis,'fetch',async(url:URL,{signal}:{signal:AbortSignal})=>{
    const offset=Number(url.searchParams.get('offset'));
    if (offset) controllers[1].abort();
    signals.push(signal);
    const rows=offset ? page.records.slice(1) : page.records.slice(0,1);
    return Response.json({...page,offset,records:rows,count:rows.length});
  });
  assert.ok((await createCpcb()()).stations.length);
  assert.deepEqual(budgets,[120000,25000,25000]);
  assert.equal(signals[0].aborted,true);
  assert.equal(signals[1].aborted,false);
});

test('unavailable endpoint reports and logs reasons without leaking request secrets',async t=>{
  process.env.DATA_MODE='live';
  const logs:unknown[]=[];
  t.mock.method(console,'warn',(...args:unknown[])=>logs.push(args));
  let response=()=>Response.json(page);
  t.mock.method(globalThis,'fetch',async()=>response());
  for(const [reason,fail] of [
    ['http_status',()=>new Response('',{status:503})],
    ['timeout',()=>{throw new DOMException('offline','TimeoutError');}],
    ['fetch_error',()=>{throw Error('offline');}],
    ['bad_envelope',()=>Response.json({...page,count:0})],
    ['no_usable_records',()=>Response.json({...page,records:page.records.map(r=>({...r,avg_value:'offline'}))})],
  ] as const){
    response=fail;
    const result=JSON.parse((await route({routeKey:'GET /air/stations'},new MemoryWatchStore())).body);
    assert.equal(result.source,'unavailable');
    assert.equal(result.reason,reason);
    assert.deepEqual(logs.at(-1),['CPCB unavailable',{reason}]);
  }
  assert.doesNotMatch(JSON.stringify(logs),/offline/);
});

test('only first rejected row logged, with known fields and redacted key',async t=>{
  const logs:unknown[]=[];
  t.mock.method(console,'warn',(...args:unknown[])=>logs.push(args));
  const rows=[{...co,min_value:'offline',extra:'private'}, {...ozone,max_value:'?'},solo];
  t.mock.method(globalThis,'fetch',async()=>Response.json({...page,total:3,count:3,records:rows}));
  assert.equal((await createCpcb()()).stations.length,1);
  assert.equal(logs.length,1);
  assert.match(JSON.stringify(logs),/redacted/);
  assert.match(JSON.stringify(logs),/Danapur/);
  assert.doesNotMatch(JSON.stringify(logs),/offline|private/);
});
