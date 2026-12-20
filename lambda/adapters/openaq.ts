import { averagingHours, composite, massUnit } from '../core/aqi.ts';
import { providerKey } from './providerKey.ts';
import { recordSourceFailure, recordSourceSuccess } from './sourceTelemetry.ts';
import type { OpenAQStation } from '../../packages/types/fixtureViews.ts';

const endpoint = 'https://api.openaq.org/v3';

const ttl = 15 * 60 * 1000;
const cached = new Map<string, { stations: OpenAQStation[]; expires: number }>();
const pending = new Map<string, Promise<OpenAQStation[] | null>>();

async function get(path: string, key: string) {
  const response = await fetch(endpoint + path, {
    method: 'GET', headers: { 'X-API-Key': key }, signal: AbortSignal.timeout(8000), redirect: 'error',
  });
  if (response.status !== 200) throw new Error('OpenAQ unavailable');
  const body = await response.json();
  if (!Array.isArray(body?.results)) throw new Error('Invalid OpenAQ response');
  return body.results as unknown[];
}

function text(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

type Location = {
  id: number; name: string; distance: number; provider: {name:string}; owner: {name:string};
  sensors: {id:number; parameter:{name:string; units:string}}[];
};

const names = new Map(Object.entries({pm25:'PM2.5',pm10:'PM10',no2:'NO2',so2:'SO2',co:'CO',o3:'O3'}));
const hour = 3600000;
type Sensor = Location['sensors'][number];
type Sample = {sensor:Sensor; name:string; time:string; value:number; unit:string};
type Hour = {
  value:number; parameter:{name:string;units:string};
  period:{datetimeFrom:{utc:string};datetimeTo:{utc:string}};
  coverage?:{percentCoverage?:number};
};

// OpenAQ /hours reports one interval per record. A latest observation alone is never an average.
async function average(sample:Sample,key:string) {
  const {sensor,name,time}=sample;
  const hours=averagingHours(name);
  const end=Date.parse(time);
  const age=Date.now()-end;
  if (age<0 || age>3*hour || !massUnit(sample.unit)) return null;
  const params=new URLSearchParams({datetime_from:new Date(end-(hours+1)*hour).toISOString(),
    datetime_to:new Date(end).toISOString(),limit:String(hours+2)});
  const rows=await get(`/sensors/${sensor.id}/hours?${params}`,key) as Hour[];
  const values=new Map<number,number>();
  const unit=name==='CO' ? 'mg/m³' : 'µg/m³';
  for (const row of rows) {
    const start=Date.parse(row?.period?.datetimeFrom?.utc);
    const stop=Date.parse(row?.period?.datetimeTo?.utc);
    if (stop-start!==hour || stop>end || stop<=end-hours*hour || values.has(stop)) continue;
    const reported=massUnit(row.parameter?.units);
    if (!reported || row.parameter.name!==sensor.parameter.name ||
        !Number.isFinite(row.value) || row.value<0 || (row.coverage?.percentCoverage ?? 100)<100) continue;
    values.set(stop,row.value*(reported===unit ? 1 : name==='CO' ? 0.001 : 1000));
  }
  const last=Math.max(...values.keys());
  // Keep the last completed hour separate from the station's latest observation.
  if (!values.size) return null;
  let sum=0;
  let used=0;
  for (let i=0;i<hours;i++) {
    const value=values.get(last-i*hour);
    if (value===undefined) continue;
    sum+=value;
    used++;
  }
  return {name,value:sum/used,unit,hours:used,requiredHours:hours,time:new Date(last).toISOString()};
}

function eligible(location: Location) {
  const { id, name, distance, provider, owner, sensors } = location;
  return Number.isSafeInteger(id) && id > 0 && text(name) && text(provider?.name) &&
    text(owner?.name) && Number.isFinite(distance) && distance >= 0 &&
    Array.isArray(sensors) && sensors.some(s => names.has(s?.parameter?.name));
}

async function latest(location: Location, key: string): Promise<OpenAQStation | null> {
  const { id, name, distance, provider, owner } = location;
  const rows = await get(`/locations/${id}/latest`, key);
  const samples=new Map<string,Sample>();
  for (const item of rows) {
    const row = item as { sensorsId:number; value:number; datetime:{local:string} };
    const sensor = location.sensors.find(s => Number.isSafeInteger(s?.id) && s.id === row?.sensorsId);
    const pollutant = names.get(sensor?.parameter?.name ?? '');
    const time = row?.datetime?.local;
    if (!sensor || !pollutant || !text(sensor.parameter.units) || !Number.isFinite(row.value) || row.value < 0 ||
        !text(time) || !/(Z|[+-]\d\d:\d\d)$/.test(time) || !Number.isFinite(Date.parse(time))) continue;
    const prior=samples.get(pollutant);
    if (!prior || Date.parse(time)>Date.parse(prior.time)) {
      samples.set(pollutant,{sensor,name:pollutant,time,value:row.value,unit:sensor.parameter.units});
    }
  }
  if (!samples.size) return null;
  const ordered=[...samples.values()].sort((a,b)=>Date.parse(b.time)-Date.parse(a.time));
  const readings=await Promise.all(ordered.map(async sample=>{
    const mean=await average(sample,key).catch(()=>null);
    return mean ?? {name:sample.name,value:sample.value,unit:sample.unit,time:sample.time,hours:undefined};
  }));
  const index=composite(readings);
  const times=index.pollutants.filter(p=>p.subIndex!==null).map(p=>Date.parse(p.time));
  const pm=samples.get('PM2.5');
  return { id:String(id),name,distanceMeters:distance,provider:provider.name,owner:owner.name,
    updatedAt:ordered[0].time,aqiAt:times.length ? new Date(Math.max(...times)).toISOString() : null,
    ...(pm && {pm25:{value:pm.value,unit:pm.unit,time:pm.time}}),...index };
}

async function request(lat: number, lng: number, stationId: string | undefined, key: string) {
  const started = Date.now();
  try {
    // meta.found may be a string. Only process the locations in this bounded page.
    const locations = await get(`/locations?coordinates=${lat},${lng}&radius=25000&limit=10`, key) as Location[];
    if (locations.length > 10) {
      recordSourceFailure('openaq', 'bad_envelope', Date.now() - started);
      return null;
    }
    const valid = locations.filter(eligible);
    const selected = stationId === undefined
      ? valid.sort((a, b) => a.distance - b.distance).slice(0, 3)
      : valid.filter(l => String(l.id) === stationId).slice(0, 1);
    const results = await Promise.all(selected.map(l => latest(l, key).catch(() => null)));
    const stations = results.filter(s => s !== null);
    if (stations.length) recordSourceSuccess('openaq', Date.now() - started);
    else recordSourceFailure('openaq', 'no_records', Date.now() - started);
    return stations.length ? stations : null;
  } catch {
    recordSourceFailure('openaq', 'fetch_error', Date.now() - started);
    return null;
  }
}

export async function openaqStations(lat: number, lng: number, stationId?: string): Promise<OpenAQStation[] | null> {
  const key = await providerKey('OPENAQ_API_KEY');
  if (!key || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat)>90 || Math.abs(lng)>180) return null;
  const id = JSON.stringify([lat, lng, stationId]);
  const now = Date.now();
  for (const [k, entry] of cached) if (entry.expires <= now) cached.delete(k);
  const hit = cached.get(id);
  if (hit) return hit.stations;
  const active = pending.get(id);
  if (active) return active;
  const load = request(lat, lng, stationId, key).then(stations => {
    if (stations) cached.set(id, { stations, expires: Date.now() + ttl });
    return stations;
  }).finally(() => pending.delete(id));
  pending.set(id, load);
  return load;
}
