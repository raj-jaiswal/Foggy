import { FoggyAppError, mapRailRadarError } from '../core/errors.js';
import { toIstIso } from '../core/fogBand.js';
import type { Reading, TrainSearchHit } from '../core/types.js';
import { fetchWithRetry, type AdapterContext } from './fixtures.js';

const RAIL_LIVE_FRESH_MS = 6 * 60_000;
const RAIL_LIVE_TTL_SEC = 3 * 60;
const RAIL_SCHED_TTL_SEC = 24 * 3600;
const RAIL_PLAN_TTL_SEC = 60 * 60;
const RAIL_BETWEEN_TTL_SEC = 15 * 60;

export interface RailRadarEnvelope<T> {
  success: boolean;
  data?: T;
  error?: { code?: string; message?: string };
  meta?: { traceId?: string; timestamp?: string; source?: string };
}

export interface RailLiveStop {
  stationCode: string;
  stationName: string;
  sequence: number;
  isHalt: boolean;
  status?: string;
  scheduledArrival?: string;
  scheduledDeparture?: string;
  actualArrival?: string | null;
  actualDeparture?: string | null;
  delayArrival?: number | null;
  delayDeparture?: number | null;
  platform?: string | null;
  platformChangedFrom?: string | null;
  distance?: number;
}

export interface RailLiveData {
  trainNumber: string;
  trainName: string;
  delayMinutes: number | null;
  isLive: boolean;
  trackingMode?: string;
  lastUpdatedAt: string | null;
  status: 'running' | 'not-started' | 'completed' | 'cancelled' | string;
  currentLocation?: {
    stationCode?: string;
    stationName?: string;
    distanceFromOriginKm?: number;
    speedKmh?: number;
    delayMinutes?: number;
    note?: string;
  };
  previousHalt?: { stationCode?: string; stationName?: string };
  nextHalt?: { stationCode?: string; stationName?: string; distanceKm?: number };
  route: RailLiveStop[];
  exceptions?: { type: string; reason?: string }[];
}

export interface RailScheduleData {
  trainNumber: string;
  trainName: string;
  fromCode: string;
  fromName: string;
  toCode: string;
  toName: string;
  runningDays?: string[];
  route: {
    stationCode: string;
    stationName: string;
    sequence: number;
    day: number;
    scheduledArrival: string;   // HH:mm
    scheduledDeparture: string; // HH:mm
    platform?: string | null;
    distanceKm?: number;
  }[];
}

export interface RailDelayProfileData {
  trainNumber: string;
  summary: {
    averageArrivalDelayMinutes: number;
    averageDepartureDelayMinutes: number;
    punctualityPercentage: number;
  };
  route: {
    stationCode: string;
    arrivalDelayMinutes: number;
    departureDelayMinutes: number;
  }[];
}

export interface RailJourneyPlanData {
  itineraries: {
    legs: {
      train: { number: string; name: string };
      from: { code: string; name?: string; departure: string };
      to: { code: string; name?: string; arrival: string };
      durationMinutes: number;
      expectedDelayMinutes: number;
      delayKnown: boolean;
      reliability: 'solid' | 'fragile' | 'unknown';
    }[];
    transfers: {
      station: { code: string; name?: string };
      waitMinutes: number;
      risk: string;
      incomingDelayMinutes: number;
      connectionProbability: number;
      backup?: {
        trainNumber: string;
        trainName: string;
        departure: string;
        arrival?: string;
        date?: string;
        platform?: string | null;
      };
    }[];
    overallRisk?: string;
    recommended?: boolean;
  }[];
}

export interface RailBetweenTrain {
  trainNumber: string;
  trainName: string;
  departure: string;
  arrival: string;
  platform?: string | null;
  delayMinutes?: number | null;
  category?: string;
}

export interface RailExceptionItem {
  trainNumber: string;
  type: 'cancelled' | 'diverted' | 'rescheduled' | string;
  date?: string;
  reason?: string;
}

export interface RailStationHit {
  code: string;
  name: string;
  state?: string;
}

