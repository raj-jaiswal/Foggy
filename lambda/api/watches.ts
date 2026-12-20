import { isDeepStrictEqual } from 'node:util';
import { createHash, randomUUID } from 'node:crypto';
import type { SavedWatch, CreateWatchRequest, WatchListResponse, WatchResponse } from '../../packages/types/index.ts';
import type { WatchStore } from '../storage/watchStore.ts';
import { defaults, parseSettings } from '../core/settings.ts';
import type { SettingsResponse, ClearWatchesResponse } from '../../packages/types/index.ts';
import { alternatives, wakeHistory } from '../fixtures/watchDetails.ts';
import { coordinates, routeUnavailable } from '../adapters/osrm.ts';
import { departurePlan, watchAction } from './watchActions.ts';
import { liveConnection } from './liveConnection.ts';
import { evaluationResponse } from './evaluateConnection.ts';

export interface ApiEvent {
  routeKey: string;
  headers?: Record<string,string | undefined>;
  pathParameters?: Record<string,string>;
  queryStringParameters?: Record<string,string>;
  body?: string;
  isBase64Encoded?: boolean;
}

export function partitionFor(headers: ApiEvent['headers']) {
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

function respond(statusCode: number, result: WatchResponse | WatchListResponse | SettingsResponse | ClearWatchesResponse) {
  return {statusCode, headers:{'content-type':'application/json','cache-control':'no-store'},body:JSON.stringify(result)};
}

function error(status: number, code: string, message: string) {
  return respond(status,{ok:false,error:{code,message,retryable:code === 'STORE_UNAVAILABLE'}});
}

function snapshotMode(watch: SavedWatch) {
  return watch.kind === 'departure' ? watch.plan.dataMode : watch.verdict.dataMode;
}

/** Serve authenticated, partition-scoped snapshot operations without refreshing saved verdicts. */
export async function watchResponse(event: ApiEvent, store: WatchStore | null, mode: 'fixtures'|'live') {
  const partition = partitionFor(event.headers);
  if (!partition) return error(401,'UNAUTHORIZED','A valid x-device-id bearer token is required.');
  if (!store) return error(503,'STORE_NOT_CONFIGURED','Watch storage is not configured.');
  const storageMode = store.mode;
  try {
    if (event.routeKey === 'DELETE /watches') {
      const raw = event.queryStringParameters?.expectedCount;
      if (raw !== undefined && !/^[0-9]+$/.test(raw)) return error(400,'BAD_INPUT','Invalid watch count.');
      const removed = await store.clearWatches(partition,raw === undefined ? undefined : Number(raw));
      if (removed === null) return error(409,'COUNT_CHANGED','Saved watches changed. Check the count and confirm again.');
      return respond(200,{ok:true,dataMode:mode,storageMode,removed});
    }
    if (event.routeKey.endsWith(' /settings')) {
      let settings = defaults;
      if (event.routeKey === 'PUT /settings') {
        const raw = event.isBase64Encoded ? Buffer.from(event.body ?? '', 'base64').toString() : event.body;
        const parsed = parseSettings(raw ?? '');
        if (typeof parsed === 'string') return error(400,'BAD_INPUT',parsed);
        settings = parsed;
      }
      const watchCount = await store.countWatches(partition);
      if (event.routeKey === 'GET /settings') settings = await store.readSettings(partition) ?? defaults;
      else if (event.routeKey === 'PUT /settings') await store.writeSettings(partition,settings);
      else await store.deleteSettings(partition);
      return respond(200,{ok:true,dataMode:mode,storageMode,settings,watchCount});
    }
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
      const replay = (saved: SavedWatch) => {
        const first = saved.history?.find(h=>h.action === 'switch');
        const original = first && 'fromService' in first ? {...saved.inputs,train2Id:first.fromService} : saved.inputs;
        return isDeepStrictEqual(original,inputs)
        ? respond(200,{ok:true,dataMode:snapshotMode(saved),storageMode,watch:saved})
        : error(409,'REQUEST_ID_CONFLICT','This request ID was already used with different watch inputs.');
      };
      const rejected = async (status: number, code: string, message: string) => {
        const previous = await store.findRequest(partition,requestId);
        return previous ? replay(previous) : error(status,code,message);
      };
      const ms = Date.now();
      const id = newId(ms);
      const createdAt = new Date(ms).toISOString();
      let watch: SavedWatch;
      if ('kind' in inputs) {
        const allowed = ['kind','routeId','label','deadline','mode','parkAndWalkMinutes','bufferMinutes','prepMinutes'];
        const timed = inputs.routeSource === 'manual' || inputs.routeSource === 'mappls';
        const paired = inputs.routeSource === 'osrm' || inputs.routeSource === 'mappls';
        if (timed || paired) allowed.push('routeSource');
        if (timed) allowed.push('routeMinutes');
        if (mode === 'live' && inputs.routeSource === 'manual') allowed.push('destLat','destLng');
        if (paired) allowed.push('originLat','originLng','destLat','destLng');
        if (inputs.kind !== 'departure' || Object.keys(inputs).some(k => !allowed.includes(k)) || typeof inputs.deadline !== 'string' ||
            typeof inputs.mode !== 'string' || typeof inputs.routeId !== 'string' ||
            (inputs.label !== undefined && (typeof inputs.label !== 'string' || inputs.label.trim().length > 80))) {
          return await rejected(400,'BAD_INPUT','Supply Departure inputs without travel or fog overrides.');
        }
        if (inputs.routeSource) {
          if (timed && inputs.routeMinutes > 1440) {
            return await rejected(400,'BAD_INPUT','Enter a route time of at most 1440 minutes.');
          }
          if (inputs.routeId !== inputs.routeSource ||
            (timed && (!Number.isSafeInteger(inputs.routeMinutes) || inputs.routeMinutes <= 0)) ||
            (paired && !coordinates(inputs)) ||
            (inputs.routeSource === 'mappls' && ![inputs.originLat,inputs.originLng,inputs.destLat,inputs.destLng].every(Number.isFinite))) {
            return await rejected(400,'BAD_INPUT','Invalid route source, minutes or coordinates.');
          }
          const previous = await store.findRequest(partition,requestId);
          if (previous) return replay(previous);
        }
        const plan = await departurePlan(inputs,ms,mode,await store.readSettings(partition));
        if (!plan && mode === 'fixtures' && inputs.routeSource === 'osrm') {
          return await rejected(422,'ROUTE_UNAVAILABLE',routeUnavailable);
        }
        if (!plan) return await rejected(422,'CANNOT_EVALUATE','Check travel and prep minutes so the wake time is still ahead. If the forecast is missing, try again later.');
        watch = {id,kind:'departure',createdAt,inputs,plan,
          ...(mode === 'fixtures' ? {fixtureHistory:wakeHistory(ms,plan.wakeBy)} : {})};
      } else {
        if (mode === 'live') {
          const previous = await store.findRequest(partition,requestId);
          if (previous) return replay(previous);
        }
        const evaluation = mode === 'live' && !inputs.train1Id?.toString().startsWith('DEMO-')
          ? await liveConnection(JSON.stringify(inputs)) : evaluationResponse(JSON.stringify(inputs),mode);
        if (!evaluation.ok) return await rejected(400,evaluation.error.code,evaluation.error.message);
        if (evaluation.source === 'unavailable' || evaluation.verdict === 'unknown') {
          return await rejected(422,'CANNOT_EVALUATE','Check both train numbers, the interchange and the journey date before saving.');
        }
        watch = {id,kind:'connection',createdAt,inputs,verdict:{...evaluation,id}};
      }
      const saved = await store.createOrReturn(partition,requestId,watch);
      if (saved.id !== id) return replay(saved);
      return respond(201,{
        ok:true,dataMode:snapshotMode(saved),storageMode,watch:saved,
      });
    }
    if (event.routeKey === 'GET /watches') {
      const raw = event.queryStringParameters?.limit ?? '20';
      if (!/^([1-9]|[1-4][0-9]|50)$/.test(raw)) return error(400,'BAD_INPUT','Limit must be 1 to 50.');
      const watches = await store.list(partition,Number(raw));
      return respond(200,{ok:true,dataMode:watches.length ? snapshotMode(watches[0]) : mode,storageMode,watches});
    }
    const id = event.pathParameters?.id ?? '';
    const watch = /^\d{13}-\d{6}-[a-f0-9-]{36}$/.test(id) ? await store.read(partition,id) : undefined;
    if (!watch) return error(404,'NOT_FOUND','Watch not found.');
    if (event.routeKey.startsWith('POST ')) {
      const body = event.isBase64Encoded ? Buffer.from(event.body ?? '', 'base64').toString() : event.body;
      const {status,result} = await watchAction(store,partition,watch,event.routeKey.endsWith('/switch'),body);
      const response = respond(status,result);
      if (!result.ok && result.error.retryAfterSeconds) {
        Object.assign(response.headers,{'retry-after':String(result.error.retryAfterSeconds)});
      }
      return response;
    }
    return respond(200,{ok:true,dataMode:snapshotMode(watch),storageMode,watch,
      ...(watch.kind === 'connection' ? {alternatives:alternatives(watch)} : {}),
    });
  } catch {
    return error(503,'STORE_UNAVAILABLE','Watch storage failed. Operation could not be confirmed.');
  }
}
