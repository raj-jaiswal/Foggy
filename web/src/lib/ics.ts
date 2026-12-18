import type { DepartureWatch } from '@foggy/types';
import { formatIstDateTime, formatIstHour } from './forecastText';

function toIcsUtc(iso: string): string {
  const date = new Date(Date.parse(iso));
  const y = String(date.getUTCFullYear()).padStart(4, '0');
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');
  return `${y}${m}${d}T${hh}${mm}${ss}Z`;
}

function escapeIcsText(raw: string): string {
  return raw
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/** Generate a valid .ics calendar file from a saved DepartureWatch with a display alarm at wake time. */
export function buildDepartureIcs(watch: DepartureWatch): string {
  const wakeMs = Date.parse(watch.plan.wakeBy);
  const dtStart = toIcsUtc(watch.plan.wakeBy);
  const dtEnd = toIcsUtc(new Date(wakeMs + 15 * 60000).toISOString());
  const dtStamp = toIcsUtc(watch.createdAt);
  const uid = `foggy-${watch.id}@foggy.local`;

  const live = watch.plan.dataMode === 'live';
  const summary = escapeIcsText(
    live
      ? `Foggy: wake ${formatIstHour(watch.plan.wakeBy)} for your ${formatIstHour(watch.plan.deadline)} deadline`
      : `Foggy synthetic demo: wake ${formatIstDateTime(watch.plan.wakeBy)}`,
  );
  const description = escapeIcsText(
    [
      live ? 'Foggy wake card.' : 'Synthetic demo wake card.',
      `Route: ${watch.inputs.routeId} (${watch.inputs.mode})`,
      `Wake by: ${formatIstDateTime(watch.plan.wakeBy)}`,
      `Leave by: ${formatIstDateTime(watch.plan.leaveBy)}`,
      `Deadline: ${formatIstDateTime(watch.plan.deadline)}`,
      `Source: ${watch.plan.source}`,
    ].join('\n'),
  );

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    live ? 'PRODID:-//Foggy//Wake Card//EN' : 'PRODID:-//Foggy//Synthetic Demo Wake Card//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${summary}`,
    `DESCRIPTION:${description}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Wake up for your Foggy deadline',
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

