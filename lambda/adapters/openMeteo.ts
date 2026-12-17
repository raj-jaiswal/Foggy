import type { FogCurve, VisibilityPoint } from '../../packages/types/index.ts';
import { fogBand, summarize } from '../core/fogCurve.ts';

function localTime(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) return null;
  const iso = `${value}:00+05:30`;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms + 19800000).toISOString().slice(0, 16) === value ? iso : null;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}

/** Decode an Open-Meteo grid forecast, keeping absent samples out of the point series. */
export function parseForecast(input: unknown, place: FogCurve['place'], fetchedAt: string,
  source: 'fixture' | 'open-meteo', now = Date.now()): FogCurve | null {
  const raw = record(input);
  const { time, visibility } = record(raw.hourly);
  if (raw.timezone !== 'Asia/Kolkata' || raw.utc_offset_seconds !== 19800 ||
      record(raw.hourly_units).visibility !== 'm' || !Array.isArray(time) ||
      !Array.isArray(visibility) || time.length !== visibility.length) return null;

  const points: VisibilityPoint[] = [];
  for (const [i, stamp] of time.entries()) {
    const t = localTime(stamp);
    const meters = visibility[i];
    if (!t?.endsWith(':00:00+05:30') || !Number.isFinite(meters) || meters < 0) continue;
    if (t <= (points.at(-1)?.t ?? '')) return null;
    const band = fogBand(meters);
    if (band !== 'unknown') points.push({ t, meters, band });
  }
  const at = source === 'fixture' ? Date.parse(fetchedAt) : now;
  if (!points.some(p => Date.parse(p.t) + 3600000 > at)) return null;
  const { current, fogWindows, clearsAt } = summarize(points, at);
  const daily = record(raw.daily);
  const day = new Date(at + 19800000).toISOString().slice(0, 10);
  const sun = (values: unknown) => Array.isArray(values)
    ? values.map(localTime).find(t => t?.startsWith(day)) ?? null : null;
  const note = [
    source === 'fixture' ? 'Recorded Open-Meteo grid forecast.' : 'Open-Meteo grid forecast.',
    points.length < 48 ? 'Partial coverage.' : '',
    current ? '' : 'Current hour unavailable.',
  ].filter(Boolean).join(' ');
  return {
    place, points, fogWindows, clearsAt, sunrise: sun(daily.sunrise), sunset: sun(daily.sunset),
    reading: {
      value: current?.meters ?? null, validAt: current?.t ?? null, fetchedAt,
      source, stale: now - Date.parse(fetchedAt) > 90 * 60000, assumed: false, note,
    },
  };
}

// A single warm Lambda cache entry limits memory and never stores fixture data.
let cache: { key: string; fetchedAt: string; raw: unknown } | undefined;

/** Fetch a two-day grid forecast or return null when live data is unavailable. */
export async function liveForecast(place: FogCurve['place']) {
  const key = [place.lat, place.lng].map(n => n.toFixed(3)).join(',');
  try {
    if (cache?.key === key && Date.now() - Date.parse(cache.fetchedAt) < 900000) {
      return parseForecast(cache.raw, place, cache.fetchedAt, 'open-meteo');
    }
    const params = new URLSearchParams({
      latitude: String(place.lat), longitude: String(place.lng), hourly: 'visibility',
      daily: 'sunrise,sunset', timezone: 'Asia/Kolkata', forecast_days: '2',
    });
    const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, {
      signal: AbortSignal.timeout(2000), redirect: 'error',
    });
    if (!response.ok) return null;
    const raw: unknown = await response.json();
    const fetchedAt = new Date().toISOString();
    const curve = parseForecast(raw, place, fetchedAt, 'open-meteo');
    if (curve) cache = { key, raw, fetchedAt };
    return curve;
  } catch {
    return null;
  }
}
