'use client';

import type { SavedWatch, WatchResponse } from '@foggy/types';
import { useRef, useState } from 'react';
import { FrostCard } from '@/components/winter/FrostCard';
import { btnPrimaryClass } from '@/components/winter/PlayfulControls';
import { formatIstDateTime } from '@/lib/forecastText';
import { fetchWatchJson, getWatch } from '@/lib/watchApi';

export function WatchRecheck({ watch, update }: { watch: SavedWatch; update: (next: SavedWatch) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const live = watch.kind === 'connection' && watch.verdict.dataMode === 'live';

  async function recheck() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const { response } = await fetchWatchJson<WatchResponse>(
        `/watches/${encodeURIComponent(watch.id)}/recheck`,
        { method: 'POST' },
      );
      if (response.ok) update(response.watch);
      else {
        setError(response.error.message);
        if (response.error.code === 'CANNOT_EVALUATE' || response.error.code === 'RECHECK_COOLDOWN') {
          const latest = await getWatch(watch.id);
          if (latest.response.ok) update(latest.response.watch);
        }
      }
    } finally {
      setBusy(false);
      pending.current = false;
    }
  }

  return (
    <FrostCard className="space-y-4">
      <section aria-label="Watch updates" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="type-h3">Last checked</h2>
            <p className="type-small text-muted">
              {watch.lastRecheckedAt ? formatIstDateTime(watch.lastRecheckedAt) : 'Not re-checked yet'}
            </p>
          </div>
          <button type="button" disabled={busy} onClick={recheck} className={btnPrimaryClass}>
            {busy ? 'Checking…' : 'Check again now'}
          </button>
        </div>
        <p className="type-small text-muted">
          Foggy re-checks your watch every ten minutes and saves the latest {watch.kind === 'departure' ? 'wake time' : 'verdict'} for you. You can refresh once every three minutes.{live && ' Each check uses up to two RailRadar lookups.'}
        </p>
        {(error || watch.lastRecheckMessage) && (
          <p role="status" className="type-body">{error || watch.lastRecheckMessage}</p>
        )}
        {!!watch.history?.length && (
          <details open className="rounded-[var(--radius-sm)] border border-line bg-bg/70 p-4">
            <summary className="type-h3 cursor-pointer">
              {live ? 'Update history' : 'Sample update history'}
            </summary>
            <ol className="divide-y divide-line pt-2">
              {watch.history.map((entry) => (
                <li className="space-y-1 py-3" key={JSON.stringify(entry)}>
                  <p className="type-small font-medium text-muted">
                    {entry.action === 'switch' ? 'Switched train' : 'Checked again'} &middot;{' '}
                    {formatIstDateTime(entry.at)}
                  </p>
                  {'fromService' in entry ? (
                    <>
                      <p className="type-body">{entry.fromService} &rarr; {entry.toService}</p>
                      <p className="type-small">
                        {entry.previousVerdict} ({entry.previousMargin} min) &rarr; {entry.newVerdict} ({entry.newMargin} min)
                      </p>
                    </>
                  ) : (
                    <p className="type-small">
                      Wake {formatIstDateTime(entry.previousWake)} &rarr; {formatIstDateTime(entry.newWake)}
                    </p>
                  )}
                </li>
              ))}
            </ol>
          </details>
        )}
      </section>
    </FrostCard>
  );
}
