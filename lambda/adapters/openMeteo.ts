import { toIstHHmm, toIstIso, visibilityToFogBand } from '../core/fogBand.js';
import type { FogCurve, Reading, VisibilityPoint } from '../core/types.js';
import { fetchWithRetry, makeNullReading, type AdapterContext } from './fixtures.js';

export interface OpenMeteoRaw {
  latitude: number;
  longitude: number;
  hourly: {
    time: string[];
    visibility: (number | null)[];
    temperature_2m?: (number | null)[];
    relative_humidity_2m?: (number | null)[];
    dew_point_2m?: (number | null)[];
    wind_speed_10m?: (number | null)[];
    precipitation?: (number | null)[];
    weather_code?: (number | null)[];
  };
  daily?: {
    sunrise?: string[];
    sunset?: string[];
  };
}

export interface OpenMeteoWeatherResult {
  curve: FogCurve | null;
  hourlyMeta: {
    t: string;
    windKph: number | null;
    tempC: number | null;
    dewPointC: number | null;
    dewSpreadC: number | null;
    humidityPct: number | null;
    weatherCode: number | null;
  }[];
  reading: Reading<number>;
}

const WEATHER_FRESH_MS = 90 * 60_000;
const WEATHER_TTL_SEC = 15 * 60;

function ensureIstOffset(t: string): string {
  if (/([+-]\d{2}:\d{2}|Z)$/.test(t)) return t;
  return t.length === 16 ? `${t}:00+05:30` : `${t}+05:30`;
}

function normalizeOpenMeteo(
  raw: OpenMeteoRaw,
  place: { lat: number; lng: number; label: string },
  fetchedAt: string,
  stale: boolean,
  source: 'open-meteo' | 'fixture',
  now: Date
): OpenMeteoWeatherResult {
  const times = raw.hourly?.time ?? [];
  const visArr = raw.hourly?.visibility ?? [];
  const tempArr = raw.hourly?.temperature_2m ?? [];
  const dewArr = raw.hourly?.dew_point_2m ?? [];
  const humArr = raw.hourly?.relative_humidity_2m ?? [];
  const windArr = raw.hourly?.wind_speed_10m ?? [];
  const codeArr = raw.hourly?.weather_code ?? [];

  const points: VisibilityPoint[] = [];
  const hourlyMeta: OpenMeteoWeatherResult['hourlyMeta'] = [];

  for (let i = 0; i < times.length; i++) {
    const tIso = ensureIstOffset(times[i]);
    const vis = visArr[i];
    const temp = tempArr[i] ?? null;
    const dew = dewArr[i] ?? null;
    hourlyMeta.push({
      t: tIso,
      windKph: windArr[i] ?? null,
      tempC: temp,
      dewPointC: dew,
      dewSpreadC:
        temp !== null && dew !== null ? Number((temp - dew).toFixed(1)) : null,
      humidityPct: humArr[i] ?? null,
      weatherCode: codeArr[i] ?? null,
    });
    if (vis === null || vis === undefined || !Number.isFinite(vis)) continue;
    points.push({
      t: tIso,
      meters: Math.round(vis),
      band: visibilityToFogBand(vis),
    });
  }

  // Contiguous fog windows (< 1000 m)
  const fogWindows: FogCurve['fogWindows'] = [];
  let winStart: VisibilityPoint | null = null;
  let worstPoint: VisibilityPoint | null = null;

  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    if (pt.meters < 1000) {
      if (!winStart) {
        winStart = pt;
        worstPoint = pt;
      } else if (worstPoint && pt.meters < worstPoint.meters) {
        worstPoint = pt;
      }
    } else if (winStart && worstPoint) {
      fogWindows.push({
        start: winStart.t,
        end: pt.t,
        worstMeters: worstPoint.meters,
        worstAt: worstPoint.t,
      });
      winStart = null;
      worstPoint = null;
    }
  }
  if (winStart && worstPoint && points.length > 0) {
    fogWindows.push({
      start: winStart.t,
      end: points[points.length - 1].t,
      worstMeters: worstPoint.meters,
      worstAt: worstPoint.t,
    });
  }

  const sunrise = raw.daily?.sunrise?.[0] ? ensureIstOffset(raw.daily.sunrise[0]) : null;
  const sunset = raw.daily?.sunset?.[0] ? ensureIstOffset(raw.daily.sunset[0]) : null;

  // Closest point to now
  let currentPoint: VisibilityPoint | null = null;
  let bestDiff = Infinity;
  for (const pt of points) {
    const diff = Math.abs(new Date(pt.t).getTime() - now.getTime());
    if (diff < bestDiff) {
      bestDiff = diff;
      currentPoint = pt;
    }
  }

  // Burn-off: first hour after dawn (or current hour if in fog) >= 1000 m after a <1000 m hour
  let clearsAt: string | null = null;
  const dawnMs = sunrise ? new Date(sunrise).getTime() : 0;
  let sawFogBefore = points.some((p) => p.meters < 1000);
  if (sawFogBefore) {
    for (let i = 1; i < points.length; i++) {
      const ptMs = new Date(points[i].t).getTime();
      if (points[i - 1].meters < 1000 && points[i].meters >= 1000 && ptMs >= dawnMs) {
        clearsAt = toIstHHmm(ptMs);
        break;
      }
    }
  }

  const reading: Reading<number> = {
    value: currentPoint?.meters ?? null,
    source,
    fetchedAt,
    validAt: currentPoint?.t ?? null,
    stale,
    ...(currentPoint ? {} : { note: 'No visibility hours available' }),
  };

  return {
    curve: {
      place,
      points,
      fogWindows,
      clearsAt,
      sunrise,
      sunset,
      reading,
    },
    hourlyMeta,
    reading,
  };
}

