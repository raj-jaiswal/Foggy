import { demoMode, demoPath } from './demoMode';
import type {
  StationData,
  AirWindowPreview,
  ApiResult,
  ConnectionEvaluation,
  ConnectionEvaluationRequest,
  ConnectionPreview,
  DepartureRequest,
  DeparturePreview,
  FogCurve,
  SourcesStatus,
} from '@foggy/types';

/** Return the configured API base URL without a trailing slash, or empty string if unset. */
export function getApiBase(): string {
  const raw = process.env.NEXT_PUBLIC_API_BASE ?? '';
  return raw.trim().replace(/\/+$/, '');
}

async function fetchApiJson<T>(
  url: string,
  errorCode: string,
  signal?: AbortSignal,
): Promise<ApiResult<T>> {
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });
    const payload = (await response.json()) as ApiResult<T>;
    if (!payload || typeof payload !== 'object' || !('ok' in payload)) {
      return {
        ok: false,
        error: {
          code: errorCode,
          message: `Request failed (${response.status}).`,
          retryable: response.status >= 500,
        },
      };
    }
    return payload;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        ok: false,
        error: {
          code: 'ABORTED',
          message: 'Request was cancelled.',
          retryable: true,
        },
      };
    }
    return {
      ok: false,
      error: {
        code: 'NETWORK_ERROR',
        message: 'Could not reach the Foggy API.',
        retryable: true,
      },
    };
  }
}

export async function fetchStations(city: string, id: string | undefined, signal: AbortSignal, lat?: string | null, lng?: string | null): Promise<ApiResult<StationData>> {
  const base = getApiBase();
  if (!base) return { ok: false, error: {
    code: 'API_NOT_CONFIGURED', message: 'API base URL is not configured.', retryable: false,
  } };
  const query = new URLSearchParams({city});
  if (lat && lng) {
    query.set('lat',lat);
    query.set('lng',lng);
  }
  if (id !== undefined) query.set('id', id);
  return fetchApiJson<StationData>(`${base}/air/stations?${query}`, 'STATIONS_UNAVAILABLE', signal);
}

/** Fetch the 48-hour visibility curve from GET /fog/curve using the configured API base. */
export async function fetchFogCurve(
  lat: number,
  lng: number,
  signal?: AbortSignal,
): Promise<ApiResult<FogCurve>> {
  const base = getApiBase();
  if (!base) {
    return {
      ok: false,
      error: {
        code: 'API_NOT_CONFIGURED',
        message: 'NEXT_PUBLIC_API_BASE is not set.',
        retryable: false,
      },
    };
  }

  const url = `${base}/fog/curve?lat=${encodeURIComponent(String(lat))}&lng=${encodeURIComponent(String(lng))}`;
  return fetchApiJson<FogCurve>(url, 'HTTP_ERROR', signal);
}

/** Fetch leave-by and wake-by times from GET /departure/preview without local math. */
export async function fetchDeparturePreview(
  input: DepartureRequest,
  signal?: AbortSignal,
): Promise<ApiResult<DeparturePreview>> {
  const base = getApiBase();
  if (!base) {
    return {
      ok: false,
      error: {
        code: 'API_NOT_CONFIGURED',
        message: 'NEXT_PUBLIC_API_BASE is not set.',
        retryable: false,
      },
    };
  }

  const params = new URLSearchParams({
    deadline: input.deadline,
    ...(input.routeSource === 'osrm' || input.routeSource === 'mappls' ? {
      originLat: String(input.originLat), originLng: String(input.originLng),
      destLat: String(input.destLat), destLng: String(input.destLng),
    } : { routeMinutes: String(input.routeMinutes) }),
    routeSource: input.routeSource,
    bufferMinutes: String(input.bufferMinutes),
    prepMinutes: String(input.prepMinutes),
    parkAndWalkMinutes: String(input.parkAndWalkMinutes ?? 0),
    fogExtraMinutes: String(input.fogExtraMinutes ?? 0),
  });

  const url = `${base}/departure/preview?${params.toString()}`;
  return fetchApiJson<DeparturePreview>(url, 'INVALID_DEPARTURE', signal);
}

export type ConnectionPreviewPayload = ConnectionPreview & {
  source: 'synthetic fixture' | 'unavailable';
  asOf?: string;
  timetable?: { arrival: string; departure: string; estimatedArrival: string };
};