async function callRailRadar<T>(
  opts: {
    path: string;
    method?: 'GET' | 'POST';
    body?: unknown;
    cachePk: string;
    cacheSk: string;
    freshMs: number;
    ttlSeconds: number;
    fixtureFile: string;
    fixtureKey?: string;
    dateForError?: string;
  },
  ctx: AdapterContext
): Promise<{ data: T | null; reading: Reading<number>; error?: FoggyAppError }> {
  if (ctx.mode === 'fixtures') {
    const raw = await ctx.readFixture<Record<string, unknown>>(opts.fixtureFile, 'railradar');
    if (raw) {
      const payload = (
        opts.fixtureKey && raw[opts.fixtureKey] !== undefined
          ? raw[opts.fixtureKey]
          : (raw as { data?: unknown }).data ?? raw
      ) as T;
      ctx.onSourceTrace?.({ name: 'railradar', ms: 2, cached: true, ok: true });
      return {
        data: payload,
        reading: {
          value: 1,
          source: 'fixture',
          fetchedAt: toIstIso(ctx.now),
          validAt: toIstIso(ctx.now),
          stale: false,
        },
      };
    }
  }

  const cached = await ctx.cacheGet<T>(opts.cachePk, opts.cacheSk, opts.freshMs);
  if (cached && !cached.stale) {
    ctx.onSourceTrace?.({ name: 'railradar', ms: 3, cached: true, ok: true });
    return {
      data: cached.value,
      reading: {
        value: 1,
        source: 'railradar',
        fetchedAt: cached.fetchedAt,
        validAt: cached.fetchedAt,
        stale: false,
      },
    };
  }

  if (!ctx.secrets.railRadarKey) {
    if (cached) {
      return {
        data: cached.value,
        reading: {
          value: 1,
          source: 'railradar',
          fetchedAt: cached.fetchedAt,
          validAt: cached.fetchedAt,
          stale: true,
          note: 'RailRadar API key missing; showing cached data',
        },
      };
    }
    return {
      data: null,
      reading: {
        value: null,
        source: 'railradar',
        fetchedAt: toIstIso(ctx.now),
        validAt: null,
        stale: true,
        note: 'RailRadar key not configured',
      },
    };
  }

  const quota = await ctx.reserveRailQuota();
  if (!quota.allowed) {
    await ctx.emitMetric({
      source: 'railradar',
      latencyMs: 0,
      ok: false,
      railQuotaUsed: quota.used,
    });
    if (cached) {
      return {
        data: cached.value,
        reading: {
          value: 1,
          source: 'railradar',
          fetchedAt: cached.fetchedAt,
          validAt: cached.fetchedAt,
          stale: true,
          note: 'Rail data paused, quota',
        },
      };
    }
    return {
      data: null,
      reading: {
        value: null,
        source: 'railradar',
        fetchedAt: toIstIso(ctx.now),
        validAt: null,
        stale: true,
        note: 'Rail data paused, quota',
      },
      error: new FoggyAppError(
        'QUOTA_EXHAUSTED',
        "Rail data is paused for today's quota. Showing the last known state.",
        { source: 'railradar', retryable: false }
      ),
    };
  }

  const url = `https://api.railradar.in${opts.path}`;
  const res = await fetchWithRetry(url, {
    method: opts.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${ctx.secrets.railRadarKey}`,
      ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(opts.body ? { body: JSON.stringify(opts.body) } : {}),
  });

  const env = res.json as RailRadarEnvelope<T> | null;
  if (res.ok && env?.success && env.data !== undefined) {
    const nowIso = toIstIso(ctx.now);
    await ctx.cacheSet(opts.cachePk, opts.cacheSk, env.data, opts.ttlSeconds);
    await ctx.recordFixture('railradar', url, env.data);
    await ctx.emitMetric({
      source: 'railradar',
      latencyMs: res.latencyMs,
      ok: true,
      railQuotaUsed: quota.used,
    });
    await ctx.recordHealth({
      source: 'railradar',
      ok: true,
      lastSuccessAt: nowIso,
      latencyMs: res.latencyMs,
      callsThisMonth: quota.used,
      quota: quota.limit,
      mode: 'live',
    });
    ctx.onSourceTrace?.({ name: 'railradar', ms: res.latencyMs, cached: false, ok: true });
    return {
      data: env.data,
      reading: {
        value: 1,
        source: 'railradar',
        fetchedAt: nowIso,
        validAt: env.meta?.timestamp ?? nowIso,
        stale: false,
      },
    };
  }

  const providerCode = env?.error?.code;
  const mapped = mapRailRadarError(providerCode, res.status, opts.dateForError);
  await ctx.emitMetric({
    source: 'railradar',
    latencyMs: res.latencyMs,
    ok: false,
    railQuotaUsed: quota.used,
  });
  await ctx.recordHealth({
    source: 'railradar',
    ok: false,
    lastErrorAt: toIstIso(ctx.now),
    lastErrorCode: providerCode ?? `HTTP_${res.status}`,
    latencyMs: res.latencyMs,
    callsThisMonth: quota.used,
    quota: quota.limit,
    mode: 'live',
  });
  ctx.onSourceTrace?.({ name: 'railradar', ms: res.latencyMs, cached: false, ok: false });

  // Named client-input errors (404/422/400) should surface directly rather than falling back silently
  if (
    providerCode === 'TRAIN_NOT_FOUND' ||
    providerCode === 'STATION_NOT_FOUND' ||
    providerCode === 'TRAIN_NOT_RUNNING' ||
    providerCode === 'VALIDATION_ERROR'
  ) {
    return {
      data: null,
      reading: {
        value: null,
        source: 'railradar',
        fetchedAt: toIstIso(ctx.now),
        validAt: null,
        stale: true,
        note: mapped.message,
      },
      error: new FoggyAppError(mapped.code, mapped.message, {
        source: 'railradar',
        retryable: false,
      }),
    };
  }

  if (cached) {
    return {
      data: cached.value,
      reading: {
        value: 1,
        source: 'railradar',
        fetchedAt: cached.fetchedAt,
        validAt: cached.fetchedAt,
        stale: true,
        note: mapped.message,
      },
    };
  }

  return {
    data: null,
    reading: {
      value: null,
      source: 'railradar',
      fetchedAt: toIstIso(ctx.now),
      validAt: null,
      stale: true,
      note: mapped.message,
    },
    error: new FoggyAppError(mapped.code, mapped.message, {
      source: 'railradar',
      retryable: mapped.retryable,
    }),
  };
}

export async function fetchTrainLive(
  trainNumber: string,
  date: string,
  ctx: AdapterContext
) {
  return callRailRadar<RailLiveData>(
    {
      path: `/v1/trains/${encodeURIComponent(trainNumber)}/live?date=${encodeURIComponent(date)}&haltsOnly=true`,
      cachePk: `CACHE#RAIL#${trainNumber}#${date}`,
      cacheSk: 'LIVE',
      freshMs: RAIL_LIVE_FRESH_MS,
      ttlSeconds: RAIL_LIVE_TTL_SEC,
      fixtureFile: 'railradar-live.json',
      fixtureKey: trainNumber,
      dateForError: date,
    },
    ctx
  );
}

