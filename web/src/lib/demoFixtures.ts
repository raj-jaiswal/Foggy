import {
  clearAllLocalData,
  DEFAULT_PLACE,
  getHomePlace,
  getLocalSettings,
  getLocalWatches,
  saveLocalSettings,
  saveLocalWatches,
} from './device';
import { formatHHmm } from './format';
import type {
  AirStation,
  AirStationsPayload,
  AirWindow,
  AlternativesPayload,
  FogBand,
  FogCurvePayload,
  InterchangeOption,
  PlaceOption,
  SourcesPayload,
  StationDetailPayload,
  TodayPayload,
  TrainSearchHit,
  UserSettings,
  VisibilityPoint,
  WatchDetailConnection,
  WatchDetailDeparture,
  WatchSummary,
} from './types';

function visToBand(m: number): FogBand {
  if (m >= 5000) return 'clear';
  if (m >= 1000) return 'mist';
  if (m >= 500) return 'fog';
  if (m >= 200) return 'moderate';
  if (m >= 50) return 'dense';
  return 'very_dense';
}

function bandMult(b: FogBand): number {
  switch (b) {
    case 'clear':
      return 1.0;
    case 'mist':
      return 1.1;
    case 'fog':
      return 1.3;
    case 'moderate':
      return 1.5;
    case 'dense':
      return 1.75;
    case 'very_dense':
      return 2.0;
  }
}

const RAW_VIS = [
  820, 680, 520, 410, 340, 290, 360, 480,
  780, 1240, 2800, 4600, 6200, 7400, 8100, 5800,
  5400, 4900, 4380, 3200, 2100, 1400, 960, 740,
  590, 460, 380, 340, 310, 260, 340, 510,
  890, 1450, 3100, 5100, 6800, 7900, 8300, 7600,
  6200, 4800, 3600, 2400, 1600, 1100, 880, 640,
];

const RAW_TEMP = [
  11.4, 10.8, 10.2, 9.8, 9.3, 9.0, 9.4, 10.6,
  12.4, 14.8, 17.2, 19.4, 21.0, 21.8, 22.1, 21.4,
  19.8, 17.6, 15.8, 14.4, 13.5, 12.6, 11.9, 11.2,
  10.6, 10.1, 9.6, 9.2, 8.9, 8.7, 9.1, 10.3,
  12.1, 14.5, 16.9, 19.1, 20.8, 21.5, 21.9, 21.1,
  19.5, 17.3, 15.4, 14.1, 13.2, 12.4, 11.7, 11.0,
];

const RAW_DEW = [
  10.1, 9.9, 9.5, 9.2, 8.8, 8.7, 8.8, 9.5,
  10.5, 11.6, 12.1, 12.2, 12.4, 12.3, 12.3, 13.0,
  13.2, 12.9, 12.1, 11.5, 11.2, 10.8, 10.4, 10.1,
  9.7, 9.3, 9.0, 8.7, 8.6, 8.4, 8.6, 9.4,
  10.3, 11.5, 12.2, 12.3, 12.5, 12.3, 12.4, 13.0,
  13.2, 12.8, 12.1, 11.6, 11.2, 10.8, 10.4, 10.0,
];

const RAW_WIND = [
  1.4, 1.2, 1.0, 0.8, 0.6, 0.8, 1.1, 1.8,
  2.6, 4.2, 6.4, 8.8, 9.6, 9.2, 8.4, 6.8,
  5.2, 3.6, 2.4, 1.9, 1.5, 1.3, 1.1, 1.0,
  1.2, 1.0, 0.9, 0.7, 0.6, 0.8, 1.2, 2.1,
  3.4, 5.6, 8.2, 9.4, 10.1, 9.5, 8.6, 7.1,
  5.5, 3.9, 2.6, 2.1, 1.8, 1.5, 1.3, 1.1,
];

const RAW_US_AQI = [
  208, 212, 215, 216, 216, 215, 212, 208,
  204, 192, 178, 162, 154, 151, 157, 168,
  182, 196, 204, 209, 212, 214, 216, 216,
  215, 214, 213, 212, 211, 210, 208, 203,
  195, 180, 160, 148, 144, 146, 154, 166,
  181, 195, 203, 209, 213, 215, 216, 216,
];

const RAW_PM25 = [
  189.1, 195.4, 202.0, 208.5, 212.0, 210.4, 204.2, 196.0,
  182.4, 165.0, 146.2, 128.4, 118.0, 114.5, 121.0, 134.2,
  152.0, 171.4, 184.6, 191.2, 198.4, 204.0, 209.2, 212.8,
  208.0, 204.0, 201.5, 199.0, 197.2, 195.8, 190.4, 182.0,
  168.5, 148.0, 126.0, 112.0, 108.4, 110.2, 118.0, 131.5,
  149.0, 168.2, 182.0, 192.0, 199.5, 205.0, 209.0, 212.0,
];

