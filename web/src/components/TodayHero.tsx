'use client';

import type { FogCurve } from '@foggy/types';
import Link from 'next/link';
import { FogDemoNotice } from '@/components/FogDemoNotice';
import { AppBar } from '@/components/AppBar';
import { NumberBig } from '@/components/NumberBig';
import { FrostCard } from '@/components/winter/FrostCard';
import { PixelLantern } from '@/components/winter/PixelDoodles';
import { btnPrimaryClass, btnSecondaryClass } from '@/components/winter/PlayfulControls';
import { WinterHeroShell } from '@/components/winter/WinterHeroShell';
import type { TodayConditionItem } from '@/lib/fixtures';
import { placeQuery, resolvePlace } from '@/lib/place';
import { formatIstDateTime } from '@/lib/forecastText';

export interface TodayHeroProps {
  placeLabel: string;
  onSelectPlace: (label: string) => void;
  modeLabel: string;
  curveSourceLabel: string;
  curveTimestampLabel: string;
  fixtureLabel?: string;
  isSynthetic: boolean;
  decisionEyebrow: string;
  decisionHeadline: string;
  decisionReason: string;
  historicalOrStale: boolean;
  showRefreshPrimary: boolean;
  primaryActionLabel: string;
  secondaryLinkLabel: string;
  onRefresh: () => void;
  liveCurve: FogCurve | null;
  conditions: TodayConditionItem[];
}

const SNOW_LETTERS = [
  { id: 'f', ch: 'F' },
  { id: 'o', ch: 'O' },
  { id: 'g1', ch: 'G' },
  { id: 'g2', ch: 'G' },
  { id: 'y', ch: 'Y' },
] as const;

function SnowWord() {
  return (
    <span aria-hidden="true" className="inline-block whitespace-nowrap">
      {SNOW_LETTERS.map(({ id, ch }) => (
        <span key={id} className="inline-block">
          {ch}
        </span>
      ))}
      <span data-snow-baseline="true" className="inline-block size-0" />
    </span>
  );
}

/** Render the full-bleed winter sky hero on Today with generous whitespace and snow-catching cards. */
export function TodayHero({
  placeLabel,
  onSelectPlace,
  modeLabel,
  curveSourceLabel,
  curveTimestampLabel,
  fixtureLabel,
  isSynthetic,
  decisionHeadline,
  decisionReason,
  historicalOrStale,
  showRefreshPrimary,
  primaryActionLabel,
  secondaryLinkLabel,
  onRefresh,
  liveCurve,
  conditions,
}: TodayHeroProps) {
  return (
    <WinterHeroShell variant="hero" className="space-y-8">
      {isSynthetic && <FogDemoNotice />}
      <AppBar placeLabel={placeLabel} onSelectPlace={onSelectPlace} />

      <div className="space-y-3 pt-2">
        <p
          aria-hidden="true"
          data-snow-text="true"
          className="font-[family-name:var(--font-display)] text-[clamp(2.75rem,9vw,5.25rem)] font-extrabold leading-none tracking-[-0.04em] text-ink select-none"
        >
          <SnowWord />
        </p>
        <p className="type-small max-w-2xl text-ink/80">
          {modeLabel} · {curveSourceLabel} · {curveTimestampLabel}
          {fixtureLabel ? ` · ${fixtureLabel}` : ''}
        </p>
      </div>

      <FrostCard snowLedge className="space-y-6">
        <section aria-label="Morning decision" className="space-y-4">
          <div className="space-y-2">
            <p className="type-label text-accent">Morning outlook · {placeLabel}</p>
            <h1 className={`type-editorial ${historicalOrStale ? 'text-muted' : 'text-ink'}`}>
              {decisionHeadline}
            </h1>
            <p className="type-body max-w-[65ch] text-text">{decisionReason}</p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            {showRefreshPrimary ? (
              <>
                <button type="button" onClick={onRefresh} className={btnPrimaryClass}>
                  Refresh forecast
                </button>
                <Link href={`/departure/?${placeQuery(resolvePlace(placeLabel))}`} className={btnSecondaryClass}>
                  Plan departure
                </Link>
              </>
            ) : (
              <Link href={`/departure/?${placeQuery(resolvePlace(placeLabel))}`} className={btnPrimaryClass}>
                {primaryActionLabel}
              </Link>
            )}

            <Link href="/watch/new/" className={btnSecondaryClass}>
              Create a watch
            </Link>
            <Link href="/connection/" className={btnSecondaryClass}>
              Check train transfer
            </Link>
            <Link
              href={`/air/window/?${placeQuery(resolvePlace(placeLabel))}`}
              className={btnSecondaryClass}
            >
              Best outdoor air
            </Link>
            <a
              href="#sources"
              className="inline-flex min-h-11 items-center px-2 type-small font-semibold text-accent underline underline-offset-4"
            >
              {secondaryLinkLabel}
            </a>
          </div>
        </section>
      </FrostCard>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {liveCurve?.score != null ? (
          <FrostCard snowLedge className="space-y-2">
            <section aria-label="Foggy score" className="space-y-2">
              <div className="flex items-center gap-2">
                <PixelLantern className="h-6 w-6" />
                <h2 className="type-label text-ink">Morning comfort score</h2>
              </div>
              <NumberBig value={String(liveCurve.score)} muted={liveCurve.reading.stale} />
              <p className="type-small font-medium text-muted">
                {liveCurve.scoreBand} · {liveCurve.reading.value?.toLocaleString('en-IN')} m visibility
              </p>
              <p className="type-small text-muted">For {formatIstDateTime(liveCurve.reading.validAt)}</p>
            </section>
          </FrostCard>
        ) : null}

        {conditions.map((item) => (
          <FrostCard key={item.label} snowLedge className="space-y-2">
            <p className="type-label text-accent">{item.label}</p>
            <p className="flex items-baseline gap-2">
              <span className={`type-data-display text-[32px] ${item.muted ? 'text-muted' : 'text-ink'}`}>
                {item.value}
              </span>
              {item.unit ? <span className="type-small text-muted">{item.unit}</span> : null}
            </p>
            <p className="type-small text-muted">{item.provenance}</p>
          </FrostCard>
        ))}
      </div>
    </WinterHeroShell>
  );
}
