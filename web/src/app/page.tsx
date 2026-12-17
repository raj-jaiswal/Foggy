import { Suspense } from 'react';
import { Skeleton } from '@/components/Skeleton';
import { TodayScreen } from '@/components/TodayScreen';

/** Render the Today page with a Suspense boundary for static export. */
export default function HomePage() {
  return (
    <Suspense fallback={<Skeleton />}>
      <TodayScreen />
    </Suspense>
  );
}