const FIXTURE_PLACES: PlaceOption[] = [
  { lat: 25.5941, lng: 85.1376, label: 'Patna', subtitle: 'Bihar' },
  { lat: 25.6127, lng: 85.1376, label: 'Gandhi Maidan, Patna', subtitle: 'Central Patna' },
  { lat: 25.6039, lng: 85.1372, label: 'Patna Junction (PNBE)', subtitle: 'Railway station' },
  { lat: 25.5882, lng: 85.0442, label: 'Danapur, Patna', subtitle: 'West Patna' },
  { lat: 25.2705, lng: 83.1204, label: 'Mughalsarai (DDU)', subtitle: 'Uttar Pradesh' },
  { lat: 28.6419, lng: 77.2219, label: 'New Delhi (NDLS)', subtitle: 'Delhi' },
];

const FIXTURE_TRAINS: TrainSearchHit[] = [
  {
    trainNumber: '12309',
    trainName: 'Rajendra Nagar - New Delhi Tejas Rajdhani',
    fromCode: 'RJPB',
    toCode: 'NDLS',
    routeLabel: 'Rajendra Nagar - New Delhi',
  },
  {
    trainNumber: '12345',
    trainName: 'Saraighat Morning Express',
    fromCode: 'PNBE',
    toCode: 'DDU',
    routeLabel: 'Patna Jn - Mughalsarai (DDU)',
  },
  {
    trainNumber: '22456',
    trainName: 'Mughalsarai - New Delhi Superfast',
    fromCode: 'DDU',
    toCode: 'NDLS',
    routeLabel: 'Mughalsarai (DDU) - New Delhi',
  },
  {
    trainNumber: '12393',
    trainName: 'Sampoorna Kranti Express',
    fromCode: 'RJPB',
    toCode: 'NDLS',
    routeLabel: 'Rajendra Nagar - New Delhi',
  },
  {
    trainNumber: '12423',
    trainName: 'Dibrugarh - New Delhi Rajdhani',
    fromCode: 'DDU',
    toCode: 'NDLS',
    routeLabel: 'Mughalsarai (DDU) - New Delhi',
  },
];

