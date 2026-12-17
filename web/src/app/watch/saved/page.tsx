import { Suspense } from 'react';
import { SavedWatchScreen } from '@/components/SavedWatchScreen';
import { Skeleton } from '@/components/Skeleton';

/** Render the static reopen page for one saved Connection watch (?id=...). */
export default function SavedWatchPage() {
  return (
    <Suspense fallback={<Skeleton />}>
      <SavedWatchScreen />
    </Suspense>
  );
}
