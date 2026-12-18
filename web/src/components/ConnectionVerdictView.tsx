import type { ConnectionEvaluation, StorageMode } from '@foggy/types';
import { formatIstDateTime, formatIstHour } from '@/lib/forecastText';

type EvaluatedVerdict = Extract<ConnectionEvaluation, { source: 'synthetic fixture' }>;

export interface ConnectionVerdictViewProps {
  evaluated: EvaluatedVerdict;
  showFixtureCase?: boolean;
  savedAt?: string;
  storageMode?: StorageMode;
}

/** Render the S5 verdict, legs, interchange, reasons, assumptions, and backups. */
export function ConnectionVerdictView({
  evaluated,
  showFixtureCase = true,
  savedAt,
  storageMode,
}: ConnectionVerdictViewProps) {
  return (
    <>
      <section aria-label="Verdict" className="space-y-3 border-b border-line pb-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="type-data-small text-ink">
            Mode: {evaluated.dataMode === 'live' ? 'Live' : 'Synthetic demo'}
          </span>
          <span className="type-data-small text-muted">Source: {evaluated.source}</span>
          <span className="type-data-small text-muted">
            Computed: {formatIstDateTime(evaluated.computedAt)}
          </span>
          {savedAt ? (
            <span className="type-data-small text-muted">
              Saved: {formatIstDateTime(savedAt)}
            </span>
          ) : null}
        </div>

        {storageMode === 'memory' ? (
          <p className="type-small text-muted">
            Local memory: saved watches disappear when the API restarts.
          </p>
        ) : null}

        <p className="type-label">
          S5 · Verdict: {evaluated.verdict}{showFixtureCase && ` · Case: ${evaluated.fixtureCase}`}
        </p>
        <h1
          className={`type-editorial ${
            evaluated.verdict === 'blocked'
              ? 'text-blocked'
              : evaluated.verdict === 'safe'
                ? 'text-safe'
                : 'text-ink'
          }`}
        >
          {evaluated.verdictLine}
        </h1>
        <div className="space-y-1">
          <p className="type-data-small text-ink">Model score: {evaluated.score}/99</p>
          <p className="type-small text-muted">
            Uncalibrated estimate, not odds of making the train.
          </p>
        </div>
        <p className="type-small text-muted">
          An estimate from synthetic fixture timetable and delay inputs. It cannot see the
          platform, crowd, or a last-minute change.
        </p>
      </section>

      <div className="grid grid-cols-1 gap-8 border-b border-line pb-6 lg:grid-cols-12">
        <section aria-label="Legs and interchange" className="space-y-3 lg:col-span-7">
          <h2 className="type-label">
            Timetable &amp; interchange ({evaluated.interchange.code})
          </h2>

          <div className="border-t border-line">
            <div className="flex items-baseline justify-between gap-4 border-b border-line py-3">
              <div>
                <p className="type-label">
                  Leg 1 · {evaluated.leg1.trainNumber} ({evaluated.leg1.fromCode} →{' '}
                  {evaluated.leg1.toCode})
                </p>
                <p className="type-data-small mt-1">
                  Scheduled arrival: {formatIstHour(evaluated.leg1.scheduledArrival)} IST
                </p>
                <p className="type-data-small">
                  Platform: {evaluated.leg1.platform ?? 'unknown'} · Position:{' '}
                  {evaluated.leg1.positionNote ?? 'unknown'} · Reliability:{' '}
                  {evaluated.leg1.reliability}
                </p>
              </div>
              <div className="text-right">
                <p className="type-label">Expected</p>
                <p className="type-data-display">{formatIstHour(evaluated.leg1.expectedArrival)}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 border-b border-line bg-surface px-3 py-3 sm:grid-cols-4">
              <div>
                <p className="type-data-small">Margin</p>
                <p
                  className={`type-data ${
                    evaluated.marginMinutes < 0 ? 'text-blocked' : 'text-safe'
                  }`}
                >
                  {evaluated.marginMinutes} min
                </p>
              </div>
              <div>
                <p className="type-data-small">Walk</p>
                <p className="type-data">{evaluated.walkMinutes} min</p>
              </div>
              <div>
                <p className="type-data-small">Buffer</p>
                <p className="type-data">{evaluated.boardingBuffer} min</p>
              </div>
              <div>
                <p className="type-data-small">Latest arrival</p>
                <p className="type-data">{formatIstHour(evaluated.impossibleAt)} IST</p>
              </div>
            </div>

            <div className="flex items-baseline justify-between gap-4 border-b border-line py-3">
              <div>
                <p className="type-label">
                  Leg 2 · {evaluated.leg2.trainNumber} ({evaluated.leg2.fromCode} →{' '}
                  {evaluated.leg2.toCode})
                </p>
                <p className="type-data-small mt-1">
                  Scheduled departure: {formatIstHour(evaluated.leg2.scheduledDeparture)} IST
                </p>
                <p className="type-data-small">
                  Platform: {evaluated.leg2.platform ?? 'unknown'} · Reliability:{' '}
                  {evaluated.leg2.reliability}
                </p>
              </div>
              <div className="text-right">
                <p className="type-label">Expected</p>
                <p className="type-data-display">
                  {formatIstHour(evaluated.leg2.expectedDeparture)}
                </p>
              </div>
            </div>
          </div>
        </section>

        <section aria-label="Reasons, assumptions, and backups" className="space-y-4 lg:col-span-5">
          <div className="space-y-2 border-t border-line pt-3">
            <h2 className="type-label">Reasons</h2>
            {evaluated.reasons.map((item) => (
              <div key={item.label} className="space-y-0.5">
                <p className="type-data-small text-ink">{item.label}</p>
                <p className="type-small text-text">{item.detail}</p>
              </div>
            ))}
          </div>

          <div className="space-y-1 border-t border-line pt-3">
            <h2 className="type-label">Assumptions &amp; confidence</h2>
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
            <div className="space-y-2 border-t border-line pt-3">
              <h2 className="type-label">Backup rows</h2>
              {evaluated.backups.map((b) => (
                <div
                  key={`${b.trainNumber}-${b.departure}`}
                  className="flex items-baseline justify-between gap-3 border-b border-line pb-2"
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
      </div>
    </>
  );
}
