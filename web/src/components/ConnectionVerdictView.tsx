import type { ConnectionEvaluation, StorageMode } from '@foggy/types';
import { CutoffCountdown } from '@/components/CutoffCountdown';
import { FrostCard } from '@/components/winter/FrostCard';
import { PixelTrain } from '@/components/winter/PixelDoodles';
import { formatIstDateTime, formatIstHour } from '@/lib/forecastText';

type EvaluatedVerdict = Extract<ConnectionEvaluation, { source: 'synthetic fixture' }>;

export interface ConnectionVerdictViewProps {
  evaluated: EvaluatedVerdict;
  showFixtureCase?: boolean;
  savedAt?: string;
  storageMode?: StorageMode;
}

/** Render the connection verdict, legs, interchange, reasons, assumptions, and backups. */
export function ConnectionVerdictView({
  evaluated,
  showFixtureCase = true,
  savedAt,
  storageMode,
}: ConnectionVerdictViewProps) {
  const verdictTone =
    evaluated.verdict === 'blocked' ? 'blocked' : evaluated.verdict === 'safe' ? 'safe' : 'ember';

  return (
    <div className="space-y-8">
      <FrostCard tone={verdictTone} className="space-y-4">
        <section aria-label="Verdict" className="space-y-3">
          <p className="type-small text-muted">Unofficial Indian Railways data</p>
          <p className="type-small text-muted">
            {evaluated.dataMode === 'live' ? 'Live check' : 'Sample demo'} · {evaluated.source} · Checked{' '}
            {formatIstDateTime(evaluated.computedAt)}
            {savedAt ? ` · Saved ${formatIstDateTime(savedAt)}` : ''}
          </p>

          {storageMode === 'memory' ? (
            <p className="type-small text-muted">
              Kept in temporary memory until the local server restarts.
            </p>
          ) : null}

          <div className="flex items-start justify-between gap-6">
            <div className="space-y-2">
              <p className="type-label text-ink">
                Transfer outlook: {evaluated.verdict}
                {showFixtureCase && ` · ${evaluated.fixtureCase} scenario`}
              </p>
              <h1
                className={`type-editorial type-verdict ${
                  evaluated.verdict === 'blocked'
                    ? 'text-blocked'
                    : evaluated.verdict === 'safe'
                      ? 'text-safe'
                      : 'text-ink'
                }`}
              >
                {evaluated.verdictLine}
              </h1>
              <p className="type-small text-ink">
                Latest arrival: <strong>{formatIstHour(evaluated.impossibleAt)} IST</strong>
                <CutoffCountdown at={evaluated.impossibleAt} referenceNow={evaluated.computedAt} demo={evaluated.dataMode !== 'live'} />
              </p>
            </div>
            <PixelTrain className="hidden h-14 w-16 shrink-0 sm:block" />
          </div>

          <p className="type-small text-ink">
            Estimated score: <strong>{evaluated.score}/99</strong> ·{' '}
            <span className="text-muted">Rough estimate only, not odds of making the train.</span>
          </p>
          <p className="type-small text-muted">
            Based on sample timetable and delay inputs. It can&apos;t see platform crowds or last-minute changes.
          </p>
        </section>
      </FrostCard>

      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        <FrostCard className="space-y-4 lg:col-span-7">
          <section aria-label="Legs and interchange" className="space-y-4">
            <h2 className="type-h3">
              Timetable &amp; transfer at {evaluated.interchange.code}
            </h2>

            <div className="space-y-4">
              <div className="flex items-baseline justify-between gap-4 rounded-[var(--radius-sm)] border border-line bg-bg/70 p-4">
                <div>
                  <p className="type-label text-accent">
                    Train {evaluated.leg1.trainNumber} ({evaluated.leg1.fromCode} →{' '}
                    {evaluated.leg1.toCode})
                  </p>
                  <p className="type-small mt-1 text-muted">
                    Scheduled arrival: {formatIstHour(evaluated.leg1.scheduledArrival)} IST
                  </p>
                  <p className="type-small text-muted">
                    Platform: {evaluated.leg1.platform ?? 'unknown'} · Position:{' '}
                    {evaluated.leg1.positionNote ?? 'unknown'} · Reliability:{' '}
                    {evaluated.leg1.reliability}
                  </p>
                </div>
                <div className="text-right">
                  <p className="type-label">Expected</p>
                  <p className="type-data-display text-[30px]">
                    {formatIstHour(evaluated.leg1.expectedArrival)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 rounded-[var(--radius-sm)] border border-dashed border-accent-soft/50 bg-frost-tint/45 p-4 sm:grid-cols-4">
                <div>
                  <p className="type-small text-muted">Margin</p>
                  <p
                    className={`type-data ${
                      evaluated.marginMinutes < 0 ? 'text-blocked' : 'text-safe'
                    }`}
                  >
                    {evaluated.marginMinutes} min
                  </p>
                </div>
                <div>
                  <p className="type-small text-muted">Walk</p>
                  <p className="type-data">{evaluated.walkMinutes} min</p>
                </div>
                <div>
                  <p className="type-small text-muted">Buffer</p>
                  <p className="type-data">{evaluated.boardingBuffer} min</p>
                </div>
                <div>
                  <p className="type-small text-muted">Latest arrival</p>
                  <p className="type-data">{formatIstHour(evaluated.impossibleAt)} IST</p>
                </div>
              </div>

              <div className="flex items-baseline justify-between gap-4 rounded-[var(--radius-sm)] border border-line bg-bg/70 p-4">
                <div>
                  <p className="type-label text-accent">
                    Train {evaluated.leg2.trainNumber} ({evaluated.leg2.fromCode} →{' '}
                    {evaluated.leg2.toCode})
                  </p>
                  <p className="type-small mt-1 text-muted">
                    Scheduled departure: {formatIstHour(evaluated.leg2.scheduledDeparture)} IST
                  </p>
                  <p className="type-small text-muted">
                    Platform: {evaluated.leg2.platform ?? 'unknown'} · Reliability:{' '}
                    {evaluated.leg2.reliability}
                  </p>
                </div>
                <div className="text-right">
                  <p className="type-label">Expected</p>
                  <p className="type-data-display text-[30px]">
                    {formatIstHour(evaluated.leg2.expectedDeparture)}
                  </p>
                </div>
              </div>
            </div>
          </section>
        </FrostCard>

        <FrostCard className="space-y-5 lg:col-span-5">
          <section aria-label="Reasons, assumptions, and backups" className="space-y-5">
            <div className="space-y-2.5">
              <h2 className="type-h3">Why this outlook</h2>
              {evaluated.reasons.map((item) => (
                <div key={item.label} className="rounded-[var(--radius-sm)] bg-bg/70 p-3">
                  <p className="type-small font-semibold text-ink">{item.label}</p>
                  <p className="type-small text-text">{item.detail}</p>
                </div>
              ))}
            </div>

            <div className="space-y-1.5 border-t border-line pt-4">
              <h2 className="type-h3">Assumptions &amp; confidence</h2>
              {evaluated.assumptions.map((line) => (
                <p key={line} className="type-small text-muted">
                  {line}
                </p>
              ))}
              <p className="type-small text-muted">
                Confidence: {evaluated.confidence.level}. {evaluated.confidence.reason}
              </p>
            </div>

            {evaluated.backups.length > 0 ? (
              <div className="space-y-2.5 border-t border-line pt-4">
                <h2 className="type-h3">Backup options</h2>
                {evaluated.backups.map((b) => (
                  <div
                    key={`${b.trainNumber}-${b.departure}`}
                    className="flex items-baseline justify-between gap-3 rounded-[var(--radius-sm)] border border-line bg-bg/70 p-3"
                  >
                    <div>
                      <p className="type-h3">
                        {b.trainNumber} ({b.fromCode} → {b.toCode})
                      </p>
                      <p className="type-small text-muted">
                        {b.note} Running today:{' '}
                        {b.runningToday === null ? 'unknown' : String(b.runningToday)}.
                      </p>
                    </div>
                    <span className="type-data shrink-0">{formatIstHour(b.departure)} IST</span>
                  </div>
                ))}
              </div>
            ) : null}
          </section>
        </FrostCard>
      </div>
    </div>
  );
}
