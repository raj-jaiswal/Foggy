import { StateBlock } from '@/components/StateBlock';
import { FrostCard } from '@/components/winter/FrostCard';
import { PixelTrain } from '@/components/winter/PixelDoodles';
import type { ConnectionPreviewPayload } from '@/lib/api';
import { formatIstHour } from '@/lib/forecastText';

type ConfirmedConnection = Extract<ConnectionPreviewPayload, { verdict: 'fits' | 'short' }>;

function formatMarginText(marginMinutes: number): string {
  if (marginMinutes >= 0) {
    return `${marginMinutes} ${marginMinutes === 1 ? 'minute' : 'minutes'} to spare`;
  }
  const shortBy = Math.abs(marginMinutes);
  return `${shortBy} ${shortBy === 1 ? 'minute' : 'minutes'} short.`;
}

/** Render the visual railway interchange track and backup option for ConnectionScreen. */
export function ConnectionTimetableCard({ payload }: { payload: ConfirmedConnection }) {
  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
      <FrostCard className="space-y-5 lg:col-span-7">
        <section aria-label="Railway timetable" className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="type-h3">Timetable &amp; interchange</h2>
            <PixelTrain className="h-7 w-8" />
          </div>

          <div className="space-y-4">
            <div className="flex items-baseline justify-between gap-4 rounded-[var(--radius-sm)] border border-line bg-bg/70 p-4">
              <div>
                <p className="type-label text-accent">
                  Incoming train arrives at {payload.interchange}
                </p>
                <p className="type-body mt-0.5 text-ink">
                  {payload.basis === 'simulation'
                    ? `Estimate ${payload.timetable ? formatIstHour(payload.timetable.estimatedArrival) : 'unavailable'} + ${payload.simulatedDelayMinutes ?? 0} min`
                    : 'Sample estimate'}
                </p>
                {payload.timetable?.arrival ? (
                  <p className="type-small mt-1 text-muted">
                    Scheduled for {formatIstHour(payload.timetable.arrival)} IST
                  </p>
                ) : null}
              </div>
              <p className="type-data-display text-[30px]">{formatIstHour(payload.arrival)}</p>
            </div>

            <div className="space-y-3 rounded-[var(--radius-sm)] border border-dashed border-accent-soft/50 bg-frost-tint/45 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="type-h3">Transfer at {payload.interchange}</p>
                <span
                  className={`type-data font-semibold ${
                    payload.marginMinutes < 0 ? 'text-blocked' : 'text-safe'
                  }`}
                >
                  {formatMarginText(payload.marginMinutes)}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div>
                  <p className="type-small text-muted">Gap</p>
                  <p className="type-data">{payload.gapMinutes} min</p>
                </div>
                <div>
                  <p className="type-small text-muted">Walk</p>
                  <p className="type-data">{payload.walkMinutes} min</p>
                </div>
                <div>
                  <p className="type-small text-muted">Buffer</p>
                  <p className="type-data">{payload.boardingBufferMinutes} min</p>
                </div>
                <div>
                  <p className="type-small text-muted">Margin</p>
                  <p
                    className={`type-data ${
                      payload.marginMinutes < 0 ? 'text-blocked' : 'text-safe'
                    }`}
                  >
                    {formatMarginText(payload.marginMinutes)}
                  </p>
                </div>
              </div>
              <p className="type-small text-muted">
                Latest arrival to still make it: {formatIstHour(payload.latestArrival)} IST
              </p>
            </div>

            <div className="flex items-baseline justify-between gap-4 rounded-[var(--radius-sm)] border border-line bg-bg/70 p-4">
              <div>
                <p className="type-label text-accent">
                  Onward train departs {payload.interchange}
                </p>
                <p className="type-body mt-0.5 text-ink">Sample estimate</p>
                {payload.timetable?.departure ? (
                  <p className="type-small mt-1 text-muted">
                    Scheduled for {formatIstHour(payload.timetable.departure)} IST
                  </p>
                ) : null}
              </div>
              <p className="type-data-display text-[30px]">{formatIstHour(payload.departure)}</p>
            </div>
          </div>
        </section>
      </FrostCard>

      <FrostCard className="space-y-4 lg:col-span-5">
        <section aria-label="Backup service" className="space-y-4">
          <h2 className="type-h3">Backup train option</h2>

          {payload.backup ? (
            <div className="rounded-[var(--radius-sm)] border border-line bg-bg/70 p-4">
              <div className="flex items-baseline justify-between gap-3">
                <div>
                  <p className="type-h3">
                    {payload.backup.service} ({payload.backup.from} → {payload.backup.to})
                  </p>
                  <p className="type-small mt-1 text-muted">
                    Example backup train — seat availability isn&apos;t checked.
                  </p>
                </div>
                <span className="type-data shrink-0">{formatIstHour(payload.backup.departure)}</span>
              </div>
            </div>
          ) : (
            <StateBlock
              variant="empty"
              title="No backup train needed or listed"
              body="Backup suggestions only show up when a later sample train is available."
            />
          )}

          <p className="type-small text-muted">
            This is a sample preview only — it doesn&apos;t check live running status or book seats.
          </p>
        </section>
      </FrostCard>
    </div>
  );
}
