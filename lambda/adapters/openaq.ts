import { computeIndianAqi } from '../core/aqi.js';
import { toIstIso } from '../core/fogBand.js';
import type { AirStation, Reading } from '../core/types.js';
import { fetchWithRetry, haversineKm, makeNullReading, type AdapterContext } from './fixtures.js';

interface OpenAqLocationsRaw {
  results?: {
    id: number;
    name: string;
    locality?: string;
    coordinates?: { latitude: number; longitude: number };
    sensors?: { id: number; parameter: { name: string; units: string } }[];
  }[];
}

interface OpenAqLatestRaw {
  results?: {
    sensorsId: number;
    locationsId: number;
    value: number;
    datetime?: { utc?: string; local?: string };
  }[];
}

const AIR_FRESH_MS = 180 * 60_000;
const AIR_TTL_SEC = 20 * 60;

export async function fetchOpenAqStations(
  input: { lat: number; lng: number },
  ctx: AdapterContext
): Promise<{ stations: AirStation[]; reading: Reading<number> }> {
  const lat2 = input.lat.toFixed(2);
  const lng2 = input.lng.toFixed(2);
  const pk = `CACHE#OPENAQ#${lat2},${lng2}`;
  const sk = 'STATIONS';

  if (ctx.mode === 'fixtures') {
    const fixture = await ctx.readFixture<AirStation[]>('openaq-stations.json', 'openaq');
    if (fixture) {
      ctx.onSourceTrace?.({ name: 'openaq', ms: 2, cached: true, ok: true });
      return {
        stations: fixture,
        reading: {
          value: fixture.length,
          source: 'fixture',
          fetchedAt: toIstIso(ctx.now),
          validAt: toIstIso(ctx.now),
          stale: false,
        },
      };
    }
  }

  const cached = await ctx.cacheGet<AirStation[]>(pk, sk, AIR_FRESH_MS);
  if (cached && !cached.stale) {
    ctx.onSourceTrace?.({ name: 'openaq', ms: 3, cached: true, ok: true });
    return {
      stations: cached.value,
      reading: {
        value: cached.value.length,
        source: 'openaq',
        fetchedAt: cached.fetchedAt,
        validAt: cached.fetchedAt,
        stale: false,
      },
    };
  }

  if (!ctx.secrets.openAqKey) {
    return {
      stations: cached?.value ?? [],
      reading: makeNullReading('openaq', ctx.now, 'OpenAQ key not configured'),
    };
  }

  const locUrl = `https://api.openaq.org/v3/locations?coordinates=${input.lat},${input.lng}&radius=25000&limit=10`;
  const locRes = await fetchWithRetry(locUrl, {
    headers: { 'X-API-Key': ctx.secrets.openAqKey },
  });
  const locBody = locRes.json as OpenAqLocationsRaw | null;

  if (!locRes.ok || !locBody?.results) {
    await ctx.emitMetric({ source: 'openaq', latencyMs: locRes.latencyMs, ok: false });
    await ctx.recordHealth({
      source: 'openaq',
      ok: false,
      lastErrorAt: toIstIso(ctx.now),
      lastErrorCode: `HTTP_${locRes.status}`,
      latencyMs: locRes.latencyMs,
      mode: 'live',
    });
    return {
      stations: cached?.value ?? [],
      reading: makeNullReading('openaq', ctx.now, 'OpenAQ locations unavailable'),
    };
  }

  const nowIso = toIstIso(ctx.now);
  const stations: AirStation[] = [];
  let totalLatency = locRes.latencyMs;

  for (const loc of locBody.results.slice(0, 5)) {
    if (!loc.coordinates) continue;
    const latestUrl = `https://api.openaq.org/v3/locations/${loc.id}/latest`;
    const latestRes = await fetchWithRetry(latestUrl, {
      headers: { 'X-API-Key': ctx.secrets.openAqKey },
    });
    totalLatency += latestRes.latencyMs;
    const latestBody = latestRes.json as OpenAqLatestRaw | null;
    if (!latestRes.ok || !latestBody?.results) continue;

    const sensorMap = new Map<number, { name: string; units: string }>();
    for (const s of loc.sensors ?? []) {
      sensorMap.set(s.id, s.parameter);
    }

    const pollutants: { id: string; avg: number }[] = [];
    let newestIso: string | null = null;
    for (const r of latestBody.results) {
      const param = sensorMap.get(r.sensorsId);
      if (!param || !Number.isFinite(r.value)) continue;
      let val = r.value;
      if (param.name.toLowerCase() === 'co' && param.units.toLowerCase().includes('µg')) {
        val = val / 1000; // Convert ug/m3 to mg/m3 for CPCB
      }
      pollutants.push({ id: param.name, avg: val });
      const dt = r.datetime?.local ?? r.datetime?.utc ?? null;
      if (dt && (!newestIso || new Date(dt).getTime() > new Date(newestIso).getTime())) {
        newestIso = dt;
      }
    }

    const aqiCalc = computeIndianAqi(pollutants);
    const ageMinutes = newestIso
      ? Math.max(0, Math.round((ctx.now.getTime() - new Date(newestIso).getTime()) / 60_000))
      : null;
    const stale = ageMinutes === null || ageMinutes > 180;
    const dist = Number(
      haversineKm(input.lat, input.lng, loc.coordinates.latitude, loc.coordinates.longitude).toFixed(1)
    );

    stations.push({
      id: `openaq-${loc.id}`,
      name: loc.name,
      city: loc.locality || 'Nearby',
      lat: loc.coordinates.latitude,
      lng: loc.coordinates.longitude,
      distanceKm: dist,
      aqi: {
        value: aqiCalc.aqi,
        source: 'openaq',
        fetchedAt: nowIso,
        validAt: newestIso,
        stale,
        ...(aqiCalc.note ? { note: aqiCalc.note } : {}),
      },
      aqiScale: 'CPCB',
      band: aqiCalc.band,
      dominantPollutant: aqiCalc.dominantPollutant,
      pollutants: aqiCalc.pollutants,
      lastUpdate: newestIso,
      ageMinutes,
      includedInRanking: aqiCalc.aqi !== null && !stale,
    });
  }

  await ctx.cacheSet(pk, sk, stations, AIR_TTL_SEC);
  await ctx.recordFixture('openaq', locUrl, stations);
  await ctx.emitMetric({ source: 'openaq', latencyMs: totalLatency, ok: true });
  await ctx.recordHealth({
    source: 'openaq',
    ok: true,
    lastSuccessAt: nowIso,
    latencyMs: totalLatency,
    mode: 'live',
  });
  ctx.onSourceTrace?.({ name: 'openaq', ms: totalLatency, cached: false, ok: true });

  return {
    stations,
    reading: {
      value: stations.length,
      source: 'openaq',
      fetchedAt: nowIso,
      validAt: nowIso,
      stale: false,
    },
  };
}
