'use client';

import { useEffect, useRef, useState } from 'react';

function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1_000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hours > 0 ? `${hours}h ${pad(minutes)}m ${pad(seconds)}s` : `${minutes}m ${pad(seconds)}s`;
}

export interface CutoffCountdownProps {
  at: string | null;
  /** Optional snapshot clock used in demo mode so past fixture cutoffs still tick live. */
  referenceNow?: string | null;
  demo?: boolean;
}

/** Render a live ticking countdown until the latest usable arrival cutoff. */
export function CutoffCountdown({ at, referenceNow, demo = false }: CutoffCountdownProps) {
  const [now, setNow] = useState<number>();
  const mountedAt = useRef<number | null>(null);

  useEffect(() => {
    if (!at) return;
    mountedAt.current = Date.now();
    const update = () => setNow(Date.now());
    update();
    const timer = window.setInterval(update, 1_000);
    return () => window.clearInterval(timer);
  }, [at]);

  if (!at || now === undefined || !Number.isFinite(Date.parse(at))) return null;
  const targetMs = Date.parse(at);

  if (demo && referenceNow && Number.isFinite(Date.parse(referenceNow)) && mountedAt.current !== null) {
    const elapsed = Math.max(0, now - mountedAt.current);
    const remaining = targetMs - Date.parse(referenceNow) - elapsed;
    return (
      <span className="type-small tabular-nums text-muted">
        {remaining > 0 ? ` · demo clock: ${formatDuration(remaining)} to cutoff` : ' · demo cutoff reached'}
      </span>
    );
  }

  const remaining = targetMs - now;
  return (
    <span className="type-small tabular-nums text-muted">
      {remaining > 0 ? ` · cutoff in ${formatDuration(remaining)}` : ' · cutoff passed'}
    </span>
  );
}