export async function fetchTrainSchedule(
  trainNumber: string,
  ctx: AdapterContext
) {
  return callRailRadar<RailScheduleData>(
    {
      path: `/v1/trains/${encodeURIComponent(trainNumber)}`,
      cachePk: `CACHE#RAIL#${trainNumber}`,
      cacheSk: 'SCHEDULE',
      freshMs: RAIL_SCHED_TTL_SEC * 1000,
      ttlSeconds: RAIL_SCHED_TTL_SEC,
      fixtureFile: 'railradar-schedules.json',
      fixtureKey: trainNumber,
    },
    ctx
  );
}

export async function fetchTrainDelayProfile(
  trainNumber: string,
  ctx: AdapterContext
) {
  return callRailRadar<RailDelayProfileData>(
    {
      path: `/v1/trains/${encodeURIComponent(trainNumber)}/delay`,
      cachePk: `CACHE#RAIL#${trainNumber}`,
      cacheSk: 'DELAY',
      freshMs: RAIL_SCHED_TTL_SEC * 1000,
      ttlSeconds: RAIL_SCHED_TTL_SEC,
      fixtureFile: 'railradar-delays.json',
      fixtureKey: trainNumber,
    },
    ctx
  );
}

export async function fetchJourneyPlan(
  fromCode: string,
  toCode: string,
  date: string,
  ctx: AdapterContext
) {
  return callRailRadar<RailJourneyPlanData>(
    {
      path: '/v1/journeys/plan',
      method: 'POST',
      body: {
        stops: [{ station: fromCode }, { station: toCode }],
        date,
        minTransferMinutes: 45,
        maxTransfers: 1,
        departAfter: '04:00',
        arriveBefore: '23:59',
        windowHours: 14,
      },
      cachePk: `CACHE#PLAN#${fromCode}#${toCode}#${date}`,
      cacheSk: 'PLAN',
      freshMs: RAIL_PLAN_TTL_SEC * 1000,
      ttlSeconds: RAIL_PLAN_TTL_SEC,
      fixtureFile: 'railradar-plan.json',
      dateForError: date,
    },
    ctx
  );
}

