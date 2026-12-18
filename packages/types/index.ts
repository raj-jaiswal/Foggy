export type FogBand = 'clear' | 'mist' | 'fog' | 'moderate' | 'dense' | 'very_dense';
export type Verdict = 'safe' | 'tight' | 'blocked' | 'unknown';
export type WatchKind = 'connection' | 'departure' | 'air';
export type AqiScale = 'IN' | 'US';
export type SourceName =
  | 'open-meteo' | 'open-meteo-air' | 'railradar' | 'cpcb'
  | 'openaq' | 'mappls' | 'osrm' | 'fixture';

export interface Reading<T> {
  value: T | null;
  source: SourceName;
  fetchedAt: string;
  validAt: string | null;
  stale: boolean;
  assumed: boolean;
  note?: string;
}

export interface AqiReading extends Reading<number> {
  scale: AqiScale;
  estimated: boolean;
}

export interface VisibilityPoint {
  t: string;
  meters: number;
  band: FogBand;
}

export type ScoreBand = 'Clear run' | 'Hazy' | 'Fogged' | 'Heavy' | 'Shut in';

export interface FogCurve {
  score: number | null;
  scoreBand: ScoreBand | null;
  place: { lat: number; lng: number; label: string };
  points: VisibilityPoint[];
  fogWindows: { start: string; end: string; worstMeters: number; worstAt: string }[];
  clearsAt: string | null;
  sunrise: string | null;
  sunset: string | null;
  reading: Reading<number>;
}

export interface TrainLeg {
  trainNumber: string;
  trainName: string | null;
  fromCode: string; fromName: string | null;
  toCode: string; toName: string | null;
  scheduledDeparture: string;
  scheduledArrival: string;
  expectedArrival: string | null;
  expectedDeparture: string | null;
  delayMinutes: number | null;
  delayKnown: boolean;
  delaySource: 'fixture' | 'live' | 'history' | 'assumed';
  platform: string | null;
  platformChangedFrom: string | null;
  reliability: 'solid' | 'fragile' | 'unknown';
  lastReportAt: string | null;
  positionNote: string | null;
}

export interface ConnectionVerdict {
  id: string | null;
  kind: 'connection';
  leg1: TrainLeg;
  leg2: TrainLeg;
  interchange: { code: string; name: string | null };
  walkMinutes: number;
  boardingBuffer: number;
  marginMinutes: number;
  chance: number | null;
  chanceSource: 'history' | 'heuristic' | null;
  assumptions: string[];
  verdict: Verdict;
  impossibleAt: string | null;
  verdictLine: string;
  reasons: { label: string; detail: string }[];
  confidence: { level: 'high' | 'fair' | 'low' | 'unknown'; reason: string };
  backups: BackupTrain[];
  fogBandOnApproach: FogBand | 'unknown';
  dataMode: 'live' | 'fixtures';
  computedAt: string;
}

export interface BackupTrain {
  trainNumber: string; trainName: string | null;
  departure: string; arrival: string;
  platform: string | null;
  arrivesLaterMinutes: number;
  note: string;
  runningToday: boolean | null;
  fromCode: string; toCode: string;
  availability: 'unverified';
}

export interface WakePlan {
  id: string;
  kind: 'departure';
  label: string;
  place: { lat: number; lng: number; label: string };
  deadline: string;
  mode: 'two-wheeler' | 'car' | 'auto';
  baseMinutes: number;
  travelMinutes: number;
  fogExtraMinutes: number;
  parkAndWalkMinutes: number;
  bufferMinutes: number;
  prepMinutes: number;
  leaveBy: string;
  wakeBy: string;
  previousWakeBy: string | null;
  deltaMinutes: number | null;
  visibilityAtDeparture: Reading<number>;
  clearsAt: string | null;
  confidence: { level: 'high' | 'fair' | 'low'; reason: string };
  reasons: { label: string; detail: string }[];
  dataMode: 'live' | 'fixtures';
  computedAt: string;
}

export interface AirStation {
  id: string;
  name: string;
  city: string;
  lat: number; lng: number;
  distanceKm: number;
  aqi: AqiReading;
  band: string;
  dominantPollutant: string | null;
  pollutants: { id: string; avg: number; unit: string; subIndex: number | null }[];
  lastUpdate: string | null;
  ageMinutes: number | null;
  includedInRanking: boolean;
}

export interface AirSlot {
  start: string; end: string;
  score: number;
  aqi: number;
  aqiScale: AqiScale;
  stationName: string;
  windKph: number;
  visibilityMeters: number;
  reason: string;
}