const FIXTURE_STATIONS: AirStation[] = [
  {
    id: 'cpcb-drm-office-danapur-patna-bspcb-25-5882-85-0442',
    name: 'DRM Office Danapur, Patna - BSPCB',
    city: 'Patna',
    lat: 25.5882,
    lng: 85.0442,
    distanceKm: 4.0,
    aqi: {
      value: 168,
      source: 'fixture',
      fetchedAt: '2026-12-17T19:13:00+05:30',
      validAt: '2026-12-17T19:01:00+05:30',
      stale: false,
    },
    aqiScale: 'CPCB',
    band: 'Moderate',
    dominantPollutant: 'PM2.5',
    pollutants: [
      { id: 'PM2.5', avg: 80, unit: 'µg/m³', subIndex: 168 },
      { id: 'PM10', avg: 154, unit: 'µg/m³', subIndex: 136 },
      { id: 'NO2', avg: 48, unit: 'µg/m³', subIndex: 60 },
      { id: 'CO', avg: 1.2, unit: 'mg/m³', subIndex: 56 },
    ],
    lastUpdate: '2026-12-17T19:01:00+05:30',
    ageMinutes: 12,
    includedInRanking: true,
  },
  {
    id: 'cpcb-planetarium-complex-patna-bspcb-25-6098-85-1294',
    name: 'Planetarium Complex, Patna - BSPCB',
    city: 'Patna',
    lat: 25.6098,
    lng: 85.1294,
    distanceKm: 1.9,
    aqi: {
      value: 211,
      source: 'fixture',
      fetchedAt: '2026-12-17T19:13:00+05:30',
      validAt: '2026-12-17T18:52:00+05:30',
      stale: false,
    },
    aqiScale: 'CPCB',
    band: 'Poor',
    dominantPollutant: 'PM2.5',
    pollutants: [
      { id: 'PM2.5', avg: 94, unit: 'µg/m³', subIndex: 211 },
      { id: 'PM10', avg: 188, unit: 'µg/m³', subIndex: 159 },
      { id: 'NO2', avg: 58, unit: 'µg/m³', subIndex: 72 },
      { id: 'SO2', avg: 19, unit: 'µg/m³', subIndex: 24 },
    ],
    lastUpdate: '2026-12-17T18:52:00+05:30',
    ageMinutes: 21,
    includedInRanking: true,
  },
  {
    id: 'cpcb-govt-high-school-shikarpur-patna-bspcb',
    name: 'Govt. High School Shikarpur, Patna - BSPCB',
    city: 'Patna',
    lat: 25.5964,
    lng: 85.2094,
    distanceKm: 7.2,
    aqi: {
      value: 279,
      source: 'fixture',
      fetchedAt: '2026-12-17T19:13:00+05:30',
      validAt: '2026-12-17T18:45:00+05:30',
      stale: false,
    },
    aqiScale: 'CPCB',
    band: 'Poor',
    dominantPollutant: 'PM2.5',
    pollutants: [
      { id: 'PM2.5', avg: 114, unit: 'µg/m³', subIndex: 279 },
      { id: 'PM10', avg: 204, unit: 'µg/m³', subIndex: 169 },
      { id: 'O3', avg: 34, unit: 'µg/m³', subIndex: 34 },
    ],
    lastUpdate: '2026-12-17T18:45:00+05:30',
    ageMinutes: 28,
    includedInRanking: true,
  },
  {
    id: 'cpcb-muradpur-patna-bspcb-25-6202-85-1578',
    name: 'Muradpur, Patna - BSPCB',
    city: 'Patna',
    lat: 25.6202,
    lng: 85.1578,
    distanceKm: 3.5,
    aqi: {
      value: 111,
      source: 'fixture',
      fetchedAt: '2026-12-17T19:13:00+05:30',
      validAt: '2026-12-17T15:00:00+05:30',
      stale: true,
    },
    aqiScale: 'CPCB',
    band: 'Moderate',
    dominantPollutant: 'PM2.5',
    pollutants: [
      { id: 'PM2.5', avg: 64, unit: 'µg/m³', subIndex: 111 },
      { id: 'PM10', avg: 116, unit: 'µg/m³', subIndex: 111 },
      { id: 'NO2', avg: 36, unit: 'µg/m³', subIndex: 45 },
    ],
    lastUpdate: '2026-12-17T15:00:00+05:30',
    ageMinutes: 253,
    includedInRanking: false,
  },
  {
    id: 'cpcb-igsc-planetarium-annex-patna-bspcb',
    name: 'IGSC Planetarium Annex, Patna - BSPCB',
    city: 'Patna',
    lat: 25.6114,
    lng: 85.126,
    distanceKm: 2.2,
    aqi: {
      value: null,
      source: 'fixture',
      fetchedAt: '2026-12-17T19:13:00+05:30',
      validAt: '2026-12-17T18:40:00+05:30',
      stale: false,
      note: 'not enough pollutants',
    },
    aqiScale: 'CPCB',
    band: 'Unavailable',
    dominantPollutant: null,
    pollutants: [
      { id: 'PM2.5', avg: 104, unit: 'µg/m³', subIndex: 246 },
      { id: 'PM10', avg: 162, unit: 'µg/m³', subIndex: 141 },
    ],
    lastUpdate: '2026-12-17T18:40:00+05:30',
    ageMinutes: 33,
    includedInRanking: false,
  },
];

