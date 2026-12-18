'use client';

import type { SavedWatch, WatchResponse } from '@foggy/types';
import { useRef, useState } from 'react';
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
        `/watches/${encodeURIComponent(watch.id)}/recheck`, { method:'POST' });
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
    <section aria-label="Watch updates" className="space-y-3 border-y border-line py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="type-h3">Last re-check</h2>
          <p className="type-data-small">{watch.lastRecheckedAt ? formatIstDateTime(watch.lastRecheckedAt) : 'Not yet checked'}</p>
        </div>
        <button type="button" disabled={busy} onClick={recheck}
          className="min-h-11 rounded-sm bg-accent px-4 font-semibold text-white disabled:opacity-60">
          {busy ? 'Checking...' : 'Re-check now'}
        </button>
      </div>
      <p className="type-small">Once every three minutes.{live && ' Each check uses up to two RailRadar requests.'}</p>
      <p role="status" className="type-body">{error || watch.lastRecheckMessage}</p>
      {!!watch.history?.length && (
        <details open>
          <summary className="type-label cursor-pointer">{live ? 'Change history' : 'Change history with synthetic data'}</summary>
          <ol className="divide-y divide-line">
            {watch.history.map((entry) => (
              <li className="space-y-1 py-3" key={JSON.stringify(entry)}>
                <p className="type-data-small">{entry.action === 'switch' ? 'Switched' : 'Re-checked'} &middot; {formatIstDateTime(entry.at)}</p>
                {'fromService' in entry ? (
                  <>
                    <p className="type-body">{entry.fromService} &rarr; {entry.toService}</p>
                    <p className="type-small">{entry.previousVerdict} ({entry.previousMargin} min) &rarr; {entry.newVerdict} ({entry.newMargin} min)</p>
                  </>
                ) : <p className="type-small">Wake {formatIstDateTime(entry.previousWake)} &rarr; {formatIstDateTime(entry.newWake)}</p>}
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}
