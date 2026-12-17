import { randomUUID } from 'node:crypto';
import { fetchCpcbStations } from '../adapters/cpcb.js';
import { fetchWithRetry, haversineKm, type AdapterContext } from '../adapters/fixtures.js';
import { fetchMapplsConditions } from '../adapters/mappls.js';
import { fetchOpenAqStations } from '../adapters/openaq.js';
import { fetchOpenMeteoWeather } from '../adapters/openMeteo.js';
import { fetchOpenMeteoAir } from '../adapters/openMeteoAir.js';
import { fetchOsrmRoute } from '../adapters/osrm.js';
import {
  fetchJourneyPlan,
  fetchTrainDelayProfile,
  fetchTrainExceptions,
  fetchTrainLive,
  fetchTrainSchedule,
  fetchTrainsBetween,
  searchRailStations,
  searchRailTrains,
  type RailScheduleData,
} from '../adapters/railRadar.js';
import { computeAirWindow } from '../core/airWindow.js';
import {
  cacheGet,
  cacheSet,
  createDynamoQuotaStore,
  defaultSettings,
  deleteAllForUser,
  deleteItem,
  emitCloudWatchMetrics,
  generateBriefing,
  getItem,
  loadFixtureFromDiskOrS3,
  loadSecrets,
  putItem,
  queryByPrefix,
  recordFixtureToS3,
  recordSourceHealth,
  scheduleOneOffWake,
} from '../core/cache.js';
import { computeConnectionVerdict } from '../core/connection.js';
import { FoggyAppError } from '../core/errors.js';
import { toIstHHmm, toIstIso, visibilityToFogBand } from '../core/fogBand.js';
import { computeFoggyScore } from '../core/foggyScore.js';
import {
  DEFAULT_RAILRADAR_GUARD_LIMIT,
  DEFAULT_RAILRADAR_MONTHLY_QUOTA,
  railQuotaMonthKey,
  reserveRailRadarCall,
} from '../core/quota.js';
import type {
  AirStation,
  AirStationsPayload,
  AirWindow,
  AlternativesPayload,
  BackupTrain,
  FogCurvePayload,
  InterchangeOption,
  PlaceOption,
  SourceHealth,
  SourceName,
  SourcesPayload,
  StationDetailPayload,
  TodayPayload,
  TrainLeg,
  UserSettings,
  WakeHistoryEntry,
  WatchDetailConnection,
  WatchDetailDeparture,
  WatchSummary,
} from '../core/types.js';
import { computeWakePlan } from '../core/wake.js';

export interface StoredConnectionWatch {
  id: string;
  kind: 'connection';
  deviceId: string;
  train1Number: string;
  train2Number: string;
  journeyDate: string; // YYYY-MM-DD
  interchangeCode: string;
  interchangeName: string;
  walkMinutes: number;
  boardingBuffer: number;
  notifyOnFlip: boolean;
  delayHistory: number[];
  lastVerdict?: WatchDetailConnection;
  createdAt: string;
  updatedAt: string;
}

export interface StoredDepartureWatch {
  id: string;
  kind: 'departure';
  deviceId: string;
  label: string;
  place: PlaceOption;
  originPlace: PlaceOption;
  deadline: string; // ISO
  mode: 'two-wheeler' | 'car' | 'auto';
  arrivalBuffer: number;
  prepMinutes: number;
  previousWakeBy: string | null;
  notifySent: boolean;
  unopenedAlert: boolean;
  lastPlan?: WatchDetailDeparture;
  createdAt: string;
  updatedAt: string;
}

export type StoredWatch = StoredConnectionWatch | StoredDepartureWatch;

export const DEFAULT_PATNA_PLACE: PlaceOption = {
  lat: 25.5941,
  lng: 85.1376,
  label: 'Patna',
  subtitle: 'Bihar',
};

const CURATED_PLACES: PlaceOption[] = [
  { lat: 25.5941, lng: 85.1376, label: 'Patna', subtitle: 'Bihar' },
  { lat: 25.6127, lng: 85.1376, label: 'Gandhi Maidan, Patna', subtitle: 'Central Patna' },
  { lat: 25.6039, lng: 85.1372, label: 'Patna Junction (PNBE)', subtitle: 'Railway station' },
  { lat: 25.5882, lng: 85.0442, label: 'Danapur, Patna', subtitle: 'West Patna' },
  { lat: 25.2705, lng: 83.1204, label: 'Mughalsarai (DDU)', subtitle: 'Uttar Pradesh' },
  { lat: 28.6419, lng: 77.2219, label: 'New Delhi (NDLS)', subtitle: 'Delhi' },
  { lat: 26.8467, lng: 80.9462, label: 'Lucknow', subtitle: 'Uttar Pradesh' },
  { lat: 26.4499, lng: 80.3319, label: 'Kanpur Central', subtitle: 'Uttar Pradesh' },
];

/**
 * In fixture mode, keeps recorded 2026-12-17 timestamps aligned if opened on another calendar date.
 */
function resolveEffectiveNow(mode: 'live' | 'fixtures', nowOverride?: Date): Date {
  if (nowOverride) return nowOverride;
  const realNow = new Date();
  if (mode === 'fixtures') {
    const todayIst = toIstIso(realNow).slice(0, 10);
    if (todayIst !== '2026-12-17') {
      return new Date('2026-12-17T19:13:00+05:30');
    }
  }
  return realNow;
}

export async function createAdapterContext(opts: {
  modeOverride?: 'live' | 'fixtures';
  now?: Date;
  onSourceTrace?: AdapterContext['onSourceTrace'];
}): Promise<AdapterContext> {
  const mode: 'live' | 'fixtures' =
    opts.modeOverride ?? (process.env.DATA_MODE === 'fixtures' ? 'fixtures' : 'live');
  const now = resolveEffectiveNow(mode, opts.now);
  const secrets = await loadSecrets();
  const quotaStore = createDynamoQuotaStore();
  const monthlyLimit = Number(process.env.RAILRADAR_MONTHLY_QUOTA || DEFAULT_RAILRADAR_MONTHLY_QUOTA);
  const guardLimit = Number(process.env.RAILRADAR_GUARD_LIMIT || DEFAULT_RAILRADAR_GUARD_LIMIT);

  return {
    mode,
    now,
    secrets: {
      railRadarKey: secrets.railRadarKey,
      dataGovKey: secrets.dataGovKey,
      openAqKey: secrets.openAqKey,
      mapplsKey: secrets.mapplsKey,
    },
    cacheGet: (pk, sk, freshMs) => cacheGet(pk, sk, freshMs, now),
    cacheSet: (pk, sk, val, ttl) => cacheSet(pk, sk, val, ttl, now),
    readFixture: (file, src) => loadFixtureFromDiskOrS3(file, src),
    recordFixture: (src, url, body) => recordFixtureToS3(src, url, body, now),
    emitMetric: (m) => emitCloudWatchMetrics(m),
    recordHealth: (h) => recordSourceHealth(h),
    reserveRailQuota: () =>
      reserveRailRadarCall(quotaStore, now, { monthlyLimit, guardLimit }),
    getRailQuotaUsed: async () => ({
      used: await quotaStore.getCount(railQuotaMonthKey(now)),
      limit: monthlyLimit,
    }),
    onSourceTrace: opts.onSourceTrace,
  };
}

