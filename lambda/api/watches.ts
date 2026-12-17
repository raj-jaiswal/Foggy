import { isDeepStrictEqual } from 'node:util';
import { createHash, randomUUID } from 'node:crypto';
import type { ConnectionWatch, CreateWatchRequest, WatchListResponse, WatchResponse } from '../../packages/types/index.ts';
import type { WatchStore } from '../storage/watchStore.ts';
import { evaluationResponse } from './evaluateConnection.ts';

export interface ApiEvent {
  routeKey: string;
  headers?: Record<string,string | undefined>;
  pathParameters?: Record<string,string>;
  queryStringParameters?: Record<string,string>;
  body?: string;
  isBase64Encoded?: boolean;
}

function partitionFor(headers: ApiEvent['headers']) {
  const values = Object.entries(headers ?? {}).filter(([key]) => key.toLowerCase() === 'x-device-id');
  const token = values[0]?.[1];
  if (values.length !== 1 || !token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const bytes = Buffer.from(token,'base64url');
  if (bytes.length !== 32 || bytes.toString('base64url') !== token) return null;
  return `USER#${createHash('sha256').update(bytes).digest('hex')}`;
}

let lastMs = -1;
let sequence = 0;

// Fixed-width UTC epoch prefix orders both stores. Break same-process millisecond ties before randomness.
function newId(ms: number) {
  sequence = ms === lastMs ? sequence + 1 : 0;
  lastMs = ms;
  return `${String(ms).padStart(13,'0')}-${String(sequence).padStart(6,'0')}-${randomUUID()}`;
}

function respond(statusCode: number, result: WatchResponse | WatchListResponse) {
  return {statusCode, headers:{'content-type':'application/json','cache-control':'no-store'},body:JSON.stringify(result)};
}

function error(status: number, code: string, message: string) {
  return respond(status,{ok:false,error:{code,message,retryable:code === 'STORE_UNAVAILABLE'}});
}

/** Serve authenticated, partition-scoped snapshot operations without refreshing saved verdicts. */
export async function watchResponse(event: ApiEvent, store: WatchStore | null, mode: 'fixtures'|'live') {
  const partition = partitionFor(event.headers);
  if (!partition) return error(401,'UNAUTHORIZED','A valid x-device-id bearer token is required.');
  if (!store) return error(503,'STORE_NOT_CONFIGURED','Watch storage is not configured.');
  const storageMode = store.mode;
  try {
    if (event.routeKey === 'POST /watches') {
      const body = event.isBase64Encoded ? Buffer.from(event.body ?? '', 'base64').toString() : event.body;
      let payload: CreateWatchRequest;
      try {
        payload = JSON.parse(body ?? '');
      } catch {
        return error(400,'BAD_INPUT','Expected a JSON object.');
      }
      if (typeof payload?.requestId !== 'string' ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(payload.requestId)) {
        return error(400,'BAD_INPUT','Supply a random UUID v4 requestId for this save.');
      }
      const {requestId,...inputs} = payload;
      const replay = (saved: ConnectionWatch) => isDeepStrictEqual(saved.inputs,inputs)
        ? respond(200,{ok:true,dataMode:saved.verdict.dataMode,storageMode,watch:saved})
        : error(409,'REQUEST_ID_CONFLICT','This request ID was already used with different watch inputs.');
      const evaluation = evaluationResponse(JSON.stringify(inputs),mode);
      // A prior confirmed snapshot remains authoritative if the fixture or mode later changes.
      if (!evaluation.ok || evaluation.verdict === 'unknown') {
        const previous = await store.findRequest(partition,requestId);
        if (previous) return replay(previous);
      }
      if (!evaluation.ok) return respond(400,evaluation);
      if (evaluation.source === 'unavailable' || evaluation.verdict === 'unknown') {
        return error(422,'CANNOT_EVALUATE','No verified verdict. Watch was not saved.');
      }
      const ms = Date.now();
      const id = newId(ms);
      const watch: ConnectionWatch = {
        id,kind:'connection',createdAt:new Date(ms).toISOString(),
        inputs,verdict:{...evaluation,id},
      };
      const saved = await store.createOrReturn(partition,requestId,watch);
      if (saved.id !== id) return replay(saved);
      return respond(201,{
        ok:true,dataMode:saved.verdict.dataMode,storageMode,watch:saved,
      });
    }
    if (event.routeKey === 'GET /watches') {
      const raw = event.queryStringParameters?.limit ?? '20';
      if (!/^([1-9]|[1-4][0-9]|50)$/.test(raw)) return error(400,'BAD_INPUT','Limit must be 1 to 50.');
      const watches = await store.list(partition,Number(raw));
      return respond(200,{ok:true,dataMode:watches[0]?.verdict.dataMode ?? mode,storageMode,watches});
    }
    const id = event.pathParameters?.id ?? '';
    const watch = /^\d{13}-\d{6}-[a-f0-9-]{36}$/.test(id) ? await store.read(partition,id) : undefined;
    if (!watch) return error(404,'NOT_FOUND','Watch not found.');
    return respond(200,{ok:true,dataMode:watch.verdict.dataMode,storageMode,watch});
  } catch {
    return error(503,'STORE_UNAVAILABLE','Watch storage failed. Operation could not be confirmed.');
  }
}
