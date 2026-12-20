import { Suspense } from 'react';
import { Skeleton } from '@/components/Skeleton';
import { AirWindowScreen } from '@/components/AirWindowScreen';

/** Render the static Air Window preview page with Suspense for query params. */
export default function AirWindowPage() {
  return (
    <Suspense fallback={<Skeleton />}>
      <AirWindowScreen />
    </Suspense>
  );
}
