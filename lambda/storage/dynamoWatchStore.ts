import {
  DynamoDBClient, GetItemCommand, TransactWriteItemsCommand, QueryCommand, type AttributeValue,
} from '@aws-sdk/client-dynamodb';
import { tickBudget } from '../adapters/tickBudget.ts';
import { parseSettings } from '../core/settings.ts';
import type { DeviceSettings, SavedWatch } from '../../packages/types/index.ts';
import { type WatchStore, type Due, scheduled, tickLimit } from './watchStore.ts';

type Item = Record<string,AttributeValue>;
type Command = GetItemCommand | TransactWriteItemsCommand | QueryCommand;
type Send = (command: Command) => Promise<{ Item?: Item; Items?: Item[]; LastEvaluatedKey?: Item }>;

function key(partition: string, id: string) {
  return { pk: { S: partition }, sk: { S: `WATCH#${id}` } };
}

export function record(partition:string,watch:SavedWatch) {
  // Mirror the existing kind and due time as scalar index keys, only on watch rows.
  return {...key(partition,watch.id), kind:{S:watch.kind},nextCheckAt:{N:String(watch.nextCheckAt)},
    snapshot:{S:JSON.stringify(watch)}};
}

function decode(item: Item, partition: string) {
  const watch: SavedWatch = JSON.parse(item.snapshot?.S ?? '');
  if (item.pk?.S !== partition || item.sk?.S !== `WATCH#${watch.id}` ||
      typeof watch.id !== 'string' || !watch.inputs || !Number.isFinite(Date.parse(watch.createdAt))) {
    throw Error('Invalid watch record');
  }
  if (watch.kind === 'connection') {
    const verdict = watch.verdict;
    const valid = (verdict?.source === 'synthetic fixture' && verdict.dataMode === 'fixtures') ||
      (verdict?.source === 'railradar' && verdict.dataMode === 'live' && verdict.provider === 'RailRadar');
    if ('kind' in watch.inputs || !valid || watch.verdict.id !== watch.id ||
        watch.verdict.kind !== 'connection') throw Error('Invalid connection record');
  } else if (watch.kind === 'departure') {
    const {plan} = watch;
    const valid = (plan?.source === 'synthetic fixture' && plan.dataMode === 'fixtures' &&
      plan.visibilityAtDeparture?.source === 'fixture') ||
      (plan?.source === 'open-meteo' && plan.dataMode === 'live' && plan.routeSource !== 'fixture' &&
        plan.visibilityAtDeparture?.source === 'open-meteo');
    if (watch.inputs.kind !== 'departure' || !valid ||
        watch.plan.routeSource !== (watch.inputs.routeSource ?? 'fixture') ||
        !['manual','osrm','mappls','fixture'].includes(watch.plan.routeSource) ||
        !Number.isFinite(Date.parse(watch.plan.leaveBy)) || !Number.isFinite(Date.parse(watch.plan.wakeBy))) {
      throw Error('Invalid departure record');
    }
  } else throw Error('Unknown watch kind');
  return watch;
}

export class DynamoWatchStore implements WatchStore {
  readonly mode = 'dynamodb';
  constructor(private table: string, private send: Send) {}

  async due(now:number) {
    const pages = await Promise.all(['connection','departure'].map(kind=>this.send(new QueryCommand({
      TableName:this.table, IndexName:'DueWatches', Limit:tickLimit,
      KeyConditionExpression:'#kind = :kind AND nextCheckAt <= :now',
      ExpressionAttributeNames:{'#kind':'kind'},
      ExpressionAttributeValues:{':kind':{S:kind},':now':{N:String(now)}},
    }))));
    const due:Due[]=[];
    for (const page of pages) {
      for (const row of page.Items ?? []) {
        const partition=row.pk?.S;
        if (!partition) continue;
        try {
          const watch=decode(row,partition);
          if (watch.nextCheckAt !== undefined && watch.nextCheckAt <= now) due.push({partition,watch});
        } catch { console.error('Invalid due watch'); }
      }
    }
    return due.sort((a,b)=>Number(a.watch.nextCheckAt)-Number(b.watch.nextCheckAt)).slice(0,tickLimit);
  }

  private settingsKey(partition: string) {
    return {pk:{S:partition}, sk:{S:'SETTINGS'}};
  }

  async readSettings(partition: string) {
    const {Item} = await this.send(new GetItemCommand({
      TableName:this.table, Key:this.settingsKey(partition), ConsistentRead:true,
    }));
    if (!Item) return undefined;
    const settings = parseSettings(Item.snapshot?.S ?? '');
    if (typeof settings === 'string' || Item.pk?.S !== partition || Item.sk?.S !== 'SETTINGS') {
      throw Error('Invalid settings record');
    }
    return settings;
  }

  async writeSettings(partition: string, settings: DeviceSettings) {
    await this.send(new TransactWriteItemsCommand({TransactItems:[{Put:{
      TableName:this.table, Item:{...this.settingsKey(partition), snapshot:{S:JSON.stringify(settings)}},
    }}]}));
  }

  async deleteSettings(partition: string) {
    await this.send(new TransactWriteItemsCommand({TransactItems:[{Delete:{
      TableName:this.table, Key:this.settingsKey(partition),
    }}]}));
  }

