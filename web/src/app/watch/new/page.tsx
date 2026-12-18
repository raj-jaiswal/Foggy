import Link from 'next/link';

const choices = [
  ['/watch/connection/new/', 'Connection watch', 'Check the time between trains at your interchange.'],
  ['/watch/departure/new/', 'Departure wake card', 'Work back from your deadline to a leave and wake time.'],
  ['/air/window/', 'Air window', 'Compare forecast PM2.5 across outdoor time slots.'],
] as const;

/** Choose a watch without requesting any forecast or watch data. */
export default function NewWatchPage() {
  return (
    <main className="space-y-6 py-4">
      <Link href="/" className="type-small inline-flex min-h-11 items-center underline underline-offset-4">Back to Today</Link>
      <h1 className="type-h1">New watch</h1>
      <nav aria-label="Watch type" className="divide-y divide-line border-y border-line">
        {choices.map(([href, title, detail]) => (
          <Link key={href} href={href} prefetch={false}
            className="flex w-full items-center justify-between gap-4 py-5 hover:bg-surface focus-visible:outline-accent">
            <div className="space-y-1">
              <h2 className="type-h2">{title}</h2>
              <p className="type-small text-muted">{detail}</p>
            </div>
            <span aria-hidden="true" className="text-2xl text-accent">&rarr;</span>
          </Link>
        ))}
      </nav>
    </main>
  );
}
