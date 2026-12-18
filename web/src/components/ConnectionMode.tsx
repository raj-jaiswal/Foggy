'use client';

import { type ReactNode, useEffect, useState } from 'react';
import { fetchHealth } from '@/lib/api';
import { LiveConnectionScreen } from '@/components/LiveConnectionScreen';
import { StateBlock } from '@/components/StateBlock';
import { Skeleton } from '@/components/Skeleton';

/** Only mount the automatic demo preview after the API confirms fixture mode. */
export function ConnectionMode({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<'fixtures' | 'live' | 'error' | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetchHealth(controller.signal).then(result => {
      if (!controller.signal.aborted) setMode(result.ok ? result.dataMode : 'error');
    });
    return () => controller.abort();
  }, []);
  if (mode === 'fixtures') return children;
  if (mode === 'live') return <LiveConnectionScreen />;
  if (!mode) return <Skeleton />;
  return <StateBlock variant="error" title="Connection setup unavailable."
    body="Could not confirm the API mode." action={{ label: 'Back to Today', href: '/' }} />;
}
