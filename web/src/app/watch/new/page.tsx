import Link from 'next/link';
import { SnowHoverCard } from '@/components/winter/FrostCard';
import { PixelAirBreeze, PixelMug, PixelTrain } from '@/components/winter/PixelDoodles';
import { btnSecondaryClass } from '@/components/winter/PlayfulControls';
import { pageContainerClass, WinterHeroShell } from '@/components/winter/WinterHeroShell';

const choices = [
  {
    href: '/watch/connection/new/',
    title: 'Train connection watch',
    detail: 'Check whether you have enough time between trains at your interchange.',
    icon: 'train',
  },
  {
    href: '/watch/departure/new/',
    title: 'Morning wake card',
    detail: 'Work backwards from your deadline to find when to wake up and leave.',
    icon: 'mug',
  },
  {
    href: '/air/window/',
    title: 'Outdoor air window',
    detail: 'Compare forecast PM2.5 levels to pick cleaner outdoor hours.',
    icon: 'air',
  },
] as const;

/** Choose a watch without requesting any forecast or watch data. */
export default function NewWatchPage() {
  return (
    <main className="w-full">
      <WinterHeroShell variant="compact" className="space-y-4">
        <Link href="/" className={btnSecondaryClass}>
          <span className="foggy-icon" aria-hidden="true">arrow_back</span>
          <span>Back to Today</span>
        </Link>
        <div className="space-y-1">
          <h1 className="type-h1">Create a new watch</h1>
          <p className="type-body text-ink/80">Choose what you&apos;d like Foggy to keep an eye on this morning.</p>
        </div>
      </WinterHeroShell>

      <div className={`${pageContainerClass} py-10`}>
        <nav aria-label="Watch type" className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {choices.map(({ href, title, detail, icon }) => (
            <SnowHoverCard key={href} href={href} prefetch={false}>
              <div className="flex h-full flex-col justify-between gap-6">
                <div className="space-y-4">
                  <div className="inline-flex rounded-xl border border-line bg-frost-tint/60 p-2.5">
                    {icon === 'train' ? (
                      <PixelTrain className="h-10 w-10" />
                    ) : icon === 'mug' ? (
                      <PixelMug className="h-10 w-10" />
                    ) : (
                      <PixelAirBreeze className="h-10 w-10" />
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="type-h2">{title}</h2>
                    <p className="type-small text-muted">{detail}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 type-small font-semibold text-accent">
                  <span>Open</span>
                  <span
                    aria-hidden="true"
                    className="foggy-icon transition-transform group-hover:translate-x-1"
                  >
                    arrow_forward
                  </span>
                </div>
              </div>
            </SnowHoverCard>
          ))}
        </nav>
      </div>
    </main>
  );
}