function buildSeedConnection(
  id = 'demo-conn-1',
  train1 = '12309',
  train2 = '12393',
  walkMinutes = 12,
  boardingBuffer = 12
): WatchDetailConnection {
  const isSwitched = train2 === '12423' || train2 === '12391';
  const schedDep2 =
    train2 === '12423'
      ? '2026-12-17T23:28:00+05:30'
      : train2 === '12391'
        ? '2026-12-18T00:45:00+05:30'
        : '2026-12-17T23:05:00+05:30';
  const schedArr2 =
    train2 === '12423'
      ? '2026-12-18T10:15:00+05:30'
      : train2 === '12391'
        ? '2026-12-18T11:55:00+05:30'
        : '2026-12-18T08:55:00+05:30';
  const train2Name =
    train2 === '12423'
      ? 'Dibrugarh - New Delhi Rajdhani'
      : train2 === '12391'
        ? 'Shramjeevi Express'
        : train2 === '22456'
          ? 'Mughalsarai - New Delhi Superfast'
          : 'Sampoorna Kranti Express';

  const delay1 = 38;
  const mult = 1.3; // fog 740m on approach
  const expDelay1 = Math.round(delay1 * mult); // 49
  const expDelay2 = train2 === '12423' ? 8 : 10;
  const schedArr1 = '2026-12-17T22:12:00+05:30';
  const arr1Ms = new Date(schedArr1).getTime() + expDelay1 * 60_000;
  const impMs = new Date(schedDep2).getTime() + expDelay2 * 60_000 - (walkMinutes + boardingBuffer) * 60_000;
  const margin = Math.round((impMs - arr1Ms) / 60_000);
  const sigma = Math.max(6, 0.25 * expDelay1);
  const prob = Math.min(99, Math.max(1, Math.round(100 / (1 + Math.exp(-margin / sigma)))));
  const verdict = prob >= 80 ? 'safe' : prob >= 55 ? 'tight' : 'blocked';
  const impossibleAt = new Date(impMs + 330 * 60_000).toISOString().replace('Z', '+05:30').slice(0, 19) + '+05:30';
  const impHHmm = formatHHmm(new Date(impMs).toISOString());

  const verdictLine =
    verdict === 'safe'
      ? `You'll make it, with ${margin} minutes spare.`
      : verdict === 'tight'
        ? `Tight. This connection dies at ${impHHmm}.`
        : `This connection dies at ${impHHmm}. Take the 12423 at 23:28.`;

  return {
    id,
    kind: 'connection',
    leg1: {
      trainNumber: train1,
      trainName:
        train1 === '12345'
          ? 'Saraighat Morning Express'
          : 'Rajendra Nagar - New Delhi Tejas Rajdhani',
      fromCode: 'PNBE',
      fromName: 'Patna Jn',
      toCode: 'DDU',
      toName: 'Pt. DD Upadhyaya Jn',
      scheduledDeparture: '2026-12-17T19:30:00+05:30',
      scheduledArrival: schedArr1,
      expectedArrival: new Date(new Date(schedArr1).getTime() + delay1 * 60_000).toISOString(),
      delayMinutes: delay1,
      delayKnown: true,
      platform: '4',
      platformChangedFrom: '2',
      reliability: 'fragile',
      lastReportAt: '2026-12-17T19:07:00+05:30',
      positionNote: '14 km before DDU',
    },
    leg2: {
      trainNumber: train2,
      trainName: train2Name,
      fromCode: 'DDU',
      fromName: 'Pt. DD Upadhyaya Jn',
      toCode: 'NDLS',
      toName: 'New Delhi',
      scheduledDeparture: schedDep2,
      scheduledArrival: schedArr2,
      expectedArrival: null,
      delayMinutes: expDelay2,
      delayKnown: true,
      platform: isSwitched ? '5' : '6',
      platformChangedFrom: null,
      reliability: 'solid',
      lastReportAt: '2026-12-17T19:08:00+05:30',
      positionNote: null,
    },
    interchange: { code: 'DDU', name: 'Pt. DD Upadhyaya Jn' },
    walkMinutes,
    boardingBuffer,
    marginMinutes: margin,
    probability: prob,
    verdict,
    impossibleAt: new Date(impMs).toISOString(),
    verdictLine,
    reasons: [
      {
        label: 'Fog on approach',
        detail: 'Fog (1.30x delay multiplier) into DDU.',
      },
      {
        label: 'Live delay',
        detail: '38 min late, updated 6 minutes ago.',
      },
      {
        label: 'Walking and buffer',
        detail: `${walkMinutes} min walk plus ${boardingBuffer} min boarding buffer.`,
      },
    ],
    confidence: {
      level: 'fair',
      reason: 'Fair. The fog forecast is steady, and the live rail report is 6 minutes old.',
    },
    backups: [
      {
        trainNumber: '12423',
        trainName: 'Dibrugarh - New Delhi Rajdhani',
        departure: '2026-12-17T23:28:00+05:30',
        arrival: '2026-12-18T10:15:00+05:30',
        platform: '5',
        arrivesLaterMinutes: 80,
        note: 'same station, no change',
      },
    ],
    fogBandOnApproach: 'fog',
    computedAt: '2026-12-17T19:13:00+05:30',
    isLive: true,
    delayTrendMinutes: [24, 31, 38],
    notifyOnFlip: true,
    journeyDate: '2026-12-17',
    railReading: {
      value: 1,
      source: 'fixture',
      fetchedAt: '2026-12-17T19:07:00+05:30',
      validAt: '2026-12-17T19:07:00+05:30',
      stale: false,
    },
    weatherReading: {
      value: 740,
      source: 'fixture',
      fetchedAt: '2026-12-17T19:00:00+05:30',
      validAt: '2026-12-17T22:00:00+05:30',
      stale: false,
    },
  };
}