export async function fetchTrainsBetween(
  fromCode: string,
  toCode: string,
  date: string,
  ctx: AdapterContext
) {
  return callRailRadar<RailBetweenTrain[]>(
    {
      path: `/v1/trains/between/${encodeURIComponent(fromCode)}/${encodeURIComponent(toCode)}?date=${encodeURIComponent(date)}&live=true`,
      cachePk: `CACHE#BETWEEN#${fromCode}#${toCode}#${date}`,
      cacheSk: 'LIST',
      freshMs: RAIL_BETWEEN_TTL_SEC * 1000,
      ttlSeconds: RAIL_BETWEEN_TTL_SEC,
      fixtureFile: 'railradar-between.json',
      dateForError: date,
    },
    ctx
  );
}

export async function fetchTrainExceptions(ctx: AdapterContext) {
  return callRailRadar<RailExceptionItem[]>(
    {
      path: '/v1/trains/exceptions?type=all',
      cachePk: 'CACHE#RAIL#EXCEPTIONS',
      cacheSk: 'ALL',
      freshMs: RAIL_BETWEEN_TTL_SEC * 1000,
      ttlSeconds: RAIL_BETWEEN_TTL_SEC,
      fixtureFile: 'railradar-exceptions.json',
    },
    ctx
  );
}

export async function searchRailStations(query: string, ctx: AdapterContext) {
  const q = query.trim().toLowerCase();
  if (ctx.mode === 'fixtures') {
    const raw = await ctx.readFixture<RailStationHit[]>('railradar-stations.json', 'railradar');
    if (raw) {
      const hits = raw.filter(
        (s) =>
          s.code.toLowerCase().includes(q) || s.name.toLowerCase().includes(q)
      );
      return {
        data: hits.slice(0, 10),
        reading: {
          value: hits.length,
          source: 'fixture' as const,
          fetchedAt: toIstIso(ctx.now),
          validAt: toIstIso(ctx.now),
          stale: false,
        },
      };
    }
  }
  return callRailRadar<RailStationHit[]>(
    {
      path: `/v1/lookup/search/stations?q=${encodeURIComponent(query)}&limit=10`,
      cachePk: `CACHE#SEARCH#STN#${q}`,
      cacheSk: 'LIST',
      freshMs: RAIL_SCHED_TTL_SEC * 1000,
      ttlSeconds: RAIL_SCHED_TTL_SEC,
      fixtureFile: 'railradar-stations.json',
    },
    ctx
  );
}

export async function searchRailTrains(query: string, ctx: AdapterContext) {
  const q = query.trim().toLowerCase();
  if (ctx.mode === 'fixtures') {
    const raw = await ctx.readFixture<TrainSearchHit[]>('railradar-trains.json', 'railradar');
    if (raw) {
      const hits = raw.filter(
        (t) =>
          t.trainNumber.toLowerCase().includes(q) ||
          t.trainName.toLowerCase().includes(q) ||
          t.routeLabel.toLowerCase().includes(q)
      );
      return {
        data: hits.slice(0, 10),
        reading: {
          value: hits.length,
          source: 'fixture' as const,
          fetchedAt: toIstIso(ctx.now),
          validAt: toIstIso(ctx.now),
          stale: false,
        },
      };
    }
  }

  return callRailRadar<TrainSearchHit[]>(
    {
      path: `/v1/lookup/search/trains?q=${encodeURIComponent(query)}&limit=10`,
      cachePk: `CACHE#SEARCH#TRN#${q}`,
      cacheSk: 'LIST',
      freshMs: RAIL_SCHED_TTL_SEC * 1000,
      ttlSeconds: RAIL_SCHED_TTL_SEC,
      fixtureFile: 'railradar-trains.json',
    },
    ctx
  );
}
