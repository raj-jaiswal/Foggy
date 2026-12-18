import type { WakeRecheck } from '@foggy/types';
import { formatIstDateTime } from '@/lib/forecastText';

export function WakeHistory({ entries }: { entries?: WakeRecheck[] }) {
  return (
    <section aria-label="Wake re-check history" className="space-y-2">
      <h2 className="type-h2">Wake re-checks</h2>
      <p className="type-label text-accent">Synthetic fixture history</p>
      <p className="type-small">These examples are stored with the card. Automatic re-checks are off.</p>
      {entries?.length ? (
        <ol className="divide-y divide-line">
          {entries.map(entry => (
            <li key={entry.checkedAt} className="space-y-1 py-4">
              <p className="type-label">Synthetic check &middot; {formatIstDateTime(entry.checkedAt)}</p>
              <p className="type-data-small">Previous wake &middot; {formatIstDateTime(entry.previousWake)}</p>
              <p className="type-data">New wake &middot; {formatIstDateTime(entry.newWake)}</p>
            </li>
          ))}
        </ol>
      ) : <p className="type-body">No re-checks stored for this card.</p>}
    </section>
  );
}
