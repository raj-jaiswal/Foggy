import type { DepartureWatch, StorageMode } from '@foggy/types';
import Link from 'next/link';
import { routeLabel } from '@/components/RouteFields';
import { StateBlock } from '@/components/StateBlock';
import { FrostCard } from '@/components/winter/FrostCard';
import { btnPrimaryClass } from '@/components/winter/PlayfulControls';

export interface DepartureSavePanelProps {
  apiBase: string;
  savedOutcome: { watch: DepartureWatch; storageMode: StorageMode } | null;
  saveError: { message: string; unconfirmed: boolean } | null;
}

/** Render the departure watch save status and link to wake card. */
export function DepartureSavePanel({
  apiBase,
  savedOutcome,
  saveError,
}: DepartureSavePanelProps) {
  return (
    <section aria-label="Save status" className="space-y-5 lg:col-span-5">
      <h2 className="type-h3">Your wake card</h2>

      {!apiBase ? (
        <StateBlock variant="error" title="Saving unavailable" body="Connect to the Foggy server to save wake cards." />
      ) : savedOutcome ? (
        <FrostCard tone="safe" className="space-y-4">
          <p className="type-h3 text-safe">Saved to this device</p>
          <p className="type-small text-text">
            Route: {routeLabel(savedOutcome.watch.plan.routeSource)} &middot;{' '}
            {savedOutcome.watch.plan.estimateMinutes} min base travel before adjustments.
          </p>
          {savedOutcome.storageMode === 'memory' ? (
            <p className="type-small text-muted">
              Kept in temporary memory until the local server restarts.
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href={`/watch/wake/?id=${encodeURIComponent(savedOutcome.watch.id)}`}
              className={btnPrimaryClass}
            >
              Open wake card
            </Link>
            <Link
              href="/#saved-watches"
              className="type-small font-semibold text-accent underline underline-offset-4"
            >
              Saved watches on Today
            </Link>
          </div>
        </FrostCard>
      ) : saveError ? (
        <StateBlock
          variant="error"
          title="Could not save departure watch"
          body={saveError.message}
          action={
            saveError.unconfirmed
              ? { label: 'Check Saved watches', href: '/#saved-watches' }
              : undefined
          }
        />
      ) : (
        <StateBlock
          variant="empty"
          title="Your wake card will appear here after saving"
          body="Pick your travel mode and morning allowances, then save to see your wake-up time."
        />
      )}
    </section>
  );
}
