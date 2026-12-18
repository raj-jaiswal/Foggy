import { Suspense } from 'react';
import { Skeleton } from '@/components/Skeleton';
import { WakeCardScreen } from '@/components/WakeCardScreen';

/** Render the static S9 Wake card page (?id=...). */
export default function WakeCardPage() {
  return (
    <Suspense fallback={<Skeleton />}>
      <WakeCardScreen />
    </Suspense>
  );
}