function buildSeedDeparture(
  id = 'demo-dep-1',
  label = 'Paper 2, 09:00',
  place: PlaceOption = FIXTURE_PLACES[1],
  deadline = '2026-12-18T09:00:00+05:30',
  mode: 'two-wheeler' | 'car' | 'auto' = 'car',
  arrivalBuffer = 15,
  prepMinutes = 45
): WatchDetailDeparture {
  const modeMult = mode === 'two-wheeler' ? 0.85 : mode === 'auto' ? 1.15 : 1.0;
  const baseDrive = Math.round(24 * modeMult);
  const visMeters = 340;
  const travelMinutes = Math.round(24 * modeMult * bandMult(visToBand(visMeters)));
  const fogExtra = travelMinutes - baseDrive;
  const deadlineMs = new Date(deadline).getTime();
  const leaveByMs = deadlineMs - (travelMinutes + arrivalBuffer) * 60_000;
  const wakeByMs = leaveByMs - prepMinutes * 60_000;
  const prevWakeBy = new Date(wakeByMs + 20 * 60_000).toISOString();

  return {
    id,
    kind: 'departure',
    label,
    place: { lat: place.lat, lng: place.lng, label: place.label },
    deadline,
    mode,
    travelMinutes,
    fogExtraMinutes: fogExtra,
    bufferMinutes: arrivalBuffer,
    prepMinutes,
    leaveBy: new Date(leaveByMs).toISOString(),
    wakeBy: new Date(wakeByMs).toISOString(),
    previousWakeBy: prevWakeBy,
    deltaMinutes: -20,
    visibilityAtDeparture: {
      value: visMeters,
      source: 'fixture',
      fetchedAt: '2026-12-17T19:00:00+05:30',
      validAt: '2026-12-18T07:00:00+05:30',
      stale: false,
    },
    clearsAt: '09:00',
    confidence: {
      level: 'fair',
      reason: 'Fair. Visibility lifts between 07:00 and 09:00.',
    },
    reasons: [
      { label: 'Drive', detail: `${baseDrive} min free-flow ${mode} drive` },
      { label: 'Fog', detail: `fog adds ${fogExtra} min (${visMeters} m, moderate fog)` },
      { label: 'Buffer', detail: `${arrivalBuffer} min buffer plus ${prepMinutes} min prep` },
    ],
    computedAt: '2026-12-17T19:13:00+05:30',
    history: [
      {
        checkedAt: '2026-12-17T19:00:00+05:30',
        wakeBy: new Date(wakeByMs).toISOString(),
        leaveBy: new Date(leaveByMs).toISOString(),
        deltaMinutes: -20,
        visibilityMeters: 340,
        note: 'Visibility dropped to 340 m at 07:00',
      },
      {
        checkedAt: '2026-12-17T17:30:00+05:30',
        wakeBy: prevWakeBy,
        leaveBy: new Date(leaveByMs + 20 * 60_000).toISOString(),
        deltaMinutes: null,
        visibilityMeters: 900,
        note: 'Initial wake plan saved',
      },
    ],
    osrmReading: {
      value: 1440,
      source: 'fixture',
      fetchedAt: '2026-12-17T19:00:00+05:30',
      validAt: '2026-12-17T19:00:00+05:30',
      stale: false,
    },
    weatherReading: {
      value: 4380,
      source: 'fixture',
      fetchedAt: '2026-12-17T19:00:00+05:30',
      validAt: '2026-12-17T18:00:00+05:30',
      stale: false,
    },
    notifySent: false,
    unopenedAlert: false,
    parkAndWalkMinutes: 0,
  };
}

function getAllDemoWatches(): (WatchDetailConnection | WatchDetailDeparture)[] {
  const stored = getLocalWatches<WatchDetailConnection | WatchDetailDeparture>();
  if (stored.length > 0) return stored;
  return [buildSeedConnection(), buildSeedDeparture()];
}

export function resolveDemoCurve(place: PlaceOption): FogCurvePayload {
  const baseDate = new Date('2026-12-17T00:00:00+05:30').getTime();
  const points: VisibilityPoint[] = RAW_VIS.map((meters, idx) => ({
    t: new Date(baseDate + idx * 3_600_000).toISOString(),
    meters,
    band: visToBand(meters),
  }));

  const watches = getAllDemoWatches();
  const markers = watches.map((w) =>
    w.kind === 'departure'
      ? { time: w.leaveBy, label: `leave ${formatHHmm(w.leaveBy)}`, kind: 'departure' as const }
      : { time: w.impossibleAt, label: `dies ${formatHHmm(w.impossibleAt)}`, kind: 'connection' as const }
  );

  return {
    curve: {
      place: { lat: place.lat, lng: place.lng, label: place.label },
      points,
      fogWindows: [
        {
          start: '2026-12-17T22:00:00+05:30',
          end: '2026-12-18T09:00:00+05:30',
          worstMeters: 260,
          worstAt: '2026-12-18T05:00:00+05:30',
        },
      ],
      clearsAt: '09:00',
      sunrise: '2026-12-17T06:31:00+05:30',
      sunset: '2026-12-17T17:02:00+05:30',
      reading: {
        value: 4380,
        source: 'fixture',
        fetchedAt: '2026-12-17T19:00:00+05:30',
        validAt: '2026-12-17T18:00:00+05:30',
        stale: false,
      },
    },
    briefing: `4,380 m at ${place.label}. Fog forms after 22:00 and clears by 09:00.`,
    briefingSource: 'template',
    airHourly: points.map((pt, idx) => ({
      t: pt.t,
      aqi: RAW_US_AQI[idx] ?? 180,
      aqiScale: 'US' as const,
      pm25: RAW_PM25[idx] ?? null,
      windKph: RAW_WIND[idx] ?? null,
      dewSpreadC: Number(((RAW_TEMP[idx] ?? 12) - (RAW_DEW[idx] ?? 10)).toFixed(1)),
    })),
    watchMarkers: markers,
    demoMode: true,
  };
}

