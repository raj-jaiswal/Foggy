import type { Alternatives, WakeRecheck } from './fixtureViews.ts';
import type { RouteCoordinates, DeparturePreview, WakePlan, FogBand, ApiResult, ConnectionEvaluation, ConnectionEvaluationRequest } from './index.ts';

// Future clients generate 32 bytes with crypto.getRandomValues(new Uint8Array(32)).
// Encode as canonical unpadded base64url (43 characters). Send only in x-device-id.
// This is a bearer secret. Never include it in URLs, logs or response bodies.
export type DepartureWatchInput = {
  kind: 'departure';
  routeId: string;
  label?: string;
  deadline: string;
  mode: WakePlan['mode'];
  parkAndWalkMinutes?: number;
  bufferMinutes?: number;
  prepMinutes?: number;
} & ({routeSource?: undefined} | {routeSource:'manual'; routeMinutes:number; destLat?:number; destLng?:number} |
  ({routeSource:'mappls'; routeMinutes:number} & RouteCoordinates) |
  ({routeSource:'osrm'} & RouteCoordinates));

export interface FixtureWakePlan extends Omit<DeparturePreview,'arithmetic'> {
  arithmetic: string[];
  source: 'synthetic fixture' | 'open-meteo';
  dataMode: 'fixtures' | 'live';
  computedAt: string;
  mode: WakePlan['mode'];
  freeFlowSeconds: number;
  estimateMinutes?: number;
  modeMultiplier: number;
  baseMinutes: number;
  fogBand: FogBand;
  fogMultiplier: number;
  travelMinutes: number;
  visibilityAtDeparture: WakePlan['visibilityAtDeparture'];
  previousWakeBy: null;
  deltaMinutes: null;
}

export type WatchChange =
  | { action:'switch' | 'recheck'; at:string; fromService:string; toService:string;
      previousVerdict:string; newVerdict:string; previousMargin:number; newMargin:number }
  | { action:'recheck'; at:string; previousWake:string; newWake:string };

interface WatchActivity {
  pageUrl?: string;
  nextCheckAt?: number;
  lastNotifiedVerdict?: string;
  lastNotifiedAt?: string;
  history?: WatchChange[];
  lastRecheckedAt?: string;
  lastRecheckMessage?: string;
}

export interface DepartureWatch extends WatchActivity {
  id: string;
  kind: 'departure';
  createdAt: string;
  inputs: DepartureWatchInput;
  plan: FixtureWakePlan;
  fixtureHistory?: WakeRecheck[];
}

export type SavedWatch = ConnectionWatch | DepartureWatch;
export type CreateWatchRequest = (ConnectionEvaluationRequest | DepartureWatchInput) & { requestId: string };
export type StorageMode = 'memory' | 'dynamodb';

export interface ConnectionWatch extends WatchActivity {
  id: string;
  kind: 'connection';
  createdAt: string;
  inputs: ConnectionEvaluationRequest;
  verdict: Exclude<ConnectionEvaluation, {source:'unavailable'}>;
}

export type WatchResponse = ApiResult<{ storageMode: StorageMode; watch: SavedWatch; changed?: boolean; message?: string; alternatives?: Alternatives | null }>;
export type WatchListResponse = ApiResult<{ storageMode: StorageMode; watches: SavedWatch[] }>;
