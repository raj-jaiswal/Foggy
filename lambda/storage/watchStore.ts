import type { ConnectionWatch, StorageMode } from '../../packages/types/index.ts';

export interface WatchStore {
  readonly mode: StorageMode;
  findRequest(partition: string, requestId: string): Promise<ConnectionWatch | undefined>;
  createOrReturn(partition: string, requestId: string, watch: ConnectionWatch): Promise<ConnectionWatch>;
  list(partition: string, limit: number): Promise<ConnectionWatch[]>;
  read(partition: string, id: string): Promise<ConnectionWatch | undefined>;
}

export class MemoryWatchStore implements WatchStore {
  readonly mode = 'memory';
  private devices = new Map<string, Map<string, ConnectionWatch>>();

  private intents = new Map<string, ConnectionWatch>();

  async findRequest(partition: string, requestId: string) {
    return structuredClone(this.intents.get(`${partition}:${requestId}`));
  }

  async createOrReturn(partition: string, requestId: string, watch: ConnectionWatch) {
    // No await between checking the intent and publishing both entries.
    const intent = `${partition}:${requestId}`;
    const existing = this.intents.get(intent);
    if (existing) return structuredClone(existing);
    const items = this.devices.get(partition) ?? new Map<string, ConnectionWatch>();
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
