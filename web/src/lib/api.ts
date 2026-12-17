import type { ApiResult, FogCurve } from '@foggy/types';

/** Return the configured API base URL without a trailing slash, or empty string if unset. */
export function getApiBase(): string {
  const raw = process.env.NEXT_PUBLIC_API_BASE ?? '';
  return raw.trim().replace(/\/+$/, '');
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

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });
    const payload = (await response.json()) as ApiResult<FogCurve>;
    if (!response.ok || !payload || typeof payload !== 'object' || !('ok' in payload)) {
      return {
        ok: false,
        error: {
          code: 'HTTP_ERROR',
          message: `Forecast request failed (${response.status}).`,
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
          message: 'Forecast request was cancelled.',
          retryable: true,
        },
      };
    }
    return {
      ok: false,
      error: {
        code: 'NETWORK_ERROR',
        message: 'Could not reach the forecast API.',
        retryable: true,
      },
    };
  }
}
