import { PLACE_OPTIONS } from '../../../packages/types/places';
export { PLACE_OPTIONS };

import type { FogBand, Reading, SourceName, Verdict, VisibilityPoint } from '@foggy/types';

export type TodayScreenState = 'ready' | 'loading' | 'empty' | 'stale' | 'partial' | 'error';

export interface TodayWatchItem {
  id: string;
  kindLabel: string;
  kind: 'connection' | 'departure' | 'air';
  title: string;
  detail: string;
  value: string;
  verdict: Verdict;
  href: string;
}

export interface TodayConditionItem {
  label: string;
  value: string;
  unit: string;
  provenance: string;
  muted?: boolean;
}

export interface TodayFreshnessItem {
  label: string;
  source: SourceName;
  time: string | null;
  stale: boolean;
}

export interface TodayFixture {
  fixtureLabel: string;
  dataMode: 'live' | 'fixtures';
  place: { lat: number; lng: number; label: string };
  decision: {
    eyebrow: string;
    headline: string;
    reason: string;
    historical: boolean;
  };
  conditions: TodayConditionItem[];
  curve: {
    points: VisibilityPoint[];
    fogWindows: { start: string; end: string; worstMeters: number; worstAt: string }[];
    clearsAt: string | null;
    modeLabel: string;
    sourceLabel: string;
    timestampLabel: string;
    stale: boolean;
  };
  visibility: Reading<number> | null;
  watches: TodayWatchItem[];
  freshness: TodayFreshnessItem[];
  primaryAction: {
    label: string;
    kind: 'demo-preview' | 'refresh';
  };
  secondaryLink: {
    label: string;
    href: string;
  };
  stateBanner?: {
    variant: 'stale' | 'partial' | 'error';
    title: string;
    body: string;
    actionLabel?: string;
  };
}

export function stationPlace(raw: string | null) {
  const name = raw?.trim() || 'Patna';
  return PLACE_OPTIONS.find(p => p.label === name || p.cpcbCity === name)
    ?? { label: name, cpcbCity: name };
}

const CURVE_POINTS: VisibilityPoint[] = [
  { t: '2026-12-17T00:00:00+05:30', meters: 900, band: 'fog' },
  { t: '2026-12-17T01:00:00+05:30', meters: 680, band: 'fog' },
  { t: '2026-12-17T02:00:00+05:30', meters: 480, band: 'moderate' },
  { t: '2026-12-17T03:00:00+05:30', meters: 390, band: 'moderate' },
  { t: '2026-12-17T04:00:00+05:30', meters: 340, band: 'moderate' },
  { t: '2026-12-17T05:00:00+05:30', meters: 380, band: 'moderate' },
  { t: '2026-12-17T06:00:00+05:30', meters: 420, band: 'moderate' },
  { t: '2026-12-17T07:00:00+05:30', meters: 590, band: 'fog' },
  { t: '2026-12-17T08:00:00+05:30', meters: 780, band: 'fog' },
  { t: '2026-12-17T09:00:00+05:30', meters: 940, band: 'fog' },
  { t: '2026-12-17T10:00:00+05:30', meters: 1850, band: 'mist' },
  { t: '2026-12-17T11:00:00+05:30', meters: 2700, band: 'mist' },
  { t: '2026-12-17T12:00:00+05:30', meters: 3600, band: 'mist' },
  { t: '2026-12-17T15:00:00+05:30', meters: 4380, band: 'mist' },
  { t: '2026-12-17T18:00:00+05:30', meters: 2900, band: 'mist' },
  { t: '2026-12-17T21:00:00+05:30', meters: 1100, band: 'mist' },
  { t: '2026-12-17T23:00:00+05:30', meters: 620, band: 'fog' },
];

const BASE_FOG_WINDOWS = [
  {
    start: '2026-12-17T00:00:00+05:30',
    end: '2026-12-17T09:00:00+05:30',
    worstMeters: 340,
    worstAt: '2026-12-17T04:00:00+05:30',
  },
];

const STALE_CURVE_POINTS: VisibilityPoint[] = CURVE_POINTS.slice(0, 14);

const BASE_FRESHNESS: TodayFreshnessItem[] = [
  { label: 'Weather', source: 'open-meteo', time: '15:00', stale: false },
  { label: 'Air', source: 'cpcb', time: '15:00', stale: false },
  { label: 'Rail', source: 'railradar', time: '14:58', stale: false },
];

