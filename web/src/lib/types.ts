export type FogBand = 'clear' | 'mist' | 'fog' | 'moderate' | 'dense' | 'very_dense';
export type Verdict = 'safe' | 'tight' | 'blocked';
export type WatchKind = 'connection' | 'departure' | 'air';
export type SourceName = 'open-meteo' | 'open-meteo-air' | 'railradar' | 'cpcb' | 'openaq' | 'mappls' | 'osrm' | 'fixture';

export interface Reading<T> {
  value: T | null;
  source: SourceName;
  fetchedAt: string;      // ISO 8601 with offset
  validAt: string | null; // the time the value describes, when known
  stale: boolean;         // true when older than the adapter's freshness limit
  note?: string;          // short human explanation when value is null
}

export interface VisibilityPoint {
  t: string;              // ISO hour, Asia/Kolkata
  meters: number;
  band: FogBand;
}

export interface FogCurve {
  place: { lat: number; lng: number; label: string };
  points: VisibilityPoint[];
  fogWindows: { start: string; end: string; worstMeters: number; worstAt: string }[];
  clearsAt: string | null;
  sunrise: string | null;
  sunset: string | null;
  reading: Reading<number>;   // current visibility in metres
}

export interface TrainLeg {
  trainNumber: string;
  trainName: string;
  fromCode: string; fromName: string;
  toCode: string; toName: string;
  scheduledDeparture: string;   // ISO
  scheduledArrival: string;     // ISO
  expectedArrival: string | null;
  delayMinutes: number | null;
  delayKnown: boolean;
  platform: string | null;
  platformChangedFrom: string | null;
  reliability: 'solid' | 'fragile' | 'unknown';
  lastReportAt: string | null;
  positionNote: string | null;  // "14 km before DDU"
}

export interface ConnectionVerdict {
  id: string;
  kind: 'connection';
  leg1: TrainLeg;
  leg2: TrainLeg;
  interchange: { code: string; name: string };
  walkMinutes: number;
  boardingBuffer: number;
  marginMinutes: number;
  probability: number;            // 1..99
  verdict: Verdict;
  impossibleAt: string;           // ISO, the wall-clock minute the connection dies
  verdictLine: string;            // "This connection dies at 07:42."
  reasons: { label: string; detail: string }[];
  confidence: { level: 'high' | 'fair' | 'low'; reason: string };
  backups: BackupTrain[];
  fogBandOnApproach: FogBand;
  computedAt: string;
}

export interface BackupTrain {
  trainNumber: string; trainName: string;
  departure: string; arrival: string;
  platform: string | null;
  arrivesLaterMinutes: number;
  note: string;                   // "same station, no change"
}

export interface WakePlan {
  id: string;
  kind: 'departure';
  label: string;                  // "Paper 2, 09:00"
  place: { lat: number; lng: number; label: string };
  deadline: string;               // ISO
  mode: 'two-wheeler' | 'car' | 'auto';
  travelMinutes: number;
  fogExtraMinutes: number;
  bufferMinutes: number;
  prepMinutes: number;
  leaveBy: string;                // ISO
  wakeBy: string;                 // ISO
  previousWakeBy: string | null;  // to compute the delta
  deltaMinutes: number | null;
  visibilityAtDeparture: Reading<number>;
  clearsAt: string | null;
  confidence: { level: 'high' | 'fair' | 'low'; reason: string };
  reasons: { label: string; detail: string }[];
  computedAt: string;
}

export interface AirStation {
  id: string;
  name: string;
  city: string;
  lat: number; lng: number;
  distanceKm: number;
  aqi: Reading<number>;
  aqiScale: 'CPCB' | 'US';
  band: string;                   // Good | Satisfactory | Moderate | Poor | Very poor | Severe
  dominantPollutant: string | null;
  pollutants: { id: string; avg: number; unit: string; subIndex: number | null }[];
  lastUpdate: string | null;
  ageMinutes: number | null;
  includedInRanking: boolean;     // false when stale
}

export interface AirSlot {
  start: string; end: string;
  score: number;                  // lower is better
  aqi: number;
  aqiScale: 'CPCB' | 'US';
  windKph: number;
  visibilityMeters: number;
  reason: string;
}

export interface AirWindow {
  place: { lat: number; lng: number; label: string };
  durationMinutes: number;
  activity: 'fielding' | 'batting' | 'running';
  best: AirSlot | null;
  slots: AirSlot[];
  caveat: string;
  stations: AirStation[];
  computedAt: string;
}

