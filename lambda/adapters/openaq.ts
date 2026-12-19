import { providerKey } from './providerKey.ts';
import type { OpenAQStation } from '../../packages/types/fixtureViews.ts';

const endpoint = 'https://api.openaq.org/v3/locations';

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

function eligible(location: Location) {
  const { id, name, distance, provider, owner, sensors } = location;
  return Number.isSafeInteger(id) && id > 0 && text(name) && text(provider?.name) &&
    text(owner?.name) && Number.isFinite(distance) && distance >= 0 &&
    sensors.some(s => s.parameter.name === 'pm25');
}

async function latest(location: Location, key: string): Promise<OpenAQStation | null> {
  const sensors = location.sensors.filter(s => s.parameter.name === 'pm25');
  const { id, name, distance, provider, owner } = location;
  const rows = await get(`/${id}/latest`, key);
  let pm25: OpenAQStation['pm25'] | undefined;
  for (const item of rows) {
    const row = item as { sensorsId:number; value:number; datetime:{local:string} };
    const sensor = sensors.find(s => Number.isSafeInteger(s.id) && s.id === row?.sensorsId);
    if (!sensor) continue;
    const time = row.datetime?.local;
    if (!text(sensor.parameter.units) || !Number.isFinite(row.value) || row.value < 0 ||
        !text(time) || !/(Z|[+-]\d\d:\d\d)$/.test(time) || !Number.isFinite(Date.parse(time))) continue;
    if (!pm25 || Date.parse(time) > Date.parse(pm25.time)) {
      pm25 = { value: row.value, unit: sensor.parameter.units, time };
    }
  }
  return pm25 ? { id: String(id), name, distanceMeters: distance, provider: provider.name, owner: owner.name, pm25 } : null;
}

async function request(lat: number, lng: number, stationId: string | undefined, key: string) {
  try {
    // meta.found may be a string. Only process the locations in this bounded page.
    const locations = await get(`?coordinates=${lat},${lng}&radius=25000&limit=10`, key) as Location[];
    if (locations.length > 10) return null;
    const valid = locations.filter(eligible);
    const selected = stationId === undefined
      ? valid.sort((a, b) => a.distance - b.distance).slice(0, 3)
      : valid.filter(l => String(l.id) === stationId).slice(0, 1);
    const results = await Promise.all(selected.map(l => latest(l, key).catch(() => null)));
    const stations = results.filter(s => s !== null);
    return stations.length ? stations : null;
  } catch {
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
