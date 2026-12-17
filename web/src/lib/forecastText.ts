import type { FogCurve } from '@foggy/types';

const IST_DATE_TIME = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/** Extract HH:MM from an ISO timestamp, or return 'unavailable' when null. */
export function formatIstHour(iso: string | null): string {
  if (!iso) {
    return 'unavailable';
  }
  const match = /T(\d{2}:\d{2})/.exec(iso);
  return match ? match[1] : iso.slice(0, 16);
}

/** Format an ISO timestamp in IST with its date (DD MMM YYYY, HH:mm IST). */
export function formatIstDateTime(iso: string | null): string {
  if (!iso) {
    return 'unavailable';
  }
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) {
    return iso;
  }
  return `${IST_DATE_TIME.format(new Date(parsed))} IST`;
}

/** Build the Today decision headline from a fetched FogCurve response. */
export function forecastHeadline(curve: FogCurve): string {
  if (curve.reading.stale) {
    return `Last forecast (${formatIstDateTime(curve.reading.fetchedAt)}) is stale.`;
  }
  if (curve.fogWindows.length === 0 && curve.clearsAt === null) {
    if (curve.reading.value !== null) {
      return `No fog under 1,000 m; visibility ${curve.reading.value.toLocaleString('en-IN')} m.`;
    }
    return 'No fog windows in the 48-hour forecast.';
  }
  const firstWindow = curve.fogWindows[0];
  if (curve.clearsAt) {
    return `Fog clears by ${formatIstHour(curve.clearsAt)} IST.`;
  }
  if (firstWindow) {
    return `Fog expected ${formatIstHour(firstWindow.start)}–${formatIstHour(firstWindow.end)} IST.`;
  }
  return 'Visibility dips below 1,000 m in the forecast.';
}

/** Build a short supporting summary sentence from a fetched FogCurve response. */
export function describeCurve(curve: FogCurve): string {
  if (curve.fogWindows.length === 0 && curve.clearsAt === null) {
    return 'No fog windows under 1,000 m in the 48-hour forecast.';
  }
  const firstWindow = curve.fogWindows[0];
  const windowText = firstWindow
    ? `Fog window ${formatIstHour(firstWindow.start)}–${formatIstHour(firstWindow.end)} (worst ${firstWindow.worstMeters} m at ${formatIstHour(firstWindow.worstAt)}).`
    : 'Visibility dips below 1,000 m in the 48-hour forecast.';
  const clearText = curve.clearsAt ? ` Clears by ${formatIstHour(curve.clearsAt)}.` : '';
  return `${windowText}${clearText}`;
}
