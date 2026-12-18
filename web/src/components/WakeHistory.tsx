import type { WakeRecheck } from '@foggy/types';
import { FrostCard } from '@/components/winter/FrostCard';
import { formatIstDateTime } from '@/lib/forecastText';

export function WakeHistory({ entries }: { entries?: WakeRecheck[] }) {
  return (
    <FrostCard className="space-y-4">
      <section aria-label="Wake re-check history" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="type-h2">Wake re-checks</h2>
          <span className="type-small text-muted">Synthetic fixture history</span>
        </div>
        <p className="type-small text-muted">
          These sample updates are saved with the card. Automatic background checks are off.
        </p>
        {entries?.length ? (
          <ol className="divide-y divide-line">
            {entries.map((entry) => (
              <li key={entry.checkedAt} className="space-y-1 py-3.5">
                <p className="type-small font-medium text-muted">
                  Checked &middot; {formatIstDateTime(entry.checkedAt)}
                </p>
                <p className="type-data-small">Previous wake &middot; {formatIstDateTime(entry.previousWake)}</p>
                <p className="type-data">New wake &middot; {formatIstDateTime(entry.newWake)}</p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="type-body">No re-checks stored for this card.</p>
        )}
      </section>
    </FrostCard>
  );
}
