import { airWindowResponse } from './airWindow.ts';
import { connectionResponse } from './connection.ts';
import { departureResponse } from './departure.ts';
import type { ApiResult, FogCurve } from '../../packages/types/index.ts';
import { liveForecast, parseForecast } from '../adapters/openMeteo.ts';
import patna from '../fixtures/patna.json' with { type: 'json' };

function json(statusCode: number, result: ApiResult<unknown>) {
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

type RequestEvent = { routeKey: string; queryStringParameters?: Record<string, string> };

/** Map an HTTP API v2 event to a JSON proxy response. */
export async function handler(event: RequestEvent) {
  const dataMode = process.env.DATA_MODE === 'live' ? 'live' : 'fixtures';
  if (event.routeKey === 'GET /health') return json(200, { ok: true, dataMode });
  if (event.routeKey === 'GET /connection/preview') {
    return json(200, connectionResponse(event.queryStringParameters, dataMode));
  }
  if (event.routeKey === 'GET /departure/preview') {
    const result = departureResponse(event.queryStringParameters, dataMode);
    return json(result.ok ? 200 : 400, result);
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
  const live = dataMode === 'live';
  const curve = live ? await liveForecast(place)
    : isPatna && parseForecast(patna.forecast, place, patna.fetchedAt, 'fixture');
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
