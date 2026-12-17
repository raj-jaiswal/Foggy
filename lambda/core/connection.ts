import type { ConnectionInput, ConnectionPreview } from '../../packages/types/index.ts';

const minute = 60000;

// Indian rail timestamps are explicit IST. Reject calendar normalization and ambiguous wall times.
function time(value?: string) {
  if (!value || !/^\d{4}-\d\d-\d\dT\d\d:\d\d(:00)?\+05:30$/.test(value)) return NaN;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && ist(ms).slice(0, 16) === value.slice(0, 16) ? ms : NaN;
}

function ist(ms: number) {
  return `${new Date(ms + 330 * minute).toISOString().slice(0, 19)}+05:30`;
}

function unknown(reason: string): ConnectionPreview {
  return { verdict: 'cannot confirm', reason };
}

/** Evaluate paired interchange estimates against the supplied snapshot clock, without provider calls. */
export function previewConnection(input: ConnectionInput, delay?: number): ConnectionPreview {
  const { arrival, departure, interchange, walkMinutes, boardingBufferMinutes } = input;
  if (!interchange || !/^[A-Z]{2,5}$/.test(interchange) ||
      arrival?.station !== interchange || departure?.station !== interchange) {
    return unknown('Both legs must identify the same interchange.');
  }
  if (![walkMinutes, boardingBufferMinutes, delay ?? 0].every(n =>
    Number.isSafeInteger(n) && n >= 0 && n <= 1440)) {
    return unknown('Transfer and simulation inputs must be whole minutes from 0 to 1440.');
  }

  const clock = time(input.asOf);
  const inbound = time(arrival.estimated);
  const onward = time(departure.estimated);
  if (![clock, inbound, onward].every(Number.isFinite) || inbound < clock || onward < clock) {
    return unknown('Both interchange estimates must have an explicit date and IST offset and still be upcoming.');
  }
  for (const leg of [arrival, departure]) {
    const age = clock - time(leg.reportedAt);
    if (!Number.isFinite(age) || age < 0 || age > 6 * minute) {
      return unknown('A timing report is missing, future-dated or older than six minutes.');
    }
  }

  const effective = inbound + (delay ?? 0) * minute;
  const allowance = walkMinutes + boardingBufferMinutes;
  const gapMinutes = (onward - effective) / minute;
  const marginMinutes = gapMinutes - allowance;
  const short = marginMinutes < 0;
  const backup = input.backups?.find(b =>
    b.from === interchange && b.to === input.destination && !!input.destination &&
    b.cancelled === false && b.infeasible === false &&
    time(b.departure) > Math.max(onward, effective + allowance * minute));

  return {
    basis: delay === undefined ? 'fixture estimates' : 'simulation',
    simulatedDelayMinutes: delay ?? null,
    interchange, arrival: ist(effective), departure: ist(onward),
    walkMinutes, boardingBufferMinutes, gapMinutes, marginMinutes,
    latestArrival: ist(onward - allowance * minute),
    verdict: short ? 'short' : 'fits',
    reason: `${gapMinutes} min gap minus ${allowance} min transfer leaves ${Math.abs(marginMinutes)} min ${short ? 'short' : 'spare'}.`,
    backup: short && backup ? {
      service: backup.service, from: backup.from, to: backup.to,
      departure: backup.departure, availability: 'unverified',
    } : null,
  };
}
