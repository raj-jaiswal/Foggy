import { computeIndianAqi } from '../core/aqi.js';
import { toIstIso } from '../core/fogBand.js';
import type { AirStation, Reading } from '../core/types.js';
import { fetchWithRetry, haversineKm, makeNullReading, type AdapterContext } from './fixtures.js';

export interface CpcbRawRecord {
  country?: string;
  state?: string;
  city?: string;
  station: string;
  last_update: string; // DD-MM-YYYY HH:mm:ss
  latitude: string;
  longitude: string;
  pollutant_id: string;
  min_value?: string;
  max_value?: string;
  avg_value: string;
}

export interface CpcbRawResponse {
  total?: number;
  count?: number;
  records: CpcbRawRecord[];
}

export interface CpcbFetchResult {
  stations: AirStation[];
  reading: Reading<number>;
}

const AIR_FRESH_MS = 180 * 60_000;
const AIR_TTL_SEC = 20 * 60;

/** Parses CPCB `DD-MM-YYYY HH:mm:ss` explicitly as Asia/Kolkata (+05:30). */
export function parseCpcbTimestampIst(raw: string): string | null {
  const m = raw.trim().match(/^(\d{2})-(\d{2})-(\d{4})\s+(\d{2}):(\d{2}):(\d{2})$/);
  if (!m) return null;
  const [, dd, mm, yyyy, hh, min, ss] = m;
  return `${yyyy}-${mm}-${dd}T${hh}:${min}:${ss}+05:30`;
}

function buildStationsFromRecords(
  records: CpcbRawRecord[],
  lat: number,
  lng: number,
  fetchedAt: string,
  cacheStale: boolean,
  source: 'cpcb' | 'fixture',
  now: Date
): AirStation[] {
  const grouped = new Map<
    string,
    {
      name: string;
      city: string;
      lat: number;
      lng: number;
      lastUpdateIso: string | null;
      pollutants: { id: string; avg: number }[];
    }
  >();

  for (const row of records) {
    if (!row.avg_value || row.avg_value.trim().toUpperCase() === 'NA') continue;
    const avg = Number(row.avg_value);
    const sLat = Number(row.latitude);
    const sLng = Number(row.longitude);
    if (!Number.isFinite(avg) || !Number.isFinite(sLat) || !Number.isFinite(sLng)) continue;

    const key = `${row.station.trim()}@${sLat.toFixed(4)},${sLng.toFixed(4)}`;
    const parsedTime = parseCpcbTimestampIst(row.last_update);
    let bucket = grouped.get(key);
    if (!bucket) {
      bucket = {
        name: row.station.trim(),
        city: (row.city ?? '').trim() || 'Unknown',
        lat: sLat,
        lng: sLng,
        lastUpdateIso: parsedTime,
        pollutants: [],
      };
      grouped.set(key, bucket);
    } else if (
      parsedTime &&
      (!bucket.lastUpdateIso ||
        new Date(parsedTime).getTime() > new Date(bucket.lastUpdateIso).getTime())
    ) {
      bucket.lastUpdateIso = parsedTime;
    }

    bucket.pollutants.push({ id: row.pollutant_id, avg });
  }

  const stations: AirStation[] = [];
  for (const [key, item] of grouped.entries()) {
    const dist = Number(haversineKm(lat, lng, item.lat, item.lng).toFixed(1));
    if (dist > 35) continue;

    const aqiCalc = computeIndianAqi(item.pollutants);
    const ageMinutes = item.lastUpdateIso
      ? Math.max(0, Math.round((now.getTime() - new Date(item.lastUpdateIso).getTime()) / 60_000))
      : null;
    const isStale = cacheStale || ageMinutes === null || ageMinutes > 180;
    const idSlug = key
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48);

    stations.push({
      id: `cpcb-${idSlug}`,
      name: item.name,
      city: item.city,
      lat: item.lat,
      lng: item.lng,
      distanceKm: dist,
      aqi: {
        value: aqiCalc.aqi,
        source,
        fetchedAt,
        validAt: item.lastUpdateIso,
        stale: isStale,
        ...(aqiCalc.note ? { note: aqiCalc.note } : {}),
      },
      aqiScale: 'CPCB',
      band: aqiCalc.band,
      dominantPollutant: aqiCalc.dominantPollutant,
      pollutants: aqiCalc.pollutants,
      lastUpdate: item.lastUpdateIso,
      ageMinutes,
      includedInRanking: aqiCalc.aqi !== null && !isStale,
    });
  }

  stations.sort((a, b) => {
    if (a.includedInRanking !== b.includedInRanking) return a.includedInRanking ? -1 : 1;
    return (a.aqi.value ?? 9999) - (b.aqi.value ?? 9999);
  });

  return stations.slice(0, 15);
}

