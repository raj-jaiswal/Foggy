import type { ApiResult, FogCurve } from '@foggy/types';
import { getTodayFixture, type TodayConditionItem, type TodayScreenState } from '@/lib/fixtures';
import { resolvePlace } from '@/lib/place';
import { describeCurve, forecastHeadline, formatIstDateTime, formatIstHour } from '@/lib/forecastText';

export function buildTodayViewModel(
  activeState: TodayScreenState,
  placeLabel: string,
  apiBase: string,
  apiResult: ApiResult<FogCurve> | null,
) {
  // A place chosen from search is not in the built-in list, so the resolved
  // place supplies the label the screen shows.
  const place = resolvePlace(placeLabel);
  const fixture = { ...getTodayFixture(activeState, placeLabel), place };
  const liveCurve = activeState !== 'loading' && apiResult?.ok ? apiResult : null;
  const apiError = apiResult && !apiResult.ok ? apiResult.error : null;

  const modeLabel = activeState === 'loading' ? 'Loading' : liveCurve
    ? liveCurve.reading.assumed
      ? 'Synthetic fog demo'
      : liveCurve.dataMode === 'live' ? 'Live forecast' : 'Recorded sample forecast'
    : apiError
      ? 'Forecast unavailable'
      : 'Sample demo';

  const curveSourceLabel = liveCurve
    ? liveCurve.reading.assumed
      ? 'Simulated visibility'
      : 'Open-Meteo forecast'
    : fixture.curve.sourceLabel;

  const curveTimestampLabel = liveCurve
    ? `Updated ${formatIstDateTime(liveCurve.reading.fetchedAt)}${liveCurve.reading.stale ? ' (older reading)' : ''}`
    : fixture.curve.timestampLabel;

  const conditions: TodayConditionItem[] = liveCurve
    ? [
        {
          label: liveCurve.reading.assumed ? 'Fog windows in this example' : 'Foggy windows ahead',
          value: String(liveCurve.fogWindows.length),
          unit: liveCurve.fogWindows.length === 1 ? 'window under 1,000 m' : 'windows under 1,000 m',
          provenance: liveCurve.clearsAt
            ? `Expected to clear around ${formatIstHour(liveCurve.clearsAt)} IST`
            : liveCurve.points.length === 48 ? 'Across the next 48 hours' : 'Across the available forecast hours',
          muted: liveCurve.reading.stale,
        },
        {
          label: liveCurve.reading.assumed ? 'Scenario duration' : 'Forecast horizon',
          value: String(liveCurve.points.length),
          unit: liveCurve.reading.assumed ? 'hours' : liveCurve.points.length === 48 ? 'hours ahead' : 'hours with data',
          provenance: `Updated ${formatIstDateTime(liveCurve.reading.fetchedAt)}`,
          muted: liveCurve.reading.stale,
        },
      ]
    : fixture.conditions.filter((item) => item.label !== 'Foggy score');

  const decisionEyebrow = liveCurve
    ? liveCurve.reading.stale
      ? `Older forecast · ${formatIstDateTime(liveCurve.reading.fetchedAt)}`
      : `Morning outlook · ${placeLabel}`
    : fixture.decision.eyebrow;

  const decisionHeadline = liveCurve?.reading.assumed
    ? `Dense fog now · ${liveCurve.reading.value} m visibility`
    : liveCurve ? forecastHeadline(liveCurve) : fixture.decision.headline;
  const decisionReason = liveCurve
    ? describeCurve(liveCurve)
    : apiError
      ? `${apiError.message} No backup forecast is substituted.`
      : fixture.decision.reason;

  const stateBanner = apiError
    ? {
        variant: 'error' as const,
        title: 'Visibility forecast is unavailable right now',
        body: `${apiError.message}`,
      }
    : liveCurve?.reading.stale
      ? {
          variant: 'stale' as const,
          title: 'This weather forecast is getting old',
          body: `Last updated ${formatIstDateTime(liveCurve.reading.fetchedAt)}. Refresh for a newer check.`,
        }
      : fixture.stateBanner;

  const isSynthetic = liveCurve?.reading.assumed === true;
  const sourcesFreshness = apiBase
    ? [
        { label: 'Weather', time: liveCurve ? formatIstDateTime(liveCurve.reading.fetchedAt) : null },
        { label: 'Air', time: null },
        { label: 'Rail', time: null },
      ]
    : fixture.freshness;

  const showRefreshPrimary =
    fixture.primaryAction.kind === 'refresh' || Boolean(apiError) || Boolean(liveCurve?.reading.stale);

  return {
    fixture: liveCurve ? { ...fixture, fixtureLabel: undefined } : fixture,
    liveCurve,
    apiError,
    modeLabel,
    curveSourceLabel,
    curveTimestampLabel,
    conditions,
    decisionEyebrow,
    decisionHeadline,
    decisionReason,
    stateBanner,
    isSynthetic,
    sourcesFreshness,
    showRefreshPrimary,
  };
}
