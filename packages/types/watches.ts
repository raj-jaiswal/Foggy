import type { ApiResult, ConnectionEvaluation, ConnectionEvaluationRequest } from './index.ts';

// Future clients generate 32 bytes with crypto.getRandomValues(new Uint8Array(32)).
// Encode as canonical unpadded base64url (43 characters). Send only in x-device-id.
// This is a bearer secret. Never include it in URLs, logs or response bodies.
export type CreateWatchRequest = ConnectionEvaluationRequest & { requestId: string };
export type StorageMode = 'memory' | 'dynamodb';

export interface ConnectionWatch {
  id: string;
  kind: 'connection';
  createdAt: string;
  inputs: ConnectionEvaluationRequest;
  verdict: Extract<ConnectionEvaluation, {source:'synthetic fixture'}>;
}

export type WatchResponse = ApiResult<{ storageMode: StorageMode; watch: ConnectionWatch }>;
export type WatchListResponse = ApiResult<{ storageMode: StorageMode; watches: ConnectionWatch[] }>;
