'use client';

import { Icon } from '@/components/Icon';
import { useRef, useState } from 'react';
import type { ConnectionEvaluationRequest, ShareCreated, ShareImage } from '@foggy/types';
import { createWatch, fetchWatchJson } from '@/lib/watchApi';
import { readCard } from '@/lib/shareApi';
import { cardPng } from '@/lib/shareCard';
import { FrostCard } from './winter/FrostCard';
import { PixelAlarm, PixelTrain } from './winter/PixelDoodles';
import { btnSecondaryClass } from './winter/PlayfulControls';

interface Props {
  watchId?: string;
  saveLive?: () => Promise<string | undefined>;
  setup?: ConnectionEvaluationRequest;
  wake?: boolean;
}

export function ShareAction({watchId,setup,wake,saveLive}:Props) {
  const [url,setUrl]=useState('');
  const [pngUrl,setPngUrl]=useState('');
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const pending=useRef(false);
  const saved=useRef('');
  const icon=useRef<HTMLSpanElement>(null);

  async function share() {
    if (pending.current) return;
    pending.current=true;
    setBusy(true);
    setNotice('');
    try {
      let id=watchId || saved.current;
      if (!id && (setup || saveLive)) {
        if (!window.confirm('Save this connection on this device and share a public snapshot for seven days?')) return;
        if (setup) {
          const save=await createWatch(setup);
          if (!save.response.ok) return setNotice(save.response.error.message);
          id=save.response.watch.id;
        } else {
          id=await saveLive?.() || '';
          if (!id) return;
        }
        saved.current=id;
      }
      if (!id) return setNotice('Save the watch before sharing.');
      const {response}=await fetchWatchJson<ShareCreated>('/share',{
        method:'POST',body:JSON.stringify({watchId:id}),
      });
      if (!response.ok) return setNotice(response.error.message);
      const card=await readCard(response.token);
      if (!card.ok) return setNotice(card.error.message);
      const pngBase64=await cardPng(card.snapshot,card.dataMode==='fixtures',icon.current?.querySelector('svg') ?? undefined);
      const upload=await fetchWatchJson<ShareImage>('/share/card',{
        method:'POST',body:JSON.stringify({token:response.token,pngBase64}),
      });
      if (!upload.response.ok) return setNotice(upload.response.error.message);
      const fallbackPage = typeof window !== 'undefined'
        ? `${window.location.origin}/s/?t=${encodeURIComponent(response.token)}`
        : '';
      setUrl(response.pageUrl ?? (fallbackPage || upload.response.imageUrl));
      setPngUrl(upload.response.imageUrl);
    } catch {
      setNotice('Could not prepare the share card. Please try again.');
    } finally {
      pending.current=false;
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setNotice('Link copied.');
    } catch { setNotice('Select and copy the link above.'); }
  }

  return (
    <div className="space-y-3">
      <span className="hidden" ref={icon}>{wake ? <PixelAlarm /> : <PixelTrain />}</span>
      <button type="button" className={btnSecondaryClass} onClick={share} disabled={busy}>
        <Icon name="share" />{busy ? 'Preparing card…' : 'Share'}
      </button>
      {url && (
        <FrostCard className="space-y-3">
          <h2 className="type-h3">Public share page · 7 days</h2>
          <a href={url} className="type-small block break-all text-accent underline">{url}</a>
          <div className="flex flex-wrap gap-2">
            <button className={btnSecondaryClass} type="button" onClick={copy}>Copy link</button>
            <a href={url} className={btnSecondaryClass}>Open share page</a>
            {pngUrl && pngUrl !== url && (
              <a href={pngUrl} target="_blank" rel="noreferrer" className={btnSecondaryClass}>
                Download PNG card
              </a>
            )}
          </div>
        </FrostCard>
      )}
      <p className="type-small text-muted" role="status">{notice}</p>
    </div>
  );
}
