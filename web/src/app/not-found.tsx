'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AppBar } from '@/components/AppBar';
import { FrostCard } from '@/components/winter/FrostCard';
import { btnPrimaryClass } from '@/components/winter/PlayfulControls';
import { WinterHeroShell } from '@/components/winter/WinterHeroShell';
import { placeQuery, resolvePlace } from '@/lib/place';

export default function NotFound() {
  const router = useRouter();
  return (
    <main className="w-full">
      <WinterHeroShell className="space-y-8">
        <AppBar placeLabel="Patna" onSelectPlace={(label) => router.push(`/?${placeQuery(resolvePlace(label))}`)} />
        <FrostCard className="space-y-5">
          <p className="type-label text-accent">404</p>
          <h1 className="type-h1">Page not found</h1>
          <Link href="/" className={btnPrimaryClass}>Back to Today</Link>
        </FrostCard>
      </WinterHeroShell>
    </main>
  );
}
