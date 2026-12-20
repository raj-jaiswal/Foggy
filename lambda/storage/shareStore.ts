import { DynamoDBClient, GetItemCommand, TransactWriteItemsCommand } from '@aws-sdk/client-dynamodb';
import type { SavedWatch, ShareSnapshot } from '../../packages/types/index.ts';
import { perMinute } from '../core/share.ts';
import { record } from './dynamoWatchStore.ts';
import { MemoryWatchStore, scheduled, type WatchStore } from './watchStore.ts';

export interface ShareRecord {
  owner:string;
  expiresAt:number;
  snapshot:ShareSnapshot;
  mode:'fixtures'|'live';
}

export interface Shares {
  create(hash:string, entry:ShareRecord, now:number, watch:SavedWatch, pageUrl?:string): Promise<boolean>;
  get(hash:string):Promise<ShareRecord | undefined>;
}

class MemoryShares implements Shares {
  constructor(private store:MemoryWatchStore) {}
  private records = new Map<string,ShareRecord>();
  private counters = new Map<string,{minute:number; count:number}>();

  async create(hash:string, entry:ShareRecord, now:number, watch:SavedWatch, pageUrl?:string) {
    const minute = Math.floor(now / 60);
    for (const [k,v] of this.counters) if (v.minute !== minute) this.counters.delete(k);
    for (const [k,v] of this.records) if (v.expiresAt <= now) this.records.delete(k);
    const count = this.counters.get(entry.owner)?.count ?? 0;
    if (count >= perMinute || this.records.has(hash)) return false;
    this.store.attachShare(entry.owner,watch.id,pageUrl);
    this.records.set(hash,entry);
    this.counters.set(entry.owner,{minute,count:count+1});
    return true;
  }

  async get(hash:string) { return this.records.get(hash); }
}

const key = (hash:string) => ({pk:{S:'SHARE'},sk:{S:`SHARE#${hash}`}});

export class DynamoShares implements Shares {
  constructor(private table:string, private client = new DynamoDBClient({})) {}

  async create(hash:string, entry:ShareRecord, now:number, watch:SavedWatch, pageUrl?:string) {
    const minute = Math.floor(now / 60);
    try {
      await this.client.send(new TransactWriteItemsCommand({TransactItems:[
        {Update:{
          TableName:this.table,Key:{pk:{S:entry.owner},sk:{S:`SHARE_RATE#${minute}`}},
          UpdateExpression:'SET expiresAt = :end ADD #count :one',
          ConditionExpression:'attribute_not_exists(#count) OR #count < :max',
          ExpressionAttributeNames:{'#count':'count'},
          ExpressionAttributeValues:{
            ':one':{N:'1'},':max':{N:String(perMinute)},':end':{N:String((minute+1)*60)},
          },
        }},
        {Put:{
          TableName:this.table,ConditionExpression:'attribute_not_exists(pk)',
          Item:{...key(hash),owner:{S:entry.owner},expiresAt:{N:String(entry.expiresAt)},
            dataMode:{S:entry.mode},snapshot:{S:JSON.stringify(entry.snapshot)}},
        }},
        {Put:{
          TableName:this.table,
          Item:record(entry.owner,scheduled({...watch,pageUrl})),
          ConditionExpression:'#snapshot = :before',
          ExpressionAttributeNames:{'#snapshot':'snapshot'},
          ExpressionAttributeValues:{':before':{S:JSON.stringify(watch)}},
        }},
      ]}));
      return true;
    } catch (e) {
      if (e instanceof Error && 'CancellationReasons' in e && Array.isArray(e.CancellationReasons) &&
          e.CancellationReasons[0]?.Code === 'ConditionalCheckFailed') return false;
      throw e;
    }
  }

  async get(hash:string):Promise<ShareRecord | undefined> {
    const {Item} = await this.client.send(new GetItemCommand({
      TableName:this.table,Key:key(hash),ConsistentRead:true,
    }));
    if (!Item) return;
    const mode = Item.dataMode?.S;
    if (!Item.owner?.S || !Item.snapshot?.S || (mode !== 'live' && mode !== 'fixtures')) return;
    return {owner:Item.owner.S,expiresAt:Number(Item.expiresAt?.N),mode,snapshot:JSON.parse(Item.snapshot.S)};
  }
}

const stores = new WeakMap<WatchStore,Shares>();
export function sharesFor(store:WatchStore) {
  const existing = stores.get(store);
  if (existing) return existing;
  const table = process.env.TABLE_NAME;
  if (store.mode === 'dynamodb' && !table) throw Error('Missing table');
  const shares = store instanceof MemoryWatchStore ? new MemoryShares(store) : new DynamoShares(table as string);
  stores.set(store,shares);
  return shares;
}
