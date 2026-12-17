import { toIstIso } from '../core/fogBand.js';
import type { Reading } from '../core/types.js';
import { fetchWithRetry, makeNullReading, type AdapterContext } from './fixtures.js';

export interface MapplsRaw {
  weather?: {
    tempC?: number;
    summary?: string;
    code?: string;
    rainInMin?: number;
    estimated?: boolean;
  };
  aqi?: {
    value: number;
    band?: string;
    bandLabel?: string;
    estimated?: boolean;
    source?: string;
    updatedAt?: string;
  };
}

export interface MapplsResult {
  aqiValue: number | null;
  aqiBand: string | null;
  estimated: boolean;
  weatherCode: string | null;
  tempC: number | null;
  reading: Reading<number>;
}

const AIR_FRESH_MS = 180 * 60_000;
const AIR_TTL_SEC = 20 * 60;

export async function fetchMapplsConditions(
  input: { lat: number; lng: number },
  ctx: AdapterContext
): Promise<MapplsResult> {
  const lat2 = input.lat.toFixed(2);
  const lng2 = input.lng.toFixed(2);
  const pk = `CACHE#MAPPLS#${lat2},${lng2}`;
  const sk = 'LIVE';

  if (ctx.mode === 'fixtures') {
    const fixture = await ctx.readFixture<MapplsRaw>('mappls-conditions.json', 'mappls');
    if (fixture?.aqi) {
      const nowIso = toIstIso(ctx.now);
      ctx.onSourceTrace?.({ name: 'mappls', ms: 2, cached: true, ok: true });
      return {
        aqiValue: fixture.aqi.value,
        aqiBand: fixture.aqi.bandLabel ?? fixture.aqi.band ?? 'Poor',
        estimated: Boolean(fixture.aqi.estimated),
        weatherCode: fixture.weather?.code ?? null,
        tempC: fixture.weather?.tempC ?? null,
        reading: {
          value: fixture.aqi.value,
          source: 'fixture',
          fetchedAt: nowIso,
          validAt: fixture.aqi.updatedAt ?? nowIso,
          stale: false,
        },
      };
    }
  }

  const cached = await ctx.cacheGet<MapplsRaw>(pk, sk, AIR_FRESH_MS);
  if (cached && !cached.stale && cached.value.aqi) {
    ctx.onSourceTrace?.({ name: 'mappls', ms: 3, cached: true, ok: true });
    return {
      aqiValue: cached.value.aqi.value,
      aqiBand: cached.value.aqi.bandLabel ?? cached.value.aqi.band ?? 'Moderate',
      estimated: Boolean(cached.value.aqi.estimated),
      weatherCode: cached.value.weather?.code ?? null,
      tempC: cached.value.weather?.tempC ?? null,
      reading: {
        value: cached.value.aqi.value,
        source: 'mappls',
        fetchedAt: cached.fetchedAt,
        validAt: cached.value.aqi.updatedAt ?? cached.fetchedAt,
        stale: false,
      },
    };
  }

  if (!ctx.secrets.mapplsKey) {
    return {
      aqiValue: cached?.value.aqi?.value ?? null,
      aqiBand: cached?.value.aqi?.bandLabel ?? null,
      estimated: true,
      weatherCode: cached?.value.weather?.code ?? null,
      tempC: cached?.value.weather?.tempC ?? null,
      reading: makeNullReading('mappls', ctx.now, 'Mappls key not configured'),
    };
  }

  const url = `https://api.mappls.world/v1/live/conditions?lat=${input.lat}&lng=${input.lng}`;
  const res = await fetchWithRetry(url, {
    headers: { 'X-Mappls-Key': ctx.secrets.mapplsKey },
  });
  const body = res.json as MapplsRaw | null;

  if (res.ok && body?.aqi && Number.isFinite(body.aqi.value)) {
    const nowIso = toIstIso(ctx.now);
    await ctx.cacheSet(pk, sk, body, AIR_TTL_SEC);
    await ctx.recordFixture('mappls', url, body);
    await ctx.emitMetric({ source: 'mappls', latencyMs: res.latencyMs, ok: true });
    await ctx.recordHealth({
      source: 'mappls',
      ok: true,
      lastSuccessAt: nowIso,
      latencyMs: res.latencyMs,
      mode: 'live',
    });
    ctx.onSourceTrace?.({ name: 'mappls', ms: res.latencyMs, cached: false, ok: true });
    return {
      aqiValue: body.aqi.value,
      aqiBand: body.aqi.bandLabel ?? body.aqi.band ?? 'Moderate',
      estimated: Boolean(body.aqi.estimated),
      weatherCode: body.weather?.code ?? null,
      tempC: body.weather?.tempC ?? null,
      reading: {
        value: body.aqi.value,
        source: 'mappls',
        fetchedAt: nowIso,
        validAt: body.aqi.updatedAt ?? nowIso,
        stale: false,
      },
    };
  }

  await ctx.emitMetric({ source: 'mappls', latencyMs: res.latencyMs, ok: false });
  await ctx.recordHealth({
    source: 'mappls',
    ok: false,
    lastErrorAt: toIstIso(ctx.now),
    lastErrorCode: `HTTP_${res.status}`,
    latencyMs: res.latencyMs,
    mode: 'live',
  });
  ctx.onSourceTrace?.({ name: 'mappls', ms: res.latencyMs, cached: false, ok: false });

  if (cached?.value.aqi) {
    return {
      aqiValue: cached.value.aqi.value,
      aqiBand: cached.value.aqi.bandLabel ?? cached.value.aqi.band ?? 'Moderate',
      estimated: Boolean(cached.value.aqi.estimated),
      weatherCode: cached.value.weather?.code ?? null,
      tempC: cached.value.weather?.tempC ?? null,
      reading: {
        value: cached.value.aqi.value,
        source: 'mappls',
        fetchedAt: cached.fetchedAt,
        validAt: cached.value.aqi.updatedAt ?? cached.fetchedAt,
        stale: true,
      },
    };
  }

  return {
    aqiValue: null,
    aqiBand: null,
    estimated: true,
    weatherCode: null,
    tempC: null,
    reading: makeNullReading('mappls', ctx.now, 'Mappls live conditions unavailable'),
  };
}