export function resolveDemoToday(place?: PlaceOption): TodayPayload {
  const chosen = place ?? getHomePlace() ?? DEFAULT_PLACE;
  const watches = getAllDemoWatches();
  const summaries: WatchSummary[] = watches.slice(0, 3).map((w) =>
    w.kind === 'connection'
      ? {
          id: w.id,
          kind: 'connection',
          title: `${w.leg1.trainNumber} to ${w.leg2.trainNumber} at ${w.interchange.code}`,
          subtitle: w.verdictLine,
          verdict: w.verdict,
          verdictLabel: w.verdict === 'safe' ? 'Safe' : w.verdict === 'tight' ? 'Tight' : "Won't hold",
          timeMarkerIso: w.impossibleAt,
          timeMarkerLabel: formatHHmm(w.impossibleAt),
          routePath: `/watch/${w.id}`,
          updatedAt: w.computedAt,
        }
      : {
          id: w.id,
          kind: 'departure',
          title: w.label,
          subtitle: `Wake ${formatHHmm(w.wakeBy)}, leave ${formatHHmm(w.leaveBy)}`,
          verdict: w.fogExtraMinutes >= 15 ? 'tight' : 'safe',
          verdictLabel: w.fogExtraMinutes >= 15 ? 'Tight' : 'Safe',
          timeMarkerIso: w.leaveBy,
          timeMarkerLabel: formatHHmm(w.leaveBy),
          routePath: `/watch/${w.id}/wake`,
          updatedAt: w.computedAt,
        }
  );

  const conn = watches.find((w): w is WatchDetailConnection => w.kind === 'connection');
  const nextRisk = conn
    ? `Connection dies at ${formatHHmm(conn.impossibleAt)} if ${conn.leg1.trainNumber} is more than ${Math.max(1, (conn.leg1.delayMinutes ?? 0) + conn.marginMinutes)} minutes late.`
    : null;

  return {
    place: chosen,
    score: 70,
    scoreBand: 'Hazy',
    visibility: {
      value: 4380,
      source: 'fixture',
      fetchedAt: '2026-12-17T19:00:00+05:30',
      validAt: '2026-12-17T18:00:00+05:30',
      stale: false,
    },
    briefing: `4,380 m at ${chosen.label}. Fog forms after 22:00 and clears by 09:00.`,
    briefingSource: 'template',
    watches: summaries,
    nextRisk,
    freshness: { weather: '19:00', air: '19:01', rail: '19:07' },
    sunrise: '2026-12-17T06:31:00+05:30',
    sunset: '2026-12-17T17:02:00+05:30',
    demoMode: true,
  };
}

export function resolveDemoPlaces(q: string): PlaceOption[] {
  const clean = q.trim().toLowerCase();
  if (!clean) return FIXTURE_PLACES;
  const hits = FIXTURE_PLACES.filter((p) => p.label.toLowerCase().includes(clean));
  return hits.length > 0 ? hits : FIXTURE_PLACES.slice(0, 3);
}

export function resolveDemoRailSearch(q: string) {
  const clean = q.trim().toLowerCase();
  return {
    trains: FIXTURE_TRAINS.filter(
      (t) =>
        t.trainNumber.includes(clean) ||
        t.trainName.toLowerCase().includes(clean) ||
        t.routeLabel.toLowerCase().includes(clean)
    ),
    stations: [
      { code: 'PNBE', name: 'Patna Junction' },
      { code: 'DDU', name: 'Pt. Deen Dayal Upadhyaya Jn' },
      { code: 'NDLS', name: 'New Delhi' },
    ].filter((s) => s.code.toLowerCase().includes(clean) || s.name.toLowerCase().includes(clean)),
  };
}

export function resolveDemoInterchanges(): InterchangeOption[] {
  return [
    {
      code: 'DDU',
      name: 'Pt. DD Upadhyaya Jn',
      leg1Arrival: '2026-12-17T22:12:00+05:30',
      leg2Departure: '2026-12-17T23:05:00+05:30',
      gapMinutes: 53,
    },
    {
      code: 'CNB',
      name: 'Kanpur Central',
      leg1Arrival: '2026-12-18T02:20:00+05:30',
      leg2Departure: '2026-12-18T03:10:00+05:30',
      gapMinutes: 50,
    },
  ];
}

export function createDemoConnectionWatch(input: {
  train1Number: string;
  train2Number: string;
  walkMinutes: number;
  boardingBuffer: number;
}): WatchDetailConnection {
  const watch = buildSeedConnection(
    `conn-${Date.now().toString(36)}`,
    input.train1Number,
    input.train2Number,
    input.walkMinutes,
    input.boardingBuffer
  );
  const all = getAllDemoWatches();
  saveLocalWatches([watch, ...all.filter((w) => w.id !== watch.id)]);
  return watch;
}

