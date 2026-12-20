import assert from 'node:assert/strict';
import test from 'node:test';
import { route } from '../api/index.ts';
import { liveForecast } from './openMeteo.ts';
import { openaqStations } from './openaq.ts';

// Recorded Patna response excerpts. Keep the PM2.5 sensor and a different sensor that appears first.
const locations = {
  "meta": {
    "name": "openaq-api",
    "website": "/",
    "page": 1,
    "limit": 10,
    "found": 7
  },
  "results": [
    {
      "id": 5652,
      "name": "IGSC Planetarium Complex, Patna - BSPCB",
      "owner": {
        "id": 8531,
        "name": "Bihar State Pollution Control Board"
      },
      "provider": {
        "id": 168,
        "name": "CPCB"
      },
      "distance": 0,
      "coordinates": {
        "latitude": 25.5941,
        "longitude": 85.1376
      },
      "sensors": [
        {
          "id": 12235337,
          "name": "pm25 µg/m³",
          "parameter": {
            "id": 2,
            "name": "pm25",
            "units": "µg/m³",
            "displayName": "PM2.5"
          }
        },
        {
          "id": 12235338,
          "name": "relativehumidity %",
          "parameter": {
            "id": 98,
            "name": "relativehumidity",
            "units": "%",
            "displayName": "RH"
          }
        }
      ]
    }
  ]
};
const latest = {
  "meta": {
    "name": "openaq-api",
    "website": "/",
    "page": 1,
    "limit": 100,
    "found": 11
  },
  "results": [
    {
      "datetime": {
        "utc": "2026-12-18T18:00:00Z",
        "local": "2026-12-18T23:30:00+05:30"
      },
      "value": 52,
      "coordinates": {
        "latitude": 25.5941,
        "longitude": 85.1376
      },
      "sensorsId": 12235338,
      "locationsId": 5652
    },
    {
      "datetime": {
        "utc": "2026-12-18T18:00:00Z",
        "local": "2026-12-18T23:30:00+05:30"
      },
      "value": 60,
      "coordinates": {
        "latitude": 25.5941,
        "longitude": 85.1376
      },
      "sensorsId": 12235337,
      "locationsId": 5652
    }
  ]
};
const base = 'https://api.openaq.org/v3/locations';
const lookup = () => openaqStations(25.5941,85.1376);
process.env.OPENAQ_API_KEY = ' offline ';

test('recorded Patna sensor join uses pm25, ignoring unrelated IDs and damaged display labels',async t=>{
  t.mock.method(Date,'now',()=>Date.parse('2026-12-20T00:00Z'));
  const calls:string[]=[];
  const search=structuredClone(locations);
  const sensor=search.results[0].sensors.find(s=>s.parameter.name==='pm25');
  assert.ok(sensor);
  sensor.parameter.displayName='?';
  t.mock.method(globalThis,'fetch',async (url:string,init:RequestInit)=>{
    if (new Headers(init.headers).get('X-API-Key')==='offline') calls.push(url);
    return Response.json(url.includes('/latest')
      ? {...latest,results:[{...latest.results[0],sensorsId:999999,value:999},...latest.results]}
      : {...search,meta:{found:'>2'}});
  });
  const result=await lookup();
  assert.deepEqual(calls,[`${base}?coordinates=25.5941,85.1376&radius=25000&limit=10`,`${base}/5652/latest`]);
  assert.deepEqual(result,[{
    id:'5652',name:locations.results[0].name,distanceMeters:0,provider:'CPCB',
    owner:'Bihar State Pollution Control Board',
    aqi:null,aqiAt:null,dominant:null,band:'AQI unavailable',updatedAt:'2026-12-18T23:30:00+05:30',
    pollutants:[{name:'PM2.5',value:60,unit:'\u00b5g/m\u00b3',time:'2026-12-18T23:30:00+05:30',
      hours:undefined,subIndex:null,band:null}],
    pm25:{value:60,unit:'\u00b5g/m\u00b3',time:'2026-12-18T23:30:00+05:30'},
  }]);
});

test('locations without a supported sensor are skipped before latest requests',async t=>{
  t.mock.method(Date,'now',()=>Date.parse('2026-12-20T00:00Z'));
  const place=locations.results[0];
  const other={...place,id:1,sensors:place.sensors.filter(s=>s.parameter.name!=='pm25')};
  const spy=t.mock.method(globalThis,'fetch',async(url:string)=>Response.json(
    url.includes('/latest') ? latest : {results:[other,...locations.results]}));
  assert.equal((await openaqStations(25.6,85.1))?.length,1);
  assert.equal(spy.mock.callCount(),2);
  t.mock.method(globalThis,'fetch',async()=>Response.json({results:[other]}));
  assert.equal(await openaqStations(25.61,85.1),null);
});

