import { ConnectionMode } from '@/components/ConnectionMode';
import { Suspense } from 'react';
import { ConnectionVerdictScreen } from '@/components/ConnectionVerdictScreen';
import { Skeleton } from '@/components/Skeleton';

export function generateStaticParams() {
  return [{ id: 'safe' }, { id: 'tight' }, { id: 'blocked' }];
}

/** Render the static S5 Connection verdict page for safe, tight, or blocked cases. */
export default async function WatchVerdictPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const fixtureCase = id === 'tight' || id === 'blocked' ? id : 'safe';

  return (
    <Suspense fallback={<Skeleton />}>
      <ConnectionMode><ConnectionVerdictScreen fixtureCase={fixtureCase} /></ConnectionMode>
    </Suspense>
  );
}