export function previewDemoDeparture(input: {
  label: string;
  place: PlaceOption;
  deadline: string;
  mode: 'two-wheeler' | 'car' | 'auto';
  arrivalBuffer: number;
  prepMinutes: number;
}): WatchDetailDeparture {
  return buildSeedDeparture(
    'preview',
    input.label || 'Morning departure',
    input.place,
    input.deadline,
    input.mode,
    input.arrivalBuffer,
    input.prepMinutes
  );
}

export function createDemoDepartureWatch(input: {
  label: string;
  place: PlaceOption;
  deadline: string;
  mode: 'two-wheeler' | 'car' | 'auto';
  arrivalBuffer: number;
  prepMinutes: number;
}): WatchDetailDeparture {
  const watch = buildSeedDeparture(
    `dep-${Date.now().toString(36)}`,
    input.label,
    input.place,
    input.deadline,
    input.mode,
    input.arrivalBuffer,
    input.prepMinutes
  );
  const all = getAllDemoWatches();
  saveLocalWatches([watch, ...all.filter((w) => w.id !== watch.id)]);
  return watch;
}

export function resolveDemoWatch(
  id: string
): WatchDetailConnection | WatchDetailDeparture {
  const all = getAllDemoWatches();
  const hit = all.find((w) => w.id === id);
  if (hit) return hit;
  return id.includes('dep') ? buildSeedDeparture(id) : buildSeedConnection(id);
}

export function resolveDemoAlternatives(watchId: string): AlternativesPayload {
  const w = resolveDemoWatch(watchId);
  const cur2 = w.kind === 'connection' ? w.leg2.trainNumber : '12393';
  const options = [
    {
      trainNumber: '12423',
      trainName: 'Dibrugarh - New Delhi Rajdhani',
      departure: '2026-12-17T23:28:00+05:30',
      arrival: '2026-12-18T10:15:00+05:30',
      platform: '5',
      arrivesLaterMinutes: 80,
      note: 'same station, no change',
      probability: 91,
      cancelled: false,
    },
    {
      trainNumber: '12391',
      trainName: 'Shramjeevi Express',
      departure: '2026-12-18T00:45:00+05:30',
      arrival: '2026-12-18T11:55:00+05:30',
      platform: '2',
      arrivesLaterMinutes: 180,
      note: 'same station, no change',
      probability: 97,
      cancelled: false,
    },
    {
      trainNumber: '12310',
      trainName: 'Patna Tejas Special',
      departure: '2026-12-18T01:10:00+05:30',
      arrival: '2026-12-18T12:20:00+05:30',
      platform: '1',
      arrivesLaterMinutes: 205,
      note: 'same station, no change',
      probability: 1,
      cancelled: true,
      exceptionNote: 'not running today',
    },
  ].filter((o) => o.trainNumber !== cur2);

  return {
    watchId,
    currentLeg2Number: cur2,
    recommended: options.find((o) => !o.cancelled) ?? null,
    options,
    reading: {
      value: options.length,
      source: 'fixture',
      fetchedAt: '2026-12-17T19:07:00+05:30',
      validAt: '2026-12-17T19:07:00+05:30',
      stale: false,
    },
    demoMode: true,
  };
}

export function switchDemoLeg2(watchId: string, newTrain2: string): WatchDetailConnection {
  const all = getAllDemoWatches();
  const existing = all.find((w) => w.id === watchId);
  const updated = buildSeedConnection(
    watchId,
    existing?.kind === 'connection' ? existing.leg1.trainNumber : '12309',
    newTrain2,
    existing?.kind === 'connection' ? existing.walkMinutes : 12,
    existing?.kind === 'connection' ? existing.boardingBuffer : 12
  );
  saveLocalWatches([updated, ...all.filter((w) => w.id !== watchId)]);
  return updated;
}

export function toggleDemoAlert(watchId: string, enabled: boolean): WatchDetailConnection {
  const all = getAllDemoWatches();
  const existing = all.find((w) => w.id === watchId) ?? buildSeedConnection(watchId);
  if (existing.kind !== 'connection') return buildSeedConnection(watchId);
  const updated = { ...existing, notifyOnFlip: enabled };
  saveLocalWatches([updated, ...all.filter((w) => w.id !== watchId)]);
  return updated;
}