const BASE_WATCHES: TodayWatchItem[] = [
  {
    id: 'dep-paper-2',
    kindLabel: 'Departure',
    kind: 'departure',
    title: 'Paper 2, 09:00',
    detail: 'Suggested leave 05:40 · +8 min forecast fog buffer',
    value: '04:55',
    verdict: 'safe',
    href: '/watch/wake/?id=dep-paper-2',
  },
  {
    id: 'conn-12345',
    kindLabel: 'Connection',
    kind: 'connection',
    title: 'Worked example at DDU',
    detail: '08:00 to 08:26 IST with 8 minutes to walk and 4 minutes to board',
    value: '14 minutes spare',
    verdict: 'safe',
    href: '/connection/',
  },
  {
    id: 'air-practice',
    kindLabel: 'Air window',
    kind: 'air',
    title: 'Outdoor practice, 90 min',
    detail: 'Danapur station · 168 IN AQI (illustrative demo)',
    value: '11:30',
    verdict: 'safe',
    href: '/air/window/',
  },
];

const STALE_WATCHES: TodayWatchItem[] = [
  {
    id: 'dep-paper-2',
    kindLabel: 'Departure · historical 14:18',
    kind: 'departure',
    title: 'Paper 2, 09:00',
    detail: 'Last suggestion at 14:18; refresh before acting',
    value: '04:55 (old)',
    verdict: 'unknown',
    href: '/watch/wake/?id=dep-paper-2',
  },
  {
    id: 'conn-12345',
    kindLabel: 'Connection · unverified',
    kind: 'connection',
    title: 'Worked example at DDU',
    detail: 'Weather data is stale; cutoff estimate paused until refresh',
    value: 'Unavailable',
    verdict: 'unknown',
    href: '/connection/',
  },
  {
    id: 'air-practice',
    kindLabel: 'Air window · historical 14:12',
    kind: 'air',
    title: 'Outdoor practice, 90 min',
    detail: 'Station reading from 14:12 is older than current window',
    value: '11:30 (old)',
    verdict: 'unknown',
    href: '/air/window/',
  },
];

function bandLabelFor(band: FogBand | null): string {
  switch (band) {
    case 'clear':
      return 'Clear';
    case 'mist':
      return 'Mist';
    case 'fog':
      return 'Fog';
    case 'moderate':
      return 'Moderate fog';
    case 'dense':
      return 'Dense fog';
    case 'very_dense':
      return 'Very dense fog';
    default:
      return 'Unavailable';
  }
}

