import type { Alternatives, WakeRecheck } from './fixtureViews.ts';
import type { DeparturePreview, WakePlan, FogBand, ApiResult, ConnectionEvaluation, ConnectionEvaluationRequest } from './index.ts';

// Future clients generate 32 bytes with crypto.getRandomValues(new Uint8Array(32)).
// Encode as canonical unpadded base64url (43 characters). Send only in x-device-id.
// This is a bearer secret. Never include it in URLs, logs or response bodies.
export type DepartureWatchInput = {
  kind: 'departure';
  routeId: string;
  deadline: string;
  mode: WakePlan['mode'];
  parkAndWalkMinutes?: number;
  bufferMinutes?: number;
  prepMinutes?: number;
};

export interface FixtureWakePlan extends Omit<DeparturePreview,'arithmetic'> {
  arithmetic: string[];
  source: 'synthetic fixture';
  dataMode: 'fixtures';
  computedAt: string;
  mode: WakePlan['mode'];
  freeFlowSeconds: number;
  modeMultiplier: number;
  baseMinutes: number;
  fogBand: FogBand;
  fogMultiplier: number;
  travelMinutes: number;
  visibilityAtDeparture: WakePlan['visibilityAtDeparture'];
  previousWakeBy: null;
  deltaMinutes: null;
}

export interface DepartureWatch {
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

export interface ConnectionWatch {
  id: string;
  kind: 'connection';
  createdAt: string;
  inputs: ConnectionEvaluationRequest;
  verdict: Extract<ConnectionEvaluation, {source:'synthetic fixture'}>;
}

export type WatchResponse = ApiResult<{ storageMode: StorageMode; watch: SavedWatch; alternatives?: Alternatives | null }>;
export type WatchListResponse = ApiResult<{ storageMode: StorageMode; watches: SavedWatch[] }>;
