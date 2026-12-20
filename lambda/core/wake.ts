import type { DepartureWatchInput, FixtureWakePlan } from '../../packages/types/index.ts';
import { istClock, previewDeparture } from './departure.ts';
import { defaults } from './settings.ts';
import { fogEffect } from './fogBand.ts';

const factors = { 'two-wheeler': 85, car: 100, auto: 115 };
interface WakeForecast {
  routeId: string;
  freeFlowSeconds: number;
  asOf: string;
  hours: {validAt: string; meters: number | null}[];
}

type Provenance = (
  | {source:'synthetic fixture'; dataMode:'fixtures'}
  | {source:'open-meteo'; dataMode:'live'; fetchedAt:string}
) & {note:string};

/** Calculate a first wake plan from route seconds and matching IST forecast hours. */
export function calculateWake(input: DepartureWatchInput, forecast: WakeForecast,
  provenance: Provenance = {
    source:'synthetic fixture', dataMode:'fixtures', note:'Synthetic hourly visibility in metres.',
  }, settings = defaults): FixtureWakePlan | null {
  const { deadline, mode, bufferMinutes = 10, parkAndWalkMinutes = 5, prepMinutes = settings.defaultPrepMinutes } = input;
  const { freeFlowSeconds, hours, asOf } = forecast;
  if (input.routeId !== forecast.routeId || !Object.hasOwn(factors,mode) ||
      !Number.isSafeInteger(freeFlowSeconds) || freeFlowSeconds <= 0 ||
      !Number.isFinite(Date.parse(asOf)) ||
      ![parkAndWalkMinutes,bufferMinutes,prepMinutes].every(n => Number.isSafeInteger(n) && n >= 0)) return null;

  const modeMultiplier = factors[mode] / 100;
  const baseMinutes = Math.round(freeFlowSeconds * factors[mode] / 6000);
  let best: FixtureWakePlan | null = null;
  // Evaluate each hour independently; keep the earliest self-consistent leave time.
  for (const {validAt,meters} of hours) {
    const fog = fogEffect(meters);
    if (fog.multiplier === null || meters === null || !validAt.endsWith(':00:00+05:30')) continue;
    const multiplier = meters < settings.alertThresholdMeters ? fog.multiplier : 1;
    const travelMinutes = Math.round(baseMinutes * multiplier);
    const fogExtraMinutes = travelMinutes - baseMinutes;
    const timing = previewDeparture({
      deadline, routeMinutes:baseMinutes, routeSource:input.routeSource ?? 'fixture', fogExtraMinutes,
      bufferMinutes, parkAndWalkMinutes, prepMinutes,
    });
    if (!timing || timing.leaveBy.slice(0,13) !== validAt.slice(0,13) ||
        Date.parse(timing.wakeBy) < Date.parse(asOf) || (best && best.leaveBy <= timing.leaveBy)) continue;
    best = {
      ...timing, mode, freeFlowSeconds, baseMinutes, travelMinutes, modeMultiplier,
      ...(input.routeSource ? {estimateMinutes:freeFlowSeconds/60} : {}),
      fogMultiplier:multiplier, fogBand:fog.band, source:provenance.source,
      computedAt:asOf, dataMode:provenance.dataMode, previousWakeBy:null, deltaMinutes:null,
      visibilityAtDeparture:{value:meters, validAt,
        fetchedAt:provenance.dataMode === 'live' ? provenance.fetchedAt : asOf,
        source:provenance.dataMode === 'live' ? 'open-meteo' : 'fixture',
        assumed:provenance.dataMode === 'fixtures', stale:false, note:`${provenance.note} Travel adjustment below ${settings.alertThresholdMeters} m.`},
      arithmetic:[
        `${freeFlowSeconds} s / 60 x ${modeMultiplier} rounded = ${baseMinutes} min base`,
        `${baseMinutes} x ${multiplier} rounded = ${travelMinutes} min travel (includes ${fogExtraMinutes} min ${provenance.dataMode === 'live' ? 'forecast' : 'assumed'} fog)`,
        `${istClock(timing.deadline)} - ${travelMinutes} travel - ${parkAndWalkMinutes} park/walk - ${bufferMinutes} buffer = ${istClock(timing.leaveBy)}`,
        timing.arithmetic[1],
      ],
    };
  }
  return best;
}
