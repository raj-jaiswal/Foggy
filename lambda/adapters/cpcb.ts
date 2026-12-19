import { providerKey } from './providerKey.ts';
import type { StationData } from '../../packages/types/fixtureViews.ts';
type Reason = NonNullable<StationData['reason']>;
import { createHash } from 'node:crypto';
type Reading = {name:string;value:number;min:number;max:number};

const resource = 'https://api.data.gov.in/resource/3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69';
type Group = {id:string;name:string;updatedAt:string;values:Map<string,Reading>};

function timestamp(text:string) {
  const m = /^(\d\d)-(\d\d)-(\d{4}) (\d\d:\d\d:\d\d)$/.exec(text);
  if (!m) return null;
  const local = `${m[3]}-${m[2]}-${m[1]}T${m[4]}`;
  const ms = Date.parse(`${local}Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().startsWith(local) ? `${local}+05:30` : null;
}

function addRecord(groups:Map<string,Group>,item:unknown) {
  if (!item || typeof item !== 'object') return 'invalid_record';
  const r = item as Record<string,string>;
  const keys = ['country','state','city','station','last_update','pollutant_id','avg_value','min_value','max_value'];
  if (keys.some(k=>typeof r[k] !== 'string' || !r[k].trim())) return 'missing_field';
  const name = r.pollutant_id === 'OZONE' ? 'O3' : r.pollutant_id;
  const updatedAt = timestamp(r.last_update);
  if (!updatedAt) return 'invalid_timestamp';
  const id = createHash('sha256').update(JSON.stringify([r.country,r.state,r.city,r.station])).digest('hex').slice(0,24);
  const group = groups.get(id) ?? {id,name:r.station,updatedAt,values:new Map<string,Reading>()};
  if (group.updatedAt !== updatedAt) return 'timestamp_mismatch';
  const fields=[r.min_value,r.avg_value,r.max_value];
  if (!fields.every(s=>/^\d+(\.\d+)?$/.test(s) && Number.isFinite(Number(s)))) return 'invalid_value';
  const [min,value,max]=fields.map(Number);
  if (group.values.has(name) || min>value || value>max) return 'duplicate_or_range';
  group.values.set(name,{name,min,value,max});
  groups.set(id,group);
}

export function groupStations(records:unknown[],onDrop?:(record:unknown,rule:string)=>void) {
  const groups=new Map<string,Group>();
  for (const record of records) {
    const rule=addRecord(groups,record);
    if (rule && onDrop) {
      onDrop(record,rule);
      onDrop=undefined;
    }
  }
  return groups.size ? [...groups.values()] : null;
}

function logDrop(record:unknown,rule:string,key:string) {
  // Only log known data fields. Never emit provider errors, URLs, headers or extra fields.
  const safe:Record<string,string>={};
  for (const field of ['country','state','city','station','last_update','pollutant_id','min_value','avg_value','max_value']) {
    const value=(record as Record<string,unknown>)?.[field];
    if (typeof value==='string') {
      safe[field]=value.includes(key) || value.includes(encodeURIComponent(key)) ? '[redacted]' : value.slice(0,160);
    }
  }
  console.warn('CPCB first dropped record',{rule,record:safe});
}

async function download(key:string,city:string):Promise<Group[]|Reason> {
  const rows:unknown[]=[];
  let total:number|undefined;
  const overall=AbortSignal.timeout(120000);
  for (let page=0;page<40;page++) {
    const signal=AbortSignal.any([overall,AbortSignal.timeout(25000)]);
    try {
      const url = new URL(resource);
      url.search = new URLSearchParams({'api-key':key,format:'json','filters[city]':city,limit:'200',offset:String(rows.length)}).toString();
      const res = await fetch(url,{signal,redirect:'error'});
      if (res.status!==200) return 'http_status';
      const data=await res.json();
      if (page===0 && data?.status==='ok' && data.total===0 && data.count===0 &&
          String(data.offset)==='0' && Array.isArray(data.records) && !data.records.length) return 'no_records';
      if (data?.status!=='ok' || !Number.isSafeInteger(data.total) || data.total<1 || data.total>8000 ||
        (total!==undefined && total!==data.total) || String(data.offset)!==String(rows.length) ||
        !Array.isArray(data.records) || !data.records.length || data.count!==data.records.length ||
        data.count>200 || rows.length+data.count>data.total) return 'bad_envelope';
      if (data.records.some((r:{city?:string})=>typeof r?.city!=='string' ||
        r.city.trim().toLowerCase()!==city.toLowerCase())) return 'city_mismatch';
      total=data.total;
      rows.push(...data.records);
      if (rows.length===total) return groupStations(rows,(row,rule)=>logDrop(row,rule,key)) ?? 'no_usable_records';
    } catch (e) {
      if (signal.aborted || (e instanceof Error && ['TimeoutError','AbortError'].includes(e.name))) return 'timeout';
      return e instanceof SyntaxError ? 'bad_envelope' : 'fetch_error';
    }
  }
  return 'page_limit';
}

function unavailable(reason:Reason) {
  console.warn('CPCB unavailable',{reason});
  return {reason,stations:[]};
}

export function createCpcb() {
  const cache=new Map<string,{expires:number;groups:Group[]}>();
  const pending=new Map<string,Promise<Group[]|Reason>>();
  return async (requestedCity='Patna') => {
    const city=requestedCity.trim() || 'Patna';
    const slug=city.toLowerCase();
    const key = await providerKey('DATA_GOV_IN_API_KEY');
    if (!key) return unavailable('missing_key');
    for (const [name,entry] of cache) if (Date.now()>=entry.expires) cache.delete(name);
    let groups=cache.get(slug)?.groups;
    if (!groups) {
      const request=pending.get(slug) ?? download(key,city).finally(()=>pending.delete(slug));
      pending.set(slug,request);
      const result=await request;
      if (typeof result==='string') return unavailable(result);
      groups=result;
      cache.set(slug,{expires:Date.now()+900000,groups});
    }
    const now=Date.now();
    const stations=groups.map(({values,...station})=>{
      const elapsed=now-Date.parse(station.updatedAt);
      const minutes=Math.floor(elapsed/60000);
      return {...station,scale:'CPCB' as const,stale:elapsed>7200000,
        age:minutes<0?'Age unavailable':`${minutes} min ago`,
        pollutants:[...values.values()],
        // The recorded avg_value carries neither concentration units nor an index flag.
        aqi:null,band:"AQI unavailable",dominant:null};
    });
    return {stations,reason:undefined};
  };
}

export const cpcbStations = createCpcb();

