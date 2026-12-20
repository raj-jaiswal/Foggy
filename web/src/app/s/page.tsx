'use client';

import type { SharedCard } from '@foggy/types';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Skeleton } from '@/components/Skeleton';
import { FrostCard } from '@/components/winter/FrostCard';
import { PixelAlarm, PixelTrain } from '@/components/winter/PixelDoodles';
import { readCard } from '@/lib/shareApi';
import { cardText } from '@/lib/shareCard';

function PublicCard({token}:{token:string}) {
  const [result,setResult]=useState<SharedCard | null>();
  useEffect(()=>{
    const controller=new AbortController();
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) setResult(null);
    else readCard(token,controller.signal).then(data=>{
      if (!controller.signal.aborted) setResult(data);
    }).catch(()=>{ if (!controller.signal.aborted) setResult(null); });
    return ()=>controller.abort();
  },[token]);

  if (result === undefined) return <Skeleton />;
  if (!result?.ok) return <FrostCard><h1 className="type-h2">This link is unavailable or has expired.</h1></FrostCard>;
  const {snapshot:s,imageUrl,dataMode}=result;
  const {value,detail,date,category,title}=cardText(s);
  return (
    <>
      <title>{title}</title>
      <meta property="og:title" content={title} />
      <meta property="og:image" content={imageUrl} />
      <meta property="og:image:width" content="1080" />
      <meta property="og:image:height" content="1350" />
      <FrostCard className="overflow-hidden bg-surface text-ink">
        <div className="flex items-center justify-between">
          <span className="type-data-small rounded-full bg-frost-tint px-4 py-2 uppercase text-accent">{category}</span>
          {s.kind==='wake' ? <PixelAlarm className="size-14" /> : <PixelTrain className="size-14" />}
        </div>
        {dataMode==='fixtures' && <p className="type-data-small mt-2 uppercase text-muted">Synthetic demo</p>}
        <div className="space-y-3 py-9">
          <h1 className={value.length>6 ? 'type-editorial' : 'type-display text-6xl'}>{value}</h1>
          {detail && <p className="type-h2 text-accent">{detail}</p>}
        </div>
        <div className="relative -mx-6 border-t-2 border-dashed border-sky sm:-mx-7" aria-hidden="true">
          <span className="absolute -left-3 -top-3 size-6 rounded-full bg-sky" />
          <span className="absolute -right-3 -top-3 size-6 rounded-full bg-sky" />
        </div>
        <dl className="flex justify-between gap-4 py-7">
          <div><dt className="type-data-small uppercase text-muted">Place</dt><dd className="type-h3">{s.placeLabel}</dd></div>
          <div><dt className="type-data-small uppercase text-muted">Date</dt><dd className="type-h3">{date}</dd></div>
        </dl>
        <p className="type-small border-t border-line pt-5 text-muted">{s.attribution}</p>
        <div className="pt-4">
          <Link href="/" className="type-small font-semibold text-accent underline">Open Foggy</Link>
        </div>
      </FrostCard>
    </>
  );
}

function FromQuery() {
  const token=useSearchParams().get('t') ?? '';
  return <PublicCard key={token} token={token} />;
}

export default function SharePage() {
  return (
    <main className="grid min-h-dvh place-items-center bg-sky px-5 py-10">
      <div className="w-full max-w-sm">
        <Suspense fallback={<Skeleton />}><FromQuery /></Suspense>
      </div>
    </main>
  );
}
