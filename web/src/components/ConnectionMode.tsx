'use client';

import { type ReactNode, useEffect, useState } from 'react';
import { LiveConnectionScreen } from '@/components/LiveConnectionScreen';
import { Skeleton } from '@/components/Skeleton';
import { StateBlock } from '@/components/StateBlock';
import { pageContainerClass } from '@/components/winter/WinterHeroShell';
import { fetchHealth } from '@/lib/api';

/** Only mount the automatic demo preview after the API confirms fixture mode. */
export function ConnectionMode({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<'fixtures' | 'live' | 'error' | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetchHealth(controller.signal).then((result) => {
      if (!controller.signal.aborted) setMode(result.ok ? result.dataMode : 'error');
    });
    return () => controller.abort();
  }, []);
  if (mode === 'fixtures') return children;
  if (mode === 'live') return <LiveConnectionScreen />;
  if (!mode) {
    return (
      <div className={`${pageContainerClass} py-10`}>
        <Skeleton />
      </div>
    );
  }
  return (
    <div className={`${pageContainerClass} py-10`}>
      <StateBlock
        variant="error"
        title="Connection setup unavailable right now"
        body="Could not reach the Foggy server to confirm demo or live mode."
        action={{ label: 'Back to Today', href: '/' }}
      />
    </div>
  );
}
