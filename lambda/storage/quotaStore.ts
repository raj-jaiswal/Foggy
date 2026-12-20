import { DynamoDBClient, GetItemCommand, UpdateItemCommand } from '@aws-sdk/client-dynamodb';
import { railRadarBudget } from '../adapters/sourceTelemetry.ts';

export interface MonthlyQuotaStatus {
  source: string;
  month: string;
  used: number;
  budget: number;
  storage: 'dynamodb' | 'memory';
}

export interface QuotaStore {
  readonly storage: 'dynamodb' | 'memory';
  read(source: string, month: string): Promise<number>;
  increment(source: string, month: string, floor?: number): Promise<number>;
}

export const istMonth = (now = Date.now()) => new Date(now + 330 * 60000).toISOString().slice(0, 7);

export class MemoryQuotaStore implements QuotaStore {
  readonly storage = 'memory' as const;
  private counts = new Map<string, number>();

  async read(source: string, month: string) {
    return this.counts.get(`${source}#${month}`) ?? 0;
  }

  async increment(source: string, month: string, floor = 0) {
    const key = `${source}#${month}`;
    const next = Math.max(floor, (this.counts.get(key) ?? 0) + 1);
    this.counts.set(key, next);
    return next;
  }
}

export class DynamoQuotaStore implements QuotaStore {
  readonly storage = 'dynamodb' as const;
  private client?: DynamoDBClient;
  constructor(private table: string) {}

  private db() {
    this.client ??= new DynamoDBClient({});
    return this.client;
  }

  private key(source: string, month: string) {
    return { pk: { S: 'SYSTEM#quota' }, sk: { S: `SOURCE#${source}#${month}` } };
  }

  async read(source: string, month: string) {
    const { Item } = await this.db().send(new GetItemCommand({
      TableName: this.table,
      Key: this.key(source, month),
      ConsistentRead: true,
    }));
    const raw = Item?.calls?.N;
    return raw && /^\d+$/.test(raw) ? Number(raw) : 0;
  }

  async increment(source: string, month: string, floor = 0) {
    const { Attributes } = await this.db().send(new UpdateItemCommand({
      TableName: this.table,
      Key: this.key(source, month),
      UpdateExpression: 'ADD calls :one SET updatedAt = :now',
      ExpressionAttributeValues: {
        ':one': { N: '1' },
        ':now': { S: new Date().toISOString() },
      },
      ReturnValues: 'UPDATED_NEW',
    }));
    const current = Number(Attributes?.calls?.N ?? 1);
    if (floor > current) {
      await this.db().send(new UpdateItemCommand({
        TableName: this.table,
        Key: this.key(source, month),
        UpdateExpression: 'SET calls = :floor, updatedAt = :now',
        ConditionExpression: 'attribute_not_exists(calls) OR calls < :floor',
        ExpressionAttributeValues: {
          ':floor': { N: String(floor) },
          ':now': { S: new Date().toISOString() },
        },
      })).catch(() => undefined);
      return floor;
    }
    return current;
  }
}

let singleton: QuotaStore | null = null;
let configuredTable: string | undefined;

export function quotaStore(table = process.env.TABLE_NAME): QuotaStore {
  if (singleton && configuredTable === table) return singleton;
  configuredTable = table;
  singleton = table && /^[A-Za-z0-9_.-]{3,255}$/.test(table)
    ? new DynamoQuotaStore(table)
    : new MemoryQuotaStore();
  return singleton;
}

export async function readRailQuotaStatus(now = Date.now()): Promise<MonthlyQuotaStatus> {
  const store = quotaStore();
  const month = istMonth(now);
  const budget = railRadarBudget();
  const used = await store.read('railradar', month).catch(() => 0);
  return { source: 'railradar', month, used, budget, storage: store.storage };
}
