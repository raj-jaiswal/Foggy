import { toIstIso } from '../core/fogBand.js';
import type { Reading } from '../core/types.js';
import { fetchWithRetry, makeNullReading, type AdapterContext } from './fixtures.js';

export interface OpenMeteoAirRaw {
  latitude: number;
  longitude: number;
  hourly: {
    time: string[];
    pm2_5?: (number | null)[];
    pm10?: (number | null)[];
    carbon_monoxide?: (number | null)[];
    nitrogen_dioxide?: (number | null)[];
    sulphur_dioxide?: (number | null)[];
    ozone?: (number | null)[];
    us_aqi?: (number | null)[];
    european_aqi?: (number | null)[];
  };
}

export interface OpenMeteoAirPoint {
  t: string;
  usAqi: number | null;
  pm25: number | null;
  pm10: number | null;
}

export interface OpenMeteoAirResult {
  hourly: OpenMeteoAirPoint[];
  reading: Reading<number>;
}

const AIR_FRESH_MS = 180 * 60_000;
const AIR_TTL_SEC = 20 * 60;

function ensureIstOffset(t: string): string {
  if (/([+-]\d{2}:\d{2}|Z)$/.test(t)) return t;
  return t.length === 16 ? `${t}:00+05:30` : `${t}+05:30`;
}

function normalizeOpenMeteoAir(
  raw: OpenMeteoAirRaw,
  fetchedAt: string,
  stale: boolean,
  source: 'open-meteo-air' | 'fixture',
  now: Date
): OpenMeteoAirResult {
  const times = raw.hourly?.time ?? [];
  const aqiArr = raw.hourly?.us_aqi ?? [];
  const pm25Arr = raw.hourly?.pm2_5 ?? [];
  const pm10Arr = raw.hourly?.pm10 ?? [];

  const hourly: OpenMeteoAirPoint[] = times.map((t, i) => ({
    t: ensureIstOffset(t),
    usAqi: aqiArr[i] ?? null,
    pm25: pm25Arr[i] ?? null,
    pm10: pm10Arr[i] ?? null,
  }));

  let closest: OpenMeteoAirPoint | null = null;
  let bestDiff = Infinity;
  for (const pt of hourly) {
    if (pt.usAqi === null) continue;
    const diff = Math.abs(new Date(pt.t).getTime() - now.getTime());
    if (diff < bestDiff) {
      bestDiff = diff;
      closest = pt;
    }
  }

  return {
    hourly,
    reading: {
      value: closest?.usAqi !== null && closest?.usAqi !== undefined ? Math.round(closest.usAqi) : null,
      source,
      fetchedAt,
      validAt: closest?.t ?? null,
      stale,
      ...(closest ? {} : { note: 'No US AQI series returned' }),
    },
  };
}

export async function fetchOpenMeteoAir(
  input: { lat: number; lng: number },
  ctx: AdapterContext
): Promise<OpenMeteoAirResult> {
  const lat2 = input.lat.toFixed(2);
  const lng2 = input.lng.toFixed(2);
  const pk = `CACHE#AQ_OM#${lat2},${lng2}`;
  const sk = 'HOURLY';

  if (ctx.mode === 'fixtures') {
    const fixture = await ctx.readFixture<OpenMeteoAirRaw>('open-meteo-air.json', 'open-meteo-air');
    if (fixture) {
      ctx.onSourceTrace?.({ name: 'open-meteo-air', ms: 2, cached: true, ok: true });
      return normalizeOpenMeteoAir(fixture, toIstIso(ctx.now), false, 'fixture', ctx.now);
    }
  }

  const cached = await ctx.cacheGet<OpenMeteoAirRaw>(pk, sk, AIR_FRESH_MS);
  if (cached && !cached.stale) {
    ctx.onSourceTrace?.({ name: 'open-meteo-air', ms: 4, cached: true, ok: true });
    return normalizeOpenMeteoAir(cached.value, cached.fetchedAt, false, 'open-meteo-air', ctx.now);
  }

  const url =
    `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${input.lat}&longitude=${input.lng}` +
    '&hourly=pm2_5,pm10,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone,us_aqi,european_aqi' +
    '&timezone=Asia%2FKolkata&forecast_days=2';

  const res = await fetchWithRetry(url);
  if (res.ok && res.json && typeof res.json === 'object' && 'hourly' in res.json) {
    const raw = res.json as OpenMeteoAirRaw;
    const nowIso = toIstIso(ctx.now);
    await ctx.cacheSet(pk, sk, raw, AIR_TTL_SEC);
    await ctx.recordFixture('open-meteo-air', url, raw);
    await ctx.emitMetric({ source: 'open-meteo-air', latencyMs: res.latencyMs, ok: true });
    await ctx.recordHealth({
      source: 'open-meteo-air',
      ok: true,
      lastSuccessAt: nowIso,
      latencyMs: res.latencyMs,
      mode: 'live',
    });
    ctx.onSourceTrace?.({ name: 'open-meteo-air', ms: res.latencyMs, cached: false, ok: true });
    return normalizeOpenMeteoAir(raw, nowIso, false, 'open-meteo-air', ctx.now);
  }

  await ctx.emitMetric({ source: 'open-meteo-air', latencyMs: res.latencyMs, ok: false });
  await ctx.recordHealth({
    source: 'open-meteo-air',
    ok: false,
    lastErrorAt: toIstIso(ctx.now),
    lastErrorCode: `HTTP_${res.status}`,
    latencyMs: res.latencyMs,
    mode: 'live',
  });
  ctx.onSourceTrace?.({ name: 'open-meteo-air', ms: res.latencyMs, cached: false, ok: false });

  if (cached) {
    return normalizeOpenMeteoAir(cached.value, cached.fetchedAt, true, 'open-meteo-air', ctx.now);
  }

  return {
    hourly: [],
    reading: makeNullReading('open-meteo-air', ctx.now, 'Open-Meteo air forecast unavailable'),
  };
}
