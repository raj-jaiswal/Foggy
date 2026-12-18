import type { DeviceSettings, SavedWatch, StorageMode } from '../../packages/types/index.ts';

export interface WatchStore {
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
    watches.set(before.id, structuredClone(after));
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
    const snapshot = structuredClone(watch);
    items.set(watch.id, snapshot);
    this.intents.set(intent, snapshot);
    this.devices.set(partition, items);
    return watch;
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
