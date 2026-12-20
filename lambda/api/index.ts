import { providerKey } from '../adapters/providerKey.ts';
import { snapshotSources } from '../adapters/sourceTelemetry.ts';
import { readRailQuotaStatus } from '../storage/quotaStore.ts';
import { runTick, type Tick } from '../engine/tick.ts';
import { shareResponse } from './share.ts';
import { configuredStore } from '../storage/dynamoWatchStore.ts';
import type { WatchStore } from '../storage/watchStore.ts';
import { type ApiEvent, watchResponse } from './watches.ts';
import { liveConnection } from './liveConnection.ts';
import { evaluationResponse } from './evaluateConnection.ts';
import { FOG_DEMO, PLACE_OPTIONS, SRINAGAR } from '../../packages/types/places.ts';
import { openaqStations } from '../adapters/openaq.ts';
import { cpcbStations } from '../adapters/cpcb.ts';
import { airStations } from '../fixtures/airStations.ts';
import type { StationData } from '../../packages/types/index.ts';
import { airWindowResponse } from './airWindow.ts';
import { connectionResponse } from './connection.ts';
import { departureResponse } from './departure.ts';
import type { ApiResult, FogCurve } from '../../packages/types/index.ts';
import { liveForecast, parseForecast } from '../adapters/openMeteo.ts';
import { fogDemo } from '../fixtures/fogDemo.ts';
import patna from '../fixtures/patna.json' with { type: 'json' };

function json<T>(statusCode: number, result: ApiResult<T>) {
  return {
    statusCode,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(result),
  };
}

function coordinate(value: string | undefined, limit: number) {
  if (!value || !/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(value)) return null;
  const n = Number(value);
  return Math.abs(n) <= limit ? n : null;
}

const deployed = configuredStore(process.env.TABLE_NAME);

/** AWS entry point requires explicit table configuration for persistence. */
export function handler(event:ApiEvent):ReturnType<typeof route>;
export function handler(event:Tick):ReturnType<typeof runTick>;
export function handler(event: ApiEvent | Tick) {
  if ('tick' in event) {
    if (event.tick !== true || !Number.isFinite(Date.parse(event.time)) || !deployed) throw Error('Invalid watch tick');
    return runTick(deployed);
  }
  return route(event, deployed);
}

