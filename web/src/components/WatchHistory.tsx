import type { WatchChange } from '@foggy/types';
import { FrostCard } from '@/components/winter/FrostCard';
import { formatIstDateTime } from '@/lib/forecastText';

/** Render real recorded re-check and train-switch history for a saved watch. */
export function WatchHistory({ entries }: { entries?: WatchChange[] }) {
  if (!entries?.length) return null;
  const ordered = [...entries].reverse();
  return (
    <FrostCard className="space-y-4">
      <section aria-label="Re-check history" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="type-h2">Re-check history</h2>
          <span className="type-small text-muted">Newest first · {ordered.length} change{ordered.length === 1 ? '' : 's'}</span>
        </div>
        <ol className="divide-y divide-line">
          {ordered.map((entry) => (
            <li key={`${entry.at}-${entry.action}-${'fromService' in entry ? `${entry.fromService}-${entry.toService}` : entry.newWake}`} className="space-y-1 py-3.5">
              <p className="type-small font-medium text-muted">
                {entry.action === 'switch' ? 'Switched onward train' : 'Re-checked'} &middot; {formatIstDateTime(entry.at)}
              </p>
              {'fromService' in entry ? (
                <>
                  <p className="type-data-small">
                    {entry.fromService} &rarr; {entry.toService}
                  </p>
                  <p className="type-small text-ink">
                    Verdict: <strong>{entry.previousVerdict}</strong> ({entry.previousMargin} min) &rarr;{' '}
                    <strong>{entry.newVerdict}</strong> ({entry.newMargin} min)
                  </p>
                </>
              ) : (
                <p className="type-data-small">
                  Wake time: {formatIstDateTime(entry.previousWake)} &rarr; {formatIstDateTime(entry.newWake)}
                </p>
              )}
            </li>
          ))}
        </ol>
      </section>
    </FrostCard>
  );
}