export async function getUserSettings(deviceId: string): Promise<UserSettings> {
  const stored = await getItem<UserSettings & Record<string, unknown>>(
    `USER#${deviceId}`,
    'PROFILE'
  );
  const defaults = defaultSettings(deviceId);
  if (!stored) return defaults;
  return {
    ...defaults,
    ...stored,
    deviceId,
  };
}

export async function saveUserSettings(
  deviceId: string,
  patch: Partial<UserSettings>
): Promise<UserSettings> {
  const current = await getUserSettings(deviceId);
  const next: UserSettings = {
    ...current,
    ...patch,
    deviceId,
  };
  await putItem(`USER#${deviceId}`, 'PROFILE', next as unknown as Record<string, unknown>);
  return next;
}

export async function deleteAllUserData(deviceId: string): Promise<void> {
  const watches = await listUserWatches(deviceId);
  for (const w of watches) {
    await deleteItem('ACTIVE_WATCHES', `WATCH#${w.id}`);
    await deleteItem(`WATCH_INDEX#${w.id}`, 'OWNER');
  }
  await deleteAllForUser(deviceId);
}

export async function listUserWatches(deviceId: string): Promise<StoredWatch[]> {
  const items = await queryByPrefix<StoredWatch & Record<string, unknown>>(
    `USER#${deviceId}`,
    'WATCH#'
  );
  return items.map((it) => {
    const copy = { ...it };
    delete (copy as Record<string, unknown>).pk;
    delete (copy as Record<string, unknown>).sk;
    return copy as StoredWatch;
  });
}

async function saveWatch(watch: StoredWatch): Promise<void> {
  await putItem(
    `USER#${watch.deviceId}`,
    `WATCH#${watch.id}`,
    watch as unknown as Record<string, unknown>
  );
  await putItem(`WATCH_INDEX#${watch.id}`, 'OWNER', {
    deviceId: watch.deviceId,
    kind: watch.kind,
  });
  await putItem('ACTIVE_WATCHES', `WATCH#${watch.id}`, {
    deviceId: watch.deviceId,
    watchId: watch.id,
    kind: watch.kind,
  });
}

async function findWatchById(
  watchId: string,
  deviceIdHint?: string
): Promise<StoredWatch | null> {
  if (deviceIdHint) {
    const direct = await getItem<StoredWatch & Record<string, unknown>>(
      `USER#${deviceIdHint}`,
      `WATCH#${watchId}`
    );
    if (direct) return direct;
  }
  const idx = await getItem<{ deviceId?: string }>(`WATCH_INDEX#${watchId}`, 'OWNER');
  if (!idx?.deviceId) return null;
  return getItem<StoredWatch & Record<string, unknown>>(
    `USER#${idx.deviceId}`,
    `WATCH#${watchId}`
  );
}

function combineDateAndHHmmIst(dateYmd: string, hhmm: string, dayOffset = 0): string {
  const [y, m, d] = dateYmd.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  const base = Date.UTC(y, (m || 1) - 1, d || 1, (hh || 0), (mm || 0), 0);
  // Shift back 5h30m to convert IST wall clock to UTC epoch
  const utcMs = base - 330 * 60_000 + dayOffset * 86_400_000;
  return toIstIso(utcMs);
}

function buildLegFromSchedule(
  sched: RailScheduleData,
  fromCode: string,
  toCode: string,
  dateYmd: string,
  liveDelayMinutes: number | null,
  delayKnown: boolean,
  platform: string | null,
  platformChangedFrom: string | null,
  lastReportAt: string | null,
  positionNote: string | null,
  reliability: 'solid' | 'fragile' | 'unknown'
): TrainLeg {
  const fromStop =
    sched.route.find((r) => r.stationCode === fromCode) ?? sched.route[0];
  const toStop =
    sched.route.find((r) => r.stationCode === toCode) ??
    sched.route[sched.route.length - 1];

  const depDayOffset = Math.max(0, (fromStop?.day ?? 1) - 1);
  const arrDayOffset = Math.max(0, (toStop?.day ?? 1) - 1);

  const scheduledDeparture = combineDateAndHHmmIst(
    dateYmd,
    fromStop?.scheduledDeparture || '06:00',
    depDayOffset
  );
  const scheduledArrival = combineDateAndHHmmIst(
    dateYmd,
    toStop?.scheduledArrival || '09:00',
    arrDayOffset
  );

  const expectedArrival =
    delayKnown && liveDelayMinutes !== null
      ? toIstIso(new Date(scheduledArrival).getTime() + liveDelayMinutes * 60_000)
      : null;

  return {
    trainNumber: sched.trainNumber,
    trainName: sched.trainName,
    fromCode: fromStop?.stationCode ?? sched.fromCode,
    fromName: fromStop?.stationName ?? sched.fromName,
    toCode: toStop?.stationCode ?? sched.toCode,
    toName: toStop?.stationName ?? sched.toName,
    scheduledDeparture,
    scheduledArrival,
    expectedArrival,
    delayMinutes: liveDelayMinutes,
    delayKnown,
    platform: platform ?? toStop?.platform ?? fromStop?.platform ?? null,
    platformChangedFrom,
    reliability,
    lastReportAt,
    positionNote,
  };
}

export async function detectInterchanges(
  train1Number: string,
  train2Number: string,
  dateYmd: string,
  ctx: AdapterContext
): Promise<InterchangeOption[]> {
  const [s1, s2] = await Promise.all([
    fetchTrainSchedule(train1Number, ctx),
    fetchTrainSchedule(train2Number, ctx),
  ]);
  if (s1.error) throw s1.error;
  if (s2.error) throw s2.error;
  if (!s1.data || !s2.data) {
    throw new FoggyAppError('NOT_FOUND', 'Could not load train schedules.', {
      source: 'railradar',
    });
  }

  const s2ByCode = new Map(s2.data.route.map((r) => [r.stationCode, r]));
  const matches: InterchangeOption[] = [];

  for (const stop1 of s1.data.route) {
    if (stop1.sequence === 1) continue; // train 1 hasn't travelled yet
    const stop2 = s2ByCode.get(stop1.stationCode);
    if (!stop2) continue;
    const arr1 = combineDateAndHHmmIst(dateYmd, stop1.scheduledArrival, (stop1.day || 1) - 1);
    const dep2 = combineDateAndHHmmIst(dateYmd, stop2.scheduledDeparture, (stop2.day || 1) - 1);
    let gapMinutes = Math.round(
      (new Date(dep2).getTime() - new Date(arr1).getTime()) / 60_000
    );
    if (gapMinutes < 0) gapMinutes += 24 * 60;
    if (gapMinutes >= 15 && gapMinutes <= 720) {
      matches.push({
        code: stop1.stationCode,
        name: stop1.stationName,
        leg1Arrival: arr1,
        leg2Departure: combineDateAndHHmmIst(
          dateYmd,
          stop2.scheduledDeparture,
          Math.max(0, (stop2.day || 1) - 1)
        ),
        gapMinutes,
      });
    }
  }

  // Prefer realistic transfer gaps (30m to 180m) first
  matches.sort((a, b) => Math.abs(a.gapMinutes - 75) - Math.abs(b.gapMinutes - 75));
  return matches;
}