/** Return the labelled local fixture for the requested Today screen state. */
export function getTodayFixture(state: TodayScreenState, placeLabel = 'Patna'): TodayFixture {
  const place = PLACE_OPTIONS.find((item) => item.label === placeLabel) ?? PLACE_OPTIONS[0];

  switch (state) {
    case 'loading':
      return {
        fixtureLabel: 'Fixture: loading', dataMode: 'fixtures', place,
        decision: {
          eyebrow: 'Morning dispatch', headline: 'Loading your morning forecast…',
          reason: `Checking visibility and timing for ${place.label}.`, historical: false,
        },
        conditions: [], watches: [], freshness: [],
        curve: {
          points: [], fogWindows: [], clearsAt: null, modeLabel: 'Loading', sourceLabel: 'Weather',
          timestampLabel: 'Checking now', stale: false,
        },
        visibility: null,
        primaryAction: { label: 'Refresh', kind: 'refresh' },
        secondaryLink: { label: 'Check sources', href: '#sources' },
      };
    case 'empty':
      return {
        fixtureLabel: 'Fixture: empty',
        dataMode: 'fixtures',
        place,
        decision: {
          eyebrow: 'Morning dispatch',
          headline: 'Three questions Foggy can answer before you leave.',
          reason: `Forecast visibility at ${place.label} is 4,380 m now, dropping after 22:00 and clearing by 09:40.`,
          historical: false,
        },
        conditions: [
          {
            label: 'Foggy score',
            value: '64',
            unit: '/ 100 · Fog',
            provenance: 'Composite index',
          },
          {
            label: 'Visibility',
            value: '4,380',
            unit: 'm',
            provenance: 'Open-Meteo forecast · 15:00',
          },
          {
            label: 'Air quality',
            value: '168',
            unit: 'IN AQI',
            provenance: 'CPCB Danapur · 15:00',
          },
        ],
        curve: {
          points: CURVE_POINTS,
          fogWindows: BASE_FOG_WINDOWS,
          clearsAt: '2026-12-17T10:00:00+05:30',
          modeLabel: 'Illustrative demo',
          sourceLabel: 'Open-Meteo model forecast',
          timestampLabel: '15:00',
          stale: false,
        },
        visibility: {
          value: 4380,
          source: 'open-meteo',
          fetchedAt: '2026-12-17T15:00:00+05:30',
          validAt: '2026-12-17T15:00:00+05:30',
          stale: false,
          assumed: false,
        },
        watches: [],
        freshness: BASE_FRESHNESS,
        primaryAction: {
          label: 'Departure preview',
          kind: 'demo-preview',
        },
        secondaryLink: {
          label: 'Check sources',
          href: '#sources',
        },
      };

    case 'stale':
      return {
        fixtureLabel: 'Fixture: stale',
        dataMode: 'fixtures',
        place,
        decision: {
          eyebrow: 'Historical suggestion · 14:18',
          headline: 'Last suggestion at 14:18: wake 04:55.',
          reason: `Weather forecast for ${place.label} is 42 minutes old. Refresh before acting on this timing.`,
          historical: true,
        },
        conditions: [
          {
            label: 'Foggy score',
            value: '58',
            unit: `/ 100 · ${bandLabelFor('moderate')}`,
            provenance: 'Last computed · 14:18',
            muted: true,
          },
          {
            label: 'Forecast visibility',
            value: '480',
            unit: 'm',
            provenance: 'Open-Meteo forecast · 14:18 (stale)',
            muted: true,
          },
          {
            label: 'Air quality',
            value: '174',
            unit: 'IN AQI',
            provenance: 'CPCB · 14:12 (stale)',
            muted: true,
          },
        ],
        curve: {
          points: STALE_CURVE_POINTS,
          fogWindows: BASE_FOG_WINDOWS,
          clearsAt: '2026-12-17T10:00:00+05:30',
          modeLabel: 'Illustrative demo',
          sourceLabel: 'Open-Meteo model forecast',
          timestampLabel: '14:18 (stale)',
          stale: true,
        },
        visibility: {
          value: 480,
          source: 'open-meteo',
          fetchedAt: '2026-12-17T14:18:00+05:30',
          validAt: '2026-12-17T14:15:00+05:30',
          stale: true,
          assumed: false,
          note: 'Last reading at 14:18.',
        },
        watches: STALE_WATCHES,
        freshness: [
          { label: 'Weather', source: 'open-meteo', time: '14:18', stale: true },
          { label: 'Air', source: 'cpcb', time: '14:12', stale: true },
          { label: 'Rail', source: 'railradar', time: '14:51', stale: false },
        ],
        primaryAction: {
          label: 'Refresh',
          kind: 'refresh',
        },
        secondaryLink: {
          label: 'Check sources',
          href: '#sources',
        },
        stateBanner: {
          variant: 'stale',
          title: 'Weather data is 42 minutes old.',
          body: 'Showing the last suggestion from 14:18 as historical until the next refresh.',
        },
      };

    case 'partial':
      return {
        fixtureLabel: 'Fixture: partial',
        dataMode: 'fixtures',
        place,
        decision: {
          eyebrow: 'Morning dispatch · rail unverified',
          headline: 'Suggested wake: 04:55; rail unverified.',
          reason: `Suggested leave 05:40 for Paper 2 in ${place.label}. RailRadar did not answer, so train watches are omitted.`,
          historical: false,
        },
        conditions: [
          {
            label: 'Foggy score',
            value: '64',
            unit: `/ 100 · ${bandLabelFor('fog')}`,
            provenance: 'Composite index · 15:00',
          },
          {
            label: 'Forecast visibility',
            value: '4,380',
            unit: 'm',
            provenance: 'Open-Meteo forecast · 15:00',
          },
          {
            label: 'Air quality',
            value: '168',
            unit: 'IN AQI',
            provenance: 'CPCB Danapur · 15:00',
          },
        ],
        curve: {
          points: CURVE_POINTS,
          fogWindows: BASE_FOG_WINDOWS,
          clearsAt: '2026-12-17T10:00:00+05:30',
          modeLabel: 'Illustrative demo',
          sourceLabel: 'Open-Meteo model forecast',
          timestampLabel: '15:00',
          stale: false,
        },
        visibility: {
          value: 4380,
          source: 'open-meteo',
          fetchedAt: '2026-12-17T15:00:00+05:30',
          validAt: '2026-12-17T15:00:00+05:30',
          stale: false,
          assumed: false,
        },
        watches: BASE_WATCHES.filter((item) => item.kind !== 'connection'),
        freshness: [
          { label: 'Weather', source: 'open-meteo', time: '15:00', stale: false },
          { label: 'Air', source: 'cpcb', time: '15:00', stale: false },
          { label: 'Rail', source: 'railradar', time: null, stale: true },
        ],
        primaryAction: {
          label: 'Departure preview',
          kind: 'demo-preview',
        },
        secondaryLink: {
          label: 'Check sources',
          href: '#sources',
        },
        stateBanner: {
          variant: 'partial',
          title: 'Rail data unavailable.',
          body: 'Showing departure and air watches only. No rail reading since 14:10.',
        },
      };

    case 'error':
      return {
        fixtureLabel: 'Fixture: error',
        dataMode: 'fixtures',
        place,
        decision: {
          eyebrow: 'Dispatch unavailable',
          headline: 'No decision available for this morning.',
          reason: `Weather and station feeds for ${place.label} did not answer. Saved watches remain intact.`,
          historical: true,
        },
        conditions: [
          {
            label: 'Foggy score',
            value: 'Unavailable',
            unit: '',
            provenance: 'No reading since 14:10',
            muted: true,
          },
          {
            label: 'Forecast visibility',
            value: 'Unavailable',
            unit: '',
            provenance: 'Open-Meteo forecast · no response',
            muted: true,
          },
          {
            label: 'Air quality',
            value: 'Unavailable',
            unit: '',
            provenance: 'CPCB · no response',
            muted: true,
          },
        ],
        curve: {
          points: [],
          fogWindows: [],
          clearsAt: null,
          modeLabel: 'Unavailable',
          sourceLabel: 'Open-Meteo model forecast',
          timestampLabel: 'No reading',
          stale: true,
        },
        visibility: {
          value: null,
          source: 'fixture',
          fetchedAt: '2026-12-17T15:00:00+05:30',
          validAt: null,
          stale: true,
          assumed: false,
          note: 'No reading since 14:10.',
        },
        watches: [],
        freshness: [
          { label: 'Weather', source: 'open-meteo', time: null, stale: true },
          { label: 'Air', source: 'cpcb', time: null, stale: true },
          { label: 'Rail', source: 'railradar', time: null, stale: true },
        ],
        primaryAction: {
          label: 'Refresh',
          kind: 'refresh',
        },
        secondaryLink: {
          label: 'Check sources',
          href: '#sources',
        },
        stateBanner: {
          variant: 'error',
          title: 'Could not load today’s briefing.',
          body: 'The weather and station feeds did not answer. Your saved watches are intact.',
        },
      };

    default:
      return {
        fixtureLabel: 'Fixture: ready',
        dataMode: 'fixtures',
        place,
        decision: {
          eyebrow: 'Morning dispatch',
          headline: 'Suggested wake: 04:55.',
          reason: `Suggested leave 05:40 for Paper 2 in ${place.label}. Forecast visibility drops to 340 m around 04:00 and clears by 09:40.`,
          historical: false,
        },
        conditions: [
          {
            label: 'Foggy score',
            value: '64',
            unit: `/ 100 · ${bandLabelFor('fog')}`,
            provenance: 'Composite index · 15:00',
          },
          {
            label: 'Forecast visibility',
            value: '4,380',
            unit: 'm',
            provenance: 'Open-Meteo forecast · 15:00',
          },
          {
            label: 'Air quality',
            value: '168',
            unit: 'IN AQI',
            provenance: 'CPCB Danapur · 15:00',
          },
        ],
        curve: {
          points: CURVE_POINTS,
          fogWindows: BASE_FOG_WINDOWS,
          clearsAt: '2026-12-17T10:00:00+05:30',
          modeLabel: 'Illustrative demo',
          sourceLabel: 'Open-Meteo model forecast',
          timestampLabel: '15:00',
          stale: false,
        },
        visibility: {
          value: 4380,
          source: 'open-meteo',
          fetchedAt: '2026-12-17T15:00:00+05:30',
          validAt: '2026-12-17T15:00:00+05:30',
          stale: false,
          assumed: false,
        },
        watches: BASE_WATCHES,
        freshness: BASE_FRESHNESS,
        primaryAction: {
          label: 'Departure preview',
          kind: 'demo-preview',
        },
        secondaryLink: {
          label: 'Check sources',
          href: '#sources',
        },
      };
  }
}