export interface SourceHealth {
  source: SourceName;
  ok: boolean;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  lastErrorCode: string | null;
  latencyMs: number | null;
  callsThisMonth: number | null;
  quota: number | null;
  mode: 'live' | 'fixtures';
}

export interface ApiError {
  ok: false;
  error: { code: string; message: string; retryable: boolean; source?: SourceName };
}

export type ApiResult<T> = ({ ok: true } & T) | ApiError;

// Extended application DTOs built strictly on top of the core contracts above

export interface PlaceOption {
  lat: number;
  lng: number;
  label: string;
  subtitle?: string;
}

export interface TrainSearchHit {
  trainNumber: string;
  trainName: string;
  fromCode: string;
  toCode: string;
  routeLabel: string;
}

export interface InterchangeOption {
  code: string;
  name: string;
  leg1Arrival: string;
  leg2Departure: string;
  gapMinutes: number;
}

export interface WatchSummary {
  id: string;
  kind: WatchKind;
  title: string;
  subtitle: string;
  verdict: Verdict;
  verdictLabel: string;
  timeMarkerIso: string | null;
  timeMarkerLabel: string | null;
  routePath: string;
  updatedAt: string;
}

export interface WatchDetailConnection extends ConnectionVerdict {
  isLive: boolean;
  delayTrendMinutes: number[];
  notifyOnFlip: boolean;
  journeyDate: string;
  railReading: Reading<number>;
  weatherReading: Reading<number>;
  shareUrl?: string | null;
}

export interface WakeHistoryEntry {
  checkedAt: string;
  wakeBy: string;
  leaveBy: string;
  deltaMinutes: number | null;
  visibilityMeters: number | null;
  note: string;
}

export interface WatchDetailDeparture extends WakePlan {
  history: WakeHistoryEntry[];
  osrmReading: Reading<number>;
  weatherReading: Reading<number>;
  notifySent: boolean;
  unopenedAlert: boolean;
  parkAndWalkMinutes: number;
}

export interface TodayPayload {
  place: PlaceOption;
  score: number;
  scoreBand: string;
  visibility: Reading<number>;
  briefing: string;
  briefingSource: 'bedrock' | 'template';
  watches: WatchSummary[];
  nextRisk: string | null;
  freshness: {
    weather: string | null;
    air: string | null;
    rail: string | null;
  };
  sunrise: string | null;
  sunset: string | null;
  demoMode: boolean;
}

export interface FogCurvePayload {
  curve: FogCurve;
  briefing: string;
  briefingSource: 'bedrock' | 'template';
  airHourly: {
    t: string;
    aqi: number;
    aqiScale: 'US';
    pm25: number | null;
    windKph: number | null;
    dewSpreadC: number | null;
  }[];
  watchMarkers: { time: string; label: string; kind: WatchKind }[];
  demoMode: boolean;
}

export interface AlternativesPayload {
  watchId: string;
  currentLeg2Number: string;
  recommended: (BackupTrain & { probability: number; cancelled: boolean; exceptionNote?: string }) | null;
  options: (BackupTrain & { probability: number; cancelled: boolean; exceptionNote?: string })[];
  reading: Reading<number>;
  demoMode: boolean;
}

export interface AirStationsPayload {
  place: PlaceOption;
  stations: AirStation[];
  nearestSummary: string;
  mapplsCrossCheck: {
    value: number;
    band: string;
    estimated: boolean;
    fetchedAt: string;
  } | null;
  fallbackMode: boolean;
  fallbackBanner: string | null;
  disagreementNote: string | null;
  reading: Reading<number>;
  demoMode: boolean;
}

export interface StationDetailPayload {
  station: AirStation;
  trend24h: { t: string; aqi: number | null; pm25: number | null }[];
  computationNote: string;
  demoMode: boolean;
}

export interface UserSettings {
  deviceId: string;
  homePlace: PlaceOption | null;
  savedPlaces: PlaceOption[];
  prepMinutes: number;
  probabilityThreshold: number;
  wakeChangeThresholdMinutes: number;
  airWindowLeadMinutes: number;
  quietHoursStart: string; // HH:mm
  quietHoursEnd: string;   // HH:mm
  email: string;
  demoMode: boolean;
}

export interface SourcesPayload {
  sources: SourceHealth[];
  railQuota: {
    used: number;
    limit: number;
    guardAt: number;
    guarded: boolean;
  };
  degraded: { source: SourceName; reason: string; onFixtures: boolean }[];
  demoMode: boolean;
}