export async function evaluateConnectionWatch(
  watch: StoredConnectionWatch,
  ctx: AdapterContext
): Promise<WatchDetailConnection> {
  const [sched1Res, sched2Res, live1Res, live2Res, delay1Res, delay2Res, wxRes, planRes] =
    await Promise.all([
      fetchTrainSchedule(watch.train1Number, ctx),
      fetchTrainSchedule(watch.train2Number, ctx),
      fetchTrainLive(watch.train1Number, watch.journeyDate, ctx),
      fetchTrainLive(watch.train2Number, watch.journeyDate, ctx),
      fetchTrainDelayProfile(watch.train1Number, ctx),
      fetchTrainDelayProfile(watch.train2Number, ctx),
      fetchOpenMeteoWeather(
        { lat: 25.2705, lng: 83.1204, label: watch.interchangeName },
        ctx
      ),
      fetchJourneyPlan('PNBE', 'NDLS', watch.journeyDate, ctx),
    ]);

  if (sched1Res.error && !sched1Res.data) throw sched1Res.error;
  if (sched2Res.error && !sched2Res.data) throw sched2Res.error;
  if (!sched1Res.data || !sched2Res.data) {
    throw new FoggyAppError('NOT_FOUND', 'Train schedule not found.', {
      source: 'railradar',
    });
  }

  const live1 = live1Res.data;
  const live2 = live2Res.data;

  const stop1Live = live1?.route?.find((r) => r.stationCode === watch.interchangeCode);
  const stop2Live = live2?.route?.find((r) => r.stationCode === watch.interchangeCode);

  const leg1Delay =
    stop1Live?.delayArrival ?? live1?.delayMinutes ?? null;
  const leg2Delay =
    stop2Live?.delayDeparture ?? live2?.delayMinutes ?? null;

  const leg1Platform = stop1Live?.platform ?? null;
  const leg1ChangedFrom = stop1Live?.platformChangedFrom ?? null;
  const leg2Platform = stop2Live?.platform ?? null;
  const leg2ChangedFrom = stop2Live?.platformChangedFrom ?? null;

  const delayHist1 =
    delay1Res.data?.route.find((r) => r.stationCode === watch.interchangeCode)
      ?.arrivalDelayMinutes ??
    delay1Res.data?.summary?.averageArrivalDelayMinutes ??
    null;
  const delayHist2 =
    delay2Res.data?.route.find((r) => r.stationCode === watch.interchangeCode)
      ?.departureDelayMinutes ??
    delay2Res.data?.summary?.averageDepartureDelayMinutes ??
    null;

  const punctuality1 = delay1Res.data?.summary?.punctualityPercentage ?? 60;
  const punctuality2 = delay2Res.data?.summary?.punctualityPercentage ?? 80;

  const leg1 = buildLegFromSchedule(
    sched1Res.data,
    sched1Res.data.fromCode,
    watch.interchangeCode,
    watch.journeyDate,
    leg1Delay,
    Boolean(live1?.isLive && leg1Delay !== null),
    leg1Platform,
    leg1ChangedFrom,
    live1?.lastUpdatedAt ?? null,
    live1?.currentLocation?.note ??
      (live1?.nextHalt?.distanceKm
        ? `${live1.nextHalt.distanceKm} km before ${live1.nextHalt.stationCode ?? watch.interchangeCode}`
        : null),
    punctuality1 >= 75 ? 'solid' : 'fragile'
  );

  const leg2 = buildLegFromSchedule(
    sched2Res.data,
    watch.interchangeCode,
    sched2Res.data.toCode,
    watch.journeyDate,
    leg2Delay,
    Boolean(live2?.isLive && leg2Delay !== null),
    leg2Platform,
    leg2ChangedFrom,
    live2?.lastUpdatedAt ?? null,
    null,
    punctuality2 >= 75 ? 'solid' : 'fragile'
  );

  // Align leg2 date if leg2 departs after midnight relative to leg1 arrival
  const arr1Ms = new Date(leg1.scheduledArrival).getTime();
  let dep2Ms = new Date(leg2.scheduledDeparture).getTime();
  if (dep2Ms < arr1Ms - 6 * 3_600_000) {
    dep2Ms += 86_400_000;
    leg2.scheduledDeparture = toIstIso(dep2Ms);
    leg2.scheduledArrival = toIstIso(new Date(leg2.scheduledArrival).getTime() + 86_400_000);
  }

  // Fog band on approach hour
  const points = wxRes.curve?.points ?? [];
  let approachVis = wxRes.reading.value;
  let fogForecastFlat = true;
  if (points.length > 0) {
    let bestIdx = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < points.length; i++) {
      const diff = Math.abs(new Date(points[i].t).getTime() - arr1Ms);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = i;
      }
    }
    approachVis = points[bestIdx].meters;
    const slice = points.slice(Math.max(0, bestIdx - 1), bestIdx + 2);
    fogForecastFlat = new Set(slice.map((p) => p.band)).size <= 1;
  }

  const fogBandOnApproach =
    approachVis !== null ? visibilityToFogBand(approachVis) : 'clear';

  // Build backups from planner + between
  const backups: BackupTrain[] = [];
  const planBackup = planRes.data?.itineraries?.[0]?.transfers?.[0]?.backup;
  if (planBackup && planBackup.trainNumber !== watch.train2Number) {
    const depMs = new Date(planBackup.departure).getTime();
    const arrIso = planBackup.arrival ?? toIstIso(depMs + 10 * 3_600_000);
    const laterMin = Math.max(
      15,
      Math.round((new Date(arrIso).getTime() - new Date(leg2.scheduledArrival).getTime()) / 60_000)
    );
    backups.push({
      trainNumber: planBackup.trainNumber,
      trainName: planBackup.trainName,
      departure: planBackup.departure,
      arrival: arrIso,
      platform: planBackup.platform ?? null,
      arrivesLaterMinutes: laterMin,
      note: 'same station, no change',
    });
  }

  const reportAgeMin = live1?.lastUpdatedAt
    ? Math.max(0, Math.round((ctx.now.getTime() - new Date(live1.lastUpdatedAt).getTime()) / 60_000))
    : null;

  const baseVerdict = computeConnectionVerdict({
    id: watch.id,
    leg1,
    leg2,
    interchange: { code: watch.interchangeCode, name: watch.interchangeName },
    walkMinutes: watch.walkMinutes,
    boardingBuffer: watch.boardingBuffer,
    histAvgDelayAtInterchange: delayHist1,
    histAvgDelay2: delayHist2,
    fogBandOnApproach,
    backups,
    railLastReportAgeMinutes: reportAgeMin,
    railStale: live1Res.reading.stale,
    weatherStale: wxRes.reading.stale,
    fogForecastFlat,
    now: ctx.now,
  });

  const trend = [...(watch.delayHistory ?? [])];
  if (typeof leg1.delayMinutes === 'number') {
    if (trend.length === 0 || trend[trend.length - 1] !== leg1.delayMinutes) {
      trend.push(leg1.delayMinutes);
    }
  }
  const delayTrendMinutes = trend.slice(-3);

  return {
    ...baseVerdict,
    isLive: live1?.status === 'running' && Boolean(live1.isLive),
    delayTrendMinutes,
    notifyOnFlip: watch.notifyOnFlip,
    journeyDate: watch.journeyDate,
    railReading: live1Res.reading,
    weatherReading: wxRes.reading,
  };
}

