'use client';

import { type ReactNode, Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { demoMode } from '@/lib/demoMode';
import { LiveConnectionScreen } from '@/components/LiveConnectionScreen';
import { Skeleton } from '@/components/Skeleton';
import { StateBlock } from '@/components/StateBlock';
import { pageContainerClass } from '@/components/winter/WinterHeroShell';
import { fetchHealth } from '@/lib/api';

export function ConnectionMode({ children }: { children: ReactNode }) {
  return <Suspense fallback={<Skeleton />}><ModeGate>{children}</ModeGate></Suspense>;
}

function ModeGate({ children }: { children: ReactNode }) {
  const override = useSearchParams().get('mode');
  const [mode, setMode] = useState<'fixtures' | 'live' | 'demo' | 'error' | null>(null);
  useEffect(() => {
    if (demoMode() && override !== 'live') {
      setMode('demo');
      return;
    }
    setMode(null);
    const controller = new AbortController();
    fetchHealth(controller.signal).then((result) => {
      if (!controller.signal.aborted) setMode(result.ok ? result.dataMode : 'error');
    });
    return () => controller.abort();
  }, [override]);
  if (mode === 'demo') return (
    <>
      <p className={`${pageContainerClass} type-small py-3`}>
        Demo mode · recorded data, to keep provider calls for real checks.{' '}
        <a href="?mode=live" className="underline">Check a real train live</a>
      </p>
      {children}
    </>
  );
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
