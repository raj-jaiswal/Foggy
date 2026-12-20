import { requestSignal } from './tickBudget.ts';
import { recordSourceFailure, recordSourceSuccess } from './sourceTelemetry.ts';
import type { RouteCoordinates } from '../../packages/types/index.ts';

const ttl = 6 * 60 * 60 * 1000;
const cached = new Map<string, {minutes:number; expires:number}>();
const pending = new Map<string, Promise<number | null>>();

function number(value:unknown, limit:number) {
  if (typeof value === 'string' && /^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value)) value = Number(value);
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit ? value : null;
}

export function coordinates(input:Record<string,unknown>): RouteCoordinates | null {
  const originLat = number(input.originLat,90);
  const originLng = number(input.originLng,180);
  const destLat = number(input.destLat,90);
  const destLng = number(input.destLng,180);
  if (originLat === null || originLng === null || destLat === null || destLng === null) return null;
  return {originLat,originLng,destLat,destLng};
}

async function request(pair:string) {
  const started = Date.now();
  try {
    const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${pair}?overview=false`,{
      method:'GET', signal:requestSignal(8000), redirect:'error',
    });
    if (res.status !== 200) {
      recordSourceFailure('osrm', `http_${res.status}`, Date.now() - started);
      return null;
    }
    const body = await res.json();
    if (body?.code !== 'Ok' || !Array.isArray(body.routes)) {
      recordSourceFailure('osrm', 'bad_envelope', Date.now() - started);
      return null;
    }
    const seconds = body.routes[0]?.duration;
    if (typeof seconds !== 'number' || !Number.isFinite(seconds)) {
      recordSourceFailure('osrm', 'bad_envelope', Date.now() - started);
      return null;
    }
    const minutes = Math.round(seconds / 60);
    if (!Number.isSafeInteger(minutes) || minutes <= 0) {
      recordSourceFailure('osrm', 'invalid_duration', Date.now() - started);
      return null;
    }
    recordSourceSuccess('osrm', Date.now() - started);
    cached.set(pair,{minutes,expires:Date.now()+ttl});
    return minutes;
  } catch {
    recordSourceFailure('osrm', 'fetch_error', Date.now() - started);
    return null;
  }
}

/** Direction matters. Cache only successful estimates and coalesce concurrent lookups. */
export async function osrmMinutes(input:RouteCoordinates):Promise<number | null> {
  const route = coordinates(input);
  if (!route) return null;
  const pair = `${route.originLng},${route.originLat};${route.destLng},${route.destLat}`;
  const now = Date.now();
  for (const [key,entry] of cached) if (entry.expires <= now) cached.delete(key);
  const hit = cached.get(pair);
  if (hit) return hit.minutes;
  const active = pending.get(pair);
  if (active) return active;
  const load = request(pair).finally(()=>pending.delete(pair));
  pending.set(pair,load);
  return load;
}

export const routeUnavailable = 'OSRM could not confirm a driving time. Check the coordinates or select manual entry.';