export async function createConnectionWatch(
  input: {
    deviceId: string;
    train1Number: string;
    train2Number: string;
    journeyDate: string;
    interchangeCode?: string;
    walkMinutes: number;
    boardingBuffer: number;
  },
  ctx: AdapterContext
): Promise<WatchDetailConnection> {
  const interchanges = await detectInterchanges(
    input.train1Number,
    input.train2Number,
    input.journeyDate,
    ctx
  );
  const chosen =
    interchanges.find((c) => c.code === input.interchangeCode) ?? interchanges[0];
  if (!chosen) {
    throw new FoggyAppError(
      'BAD_INPUT',
      `Trains ${input.train1Number} and ${input.train2Number} share no matching transfer station.`,
      { source: 'railradar', retryable: false }
    );
  }

  const nowIso = toIstIso(ctx.now);
  const watch: StoredConnectionWatch = {
    id: `conn-${randomUUID().slice(0, 8)}`,
    kind: 'connection',
    deviceId: input.deviceId,
    train1Number: input.train1Number,
    train2Number: input.train2Number,
    journeyDate: input.journeyDate,
    interchangeCode: chosen.code,
    interchangeName: chosen.name,
    walkMinutes: input.walkMinutes,
    boardingBuffer: input.boardingBuffer,
    notifyOnFlip: false,
    delayHistory: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const detail = await evaluateConnectionWatch(watch, ctx);
  watch.delayHistory = detail.delayTrendMinutes;
  watch.lastVerdict = detail;
  await saveWatch(watch);
  return detail;
}

export async function evaluateDepartureWatch(
  input: {
    id: string;
    label: string;
    place: PlaceOption;
    originPlace: PlaceOption;
    deadline: string;
    mode: 'two-wheeler' | 'car' | 'auto';
    arrivalBuffer: number;
    prepMinutes: number;
    previousWakeBy: string | null;
  },
  ctx: AdapterContext
): Promise<Omit<WatchDetailDeparture, 'history' | 'notifySent' | 'unopenedAlert'>> {
  const [osrmRes, wxRes] = await Promise.all([
    fetchOsrmRoute(
      {
        fromLat: input.originPlace.lat,
        fromLng: input.originPlace.lng,
        toLat: input.place.lat,
        toLng: input.place.lng,
      },
      ctx
    ),
    fetchOpenMeteoWeather(input.place, ctx),
  ]);

  const deadlineMs = new Date(input.deadline).getTime();
  const estLeaveMs = deadlineMs - 45 * 60_000;
  const points = wxRes.curve?.points ?? [];
  let depPoint = points[0] ?? null;
  let bestDiff = Infinity;
  for (const pt of points) {
    const diff = Math.abs(new Date(pt.t).getTime() - estLeaveMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      depPoint = pt;
    }
  }

  const visAtDep = depPoint
    ? {
        value: depPoint.meters,
        source: wxRes.reading.source,
        fetchedAt: wxRes.reading.fetchedAt,
        validAt: depPoint.t,
        stale: wxRes.reading.stale,
      }
    : wxRes.reading;

  const plan = computeWakePlan({
    id: input.id,
    label: input.label,
    place: { lat: input.place.lat, lng: input.place.lng, label: input.place.label },
    deadline: input.deadline,
    mode: input.mode,
    osrmDurationSeconds: osrmRes.durationSeconds ?? 1800,
    osrmFetchedAt: osrmRes.reading.fetchedAt,
    osrmStale: osrmRes.reading.stale,
    visibilityAtDeparture: visAtDep,
    hourlyPoints: points,
    clearsAt: wxRes.curve?.clearsAt ?? null,
    arrivalBuffer: input.arrivalBuffer,
    parkAndWalk: 0,
    prepMinutes: input.prepMinutes,
    previousWakeBy: input.previousWakeBy,
    now: ctx.now,
  });

  return {
    ...plan,
    osrmReading: osrmRes.reading,
    weatherReading: wxRes.reading,
    parkAndWalkMinutes: 0,
  };
}

export async function createDepartureWatch(
  input: {
    deviceId: string;
    label: string;
    place: PlaceOption;
    originPlace: PlaceOption;
    deadline: string;
    mode: 'two-wheeler' | 'car' | 'auto';
    arrivalBuffer: number;
    prepMinutes: number;
  },
  ctx: AdapterContext
): Promise<WatchDetailDeparture> {
  const id = `dep-${randomUUID().slice(0, 8)}`;
  const evaluated = await evaluateDepartureWatch(
    { ...input, id, previousWakeBy: null },
    ctx
  );
  const nowIso = toIstIso(ctx.now);

  const detail: WatchDetailDeparture = {
    ...evaluated,
    history: [
      {
        checkedAt: nowIso,
        wakeBy: evaluated.wakeBy,
        leaveBy: evaluated.leaveBy,
        deltaMinutes: null,
        visibilityMeters: evaluated.visibilityAtDeparture.value,
        note: 'Initial wake plan saved',
      },
    ],
    notifySent: false,
    unopenedAlert: false,
  };

  const watch: StoredDepartureWatch = {
    id,
    kind: 'departure',
    deviceId: input.deviceId,
    label: input.label,
    place: input.place,
    originPlace: input.originPlace,
    deadline: input.deadline,
    mode: input.mode,
    arrivalBuffer: input.arrivalBuffer,
    prepMinutes: input.prepMinutes,
    previousWakeBy: evaluated.wakeBy,
    notifySent: false,
    unopenedAlert: false,
    lastPlan: detail,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  await saveWatch(watch);
  await putItem(
    `WATCH#${id}`,
    `STATE#${nowIso}`,
    detail.history[0] as unknown as Record<string, unknown>,
    30 * 86_400,
    ctx.now
  );

  // Schedule EventBridge one-off re-checks at T-90, T-60, and wakeBy if in the future
  const leaveMs = new Date(evaluated.leaveBy).getTime();
  const wakeMs = new Date(evaluated.wakeBy).getTime();
  const nowMs = ctx.now.getTime();
  const jobs: { suffix: string; ms: number; reason: string }[] = [
    { suffix: 't90', ms: leaveMs - 90 * 60_000, reason: 'T-90 re-check' },
    { suffix: 't60', ms: leaveMs - 60 * 60_000, reason: 'T-60 re-check' },
    { suffix: 'wake', ms: wakeMs, reason: 'Wake notification' },
  ];
  for (const job of jobs) {
    if (job.ms > nowMs + 60_000) {
      await scheduleOneOffWake({
        scheduleName: `foggy-${id}-${job.suffix}`,
        fireAtIstIso: toIstIso(job.ms),
        payload: { type: 'departure_recheck', watchId: id, deviceId: input.deviceId, reason: job.reason },
      });
    }
  }

  return detail;
}

export async function getWatchDetail(
  watchId: string,
  deviceId: string | undefined,
  ctx: AdapterContext
): Promise<WatchDetailConnection | WatchDetailDeparture> {
  const stored = await findWatchById(watchId, deviceId);
  if (!stored) {
    // Support pre-seeded fixture watches seamlessly in fixture mode
    if (ctx.mode === 'fixtures' && watchId === 'demo-conn-1') {
      const seeded: StoredConnectionWatch = {
        id: 'demo-conn-1',
        kind: 'connection',
        deviceId: deviceId || 'demo',
        train1Number: '12309',
        train2Number: '12393',
        journeyDate: '2026-12-17',
        interchangeCode: 'DDU',
        interchangeName: 'Pt. DD Upadhyaya Jn',
        walkMinutes: 12,
        boardingBuffer: 12,
        notifyOnFlip: true,
        delayHistory: [24, 31, 38],
        createdAt: toIstIso(ctx.now),
        updatedAt: toIstIso(ctx.now),
      };
      return evaluateConnectionWatch(seeded, ctx);
    }
    if (ctx.mode === 'fixtures' && watchId === 'demo-dep-1') {
      const evaluated = await evaluateDepartureWatch(
        {
          id: 'demo-dep-1',
          label: 'Paper 2, 09:00',
          place: { lat: 25.6127, lng: 85.1376, label: 'Gandhi Maidan, Patna' },
          originPlace: { lat: 25.5882, lng: 85.0442, label: 'Danapur, Patna' },
          deadline: '2026-12-18T09:00:00+05:30',
          mode: 'car',
          arrivalBuffer: 15,
          prepMinutes: 45,
          previousWakeBy: '2026-12-18T07:38:00+05:30',
        },
        ctx
      );
      return {
        ...evaluated,
        history: [
          {
            checkedAt: '2026-12-17T19:00:00+05:30',
            wakeBy: evaluated.wakeBy,
            leaveBy: evaluated.leaveBy,
            deltaMinutes: evaluated.deltaMinutes,
            visibilityMeters: evaluated.visibilityAtDeparture.value,
            note: 'Visibility dropped to 340 m at 07:00',
          },
          {
            checkedAt: '2026-12-17T17:30:00+05:30',
            wakeBy: '2026-12-18T07:38:00+05:30',
            leaveBy: '2026-12-18T08:23:00+05:30',
            deltaMinutes: null,
            visibilityMeters: 900,
            note: 'Initial wake plan saved',
          },
        ],
        notifySent: false,
        unopenedAlert: false,
      };
    }
    throw new FoggyAppError('NOT_FOUND', 'Watch not found.');
  }

  if (stored.kind === 'connection') {
    const detail = await evaluateConnectionWatch(stored, ctx);
    stored.delayHistory = detail.delayTrendMinutes;
    stored.lastVerdict = detail;
    stored.updatedAt = toIstIso(ctx.now);
    await saveWatch(stored);
    return detail;
  }

  const evaluated = await evaluateDepartureWatch(
    {
      id: stored.id,
      label: stored.label,
      place: stored.place,
      originPlace: stored.originPlace,
      deadline: stored.deadline,
      mode: stored.mode,
      arrivalBuffer: stored.arrivalBuffer,
      prepMinutes: stored.prepMinutes,
      previousWakeBy: stored.previousWakeBy,
    },
    ctx
  );

  const histItems = await queryByPrefix<WakeHistoryEntry & Record<string, unknown>>(
    `WATCH#${stored.id}`,
    'STATE#',
    { scanIndexForward: false, limit: 20 }
  );
  const history: WakeHistoryEntry[] = histItems.map((h) => ({
    checkedAt: h.checkedAt,
    wakeBy: h.wakeBy,
    leaveBy: h.leaveBy,
    deltaMinutes: h.deltaMinutes,
    visibilityMeters: h.visibilityMeters,
    note: h.note,
  }));

  // Clear unopened banner once opened
  if (stored.unopenedAlert) {
    stored.unopenedAlert = false;
    await saveWatch(stored);
  }

  return {
    ...evaluated,
    history,
    notifySent: stored.notifySent,
    unopenedAlert: false,
  };
}

export async function getAlternativesForWatch(
  watchId: string,
  deviceId: string | undefined,
  ctx: AdapterContext
): Promise<AlternativesPayload> {
  const detail = await getWatchDetail(watchId, deviceId, ctx);
  if (detail.kind !== 'connection') {
    throw new FoggyAppError('BAD_INPUT', 'Alternatives apply only to connection watches.');
  }

  const [betweenRes, exceptionsRes, planRes] = await Promise.all([
    fetchTrainsBetween(
      detail.interchange.code,
      detail.leg2.toCode,
      detail.journeyDate,
      ctx
    ),
    fetchTrainExceptions(ctx),
    fetchJourneyPlan(
      detail.leg1.fromCode,
      detail.leg2.toCode,
      detail.journeyDate,
      ctx
    ),
  ]);

  const cancelledSet = new Set(
    (exceptionsRes.data ?? [])
      .filter((e) => e.type === 'cancelled')
      .map((e) => e.trainNumber)
  );

  const leg1ExpectedMs = new Date(
    detail.leg1.expectedArrival ?? detail.leg1.scheduledArrival
  ).getTime();
  const minBoardMs = leg1ExpectedMs + (detail.walkMinutes + detail.boardingBuffer) * 60_000;
  const oldArrMs = new Date(detail.leg2.scheduledArrival).getTime();

  const candidateMap = new Map<
    string,
    BackupTrain & { probability: number; cancelled: boolean; exceptionNote?: string }
  >();

  const planBackup = planRes.data?.itineraries?.[0]?.transfers?.[0]?.backup;
  if (planBackup && planBackup.trainNumber !== detail.leg2.trainNumber) {
    const depMs = new Date(planBackup.departure).getTime();
    const arrIso = planBackup.arrival ?? toIstIso(depMs + 10 * 3_600_000);
    const later = Math.max(0, Math.round((new Date(arrIso).getTime() - oldArrMs) / 60_000));
    const cancelled = cancelledSet.has(planBackup.trainNumber);
    candidateMap.set(planBackup.trainNumber, {
      trainNumber: planBackup.trainNumber,
      trainName: planBackup.trainName,
      departure: planBackup.departure,
      arrival: arrIso,
      platform: planBackup.platform ?? null,
      arrivesLaterMinutes: later,
      note: 'same station, no change',
      probability: cancelled ? 1 : 91,
      cancelled,
      ...(cancelled ? { exceptionNote: 'not running today' } : {}),
    });
  }

  for (const t of betweenRes.data ?? []) {
    if (t.trainNumber === detail.leg2.trainNumber || candidateMap.has(t.trainNumber)) continue;
    const depMs = new Date(t.departure).getTime();
    const arrMs = new Date(t.arrival).getTime();
    const margin = Math.round((depMs - minBoardMs) / 60_000);
    const prob = Math.min(99, Math.max(1, Math.round(100 / (1 + Math.exp(-margin / 12)))));
    const cancelled = cancelledSet.has(t.trainNumber);
    if (depMs < leg1ExpectedMs - 30 * 60_000) continue;

    candidateMap.set(t.trainNumber, {
      trainNumber: t.trainNumber,
      trainName: t.trainName,
      departure: t.departure,
      arrival: t.arrival,
      platform: t.platform ?? null,
      arrivesLaterMinutes: Math.max(0, Math.round((arrMs - oldArrMs) / 60_000)),
      note: 'same station, no change',
      probability: cancelled ? 1 : prob,
      cancelled,
      ...(cancelled ? { exceptionNote: 'not running today' } : {}),
    });
  }

  const all = [...candidateMap.values()].sort(
    (a, b) => new Date(a.arrival).getTime() - new Date(b.arrival).getTime()
  );
  const viable = all.filter((c) => !c.cancelled);
  const recommended = viable[0] ?? null;

  return {
    watchId,
    currentLeg2Number: detail.leg2.trainNumber,
    recommended,
    options: all.slice(0, 4),
    reading: betweenRes.reading,
    demoMode: ctx.mode === 'fixtures',
  };
}

export async function switchWatchLeg2(
  watchId: string,
  newTrain2Number: string,
  deviceId: string | undefined,
  ctx: AdapterContext
): Promise<WatchDetailConnection> {
  let stored = await findWatchById(watchId, deviceId);
  if (!stored && ctx.mode === 'fixtures' && watchId === 'demo-conn-1') {
    stored = {
      id: 'demo-conn-1',
      kind: 'connection',
      deviceId: deviceId || 'demo',
      train1Number: '12309',
      train2Number: '12393',
      journeyDate: '2026-12-17',
      interchangeCode: 'DDU',
      interchangeName: 'Pt. DD Upadhyaya Jn',
      walkMinutes: 12,
      boardingBuffer: 12,
      notifyOnFlip: true,
      delayHistory: [24, 31, 38],
      createdAt: toIstIso(ctx.now),
      updatedAt: toIstIso(ctx.now),
    };
  }
  if (!stored || stored.kind !== 'connection') {
    throw new FoggyAppError('NOT_FOUND', 'Connection watch not found.');
  }
  stored.train2Number = newTrain2Number;
  stored.updatedAt = toIstIso(ctx.now);
  const updated = await evaluateConnectionWatch(stored, ctx);
  stored.lastVerdict = updated;
  await saveWatch(stored);
  return updated;
}

export async function buildAirStations(
  place: PlaceOption,
  ctx: AdapterContext
): Promise<AirStationsPayload> {
  const [cpcbRes, openAqRes, mapplsRes] = await Promise.all([
    fetchCpcbStations(place, ctx),
    fetchOpenAqStations(place, ctx),
    fetchMapplsConditions(place, ctx),
  ]);

  let stations: AirStation[] = cpcbRes.stations;
  let fallbackMode = false;
  let fallbackBanner: string | null = null;
  let disagreementNote: string | null = null;
  let reading = cpcbRes.reading;

  // Check two-source disagreement (P2) when both CPCB and OpenAQ answer
  if (stations.length > 0 && openAqRes.stations.length > 0) {
    const c0 = stations[0];
    const o0 = openAqRes.stations[0];
    if (c0.aqi.value !== null && o0.aqi.value !== null) {
      const diff = Math.abs(c0.aqi.value - o0.aqi.value);
      if (diff > 30) {
        disagreementNote = `CPCB reads ${c0.aqi.value}, OpenAQ reads ${o0.aqi.value} near ${c0.name.split(',')[0]}.`;
      }
    }
  }

  if (stations.length === 0 && openAqRes.stations.length > 0) {
    stations = openAqRes.stations;
    reading = openAqRes.reading;
    fallbackMode = true;
    fallbackBanner = 'CPCB unavailable. Showing OpenAQ stations nearby.';
  }

  if (stations.length === 0 && mapplsRes.aqiValue !== null) {
    fallbackMode = true;
    fallbackBanner = 'Station data unavailable. This is a modelled reading for the area.';
    stations = [
      {
        id: 'mappls-area',
        name: `${place.label} area`,
        city: place.label,
        lat: place.lat,
        lng: place.lng,
        distanceKm: 0,
        aqi: mapplsRes.reading,
        aqiScale: 'CPCB',
        band: mapplsRes.aqiBand ?? 'Moderate',
        dominantPollutant: null,
        pollutants: [],
        lastUpdate: mapplsRes.reading.validAt,
        ageMinutes: 10,
        includedInRanking: true,
      },
    ];
    reading = mapplsRes.reading;
  }

  const nearest = stations[0];
  const nearestSummary = nearest
    ? `Nearest station ${nearest.distanceKm} km away, ${nearest.ageMinutes ?? 0} minutes old.`
    : 'No monitoring station within 25 km.';

  return {
    place,
    stations,
    nearestSummary,
    mapplsCrossCheck:
      mapplsRes.aqiValue !== null
        ? {
            value: mapplsRes.aqiValue,
            band: mapplsRes.aqiBand ?? 'Moderate',
            estimated: mapplsRes.estimated,
            fetchedAt: mapplsRes.reading.fetchedAt,
          }
        : null,
    fallbackMode,
    fallbackBanner,
    disagreementNote,
    reading,
    demoMode: ctx.mode === 'fixtures',
  };
}

export async function buildAirWindow(
  place: PlaceOption,
  activity: 'fielding' | 'batting' | 'running',
  durationMinutes: number,
  ctx: AdapterContext
): Promise<AirWindow & { demoMode: boolean }> {
  const [stationsRes, omAirRes, wxRes] = await Promise.all([
    buildAirStations(place, ctx),
    fetchOpenMeteoAir(place, ctx),
    fetchOpenMeteoWeather(place, ctx),
  ]);

  const hourlySeries = omAirRes.hourly.map((pt) => {
    const wxPt = wxRes.curve?.points.find((w) => w.t === pt.t);
    const metaPt = wxRes.hourlyMeta.find((m) => m.t === pt.t);
    return {
      t: pt.t,
      usAqi: pt.usAqi,
      visibilityMeters: wxPt?.meters ?? null,
      windKph: metaPt?.windKph ?? null,
    };
  });

  const airWin = computeAirWindow({
    place: { lat: place.lat, lng: place.lng, label: place.label },
    durationMinutes,
    activity,
    stations: stationsRes.stations,
    hourlySeries,
    now: ctx.now,
  });

  return {
    ...airWin,
    demoMode: ctx.mode === 'fixtures',
  };
}

export async function buildStationDetail(
  stationId: string,
  place: PlaceOption,
  ctx: AdapterContext
): Promise<StationDetailPayload> {
  const [stationsPayload, omAir] = await Promise.all([
    buildAirStations(place, ctx),
    fetchOpenMeteoAir(place, ctx),
  ]);

  const station =
    stationsPayload.stations.find((s) => s.id === stationId) ??
    stationsPayload.stations[0];
  if (!station) {
    throw new FoggyAppError('NOT_FOUND', 'Air station not found.');
  }

  return {
    station,
    trend24h: omAir.hourly.slice(0, 24).map((p) => ({
      t: p.t,
      aqi: p.usAqi,
      pm25: p.pm25,
    })),
    computationNote:
      station.aqiScale === 'CPCB'
        ? 'Indian AQI, computed from CPCB station averages.'
        : 'US AQI, from Open-Meteo regional air series.',
    demoMode: ctx.mode === 'fixtures',
  };
}

export async function buildFogCurvePayload(
  place: PlaceOption,
  deviceId: string | undefined,
  ctx: AdapterContext
): Promise<FogCurvePayload> {
  const [wxRes, airRes, watches] = await Promise.all([
    fetchOpenMeteoWeather(place, ctx),
    fetchOpenMeteoAir(place, ctx),
    deviceId ? listUserWatches(deviceId) : Promise.resolve([]),
  ]);

  if (!wxRes.curve) {
    throw new FoggyAppError('SOURCE_UNAVAILABLE', 'Weather visibility forecast unavailable.', {
      source: 'open-meteo',
    });
  }

  const firstWin = wxRes.curve.fogWindows[0];
  const formsAt = firstWin ? toIstHHmm(firstWin.start) : null;
  const briefing = await generateBriefing({
    visibilityMeters: wxRes.reading.value,
    placeLabel: place.label,
    formsAt,
    clearsAt: wxRes.curve.clearsAt,
  });

  const airHourly = wxRes.curve.points.map((pt) => {
    const airPt = airRes.hourly.find((a) => a.t === pt.t);
    const metaPt = wxRes.hourlyMeta.find((m) => m.t === pt.t);
    return {
      t: pt.t,
      aqi: airPt?.usAqi !== null && airPt?.usAqi !== undefined ? Math.round(airPt.usAqi) : 180,
      aqiScale: 'US' as const,
      pm25: airPt?.pm25 ?? null,
      windKph: metaPt?.windKph ?? null,
      dewSpreadC: metaPt?.dewSpreadC ?? null,
    };
  });

  const watchMarkers: FogCurvePayload['watchMarkers'] = [];
  for (const w of watches) {
    if (w.kind === 'departure' && w.lastPlan) {
      watchMarkers.push({
        time: w.lastPlan.leaveBy,
        label: `leave ${toIstHHmm(w.lastPlan.leaveBy)}`,
        kind: 'departure',
      });
    } else if (w.kind === 'connection' && w.lastVerdict) {
      watchMarkers.push({
        time: w.lastVerdict.impossibleAt,
        label: `dies ${toIstHHmm(w.lastVerdict.impossibleAt)}`,
        kind: 'connection',
      });
    }
  }

  return {
    curve: wxRes.curve,
    briefing: briefing.text,
    briefingSource: briefing.source,
    airHourly,
    watchMarkers,
    demoMode: ctx.mode === 'fixtures',
  };
}

export async function buildTodayPayload(
  place: PlaceOption,
  deviceId: string,
  ctx: AdapterContext
): Promise<TodayPayload> {
  const [wxRes, airStations, omAir, watches] = await Promise.all([
    fetchOpenMeteoWeather(place, ctx),
    buildAirStations(place, ctx),
    fetchOpenMeteoAir(place, ctx),
    listUserWatches(deviceId),
  ]);

  const currentMeta = wxRes.hourlyMeta[0] ?? null;
  const freshStationAqi = airStations.stations.find((s) => s.includedInRanking)?.aqi.value ?? null;
  const aqiForScore = freshStationAqi ?? omAir.reading.value;

  const scoreRes = computeFoggyScore({
    visibilityMeters: wxRes.reading.value,
    aqi: aqiForScore,
    windKph: currentMeta?.windKph ?? null,
  });

  const firstWin = wxRes.curve?.fogWindows[0];
  const formsAt = firstWin ? toIstHHmm(firstWin.start) : null;
  const briefing = await generateBriefing({
    visibilityMeters: wxRes.reading.value,
    placeLabel: place.label,
    formsAt,
    clearsAt: wxRes.curve?.clearsAt ?? null,
  });

  const watchSummaries: WatchSummary[] = [];
  let nextRisk: string | null = null;
  let lastRailFetch: string | null = null;

  for (const w of watches.slice(0, 3)) {
    if (w.kind === 'connection') {
      const v = w.lastVerdict ?? (await evaluateConnectionWatch(w, ctx));
      lastRailFetch = v.railReading.fetchedAt;
      watchSummaries.push({
        id: w.id,
        kind: 'connection',
        title: `${v.leg1.trainNumber} to ${v.leg2.trainNumber} at ${v.interchange.code}`,
        subtitle: v.verdictLine,
        verdict: v.verdict,
        verdictLabel: v.verdict === 'safe' ? 'Safe' : v.verdict === 'tight' ? 'Tight' : "Won't hold",
        timeMarkerIso: v.impossibleAt,
        timeMarkerLabel: toIstHHmm(v.impossibleAt),
        routePath: `/watch/${w.id}`,
        updatedAt: v.computedAt,
      });
      if (!nextRisk) {
        const currentDelay = v.leg1.delayMinutes ?? 0;
        const maxLate = Math.max(1, currentDelay + v.marginMinutes);
        nextRisk = `Connection dies at ${toIstHHmm(v.impossibleAt)} if ${v.leg1.trainNumber} is more than ${maxLate} minutes late.`;
      }
    } else {
      const p =
        w.lastPlan ??
        (await evaluateDepartureWatch(
          {
            id: w.id,
            label: w.label,
            place: w.place,
            originPlace: w.originPlace,
            deadline: w.deadline,
            mode: w.mode,
            arrivalBuffer: w.arrivalBuffer,
            prepMinutes: w.prepMinutes,
            previousWakeBy: w.previousWakeBy,
          },
          ctx
        ));
      watchSummaries.push({
        id: w.id,
        kind: 'departure',
        title: w.label,
        subtitle: `Wake ${toIstHHmm(p.wakeBy)}, leave ${toIstHHmm(p.leaveBy)}`,
        verdict: p.fogExtraMinutes >= 15 ? 'tight' : 'safe',
        verdictLabel: p.fogExtraMinutes >= 15 ? 'Tight' : 'Safe',
        timeMarkerIso: p.leaveBy,
        timeMarkerLabel: toIstHHmm(p.leaveBy),
        routePath: `/watch/${w.id}/wake`,
        updatedAt: p.computedAt,
      });
      if (!nextRisk && p.fogExtraMinutes > 0) {
        nextRisk = `Leave ${w.place.label} by ${toIstHHmm(p.leaveBy)}; fog adds ${p.fogExtraMinutes} minutes.`;
      }
    }
  }

  return {
    place,
    score: scoreRes.score,
    scoreBand: scoreRes.band,
    visibility: wxRes.reading,
    briefing: briefing.text,
    briefingSource: briefing.source,
    watches: watchSummaries,
    nextRisk,
    freshness: {
      weather: toIstHHmm(wxRes.reading.fetchedAt),
      air: toIstHHmm(airStations.reading.fetchedAt),
      rail: lastRailFetch ? toIstHHmm(lastRailFetch) : null,
    },
    sunrise: wxRes.curve?.sunrise ?? null,
    sunset: wxRes.curve?.sunset ?? null,
    demoMode: ctx.mode === 'fixtures',
  };
}

export async function searchPlaces(
  query: string,
  ctx: AdapterContext
): Promise<PlaceOption[]> {
  const q = query.trim().toLowerCase();
  if (!q) return CURATED_PLACES.slice(0, 6);

  const curatedMatches = CURATED_PLACES.filter(
    (p) =>
      p.label.toLowerCase().includes(q) ||
      (p.subtitle ?? '').toLowerCase().includes(q)
  );

  if (ctx.mode === 'fixtures' || curatedMatches.length >= 3) {
    return curatedMatches.length > 0 ? curatedMatches : CURATED_PLACES.slice(0, 3);
  }

  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=6&countryCode=IN&format=json`;
  const res = await fetchWithRetry(url);
  const body = res.json as {
    results?: { name: string; admin1?: string; latitude: number; longitude: number }[];
  } | null;

  const remote = (body?.results ?? []).map((r) => ({
    lat: r.latitude,
    lng: r.longitude,
    label: r.admin1 ? `${r.name}, ${r.admin1}` : r.name,
    subtitle: r.admin1,
  }));

  const combined = [...curatedMatches, ...remote];
  return combined.slice(0, 8);
}

export async function buildSourcesPayload(ctx: AdapterContext): Promise<SourcesPayload> {
  const names: SourceName[] = [
    'open-meteo',
    'open-meteo-air',
    'railradar',
    'cpcb',
    'openaq',
    'mappls',
    'osrm',
  ];

  const quota = await ctx.getRailQuotaUsed();
  const guardAt = Number(process.env.RAILRADAR_GUARD_LIMIT || DEFAULT_RAILRADAR_GUARD_LIMIT);

  const sources: SourceHealth[] = [];
  const degraded: SourcesPayload['degraded'] = [];

  for (const name of names) {
    const stored = await getItem<SourceHealth & Record<string, unknown>>(
      `HEALTH#${name}`,
      'LATEST'
    );
    const entry: SourceHealth = stored
      ? {
          source: name,
          ok: stored.ok,
          lastSuccessAt: stored.lastSuccessAt,
          lastErrorAt: stored.lastErrorAt,
          lastErrorCode: stored.lastErrorCode,
          latencyMs: stored.latencyMs,
          callsThisMonth: name === 'railradar' ? quota.used : stored.callsThisMonth,
          quota: name === 'railradar' ? quota.limit : stored.quota,
          mode: ctx.mode,
        }
      : {
          source: name,
          ok: true,
          lastSuccessAt: ctx.mode === 'fixtures' ? toIstIso(ctx.now) : null,
          lastErrorAt: null,
          lastErrorCode: null,
          latencyMs: ctx.mode === 'fixtures' ? 2 : null,
          callsThisMonth: name === 'railradar' ? quota.used : null,
          quota: name === 'railradar' ? quota.limit : null,
          mode: ctx.mode,
        };
    sources.push(entry);

    if (ctx.mode === 'fixtures') {
      degraded.push({
        source: name,
        reason: 'Demo mode active: serving recorded fixtures',
        onFixtures: true,
      });
    } else if (!entry.ok && entry.lastErrorCode) {
      degraded.push({
        source: name,
        reason: `Last error: ${entry.lastErrorCode}`,
        onFixtures: false,
      });
    }
  }

  return {
    sources,
    railQuota: {
      used: quota.used,
      limit: quota.limit,
      guardAt,
      guarded: quota.used >= guardAt,
    },
    degraded,
    demoMode: ctx.mode === 'fixtures',
  };
}

