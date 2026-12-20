import type { DepartureInput, DeparturePreview } from '../../packages/types/index.ts';

const ist = 330 * 60000;
function formatIst(ms: number) {
  const local = new Date(ms + ist);
  if (!Number.isFinite(local.getTime()) || local.getUTCFullYear() < 1) return null;
  return `${local.toISOString().slice(0, 19)}+05:30`;
}

// Only use canonical IST timestamps for display. Preserve dates in the API fields.
export function istClock(timestamp: string) {
  return `${timestamp.slice(11, 16)} IST`;
}

/** Subtract explicit whole-minute allowances from an IST deadline, or reject invalid inputs. */
export function previewDeparture(input: DepartureInput): DeparturePreview | null {
  const { deadline, routeMinutes, routeSource, bufferMinutes, prepMinutes,
    fogExtraMinutes = 0, parkAndWalkMinutes = 0 } = input;
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?\+05:30$/.test(deadline)) return null;
  const end = Date.parse(deadline);
  const canonical = formatIst(end);
  if (!canonical || canonical !== deadline.replace(/(T\d\d:\d\d)\+/, '$1:00+')) return null;

  const minutes = [routeMinutes, bufferMinutes, prepMinutes, fogExtraMinutes, parkAndWalkMinutes];
  if (!minutes.every(n => Number.isSafeInteger(n) && n >= 0) || routeMinutes === 0) return null;
  if (!['manual', 'fixture', 'osrm', 'mappls'].includes(routeSource)) return null;

  const beforeArrival = routeMinutes + fogExtraMinutes + parkAndWalkMinutes + bufferMinutes;
  const leave = end - beforeArrival * 60000;
  const leaveBy = formatIst(leave);
  const wakeBy = formatIst(leave - prepMinutes * 60000);
  if (!leaveBy || !wakeBy) return null;

  return {
    deadline: canonical, routeMinutes, routeSource, bufferMinutes, prepMinutes,
    parkAndWalkMinutes, fogExtraMinutes, leaveBy, wakeBy,
    arithmetic: [
      `${istClock(canonical)} - ${routeMinutes} min route - ${fogExtraMinutes} min fog (assumption) - ${parkAndWalkMinutes} min walk/parking - ${bufferMinutes} min arrival buffer = ${istClock(leaveBy)}`,
      `${istClock(leaveBy)} - ${prepMinutes} min prep = ${istClock(wakeBy)}`,
    ],
  };
}
