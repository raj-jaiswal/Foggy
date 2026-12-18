import type { ConnectionWatch } from '../../packages/types/index.ts';
import type { Alternatives, WakeRecheck } from '../../packages/types/fixtureViews.ts';
import { syntheticRailCases } from './railCases.ts';

const route = syntheticRailCases.safe;
export const services = [
  route.onward,
  {id:'DEMO-D', scheduledDeparture:'2026-12-18T10:10+05:30', scheduledArrival:'2026-12-18T14:05+05:30', cancelled:false},
  ...route.backups,
  {id:'DEMO-C', scheduledDeparture:'2026-12-18T09:25+05:30', scheduledArrival:'2026-12-18T13:30+05:30', cancelled:true},
];

/** Compare only the saved synthetic route and date. Cancelled rows are informational. */
export function alternatives(watch: ConnectionWatch): Alternatives | null {
  const {leg1,leg2,walkMinutes,boardingBuffer} = watch.verdict;
  if (watch.verdict.source !== 'synthetic fixture' || leg2.fromCode !== route.interchange || leg2.toCode !== route.destination ||
      watch.inputs.serviceDate !== route.transferDate || !leg1.expectedArrival) return null;
  const ready = Date.parse(leg1.expectedArrival) + (walkMinutes + boardingBuffer) * 60000;
  const options = services.filter(s => s.id !== leg2.trainNumber && Date.parse(s.scheduledDeparture) >= ready)
    .map(s => ({
      service:s.id, departure:s.scheduledDeparture, arrival:s.scheduledArrival, cancelled:s.cancelled,
      deltaMinutes:(Date.parse(s.scheduledArrival) - Date.parse(leg2.scheduledArrival)) / 60000,
    })).sort((a,b) => Date.parse(a.arrival) - Date.parse(b.arrival));
  const recommendation = options.find(s => !s.cancelled);
  return recommendation ? {
    source:'synthetic fixture', recommendation, others:options.filter(s => s !== recommendation),
  } : null;
}

/** Illustrative history stored with the snapshot. No real re-check has run. */
export function wakeHistory(savedAt: number, wakeBy: string): WakeRecheck[] {
  const wake = Date.parse(wakeBy);
  const offset = (ms: number, minutes: number) => new Date(ms + minutes * 60000).toISOString();
  return [
    {checkedAt:offset(savedAt,-20), previousWake:offset(wake,5), newWake:offset(wake,8)},
    {checkedAt:offset(savedAt,-10), previousWake:offset(wake,8), newWake:offset(wake,3)},
    {checkedAt:offset(savedAt,0), previousWake:offset(wake,3), newWake:wakeBy},
  ];
}
