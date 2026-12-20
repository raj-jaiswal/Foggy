'use client';

import { useEffect, useState } from 'react';

export function CutoffCountdown({ at }: { at: string | null }) {
  const [now, setNow] = useState<number>();
  useEffect(() => {
    if (!at) return;
    const update = () => setNow(Date.now());
    update();
    const timer = window.setInterval(update, 60_000);
    return () => window.clearInterval(timer);
  }, [at]);
  if (!at || now === undefined || !Number.isFinite(Date.parse(at))) return null;
  const minutes = Math.max(0, Math.ceil((Date.parse(at) - now) / 60_000));
  return <span className="type-small text-muted"> · dies in {minutes} min</span>;
}
