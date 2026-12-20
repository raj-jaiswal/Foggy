import { AsyncLocalStorage } from 'node:async_hooks';

// Scheduled work shares one deadline. HTTP requests keep their normal provider limits.
export const tickBudget = new AsyncLocalStorage<AbortSignal>();

export function requestSignal(ms:number) {
  const tick=tickBudget.getStore();
  const timeout=AbortSignal.timeout(ms);
  return tick ? AbortSignal.any([tick,timeout]) : timeout;
}