export function resolveDemoAirStations(place: PlaceOption): AirStationsPayload {
  return {
    place,
    stations: FIXTURE_STATIONS,
    nearestSummary: 'Nearest station 1.9 km away, 12 minutes old.',
    mapplsCrossCheck: {
      value: 204,
      band: 'Poor',
      estimated: false,
      fetchedAt: '2026-12-17T19:05:00+05:30',
    },
    fallbackMode: false,
    fallbackBanner: null,
    disagreementNote: null,
    reading: {
      value: FIXTURE_STATIONS.length,
      source: 'fixture',
      fetchedAt: '2026-12-17T19:01:00+05:30',
      validAt: '2026-12-17T19:01:00+05:30',
      stale: false,
    },
    demoMode: true,
  };
}

export function resolveDemoAirWindow(
  place: PlaceOption,
  activity: 'fielding' | 'batting' | 'running'
): AirWindow & { demoMode: boolean } {
  const threshold = activity === 'running' ? 100 : activity === 'fielding' ? 150 : 200;
  const slots = [
    {
      start: '2026-12-18T11:30:00+05:30',
      end: '2026-12-18T13:00:00+05:30',
      score: 21.8,
      aqi: 168,
      aqiScale: 'CPCB' as const,
      windKph: 9.4,
      visibilityMeters: 6200,
      reason: `11:30 to 13:00. AQI 168 at Danapur, wind picking up, 3 stations fresh, ${aqiNote(168, threshold, activity)}.`,
    },
    {
      start: '2026-12-18T13:00:00+05:30',
      end: '2026-12-18T14:30:00+05:30',
      score: 22.9,
      aqi: 174,
      aqiScale: 'CPCB' as const,
      windKph: 8.6,
      visibilityMeters: 7900,
      reason: `13:00 to 14:30. AQI 174 at Danapur, light breeze, 3 stations fresh, ${aqiNote(174, threshold, activity)}.`,
    },
    {
      start: '2026-12-18T10:00:00+05:30',
      end: '2026-12-18T11:30:00+05:30',
      score: 25.1,
      aqi: 186,
      aqiScale: 'CPCB' as const,
      windKph: 6.4,
      visibilityMeters: 3100,
      reason: `10:00 to 11:30. AQI 186 at Danapur, fog lifting, 3 stations fresh, ${aqiNote(186, threshold, activity)}.`,
    },
  ];
  return {
    place: { lat: place.lat, lng: place.lng, label: place.label },
    durationMinutes: 90,
    activity,
    best: slots[0],
    slots,
    caveat: 'Based on 5 stations within 8 km, 3 fresh. Model forecast after 22:00.',
    stations: FIXTURE_STATIONS,
    computedAt: '2026-12-17T19:13:00+05:30',
    demoMode: true,
  };
}

function aqiNote(aqi: number, threshold: number, activity: string): string {
  return aqi <= threshold
    ? `within ${activity} limit (${threshold})`
    : `above ${activity} limit (${threshold}), pick shortest exposure`;
}

export function resolveDemoStationDetail(stationId: string): StationDetailPayload {
  const station =
    FIXTURE_STATIONS.find((s) => s.id === stationId) ?? FIXTURE_STATIONS[0];
  const baseDate = new Date('2026-12-17T00:00:00+05:30').getTime();
  return {
    station,
    trend24h: RAW_US_AQI.slice(0, 24).map((aqi, idx) => ({
      t: new Date(baseDate + idx * 3_600_000).toISOString(),
      // Leave intentional gap at hour 14 to test gap rendering (S13 P2)
      aqi: idx === 14 ? null : aqi,
      pm25: idx === 14 ? null : (RAW_PM25[idx] ?? null),
    })),
    computationNote: 'Indian AQI, computed from CPCB station averages.',
    demoMode: true,
  };
}

export function resolveDemoSources(): SourcesPayload {
  const names = [
    'open-meteo',
    'open-meteo-air',
    'railradar',
    'cpcb',
    'openaq',
    'mappls',
    'osrm',
  ] as const;
  return {
    sources: names.map((source) => ({
      source,
      ok: true,
      lastSuccessAt: '2026-12-17T19:07:00+05:30',
      lastErrorAt: null,
      lastErrorCode: null,
      latencyMs: source === 'railradar' ? 142 : 48,
      callsThisMonth: source === 'railradar' ? 137 : null,
      quota: source === 'railradar' ? 500 : null,
      mode: 'fixtures',
    })),
    railQuota: {
      used: 137,
      limit: 500,
      guardAt: 460,
      guarded: false,
    },
    degraded: names.map((source) => ({
      source,
      reason: 'Demo mode active: serving recorded fixtures',
      onFixtures: true,
    })),
    demoMode: true,
  };
}

export function resolveDemoSettings(): UserSettings {
  return getLocalSettings();
}

export function saveDemoSettings(patch: Partial<UserSettings>): UserSettings {
  const next = { ...getLocalSettings(), ...patch };
  saveLocalSettings(next);
  return next;
}

export function deleteDemoUserData(): void {
  clearAllLocalData();
}
