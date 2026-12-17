export function formatHHmm(iso: string | null | undefined): string {
  if (!iso) return '--:--';
  if (/^\d{2}:\d{2}$/.test(iso)) return iso;
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms)) return '--:--';
  const ist = new Date(ms + 330 * 60_000);
  const hh = String(ist.getUTCHours()).padStart(2, '0');
  const mm = String(ist.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatMeters(meters: number | null | undefined): string {
  if (meters === null || meters === undefined || Number.isNaN(meters)) {
    return 'unavailable';
  }
  return `${Math.round(meters).toLocaleString('en-IN')} m`;
}

export function formatDurationMinutes(minutes: number): string {
  const abs = Math.max(0, Math.round(minutes));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h}h`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export function formatCountdownTo(iso: string, nowMs: number): string {
  const targetMs = new Date(iso).getTime();
  if (Number.isNaN(targetMs)) return '0m';
  const diffMin = Math.max(0, Math.floor((targetMs - nowMs) / 60_000));
  if (diffMin === 0) return '0m';
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  if (h === 0) return `${m}m`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export function formatAgeMinutes(ageMinutes: number | null | undefined): string {
  if (ageMinutes === null || ageMinutes === undefined) return 'age unknown';
  if (ageMinutes < 1) return 'just now';
  if (ageMinutes < 60) return `${Math.round(ageMinutes)} min old`;
  const h = Math.floor(ageMinutes / 60);
  return `${h} h old`;
}

export function formatShortDate(iso: string): string {
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms)) return iso;
  const ist = new Date(ms + 330 * 60_000);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${ist.getUTCDate()} ${months[ist.getUTCMonth()]}`;
}

export function todayIstYmd(offsetDays = 0): string {
  const ms = Date.now() + 330 * 60_000 + offsetDays * 86_400_000;
  const d = new Date(ms);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}