test('missing or blank OpenAQ key makes no requests',async t=>{
  t.after(()=>{process.env.OPENAQ_API_KEY='offline';});
  const spy=t.mock.method(globalThis,'fetch',async()=>Response.json(locations));
  delete process.env.OPENAQ_API_KEY;
  assert.equal(await lookup(),null);
  process.env.OPENAQ_API_KEY=' ';
  assert.equal(await lookup(),null);
  assert.equal(spy.mock.callCount(),0);
});

test('429, malformed responses and unmatched latest rows return null',async t=>{
  let reply=()=>new Response(null,{status:429});
  t.mock.method(globalThis,'fetch',async()=>reply());
  assert.equal(await openaqStations(25.62,85.1),null);
  reply=()=>new Response('{');
  assert.equal(await openaqStations(25.62,85.1),null);
  for (const response of [new Response(null,{status:429}),Response.json({results:[{sensorsId:123}]})]) {
    let first=true;
    reply=()=>{if (!first) return response; first=false; return Response.json(locations);};
    assert.equal(await openaqStations(25.62,85.1),null);
  }
});

test('only empty live CPCB data triggers OpenAQ for list and detail',async t=>{
  process.env.DATA_GOV_IN_API_KEY='offline';
  const api=async(city:string,id?:string)=>JSON.parse((await route({
    routeKey:'GET /air/stations',queryStringParameters:{city,...(id?{id}:{})},
  },null)).body);
  const spy=t.mock.method(globalThis,'fetch',async(input:URL|string)=>{
    const url=new URL(input);
    if (url.hostname==='api.openaq.org') return Response.json(url.pathname.endsWith('/latest')?latest:locations);
    assert.equal(url.searchParams.has('filters[city]'),false);
    const city='Delhi';
    const records=[{country:'India',state:'Delhi',city,station:'Test',last_update:'18-12-2026 14:00:00',
      pollutant_id:'PM2.5',min_value:'1',avg_value:'2',max_value:'3'}];
    return Response.json({status:'ok',count:records.length,total:records.length,offset:0,records});
  });
  process.env.DATA_MODE='fixtures';
  assert.equal((await api('Patna')).source,'synthetic fixture');
  assert.equal(spy.mock.callCount(),0);
  process.env.DATA_MODE='live';
  assert.equal((await api('Delhi','unknown')).source,'CPCB');
  assert.equal(spy.mock.callCount(),1);
  const list=await api('Patna');
  assert.equal(list.source,'openaq');
  const detail=await api('Patna','5652');
  assert.deepEqual(detail.stations,list.stations);
  assert.equal(detail.stations[0].pm25.value,60);
});

test('identical OpenAQ lookups share work and expire after fifteen minutes', async t => {
  let now = Date.parse('2026-12-20T00:00Z');
  t.mock.method(Date, 'now', () => now);
  const spy = t.mock.method(globalThis, 'fetch', async (url: string) =>
    Response.json(url.endsWith('/latest') ? latest : locations));
  const read = () => openaqStations(25.63, 85.1);
  const [first, concurrent] = await Promise.all([read(), read()]);
  assert.equal(first?.length, 1);
  assert.deepEqual(concurrent, first);
  now += 899999;
  assert.deepEqual(await read(), first);
  assert.equal(spy.mock.callCount(), 2);
  now++;
  assert.deepEqual(await read(), first);
  assert.equal(spy.mock.callCount(), 4);
});

// Synthetic hourly history paired with the recorded latest response.
const clock=Date.parse('2026-12-18T18:00:00Z');
function hours(name:string,unit:string,count:number,value:number) {
  const utc=(i:number)=>new Date(clock-i*3600000).toISOString();
  return Array.from({length:count},(_,i)=>({value,parameter:{name,units:unit},
    period:{datetimeFrom:{utc:utc(i+1)},datetimeTo:{utc:utc(i)}}}));
}

test('20 of 24 particle hours and 6 of 8 CO hours score; thin and ppb readings stay unscored',async t=>{
  t.mock.method(Date,'now',()=>clock);
  const sensors=['pm25','co','pm10','o3'].map((name,id)=>({id:id+1,parameter:{name,units:id===3?'ppb':'ug/m3'}}));
  const pm=hours('pm25','ug/m3',24,29);
  pm[0].value=49;
  const sparse=pm.filter((_,i)=>![2,7,13,19].includes(i));
  const history=[[...sparse,pm[0],{...pm[2],coverage:{percentCoverage:75}}],
    hours('co','ug/m3',7,10000).slice(1),hours('pm10','ug/m3',15,350)];
  t.mock.method(globalThis,'fetch',async(url:string)=>{
    if(url.endsWith('/latest')) return Response.json({results:sensors.map(s=>({...latest.results[1],sensorsId:s.id}))});
    if(url.includes('/hours?')) return Response.json({results:history[Number(url.split('/')[5])-1]});
    return Response.json({results:[{...nearby(91,10),sensors}]});
  });
  const station=(await openaqStations(25.72,85.1))?.[0];
  assert.equal(station?.aqi,200);
  assert.equal(station.dominant,'CO');
  assert.equal(station.aqiAt,new Date(clock).toISOString());
  assert.equal(station.band,'Moderate');
  assert.deepEqual(station.pollutants.map(p=>p.subIndex),[50,200,null,null]);
  assert.deepEqual(station.pollutants.slice(0,2).map(p=>[p.value,p.hours,p.requiredHours]),[[30,20,24],[10,6,8]]);
});