export interface AirWindow {
  place: { lat: number; lng: number; label: string };
  durationMinutes: number;
  activity: 'fielding' | 'batting' | 'running';
  threshold: number;
  best: AirSlot | null;
  slots: AirSlot[];
  caveat: string;
  stations: AirStation[];
  dataMode: 'live' | 'fixtures';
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
  budget: number | null;
  mode: 'live' | 'fixtures';
}

export interface ApiError {
  ok: false;
  error: { code: string; message: string; retryable: boolean; retryAfterSeconds?: number; source?: SourceName };
}

export type ApiResult<T> = ({ ok: true; dataMode: 'live' | 'fixtures' } & T) | ApiError;

export type RouteCoordinates = {
  originLat: number;
  originLng: number;
  destLat: number;
  destLng: number;
};

export type DepartureRequest =
  | (DepartureInput & {routeSource: Exclude<DepartureInput['routeSource'],'osrm'>})
  | (Omit<DepartureInput,'routeMinutes'|'routeSource'> & RouteCoordinates & {routeSource:'osrm'});

export interface DepartureInput {
  deadline: string;
  routeMinutes: number;
  /** Source of the resolved whole-minute estimate used in the arithmetic. */
  routeSource: 'manual' | 'fixture' | 'osrm' | 'mappls';
  bufferMinutes: number;
  prepMinutes: number;
  parkAndWalkMinutes?: number;
  /** Optional user assumption, independent of visibility. */
  fogExtraMinutes?: number;
}

export interface DeparturePreview extends Required<DepartureInput> {
  leaveBy: string;
  wakeBy: string;
  arithmetic: [string, string];
}

export interface ConnectionTiming {
  station?: string;
  scheduled?: string;
  estimated?: string;
  reportedAt?: string;
}

export interface ConnectionInput {
  asOf?: string;
  interchange?: string;
  destination?: string;
  arrival?: ConnectionTiming;
  departure?: ConnectionTiming;
  walkMinutes: number;
  boardingBufferMinutes: number;
  backups?: {
    service: string;
    from: string;
    to: string;
    departure: string;
    cancelled: boolean;
    infeasible: boolean;
  }[];
}

export type ConnectionPreview = {
  verdict: 'cannot confirm';
  reason: string;
} | {
  verdict: 'fits' | 'short';
  reason: string;
  basis: 'fixture estimates' | 'simulation';
  simulatedDelayMinutes: number | null;
  interchange: string;
  arrival: string;
  departure: string;
  walkMinutes: number;
  boardingBufferMinutes: number;
  gapMinutes: number;
  marginMinutes: number;
  latestArrival: string;
  backup: {
    service: string;
    from: string;
    to: string;
    departure: string;
    availability: 'unverified';
  } | null;
};

export interface AirForecastHour {
  validAt: string;
  fetchedAt: string;
  pm25: number;
}

export interface RankedAirWindow {
  start: string;
  end: string;
  averagePm25: number;
  contributions: { validAt: string; pm25: number; minutes: number }[];
}

export interface AirWindowPreview {
  place: FogCurve['place'];
  locale: 'en-IN';
  timezone: 'Asia/Kolkata';
  source: 'synthetic fixture' | 'open-meteo-air';
  fetchedAt: string | null;
  asOf: string;
  durationMinutes: number;
  unit: string;
  method: string;
  message: 'lower forecast PM2.5 among the available windows' | 'not enough forecast data';
  windows: RankedAirWindow[];
}

export interface ConnectionEvaluationRequest {
  train1Id: string;
  train2Id: string;
  serviceDate: string;
  interchange: string;
  walkMinutes: number;
  boardingBuffer: number;
  fixtureCase?: 'safe' | 'tight' | 'blocked';
}

export type LiveConnectionEvaluation = ConnectionVerdict & {
  source: 'railradar';
  provider: 'RailRadar';
  score: number;
  scoreLabel: string;
};

export type ConnectionEvaluation = LiveConnectionEvaluation | (ConnectionVerdict & {
  source: 'synthetic fixture';
  fixtureCase: NonNullable<ConnectionEvaluationRequest['fixtureCase']>;
  score: number;
  scoreLabel: string;
}) | {
  source: 'unavailable';
  kind: 'connection';
  verdict: 'unknown';
  chance: null;
  score: null;
  impossibleAt: null;
  marginMinutes: null;
  backups: readonly [];
  verdictLine: string;
  computedAt: string;
};
export type { DepartureWatch, DepartureWatchInput, FixtureWakePlan, SavedWatch, ConnectionWatch, CreateWatchRequest, StorageMode, WatchResponse, WatchListResponse } from './watches.ts';
export type { DeviceSettings, SettingsResponse, ClearWatchesResponse } from './settings.ts';
export type { StationSnapshot, StationData, RailOption, Alternatives, WakeRecheck } from './fixtureViews.ts';