/** Dispatch HTTP API events with a server-selected watch store. */
export async function route(event: ApiEvent, store: WatchStore | null) {
  const demoRequest = event.queryStringParameters?.demo === '1' && [
    'GET /connection/preview', 'POST /connection/evaluate', 'POST /watches', 'GET /watches/{id}',
  ].includes(event.routeKey);
  const dataMode = !demoRequest && process.env.DATA_MODE === 'live' ? 'live' : 'fixtures';
  if (['POST /share','POST /share/card','GET /share'].includes(event.routeKey)) return shareResponse(event,store);
  if (event.routeKey === 'GET /health') {
    if (!store) return json(503,{ok:false,error:{
      code:'STORE_NOT_CONFIGURED',message:'Watch storage is not configured.',retryable:false,
    }});
    return json(200,{ok:true,dataMode,storageMode:store.mode});
  }
  if (event.routeKey === 'GET /sources') {
    const railQuota = await readRailQuotaStatus();
    return json(200, {
      ok: true,
      dataMode,
      sources: snapshotSources(dataMode, { callsThisMonth: railQuota.used, budget: railQuota.budget }),
      railQuota: {
        month: railQuota.month,
        used: railQuota.used,
        budget: railQuota.budget,
        storage: railQuota.storage,
      },
    });
  }
  if (['POST /watches','GET /watches','GET /watches/{id}', 'DELETE /watches',
    'POST /watches/{id}/switch','POST /watches/{id}/recheck',
    'GET /settings','PUT /settings','DELETE /settings'].includes(event.routeKey)) {
    return watchResponse(event,store,dataMode);
  }
  if (event.routeKey === 'POST /connection/evaluate') {
    const body = event.isBase64Encoded ? Buffer.from(event.body ?? '', 'base64').toString() : event.body;
    const result = dataMode === 'live' ? await liveConnection(body) : evaluationResponse(body, dataMode);
    return json(result.ok ? 200 : 400, result);
  }
  if (event.routeKey === 'GET /connection/preview') {
    const query = {...event.queryStringParameters};
    if (demoRequest) delete query.demo;
    return json(200, connectionResponse(query, dataMode));
  }
  if (event.routeKey === 'GET /departure/preview') {
    const result = await departureResponse(event.queryStringParameters, dataMode);
    return json(result.ok ? 200 : result.error.code === 'ROUTE_UNAVAILABLE' ? 422 : 400, result);
  }
  if (event.routeKey === 'GET /air/stations') {
    const id = event.queryStringParameters?.id;
    const city = event.queryStringParameters?.city?.trim() || 'Patna';
    if (dataMode === 'fixtures' && city.toLowerCase() !== 'patna') {
      return json<StationData>(200,{ok:true,dataMode,source:'unavailable',stations:[],
        message:`No synthetic station readings for ${city}. The station example covers Patna only.`});
    }
    const {stations,reason} = dataMode === 'fixtures'
      ? {stations:airStations(Date.now()),reason:undefined} : await cpcbStations(city);
    if (dataMode === 'live' && !stations.length && await providerKey('OPENAQ_API_KEY')) {
      const query = event.queryStringParameters;
      const known = PLACE_OPTIONS.find(p => p.cpcbCity.toLowerCase() === city.toLowerCase());
      const explicit = query?.lat !== undefined || query?.lng !== undefined;
      const lat = explicit ? coordinate(query?.lat,90) : known?.lat;
      const lng = explicit ? coordinate(query?.lng,180) : known?.lng;
      if (lat != null && lng != null) {
        const nearby = await openaqStations(lat,lng,id);
        if (nearby) return json<StationData>(200,{ok:true,dataMode,source:'openaq',stations:nearby});
      }
    }
    return json<StationData>(200, {
      ok:true, dataMode, source:dataMode === 'fixtures' ? 'synthetic fixture' : stations.length ? 'CPCB' : 'unavailable',
      reason,
      message:reason && reason !== 'missing_key'
        ? `Station-level data is unavailable for ${city}.` : undefined,
      stations:id === undefined ? stations : stations.filter(s => s.id === id),
    });
  }
  if (event.routeKey !== 'GET /fog/curve' && event.routeKey !== 'GET /air/window') {
    return json(404, {
      ok: false,
      error: { code: 'NOT_FOUND', message: 'Unknown route', retryable: false },
    });
  }

  const lat = coordinate(event.queryStringParameters?.lat, 90);
  const lng = coordinate(event.queryStringParameters?.lng, 180);
  if (lat === null || lng === null) {
    return json(400, {
      ok: false,
      error: { code: 'INVALID_COORDINATES', message: 'Supply valid lat and lng.', retryable: false },
    });
  }
  const isPatna = lat === 25.5941 && lng === 85.1376;
  const place = { lat, lng, label: isPatna ? 'Patna' : `${lat}, ${lng}` };
  if (event.routeKey === 'GET /air/window') {
    const result = await airWindowResponse(place, event.queryStringParameters?.durationMinutes, dataMode);
    return json(result.ok ? 200 : 400, result);
  }
  const demo = lat === FOG_DEMO.lat && lng === FOG_DEMO.lng;
  const live = dataMode === 'live' && !demo;
  const fixture = demo ? fogDemo(Date.now()) : isPatna ? patna : null;
  if (demo) place.label = FOG_DEMO.label;
  if (lat === SRINAGAR.lat && lng === SRINAGAR.lng) place.label = SRINAGAR.label;
  const curve = live ? await liveForecast(place)
    : fixture && parseForecast(fixture.forecast, place, fixture.fetchedAt, 'fixture');
  if (demo && curve) {
    curve.reading = { ...curve.reading, assumed: true, note: 'Synthetic fog demo. Not a real forecast.' };
  }
  if (!curve) {
    return json(503, {
      ok: false,
      error: {
        code: 'FORECAST_UNAVAILABLE', source: live ? 'open-meteo' : 'fixture',
        message: 'Visibility forecast unavailable for this location.', retryable: live,
      },
    });
  }
  return json(200, { ok: true, dataMode, ...curve } satisfies ApiResult<FogCurve>);
}