test('a fresh station observation keeps its older qualifying average in the fog score',async t=>{
  t.mock.method(Date,'now',()=>clock+2.5*3600000);
  const pm=hours('pm25','ug/m3',24,60);
  const rows=[{...pm[0],coverage:{percentCoverage:50}},...pm.slice(1,21)];
  t.mock.method(globalThis,'fetch',async(url:string)=>{
    if(url.endsWith('/latest')) return Response.json(latest);
    if(url.includes('/hours?')) return Response.json({results:rows});
    if(url.includes('api.open-meteo.com')) return Response.json({timezone:'Asia/Kolkata',utc_offset_seconds:19800,
      hourly_units:{visibility:'m'},hourly:{time:['2026-12-19T02:00'],visibility:[6000]}});
    return Response.json(locations);
  });
  const station=(await openaqStations(25.75,85.1))?.[0];
  assert.deepEqual([station?.aqi,station?.pollutants[0].hours],[100,20]);
  assert.equal((await liveForecast({lat:25.75,lng:85.1,label:'Test'}))?.score,95);
});

test('live fog score uses the closest fresh composite, skipping stale reports and falling back to null',async t=>{
  t.mock.method(Date,'now',()=>clock);
  const place={lat:25.71,lng:85.2,label:'Test'};
  const sensor=(id:number)=>({id,parameter:{name:'pm25',units:'ug/m3'}});
  t.mock.method(globalThis,'fetch',async(url:string)=>{
    if(url.includes('api.open-meteo.com')) return Response.json({timezone:'Asia/Kolkata',utc_offset_seconds:19800,
      hourly_units:{visibility:'m'},hourly:{time:['2026-12-18T23:00'],visibility:[6000]}});
    const id=Number(url.split('/')[5]);
    if(url.endsWith('/latest')) return Response.json({results:[{...latest.results[1],sensorsId:id,
      datetime:{local:new Date(clock-(id===1?4:0)*3600000).toISOString()}}]});
    if(url.includes('/hours?')) return Response.json({results:hours('pm25','ug/m3',24,id===2?120:500)});
    const ids=url.includes('25.71,')?[3,1,2]:[1];
    return Response.json({results:ids.map(i=>({...nearby(i,i*10),sensors:[sensor(i)]}))});
  });
  const withAir=await liveForecast(place);
  assert.equal(withAir?.score,82);
  assert.match(withAir.reading.note ?? '',/AQI 300/);
  const withoutAir=await liveForecast({...place,lat:25.73});
  assert.equal(withoutAir?.score,100);
  assert.match(withoutAir.reading.note ?? '',/No fresh station AQI/);
});

function nearby(id: number, distance: number) {
  return { ...locations.results[0], id, distance };
}

test('a failed latest response drops only its location', async t => {
  const results = [nearby(1, 10), nearby(2, 20), nearby(3, 30)];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith('/2/latest')) return new Response(null, { status: 429 });
    return Response.json(url.endsWith('/latest') ? latest : { results });
  });
  const stations = await openaqStations(25.64, 85.1);
  assert.deepEqual(stations?.map(s => s.id), ['1', '3']);
});

test('list fetches only the nearest three eligible locations and detail can select a farther one', async t => {
  const results = [nearby(4, 40), { ...nearby(5, 1), sensors: [] }, nearby(2, 20), nearby(3, 30), nearby(1, 10)];
  const calls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (!url.endsWith('/latest')) return Response.json({ results });
    calls.push(url.slice(base.length));
    return Response.json(latest);
  });
  const list = await openaqStations(25.65, 85.1);
  assert.deepEqual(list?.map(s => s.id), ['1', '2', '3']);
  assert.deepEqual(calls, ['/1/latest', '/2/latest', '/3/latest']);
  const detail = await openaqStations(25.65, 85.1, '4');
  assert.deepEqual(detail?.map(s => s.id), ['4']);
  assert.deepEqual(calls.slice(3), ['/4/latest']);
});
