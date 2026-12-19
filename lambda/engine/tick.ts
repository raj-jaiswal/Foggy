import { tickBudget } from '../adapters/tickBudget.ts';
import type { SavedWatch } from '../../packages/types/index.ts';
import { type Notice, sendWatchEmail } from '../adapters/watchEmail.ts';
import { defaults, inQuietHours } from '../core/settings.ts';
import { watchAction } from '../api/watchActions.ts';
import { type Due, type WatchStore, tickLimit } from '../storage/watchStore.ts';

export type Tick = {tick:true;time:string};
type Send = (notice:Notice)=>Promise<void>;

function noticeFor(watch:SavedWatch,now:number):Notice | undefined {
  const since=Date.parse(watch.lastNotifiedAt ?? watch.createdAt);
  if (watch.kind==='departure') {
    // A provider may abstain once wakeBy has passed. Keep the saved crossing eligible for retries.
    const wake=Date.parse(watch.plan.wakeBy);
    if (!(since < wake && wake <= now) || watch.lastNotifiedVerdict==='Wake up') return;
    return {
      verdict:'Wake up',subject:'Departure: Wake up',
      body:`Wake up at ${watch.plan.wakeBy.slice(11,16)} IST.\nLeave by ${watch.plan.leaveBy.slice(11,16)} IST for your deadline.`,
    };
  }
  const {verdict,verdictLine,reasons,interchange}=watch.verdict;
  // A failed send leaves the latest transition in history, even on a later unchanged check.
  const change=watch.history?.slice().reverse().find(h=>h.action==='switch' ||
    ('newVerdict' in h && h.newVerdict!==h.previousVerdict));
  if (change?.action!=='recheck' || !('newVerdict' in change) ||
      change.newVerdict!==verdict || Date.parse(change.at)<=since) return;
  const reason=reasons[0]?.detail ?? `Transfer at ${interchange.code}.`;
  return {verdict,subject:`Connection at ${interchange.code}: ${verdict}`,
    body:`${verdictLine}\n${reason.replace(/[\r\n]+/g,' ')}`};
}

async function check(store:WatchStore,{partition,watch}:Due,send:Send) {
  // The existing recheck claims the snapshot with a conditional write before any provider call.
  // Stale GSI rows and concurrent invocations therefore lose the claim without spending quota.
  const {result,status}=await watchAction(store,partition,watch,false);
  if (!result.ok && status!==422) return;
  const current=result.ok ? result.watch : await store.read(partition,watch.id);
  if (!current) return;
  const notice=noticeFor(current,Date.now());
  if (!notice || tickBudget.getStore()?.aborted) return;
  // Keep the transition unacknowledged until the first tick outside quiet hours.
  const settings=await store.readSettings(partition) ?? defaults;
  if (inQuietHours(settings,Date.now())) return;
  if (process.env.SITE_URL?.trim() && current.pageUrl) notice.body+=`\n${current.pageUrl}`;
  try {
    await send(notice);
  } catch {
    console.error('Watch email failed; will retry on next tick');
    return;
  }
  const updated={lastNotifiedAt:new Date(Date.now()).toISOString(),lastNotifiedVerdict:notice.verdict};
  // A manual switch during delivery must not be overwritten. Retry only the marker write.
  let before=current;
  for (let attempt=0;attempt<3;attempt++) {
    try {
      if (await store.replace(partition,before,{...before,...updated})) return;
      const latest=await store.read(partition,watch.id);
      if (!latest || (latest.lastNotifiedAt && latest.lastNotifiedAt>=updated.lastNotifiedAt)) return;
      before=latest;
    } catch {
      // An ambiguous write can safely repeat the same conditional marker, never the SES call.
    }
  }
  console.error('Watch delivery marker could not be saved');
}

export async function runTick(store:WatchStore,send:Send=sendWatchEmail) {
  const started=Date.now();
  const signal=AbortSignal.timeout(20000);
  return tickBudget.run(signal,async()=>{
    const due=await store.due(Math.floor(started/1000));
    const batch=due.slice(0,tickLimit);
    let processed=0;
    for (const item of batch) {
      if (signal.aborted || Date.now()-started>=20000) break;
      processed++;
      try {
        await check(store,item,send);
      } catch {
        if (!signal.aborted) console.error('Scheduled watch recheck failed');
      }
    }
    const skipped=batch.length-processed;
    if (skipped) console.warn('Watch tick budget reached',{skipped});
    return {processed,skipped};
  });
}
