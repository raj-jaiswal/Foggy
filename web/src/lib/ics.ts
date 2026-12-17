import { formatHHmm } from './format';
import type { WakePlan } from './types';

function formatUtcIcs(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T` +
    `${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
  );
}

/** Generates and downloads an .ics calendar file with a 0-minute alarm at wakeBy. */
export function downloadWakeIcs(plan: WakePlan): void {
  const start = formatUtcIcs(plan.wakeBy);
  const end = formatUtcIcs(
    new Date(new Date(plan.wakeBy).getTime() + 15 * 60_000).toISOString()
  );
  const stamp = formatUtcIcs(new Date().toISOString());
  const desc = `Leave by ${formatHHmm(plan.leaveBy)} for ${plan.place.label}. ${plan.travelMinutes} min drive (fog adds ${plan.fogExtraMinutes} min), ${plan.bufferMinutes} min buffer.`;

  const content = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Foggy//Winter Morning Companion//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${plan.id}@foggy`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${start}`,
    `DTEND:${end}`,
    `SUMMARY:Wake for ${plan.label}`,
    `DESCRIPTION:${desc}`,
    `LOCATION:${plan.place.label}`,
    'BEGIN:VALARM',
    'TRIGGER:PT0M',
    'ACTION:DISPLAY',
    `DESCRIPTION:Wake for ${plan.label}. Leave by ${formatHHmm(plan.leaveBy)}.`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');

  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `foggy-${plan.id}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