  // Each successful save creates exactly one request pointer in the same transaction.
  private async pointers(partition: string) {
    const entries: {request: string; id: string}[] = [];
    let cursor: Item | undefined;
    do {
      const page = await this.send(new QueryCommand({
        TableName:this.table, ConsistentRead:true, ExclusiveStartKey:cursor,
        KeyConditionExpression:'pk = :device AND begins_with(sk, :prefix)',
        ExpressionAttributeValues:{':device':{S:partition},':prefix':{S:'REQUEST#'}},
        ProjectionExpression:'sk, watchId',
      }));
      for (const row of page.Items ?? []) {
        const request = row.sk?.S;
        const id = row.watchId?.S;
        if (!request?.startsWith('REQUEST#') || !id) throw Error('Invalid watch pointer');
        entries.push({request,id});
      }
      cursor = page.LastEvaluatedKey;
    } while (cursor);
    return entries;
  }

  async countWatches(partition: string) {
    return (await this.pointers(partition)).length;
  }

  async clearWatches(partition: string, expected?: number) {
    const entries = await this.pointers(partition);
    if (expected !== undefined && entries.length !== expected) return null;
    // DynamoDB permits 100 actions. Never separate an intent from its snapshot.
    for (let i = 0; i < entries.length; i += 50) {
      const TransactItems = entries.slice(i,i+50).flatMap(({request,id}) => [
        {Delete:{TableName:this.table, Key:{pk:{S:partition},sk:{S:request}},
          ConditionExpression:'watchId = :id', ExpressionAttributeValues:{':id':{S:id}}}},
        {Delete:{TableName:this.table, Key:key(partition,id), ConditionExpression:'attribute_exists(pk)'}},
      ]);
      await this.send(new TransactWriteItemsCommand({TransactItems}));
    }
    return entries.length;
  }

  async findRequest(partition: string, requestId: string) {
    const {Item} = await this.send(new GetItemCommand({
      TableName:this.table, ConsistentRead:true,
      Key:{pk:{S:partition}, sk:{S:`REQUEST#${requestId}`}},
    }));
    if (!Item) return undefined;
    const id = Item.watchId?.S;
    const saved = id && await this.read(partition,id);
    if (!saved) throw Error('Missing watch for save request');
    return saved;
  }

  async createOrReturn(partition: string, requestId: string, watch: SavedWatch) {
    const intent = {pk:{S:partition}, sk:{S:`REQUEST#${requestId}`}};
    const put = (Item: Item) => ({Put:{
      TableName:this.table, Item, ConditionExpression:'attribute_not_exists(pk)',
    }});
    for (let attempt = 0; ; attempt++) {
      try {
        const savedWatch = scheduled(watch);
        await this.send(new TransactWriteItemsCommand({
          TransactItems:[
            put({...intent, watchId:{S:watch.id}}),
            put(record(partition,savedWatch)),
          ],
        }));
        return savedWatch;
      } catch (error) {
        if (!(error instanceof Error) || error.name !== 'TransactionCanceledException') throw error;
        // A racing transaction may still be in progress. Only retry conditional writes.
        const saved = await this.findRequest(partition,requestId);
        if (saved) return saved;
        if (attempt >= 4) throw error;
        await new Promise(resolve => setTimeout(resolve, 25 * 2 ** attempt));
      }
    }
  }

  async replace(partition:string, before:SavedWatch, after:SavedWatch) {
    if (before.id !== after.id) return false;
    const saved = scheduled(after);
    try {
      await this.send(new TransactWriteItemsCommand({TransactItems:[{Put:{
        TableName:this.table, Item:record(partition,saved),
        ConditionExpression:'#snapshot = :before', ExpressionAttributeNames:{'#snapshot':'snapshot'},
        ExpressionAttributeValues:{':before':{S:JSON.stringify(before)}},
      }}]}));
      after.nextCheckAt = saved.nextCheckAt;
      return true;
    } catch (error) {
      if (error instanceof Error && error.name === 'TransactionCanceledException') return false;
      throw error;
    }
  }

  async list(partition: string, limit: number) {
    const response = await this.send(new QueryCommand({
      TableName:this.table, ConsistentRead:true, ScanIndexForward:false, Limit:limit,
      KeyConditionExpression:'pk = :device AND begins_with(sk, :prefix)',
      ExpressionAttributeValues:{':device':{S:partition},':prefix':{S:'WATCH#'}},
    }));
    return (response.Items ?? []).map(item => decode(item,partition));
  }

  async read(partition: string, id: string) {
    const {Item} = await this.send(new GetItemCommand({
      TableName:this.table, ConsistentRead:true, Key:key(partition,id),
    }));
    return Item ? decode(Item,partition) : undefined;
  }
}

/** Select the configured table or report missing configuration. Never create a memory fallback. */
export function configuredStore(table: string | undefined): WatchStore | null {
  if (!table || !/^[A-Za-z0-9_.-]{3,255}$/.test(table)) return null;
  let client: DynamoDBClient;
  return new DynamoWatchStore(table, async command => {
    client ??= new DynamoDBClient({});
    const options={abortSignal:tickBudget.getStore()};
    if (command instanceof TransactWriteItemsCommand) {
      await client.send(command,options);
      return {};
    }
    if (command instanceof GetItemCommand) return client.send(command,options);
    return client.send(command,options);
  });
}
