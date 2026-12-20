import type { ApiError, ConnectionEvaluation, ConnectionWatch, StorageMode } from '@foggy/types';
import Link from 'next/link';
import { StateBlock } from '@/components/StateBlock';
import { FrostCard } from '@/components/winter/FrostCard';
import { btnPrimaryClass, btnSecondaryClass } from '@/components/winter/PlayfulControls';

export interface ConnectionSetupPanelProps {
  apiBase: string;
  inputValid: boolean;
  loading: boolean;
  apiError: ApiError['error'] | null;
  evaluated: ConnectionEvaluation | null;
  canSeeVerdict: boolean;
  saving: boolean;
  verdictHref: string;
  onSaveWatch: () => void;
  savedOutcome: { watch: ConnectionWatch; storageMode: StorageMode } | null;
  saveError: { message: string; unconfirmed: boolean } | null;
}

function formatTransferPreview(
  marginMinutes: number,
  interchangeCode: string,
  walkMinutes: number,
  boardingBuffer: number,
): string {
  const absMargin = Math.abs(marginMinutes);
  const unit = absMargin === 1 ? 'minute' : 'minutes';
  const status = marginMinutes < 0 ? `${absMargin} ${unit} short` : `${absMargin} ${unit} spare`;
  const art =
    walkMinutes === 8 || walkMinutes === 11 || walkMinutes === 18 || (walkMinutes >= 80 && walkMinutes <= 89)
      ? 'an'
      : 'a';
  return `${status} at ${interchangeCode} after ${art} ${walkMinutes}-minute walk and ${boardingBuffer}-minute boarding buffer.`;
}

/** Render the connection evaluation preview and save action panel. */
export function ConnectionSetupPanel({
  apiBase,
  inputValid,
  loading,
  apiError,
  evaluated,
  canSeeVerdict,
  saving,
  verdictHref,
  onSaveWatch,
  savedOutcome,
  saveError,
}: ConnectionSetupPanelProps) {
  return (
    <section aria-label="Evaluation preview" className="space-y-5 lg:col-span-5">
      <h2 className="type-h3">Transfer preview</h2>

      {!apiBase ? (
        <StateBlock variant="error" title="Preview unavailable" body="Connect to the Foggy server to evaluate connections." />
      ) : !inputValid ? (
        <StateBlock
          variant="empty"
          title="Check the connection details"
          body="Your preview will update when all fields are valid."
        />
      ) : loading ? (
        <StateBlock
          variant="loading"
          title="Checking your transfer…"
          body="Working out your platform margin and weather estimate."
        />
      ) : apiError ? (
        <StateBlock variant="error" title="Couldn't check this connection" body={
          apiError.code === 'BAD_INPUT'
            ? 'We could not find that connection. Check the train numbers, the station code and the journey date.'
            : apiError.message
        } />
      ) : evaluated && evaluated.verdict === 'unknown' ? (
        <StateBlock variant="partial" title="Cannot evaluate right now" body={evaluated.verdictLine} />
      ) : evaluated?.source === 'synthetic fixture' && evaluated.verdict !== 'unknown' ? (
        <FrostCard className="space-y-3">
          <p className="type-label text-accent">
            Sample scenario: {evaluated.fixtureCase}
          </p>
          <p className="type-h2">
            {formatTransferPreview(
              evaluated.marginMinutes,
              evaluated.interchange.code,
              evaluated.walkMinutes,
              evaluated.boardingBuffer,
            )}
          </p>
          <p className="type-small text-ink">Estimated score: {evaluated.score}/99</p>
          <p className="type-small text-muted">Rough estimate only, not a guarantee of catching the train.</p>
        </FrostCard>
      ) : null}

      <div className="space-y-3">
        {canSeeVerdict ? (
          <Link href={verdictHref} className={`${btnPrimaryClass} w-full`}>
            See verdict
          </Link>
        ) : (
          <button type="button" disabled className={`${btnPrimaryClass} w-full`}>
            See verdict
          </button>
        )}

        <button
          type="button"
          disabled={!canSeeVerdict || saving}
          aria-busy={saving}
          onClick={onSaveWatch}
          className={`${btnSecondaryClass} w-full`}
        >
          {saving ? 'Saving watch…' : 'Save connection watch'}
        </button>

        {savedOutcome ? (
          <FrostCard tone="safe" className="space-y-3">
            <p className="type-h3 text-safe">Saved to this device</p>
            <p className="type-small text-text">
              Saved your{' '}
              {savedOutcome.watch.verdict.source === 'railradar'
                ? 'RailRadar'
                : savedOutcome.watch.verdict.fixtureCase}{' '}
              transfer snapshot. Foggy re-checks your watch every ten minutes and saves the latest verdict for you.
            </p>
            {savedOutcome.storageMode === 'memory' ? (
              <p className="type-small text-muted">
                Kept in temporary memory until the local server restarts.
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href={`/watch/saved/?id=${encodeURIComponent(savedOutcome.watch.id)}`}
                className={btnSecondaryClass}
              >
                Open saved watch
              </Link>
              <Link
                href="/#saved-watches"
                className="type-small font-semibold text-accent underline underline-offset-4"
              >
                Saved watches on Today
              </Link>
            </div>
          </FrostCard>
        ) : null}

        {saveError ? (
          <StateBlock
            variant="error"
            title="Could not save watch"
            body={saveError.message}
            action={
              saveError.unconfirmed
                ? { label: 'Check Saved watches', href: '/#saved-watches' }
                : undefined
            }
          />
        ) : null}

        <p className="type-small text-muted">
          Seeing the verdict won&apos;t save anything. Saving keeps a snapshot only on this browser.
        </p>
      </div>
    </section>
  );
}
