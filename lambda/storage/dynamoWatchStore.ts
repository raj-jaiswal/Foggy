import {
  DynamoDBClient, GetItemCommand, TransactWriteItemsCommand, QueryCommand, type AttributeValue,
} from '@aws-sdk/client-dynamodb';
import type { ConnectionWatch } from '../../packages/types/index.ts';
import type { WatchStore } from './watchStore.ts';

type Item = Record<string,AttributeValue>;
type Command = GetItemCommand | TransactWriteItemsCommand | QueryCommand;
type Send = (command: Command) => Promise<{ Item?: Item; Items?: Item[] }>;

function key(partition: string, id: string) {
  return { pk: { S: partition }, sk: { S: `WATCH#${id}` } };
}

function decode(item: Item, partition: string) {
  const watch: ConnectionWatch = JSON.parse(item.snapshot?.S ?? '');
  if (item.pk?.S !== partition || item.sk?.S !== `WATCH#${watch.id}` ||
      watch.kind !== 'connection' || watch.verdict.source !== 'synthetic fixture' ||
      watch.verdict.dataMode !== 'fixtures') throw Error('Invalid watch record');
  return watch;
}

export class DynamoWatchStore implements WatchStore {
  readonly mode = 'dynamodb';
  constructor(private table: string, private send: Send) {}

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

  async createOrReturn(partition: string, requestId: string, watch: ConnectionWatch) {
    const intent = {pk:{S:partition}, sk:{S:`REQUEST#${requestId}`}};
    const put = (Item: Item) => ({Put:{
      TableName:this.table, Item, ConditionExpression:'attribute_not_exists(pk)',
    }});
    for (let attempt = 0; ; attempt++) {
      try {
        await this.send(new TransactWriteItemsCommand({
          TransactItems:[
            put({...intent, watchId:{S:watch.id}}),
            put({...key(partition,watch.id), snapshot:{S:JSON.stringify(watch)}}),
          ],
        }));
        return watch;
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
    if (command instanceof TransactWriteItemsCommand) {
      await client.send(command);
      return {};
    }
    if (command instanceof GetItemCommand) return client.send(command);
    return client.send(command);
  });
}
