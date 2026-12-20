import { providerKey } from './providerKey.ts';
import { recordSourceFailure, recordSourceSuccess } from './sourceTelemetry.ts';
import type { RouteCoordinates } from '../../packages/types/index.ts';
import { coordinates } from './osrm.ts';

const ttl = 6 * 60 * 60 * 1000;
const cached = new Map<string, { minutes: number; expires: number }>();
const pending = new Map<string, Promise<number | null>>();

async function request(pair: string, key: string): Promise<number | null> {
  const started = Date.now();
  try {
    const url = `https://route.mappls.com/route/dm/distance_matrix/driving/${pair}?rtype=0&region=ind&access_token=${encodeURIComponent(key)}`;
    const response = await fetch(url, {
      method: 'GET', signal: AbortSignal.timeout(8000), redirect: 'error',
    });
    if (response.status !== 200) {
      recordSourceFailure('mappls', `http_${response.status}`, Date.now() - started);
      return null;
    }
    const body = await response.json();
    if (body?.responseCode !== 200 || body.results?.code !== 'Ok') {
      recordSourceFailure('mappls', 'bad_envelope', Date.now() - started);
      return null;
    }
    const durations = body.results.durations;
    if (!Array.isArray(durations) || !Array.isArray(durations[0])) {
      recordSourceFailure('mappls', 'bad_envelope', Date.now() - started);
      return null;
    }
    const seconds = durations[0][1];
    if (typeof seconds !== 'number' || !Number.isFinite(seconds)) {
      recordSourceFailure('mappls', 'bad_envelope', Date.now() - started);
      return null;
    }
    const minutes = Math.round(seconds / 60);
    if (!Number.isSafeInteger(minutes) || minutes <= 0) {
      recordSourceFailure('mappls', 'invalid_duration', Date.now() - started);
      return null;
    }
    recordSourceSuccess('mappls', Date.now() - started);
    cached.set(pair, { minutes, expires: Date.now() + ttl });
    return minutes;
  } catch {
    // Provider errors can contain the token-bearing URL.
    recordSourceFailure('mappls', 'fetch_error', Date.now() - started);
    return null;
  }
}

export async function mapplsMinutes(input: RouteCoordinates): Promise<number | null> {
  const key = await providerKey('MAPPLS_API_KEY');
  if (!key) return null;
  const route = coordinates(input);
  if (!route) return null;
  const pair = `${route.originLng},${route.originLat};${route.destLng},${route.destLat}`;
  const now = Date.now();
  for (const [id, entry] of cached) if (entry.expires <= now) cached.delete(id);
  const hit = cached.get(pair);
  if (hit) return hit.minutes;
  const active = pending.get(pair);
  if (active) return active;
  const load = request(pair, key).finally(() => pending.delete(pair));
  pending.set(pair, load);
  return load;
}

export const routeUnavailable = 'Mappls could not confirm a driving time. Check the coordinates or select manual entry.';