/** Fetch /health to read the backend dataMode ('live' or 'fixtures'). */
export async function fetchHealth(
  signal?: AbortSignal,
): Promise<ApiResult<Record<string, never>>> {
  const base = getApiBase();
  if (!base) {
    return {
      ok: false,
      error: {
        code: 'API_NOT_CONFIGURED',
        message: 'NEXT_PUBLIC_API_BASE is not set.',
        retryable: false,
      },
    };
  }

  return fetchApiJson<Record<string, never>>(`${base}/health`, 'HEALTH_ERROR', signal);
}

/** Fetch per-source health, latency, call counts, and persistent RailRadar quota. */
export async function fetchSources(
  signal?: AbortSignal,
): Promise<ApiResult<SourcesStatus>> {
  const base = getApiBase();
  if (!base) {
    return {
      ok: false,
      error: {
        code: 'API_NOT_CONFIGURED',
        message: 'NEXT_PUBLIC_API_BASE is not set.',
        retryable: false,
      },
    };
  }

  return fetchApiJson<SourcesStatus>(`${base}/sources`, 'SOURCES_UNAVAILABLE', signal);
}

/** Fetch connection preview from GET /connection/preview without local math. */
export async function fetchConnectionPreview(
  delayMinutes?: number,
  signal?: AbortSignal,
  workedExample = false,
): Promise<ApiResult<ConnectionPreviewPayload>> {
  const base = getApiBase();
  if (!base) {
    return {
      ok: false,
      error: {
        code: 'API_NOT_CONFIGURED',
        message: 'NEXT_PUBLIC_API_BASE is not set.',
        retryable: false,
      },
    };
  }

  const params = new URLSearchParams(workedExample ? { example: 'ddu' } : { fixture: 'ddu' });
  if (delayMinutes !== undefined) {
    params.set('delayMinutes', String(delayMinutes));
  }

  if (demoMode()) params.set('demo', '1');
  const url = `${base}/connection/preview?${params.toString()}`;
  return fetchApiJson<ConnectionPreviewPayload>(url, 'CONNECTION_ERROR', signal);
}

/** Fetch ranked air forecast windows from GET /air/window without local calculation. */
export async function fetchAirWindow(
  lat: number,
  lng: number,
  durationMinutes = 90,
  signal?: AbortSignal,
): Promise<ApiResult<AirWindowPreview>> {
  const base = getApiBase();
  if (!base) {
    return {
      ok: false,
      error: {
        code: 'API_NOT_CONFIGURED',
        message: 'API base URL is not configured.',
        retryable: false,
      },
    };
  }

  const params = new URLSearchParams({
    lat: String(lat),
    lng: String(lng),
    durationMinutes: String(durationMinutes),
  });

  const url = `${base}/air/window?${params.toString()}`;
  return fetchApiJson<AirWindowPreview>(url, 'AIR_UNAVAILABLE', signal);
}

/** Evaluate a connection setup via POST /connection/evaluate without client-side math. */
export async function evaluateConnection(
  request: ConnectionEvaluationRequest,
  signal?: AbortSignal,
): Promise<ApiResult<ConnectionEvaluation>> {
  const base = getApiBase();
  if (!base) {
    return {
      ok: false,
      error: {
        code: 'API_NOT_CONFIGURED',
        message: 'API base URL is not configured.',
        retryable: false,
      },
    };
  }

  try {
    const response = await fetch(demoPath(`${base}/connection/evaluate`), {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(request),
      signal,
    });
    const payload = (await response.json()) as ApiResult<ConnectionEvaluation>;
    if (!payload || typeof payload !== 'object' || !('ok' in payload)) {
      return {
        ok: false,
        error: {
          code: 'EVALUATE_ERROR',
          message: `Evaluation failed (${response.status}).`,
          retryable: response.status >= 500,
        },
      };
    }
    return payload;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        ok: false,
        error: {
          code: 'ABORTED',
          message: 'Request was cancelled.',
          retryable: true,
        },
      };
    }
    return {
      ok: false,
      error: {
        code: 'NETWORK_ERROR',
        message: 'Could not reach the Foggy API.',
        retryable: true,
      },
    };
  }
}
