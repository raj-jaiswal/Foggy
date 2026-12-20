import type { DeviceSettings, SavedWatch, StorageMode } from '../../packages/types/index.ts';

export type Due = {partition:string; watch:SavedWatch};
export const tickLimit = 25;
export function scheduled(watch:SavedWatch):SavedWatch {
  const now=Date.now();
  const seconds=Math.floor(now/1000);
  if (watch.kind==='departure') return {...watch,nextCheckAt:seconds+600};
  const cutoff=Date.parse(watch.verdict.impossibleAt ?? '');
  const hour=3600;
  let nextCheckAt=seconds+hour;
  const stopped=Number.isFinite(cutoff)
    ? now-cutoff>2*hour*1000
    : now-Date.parse(watch.createdAt)>=12*hour*1000;
  if (stopped) nextCheckAt=seconds+365*24*hour;
  else if (cutoff-now>6*hour*1000) nextCheckAt=Math.floor(cutoff/1000)-6*hour;
  return {...watch,nextCheckAt};
}

export interface WatchStore {
  due(now:number):Promise<Due[]>;
  readonly mode: StorageMode;
  readSettings(partition: string): Promise<DeviceSettings | undefined>;
  writeSettings(partition: string, settings: DeviceSettings): Promise<void>;
  deleteSettings(partition: string): Promise<void>;
  countWatches(partition: string): Promise<number>;
  clearWatches(partition: string, expected?: number): Promise<number | null>;
  replace(partition:string, before:SavedWatch, after:SavedWatch): Promise<boolean>;
  findRequest(partition: string, requestId: string): Promise<SavedWatch | undefined>;
  createOrReturn(partition: string, requestId: string, watch: SavedWatch): Promise<SavedWatch>;
  list(partition: string, limit: number): Promise<SavedWatch[]>;
  read(partition: string, id: string): Promise<SavedWatch | undefined>;
}

export class MemoryWatchStore implements WatchStore {
  readonly mode = 'memory';
  private devices = new Map<string, Map<string, SavedWatch>>();

  async due(now:number) {
    const due:Due[]=[];
    for (const [partition,watches] of this.devices) {
      for (const watch of watches.values()) {
        if (watch.nextCheckAt !== undefined && watch.nextCheckAt <= now) due.push({partition,watch});
      }
    }
    return structuredClone(due.sort((a,b)=>Number(a.watch.nextCheckAt)-Number(b.watch.nextCheckAt)).slice(0,tickLimit));
  }

  attachShare(partition:string,id:string,pageUrl?:string) {
    const watches=this.devices.get(partition);
    const current=watches?.get(id);
    if (!watches || !current) throw Error('Watch no longer exists');
    watches.set(id,scheduled({...current,pageUrl}));
  }

  private intents = new Map<string, SavedWatch>();

  private settings = new Map<string, DeviceSettings>();

  async readSettings(partition: string) {
    return structuredClone(this.settings.get(partition));
  }

  async writeSettings(partition: string, settings: DeviceSettings) {
    this.settings.set(partition, structuredClone(settings));
  }

  async deleteSettings(partition: string) {
    this.settings.delete(partition);
  }

  async countWatches(partition: string) {
    return this.devices.get(partition)?.size ?? 0;
  }

  async clearWatches(partition: string, expected?: number) {
    const count = this.devices.get(partition)?.size ?? 0;
    if (expected !== undefined && count !== expected) return null;
    this.devices.delete(partition);
    for (const key of this.intents.keys()) {
      if (key.startsWith(`${partition}:`)) this.intents.delete(key);
    }
    return count;
  }

  async replace(partition:string, before:SavedWatch, after:SavedWatch) {
    const watches = this.devices.get(partition);
    if (!watches || before.id !== after.id || JSON.stringify(watches.get(before.id)) !== JSON.stringify(before)) return false;
    const saved = scheduled(after);
    watches.set(before.id, structuredClone(saved));
    after.nextCheckAt = saved.nextCheckAt;
    return true;
  }

  async findRequest(partition: string, requestId: string) {
    const original = this.intents.get(`${partition}:${requestId}`);
    return original && this.read(partition,original.id);
  }

  async createOrReturn(partition: string, requestId: string, watch: SavedWatch) {
    // No await between checking the intent and publishing both entries.
    const intent = `${partition}:${requestId}`;
    const existing = this.intents.get(intent);
    if (existing) return structuredClone(this.devices.get(partition)?.get(existing.id) ?? existing);
    const items = this.devices.get(partition) ?? new Map<string, SavedWatch>();
    if (items.has(watch.id)) throw Error('Duplicate watch');
    const snapshot = structuredClone(scheduled(watch));
    items.set(watch.id, snapshot);
    this.intents.set(intent, snapshot);
    this.devices.set(partition, items);
    return structuredClone(snapshot);
  }

  async list(partition: string, limit: number) {
    const items = this.devices.get(partition);
    if (!items) return [];
    return structuredClone([...items.values()].sort((a,b) => b.id.localeCompare(a.id)).slice(0,limit));
  }

  async read(partition: string, id: string) {
    return structuredClone(this.devices.get(partition)?.get(id));
  }
}
