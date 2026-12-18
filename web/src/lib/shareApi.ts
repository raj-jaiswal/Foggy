import type { SharedCard } from '@foggy/types';
import { getApiBase } from './api';

export async function readCard(token:string, signal?:AbortSignal):Promise<SharedCard> {
  const base=getApiBase();
  if (!base) throw Error('Missing API');
  const response=await fetch(`${base}/share?t=${encodeURIComponent(token)}`,{
    signal,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',
  });
  return response.json();
}
