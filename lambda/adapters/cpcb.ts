import { composite } from '../core/aqi.ts';
import { providerKey } from './providerKey.ts';
import { recordSourceFailure, recordSourceSuccess } from './sourceTelemetry.ts';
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

type CityIndex = Map<string,unknown[]>;
async function download(key:string):Promise<CityIndex|Reason> {
  const rows:unknown[]=[];
  let total:number|undefined;
  const overall=AbortSignal.timeout(120000);
  for (let page=0;page<40;page++) {
    const signal=AbortSignal.any([overall,AbortSignal.timeout(25000)]);
    try {
      const url = new URL(resource);
      url.search = new URLSearchParams({'api-key':key,format:'json',limit:'200',offset:String(rows.length)}).toString();
      const res = await fetch(url,{signal,redirect:'error'});
      if (res.status!==200) return 'http_status';
      const data=await res.json();
      if (page===0 && data?.status==='ok' && data.total===0 && data.count===0 &&
          String(data.offset)==='0' && Array.isArray(data.records) && !data.records.length) return 'no_records';
      if (data?.status!=='ok' || !Number.isSafeInteger(data.total) || data.total<1 || data.total>8000 ||
        (total!==undefined && total!==data.total) || String(data.offset)!==String(rows.length) ||
        !Array.isArray(data.records) || !data.records.length || data.count!==data.records.length ||
        data.count>200 || rows.length+data.count>data.total) return 'bad_envelope';
      total=data.total;
      rows.push(...data.records);
      if (rows.length===total) {
        const cities:CityIndex=new Map();
        for (const row of rows) {
          const city=(row as {city?:unknown})?.city;
          if (typeof city!=='string' || !city.trim()) return 'city_mismatch';
          const slug=city.trim().toLowerCase();
          const local=cities.get(slug) ?? [];
          local.push(row);
          cities.set(slug,local);
        }
        return cities;
      }
    } catch (e) {
      if (signal.aborted || (e instanceof Error && ['TimeoutError','AbortError'].includes(e.name))) return 'timeout';
      return e instanceof SyntaxError ? 'bad_envelope' : 'fetch_error';
    }
  }
  return 'page_limit';
}

function unavailable(reason:Reason, latencyMs: number | null = null, countCall = true) {
  console.warn('CPCB unavailable',{reason});
  recordSourceFailure('cpcb', reason, latencyMs, countCall);
  return {reason,stations:[]};
}

export function createCpcb() {
  // All cities share the same bounded national download, including concurrent lookups.
  let cache:{expires:number;cities:CityIndex}|undefined;
  let pending:Promise<CityIndex|Reason>|undefined;
  return async (requestedCity='Patna') => {
    const slug=(requestedCity.trim() || 'Patna').toLowerCase();
    const key = await providerKey('DATA_GOV_IN_API_KEY');
    if (!key) return unavailable('missing_key', null, false);
    if (!cache || Date.now()>=cache.expires) {
      const started = Date.now();
      pending ??= download(key).finally(()=>{pending=undefined;});
      const cities=await pending;
      const elapsed = Date.now() - started;
      if (typeof cities==='string') return unavailable(cities, elapsed, true);
      recordSourceSuccess('cpcb', elapsed, true);
      cache={expires:Date.now()+900000,cities};
    }
    const rows=cache.cities.get(slug);
    if (!rows) return unavailable('no_records', null, false);
    const groups=groupStations(rows,(row,rule)=>logDrop(row,rule,key));
    if (!groups) {
      if (cache.cities.size===1) cache=undefined;
      return unavailable('no_usable_records', null, false);
    }
    const now=Date.now();
    const stations=groups.map(({values,...station})=>{
      const elapsed=now-Date.parse(station.updatedAt);
      const minutes=Math.floor(elapsed/60000);
      return {...station,scale:'CPCB' as const,stale:elapsed>7200000,
        age:minutes<0?'Age unavailable':`${minutes} min ago`,
        // avg_value lacks units and an averaging period. Keep it visible, without assigning an index.
        ...composite([...values.values()])};
    });
    return {stations,reason:undefined};
  };
}

export const cpcbStations = createCpcb();