export async function fetchOpenMeteoWeather(
  input: { lat: number; lng: number; label: string },
  ctx: AdapterContext
): Promise<OpenMeteoWeatherResult> {
  const lat3 = input.lat.toFixed(3);
  const lng3 = input.lng.toFixed(3);
  const pk = `CACHE#WX#${lat3},${lng3}`;
  const sk = 'CURVE';

  if (ctx.mode === 'fixtures') {
    const fixture = await ctx.readFixture<OpenMeteoRaw>('open-meteo-forecast.json', 'open-meteo');
    if (fixture) {
      const nowIso = toIstIso(ctx.now);
      ctx.onSourceTrace?.({ name: 'open-meteo', ms: 2, cached: true, ok: true });
      return normalizeOpenMeteo(fixture, input, nowIso, false, 'fixture', ctx.now);
    }
  }

  const cached = await ctx.cacheGet<OpenMeteoRaw>(pk, sk, WEATHER_FRESH_MS);
  if (cached && !cached.stale) {
    ctx.onSourceTrace?.({ name: 'open-meteo', ms: 4, cached: true, ok: true });
    return normalizeOpenMeteo(cached.value, input, cached.fetchedAt, false, 'open-meteo', ctx.now);
  }

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${input.lat}&longitude=${input.lng}` +
    '&hourly=visibility,temperature_2m,relative_humidity_2m,dew_point_2m,wind_speed_10m,precipitation,weather_code' +
    '&daily=sunrise,sunset&timezone=Asia%2FKolkata&forecast_days=2';

  const res = await fetchWithRetry(url);
  if (res.ok && res.json && typeof res.json === 'object' && 'hourly' in res.json) {
    const raw = res.json as OpenMeteoRaw;
    const nowIso = toIstIso(ctx.now);
    await ctx.cacheSet(pk, sk, raw, WEATHER_TTL_SEC);
    await ctx.recordFixture('open-meteo', url, raw);
    await ctx.emitMetric({ source: 'open-meteo', latencyMs: res.latencyMs, ok: true });
    await ctx.recordHealth({
      source: 'open-meteo',
      ok: true,
      lastSuccessAt: nowIso,
      latencyMs: res.latencyMs,
      mode: 'live',
    });
    ctx.onSourceTrace?.({ name: 'open-meteo', ms: res.latencyMs, cached: false, ok: true });
    return normalizeOpenMeteo(raw, input, nowIso, false, 'open-meteo', ctx.now);
  }

  await ctx.emitMetric({ source: 'open-meteo', latencyMs: res.latencyMs, ok: false });
  await ctx.recordHealth({
    source: 'open-meteo',
    ok: false,
    lastErrorAt: toIstIso(ctx.now),
    lastErrorCode: `HTTP_${res.status}`,
    latencyMs: res.latencyMs,
    mode: 'live',
  });
  ctx.onSourceTrace?.({ name: 'open-meteo', ms: res.latencyMs, cached: false, ok: false });

  if (cached) {
    return normalizeOpenMeteo(cached.value, input, cached.fetchedAt, true, 'open-meteo', ctx.now);
  }

  return {
    curve: null,
    hourlyMeta: [],
    reading: makeNullReading('open-meteo', ctx.now, 'Weather forecast unavailable'),
  };
}
