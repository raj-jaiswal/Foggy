import type { ApiError, SourceName } from './types.js';

export type ErrorCode =
  | 'BAD_INPUT'
  | 'NOT_FOUND'
  | 'SOURCE_UNAVAILABLE'
  | 'SOURCE_TIMEOUT'
  | 'QUOTA_EXHAUSTED'
  | 'NOT_ENOUGH_DATA'
  | 'INTERNAL';

export class FoggyAppError extends Error {
  readonly code: ErrorCode;
  readonly retryable: boolean;
  readonly source?: SourceName;
  readonly httpStatus: number;

  constructor(
    code: ErrorCode,
    message: string,
    opts?: { retryable?: boolean; source?: SourceName; httpStatus?: number }
  ) {
    super(message);
    this.code = code;
    this.retryable = opts?.retryable ?? (code === 'SOURCE_UNAVAILABLE' || code === 'SOURCE_TIMEOUT');
    this.source = opts?.source;
    this.httpStatus = opts?.httpStatus ?? statusForCode(code);
  }

  toApiError(): ApiError {
    return {
      ok: false,
      error: {
        code: this.code,
        message: this.message,
        retryable: this.retryable,
        ...(this.source ? { source: this.source } : {}),
      },
    };
  }
}

function statusForCode(code: ErrorCode): number {
  switch (code) {
    case 'BAD_INPUT':
      return 400;
    case 'NOT_FOUND':
      return 404;
    case 'QUOTA_EXHAUSTED':
      return 429;
    case 'SOURCE_TIMEOUT':
      return 504;
    case 'SOURCE_UNAVAILABLE':
      return 502;
    case 'NOT_ENOUGH_DATA':
      return 422;
    default:
      return 500;
  }
}

const RAILRADAR_ERROR_COPY: Record<string, string> = {
  TRAIN_NOT_FOUND: 'No train with that number. Check it and try again.',
  STATION_NOT_FOUND: 'No station with that code.',
  HISTORICAL_NOT_INCLUDED: 'Only the last 30 days are available.',
  VALIDATION_ERROR: "That date or station isn't valid.",
};

export function mapRailRadarError(
  providerCode: string | undefined,
  status: number,
  date?: string
): { code: ErrorCode; message: string; retryable: boolean } {
  if (status === 429) {
    return {
      code: 'QUOTA_EXHAUSTED',
      message: "Rail data is paused for today's quota. Showing the last known state.",
      retryable: false,
    };
  }
  if (providerCode === 'TRAIN_NOT_RUNNING') {
    return {
      code: 'NOT_ENOUGH_DATA',
      message: `That train doesn't run on ${date ?? 'that date'}.`,
      retryable: false,
    };
  }
  if (providerCode && RAILRADAR_ERROR_COPY[providerCode]) {
    return {
      code: providerCode === 'TRAIN_NOT_FOUND' || providerCode === 'STATION_NOT_FOUND' ? 'NOT_FOUND' : 'BAD_INPUT',
      message: RAILRADAR_ERROR_COPY[providerCode],
      retryable: false,
    };
  }
  if (status >= 400 && status < 500) {
    return {
      code: 'SOURCE_UNAVAILABLE',
      message: `RailRadar rejected the request (${providerCode ?? status}).`,
      retryable: false,
    };
  }
  return {
    code: 'SOURCE_UNAVAILABLE',
    message: "RailRadar didn't answer.",
    retryable: true,
  };
}

/** Redacts any secret or header value to its first four characters. */
export function redactSecret(value: string | undefined | null): string {
  if (!value) return '';
  if (value.length <= 4) return '****';
  return `${value.slice(0, 4)}...`;
}