export async function fetchCpcbStations(
  input: { lat: number; lng: number },
  ctx: AdapterContext
): Promise<CpcbFetchResult> {
  const lat2 = input.lat.toFixed(2);
  const lng2 = input.lng.toFixed(2);
  const pk = `CACHE#AQ#${lat2},${lng2}`;
  const sk = 'STATIONS';

  if (ctx.mode === 'fixtures') {
    const fixture = await ctx.readFixture<CpcbRawResponse>('cpcb-records.json', 'cpcb');
    if (fixture?.records) {
      const nowIso = toIstIso(ctx.now);
      const stations = buildStationsFromRecords(
        fixture.records,
        input.lat,
        input.lng,
        nowIso,
        false,
        'fixture',
        ctx.now
      );
      ctx.onSourceTrace?.({ name: 'cpcb', ms: 3, cached: true, ok: true });
      return {
        stations,
        reading: {
          value: stations.length,
          source: 'fixture',
          fetchedAt: nowIso,
          validAt: nowIso,
          stale: false,
        },
      };
    }
  }

  const cachedPlace = await ctx.cacheGet<AirStation[]>(pk, sk, AIR_FRESH_MS);
  if (cachedPlace && !cachedPlace.stale) {
    ctx.onSourceTrace?.({ name: 'cpcb', ms: 4, cached: true, ok: true });
    return {
      stations: cachedPlace.value,
      reading: {
        value: cachedPlace.value.length,
        source: 'cpcb',
        fetchedAt: cachedPlace.fetchedAt,
        validAt: cachedPlace.fetchedAt,
        stale: false,
      },
    };
  }

  // Check national cache before hitting data.gov.in
  const cachedNational = await ctx.cacheGet<CpcbRawRecord[]>('CACHE#CPCB#NATIONAL', 'RECORDS', AIR_FRESH_MS);
  if (cachedNational && !cachedNational.stale) {
    const stations = buildStationsFromRecords(
      cachedNational.value,
      input.lat,
      input.lng,
      cachedNational.fetchedAt,
      false,
      'cpcb',
      ctx.now
    );
    await ctx.cacheSet(pk, sk, stations, AIR_TTL_SEC);
    ctx.onSourceTrace?.({ name: 'cpcb', ms: 8, cached: true, ok: true });
    return {
      stations,
      reading: {
        value: stations.length,
        source: 'cpcb',
        fetchedAt: cachedNational.fetchedAt,
        validAt: cachedNational.fetchedAt,
        stale: false,
      },
    };
  }

  if (!ctx.secrets.dataGovKey) {
    if (cachedPlace) {
      return {
        stations: cachedPlace.value,
        reading: {
          value: cachedPlace.value.length,
          source: 'cpcb',
          fetchedAt: cachedPlace.fetchedAt,
          validAt: cachedPlace.fetchedAt,
          stale: true,
          note: 'data.gov.in key not configured; showing cached stations',
        },
      };
    }
    return {
      stations: [],
      reading: makeNullReading('cpcb', ctx.now, 'CPCB API key not configured'),
    };
  }

  const allRecords: CpcbRawRecord[] = [];
  let offset = 0;
  const limit = 1000;
  let totalLatency = 0;
  let lastStatus = 200;
  let firstUrl = '';

  for (let page = 0; page < 5; page++) {
    const url =
      `https://api.data.gov.in/resource/3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69` +
      `?api-key=${encodeURIComponent(ctx.secrets.dataGovKey)}&format=json&limit=${limit}&offset=${offset}`;
    if (!firstUrl) firstUrl = url;

    const res = await fetchWithRetry(url);
    totalLatency += res.latencyMs;
    lastStatus = res.status;
    const body = res.json as CpcbRawResponse | null;
    if (!res.ok || !body?.records) {
      break;
    }
    allRecords.push(...body.records);
    if (body.records.length < limit || (body.total && allRecords.length >= body.total)) {
      break;
    }
    offset += limit;
  }

  if (allRecords.length > 0) {
    const nowIso = toIstIso(ctx.now);
    await ctx.cacheSet('CACHE#CPCB#NATIONAL', 'RECORDS', allRecords, AIR_TTL_SEC);
    const stations = buildStationsFromRecords(
      allRecords,
      input.lat,
      input.lng,
      nowIso,
      false,
      'cpcb',
      ctx.now
    );
    await ctx.cacheSet(pk, sk, stations, AIR_TTL_SEC);
    await ctx.recordFixture('cpcb', firstUrl, { count: allRecords.length, records: allRecords.slice(0, 80) });
    await ctx.emitMetric({ source: 'cpcb', latencyMs: totalLatency, ok: true });
    await ctx.recordHealth({
      source: 'cpcb',
      ok: true,
      lastSuccessAt: nowIso,
      latencyMs: totalLatency,
      mode: 'live',
    });
    ctx.onSourceTrace?.({ name: 'cpcb', ms: totalLatency, cached: false, ok: true });
    return {
      stations,
      reading: {
        value: stations.length,
        source: 'cpcb',
        fetchedAt: nowIso,
        validAt: nowIso,
        stale: false,
      },
    };
  }

  await ctx.emitMetric({ source: 'cpcb', latencyMs: totalLatency, ok: false });
  await ctx.recordHealth({
    source: 'cpcb',
    ok: false,
    lastErrorAt: toIstIso(ctx.now),
    lastErrorCode: `HTTP_${lastStatus}`,
    latencyMs: totalLatency,
    mode: 'live',
  });
  ctx.onSourceTrace?.({ name: 'cpcb', ms: totalLatency, cached: false, ok: false });

  if (cachedPlace) {
    return {
      stations: cachedPlace.value.map((s) => ({
        ...s,
        aqi: { ...s.aqi, stale: true },
        includedInRanking: false,
      })),
      reading: {
        value: cachedPlace.value.length,
        source: 'cpcb',
        fetchedAt: cachedPlace.fetchedAt,
        validAt: cachedPlace.fetchedAt,
        stale: true,
        note: 'CPCB unavailable; showing cached stations',
      },
    };
  }

  return {
    stations: [],
    reading: makeNullReading('cpcb', ctx.now, 'CPCB station feed unavailable'),
  };
}