export async function searchRailTrainsOrStations(query: string, ctx: AdapterContext) {
  const [trainsRes, stationsRes] = await Promise.all([
    searchRailTrains(query, ctx),
    searchRailStations(query, ctx),
  ]);
  return {
    trains: trainsRes.data ?? [],
    stations: stationsRes.data ?? [],
    reading: trainsRes.reading,
  };
}

export function generateIcsForWake(plan: WatchDetailDeparture): string {
  const fmtUtc = (iso: string) => {
    const d = new Date(iso);
    const pad = (n: number) => String(n).padStart(2, '0');
    return (
      `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T` +
      `${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
    );
  };
  const wakeStart = fmtUtc(plan.wakeBy);
  const wakeEnd = fmtUtc(new Date(new Date(plan.wakeBy).getTime() + 15 * 60_000).toISOString());
  const nowUtc = fmtUtc(new Date().toISOString());
  const desc = [
    `Leave by ${toIstHHmm(plan.leaveBy)} for ${plan.place.label}.`,
    `Travel ${plan.travelMinutes} min (fog adds ${plan.fogExtraMinutes} min), buffer ${plan.bufferMinutes} min.`,
  ].join(' ');

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Foggy//Winter Morning Companion//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${plan.id}@foggy`,
    `DTSTAMP:${nowUtc}`,
    `DTSTART:${wakeStart}`,
    `DTEND:${wakeEnd}`,
    `SUMMARY:Wake for ${plan.label}`,
    `DESCRIPTION:${desc}`,
    `LOCATION:${plan.place.label}`,
    'BEGIN:VALARM',
    'TRIGGER:PT0M',
    'ACTION:DISPLAY',
    `DESCRIPTION:Wake for ${plan.label}. Leave by ${toIstHHmm(plan.leaveBy)}.`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

export function nearestCuratedPlace(lat: number, lng: number): PlaceOption {
  let best = DEFAULT_PATNA_PLACE;
  let bestDist = Infinity;
  for (const p of CURATED_PLACES) {
    const d = haversineKm(lat, lng, p.lat, p.lng);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return bestDist < 15 ? best : { lat, lng, label: `${lat.toFixed(2)}, ${lng.toFixed(2)}` };
}
