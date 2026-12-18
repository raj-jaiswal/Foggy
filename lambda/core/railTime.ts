const minute = 60000;

// Provider report timestamps have seconds, unlike minute-aligned schedules.
export function reportTime(value?: string) {
  if (!value || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\+05:30$/.test(value)) return time(value);
  const ms = Date.parse(value);
  return Number.isFinite(ms) && ist(ms) === value ? ms : NaN;
}

// Indian rail timestamps are explicit IST. Reject calendar normalization and ambiguous wall times.
/** Parse a dated IST rail minute or return NaN. */
export function time(value?: string) {
  if (!value || !/^\d{4}-\d\d-\d\dT\d\d:\d\d(:00)?\+05:30$/.test(value)) return NaN;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && ist(ms).slice(0, 16) === value.slice(0, 16) ? ms : NaN;
}

/** Format epoch milliseconds as a dated IST timestamp. */
export function ist(ms: number) {
  return `${new Date(ms + 330 * minute).toISOString().slice(0, 19)}+05:30`;
}
