import type {
  ShareCreated, ShareImage, ClearWatchesResponse,
  SettingsResponse,
  ConnectionEvaluationRequest,
  CreateWatchRequest,
  DepartureWatchInput,
  WatchListResponse,
  WatchResponse,
} from '@foggy/types';
import { getApiBase } from '@/lib/api';
import { getOrCreateDeviceToken, isAllowedTokenOrigin } from '@/lib/device';

export interface WatchCallOutcome<T> {
  status: number;
  response: T;
}

/** Map HTTP status and API error code to plain user guidance without exposing tokens. */
export function describeWatchError(
  status: number,
  code: string,
  fallback: string,
  isSave = false,
): string {
  if (status === 401 || code === 'UNAUTHORIZED') {
    return 'This device token was rejected by the API and was not rotated automatically.';
  }
  if (status === 404 || code === 'NOT_FOUND') {
    return "This watch isn't saved on this device.";
  }
  if (status === 422 || code === 'CANNOT_EVALUATE') {
    return isSave
      ? 'No supported fixture plan or verdict is available to save in the current API mode.'
      : 'No verified verdict is available in the current API mode.';
  }
  if (status === 409 || code === 'REQUEST_ID_CONFLICT') {
    return 'This save request conflicted with a previous request ID. Try saving again.';
  }
  if (status === 503 || code === 'STORE_NOT_CONFIGURED' || code === 'STORE_UNAVAILABLE') {
    return isSave
      ? 'Watch storage could not confirm the save. Check Saved watches on Today before trying again.'
      : 'Watch storage is unavailable right now. Try again shortly.';
  }
  if (isSave && (status >= 500 || code === 'WATCH_ERROR' || code === 'NETWORK_ERROR')) {
    return 'Save could not be confirmed because the response was lost. Check Saved watches on Today before trying again.';
  }
  return fallback;
}

export async function fetchWatchJson<T extends ShareCreated | ShareImage | WatchResponse | WatchListResponse | SettingsResponse | ClearWatchesResponse>(
  path: string,
  init: { method: 'GET' | 'POST' | 'PUT' | 'DELETE'; body?: string; signal?: AbortSignal },
): Promise<WatchCallOutcome<T>> {
  const base = getApiBase();
  if (!base) {
    return {
      status: 0,
      response: {
        ok: false,
        error: {
          code: 'API_NOT_CONFIGURED',
          message: 'API base URL is not configured.',
          retryable: false,
        },
      } as T,
    };
  }

  if (!isAllowedTokenOrigin(base)) {
    return {
      status: 0,
      response: {
        ok: false,
        error: {
          code: 'UNSAFE_API_ORIGIN',
          message: 'Saving or reading watches requires HTTPS outside local development.',
          retryable: false,
        },
      } as T,
    };
  }

  const tokenResult = getOrCreateDeviceToken();
  if (!tokenResult.ok) {
    return {
      status: 0,
      response: {
        ok: false,
        error: {
          code: tokenResult.code,
          message: tokenResult.message,
          retryable: false,
        },
      } as T,
    };
  }

  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'x-device-id': tokenResult.token,
    };
    if (init.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    const response = await fetch(`${base}${path}`, {
      method: init.method,
      headers,
      body: init.body,
      redirect: 'error',
      signal: init.signal,
    });
    const payload = (await response.json()) as T;
    if (!payload || typeof payload !== 'object' || !('ok' in payload)) {
      return {
        status: response.status,
        response: {
          ok: false,
          error: {
            code: 'WATCH_ERROR',
            message: `Watch request failed (${response.status}).`,
            retryable: response.status >= 500,
          },
        } as T,
      };
    }
    return { status: response.status, response: payload };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        status: 0,
        response: {
          ok: false,
          error: {
            code: 'ABORTED',
            message: 'Request was cancelled.',
            retryable: true,
          },
        } as T,
      };
    }
    return {
      status: 0,
      response: {
        ok: false,
        error: {
          code: 'NETWORK_ERROR',
          message: 'Could not reach the Foggy API.',
          retryable: true,
        },
      } as T,
    };
  }
}

/** Save a Connection or Departure watch snapshot via POST /watches without auto-retry. */
export async function createWatch(
  request: ConnectionEvaluationRequest | DepartureWatchInput,
  signal?: AbortSignal,
): Promise<WatchCallOutcome<WatchResponse>> {
  // Keep an unresolved intent across navigation and reloads in this tab.
  const key = `foggy.pendingSave:${JSON.stringify(request, Object.keys(request).sort())}`;
  let requestId: string;
  try {
    requestId = sessionStorage.getItem(key) ?? crypto.randomUUID();
    sessionStorage.setItem(key, requestId);
  } catch {
    return {
      status: 0,
      response: { ok: false, error: {
        code: 'STORAGE_UNAVAILABLE',
        message: 'Could not track this save in browser storage. Nothing was sent.',
        retryable: false,
      } },
    };
  }

  const body: CreateWatchRequest = { ...request, requestId };
  const outcome = await fetchWatchJson<WatchResponse>('/watches', {
    method: 'POST',
    body: JSON.stringify(body),
    signal,
  });
  if (outcome.response.ok || (outcome.status >= 400 && outcome.status < 500)) {
    try {
      if (sessionStorage.getItem(key) === requestId) sessionStorage.removeItem(key);
    } catch {
      // Keep the confirmed response even if storage became inaccessible.
    }
  }
  return outcome;
}

/** List up to 20 saved Connection watches for this device via GET /watches?limit=20. */
export async function listWatches(
  limit = 20,
  signal?: AbortSignal,
): Promise<WatchCallOutcome<WatchListResponse>> {
  return fetchWatchJson<WatchListResponse>(`/watches?limit=${encodeURIComponent(String(limit))}`, {
    method: 'GET',
    signal,
  });
}

/** Load one saved Connection watch snapshot via GET /watches/{id} without reevaluating. */
export async function getWatch(
  id: string,
  signal?: AbortSignal,
): Promise<WatchCallOutcome<WatchResponse>> {
  return fetchWatchJson<WatchResponse>(`/watches/${encodeURIComponent(id)}`, {
    method: 'GET',
    signal,
  });
}
