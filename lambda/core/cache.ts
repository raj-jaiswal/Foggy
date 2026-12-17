import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BedrockRuntimeClient,
  InvokeModelCommand,
} from '@aws-sdk/client-bedrock-runtime';
import {
  CloudWatchClient,
  PutMetricDataCommand,
} from '@aws-sdk/client-cloudwatch';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import {
  CreateScheduleCommand,
  DeleteScheduleCommand,
  SchedulerClient,
} from '@aws-sdk/client-scheduler';
import { SendEmailCommand, SESv2Client } from '@aws-sdk/client-sesv2';
import { GetParametersCommand, SSMClient } from '@aws-sdk/client-ssm';
import {
  BatchWriteCommand,
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { toIstIso } from './fogBand.js';
import type { QuotaStore } from './quota.js';
import type {
  SourceHealth,
  SourceName,
  UserSettings,
} from './types.js';

export const FRESHNESS_LIMITS_MS = {
  railLive: 6 * 60_000,
  weather: 90 * 60_000,
  air: 180 * 60_000,
  travel: 24 * 3_600_000,
} as const;

export const CACHE_TTL_SECONDS = {
  weather: 15 * 60,
  air: 20 * 60,
  railLive: 3 * 60,
  railSchedule: 24 * 3600,
  journeyPlan: 60 * 60,
  route: 6 * 3600,
  watchState: 30 * 24 * 3600,
} as const;

export interface CacheReadResult<T> {
  value: T;
  fetchedAt: string;
  stale: boolean;
}

export interface SecretConfig {
  railRadarKey: string;
  dataGovKey: string;
  openAqKey: string;
  mapplsKey: string;
  sesFromAddress: string;
}

const REGION = process.env.AWS_REGION || 'ap-south-1';

let ddbDoc: DynamoDBDocumentClient | null = null;
let s3Client: S3Client | null = null;
let cwClient: CloudWatchClient | null = null;
let ssmClient: SSMClient | null = null;
let schedulerClient: SchedulerClient | null = null;
let sesClient: SESv2Client | null = null;
let bedrockClient: BedrockRuntimeClient | null = null;

function getDdb(): DynamoDBDocumentClient | null {
  if (!process.env.TABLE_NAME) return null;
  if (!ddbDoc) {
    const raw = new DynamoDBClient({ region: REGION });
    ddbDoc = DynamoDBDocumentClient.from(raw, {
      marshallOptions: { removeUndefinedValues: true },
    });
  }
  return ddbDoc;
}

function getS3(): S3Client {
  if (!s3Client) s3Client = new S3Client({ region: REGION });
  return s3Client;
}

function getCw(): CloudWatchClient {
  if (!cwClient) cwClient = new CloudWatchClient({ region: REGION });
  return cwClient;
}

function getSsm(): SSMClient {
  if (!ssmClient) ssmClient = new SSMClient({ region: REGION });
  return ssmClient;
}

function getScheduler(): SchedulerClient {
  if (!schedulerClient) schedulerClient = new SchedulerClient({ region: REGION });
  return schedulerClient;
}

function getSes(): SESv2Client {
  if (!sesClient) sesClient = new SESv2Client({ region: REGION });
  return sesClient;
}

function getBedrock(): BedrockRuntimeClient {
  if (!bedrockClient) {
    bedrockClient = new BedrockRuntimeClient({
      region: process.env.BEDROCK_REGION || REGION,
    });
  }
  return bedrockClient;
}

// In-memory store fallback when running locally without DynamoDB
const memoryTable = new Map<string, Record<string, unknown>>();

function memKey(pk: string, sk: string): string {
  return `${pk}::${sk}`;
}

let cachedSecrets: SecretConfig | null = null;

/** Reads API keys from SSM Parameter Store once per cold start and caches in module scope. */
export async function loadSecrets(): Promise<SecretConfig> {
  if (cachedSecrets) return cachedSecrets;

  const fromEnv: SecretConfig = {
    railRadarKey: process.env.RAILRADAR_API_KEY || '',
    dataGovKey: process.env.DATA_GOV_API_KEY || '',
    openAqKey: process.env.OPENAQ_API_KEY || '',
    mapplsKey: process.env.MAPPLS_KEY || '',
    sesFromAddress: process.env.SES_FROM_ADDRESS || '',
  };

  if (!process.env.AWS_LAMBDA_FUNCTION_NAME && !process.env.SSM_PREFIX) {
    cachedSecrets = fromEnv;
    return cachedSecrets;
  }

  const prefix = process.env.SSM_PREFIX || '/foggy';
  const names = [
    `${prefix}/railradar-key`,
    `${prefix}/datagov-key`,
    `${prefix}/openaq-key`,
    `${prefix}/mappls-key`,
    `${prefix}/ses-from`,
  ];

  try {
    const res = await getSsm().send(
      new GetParametersCommand({ Names: names, WithDecryption: true })
    );
    const map = new Map<string, string>();
    for (const param of res.Parameters ?? []) {
      if (param.Name && param.Value) map.set(param.Name, param.Value);
    }
    cachedSecrets = {
      railRadarKey: map.get(`${prefix}/railradar-key`) || fromEnv.railRadarKey,
      dataGovKey: map.get(`${prefix}/datagov-key`) || fromEnv.dataGovKey,
      openAqKey: map.get(`${prefix}/openaq-key`) || fromEnv.openAqKey,
      mapplsKey: map.get(`${prefix}/mappls-key`) || fromEnv.mapplsKey,
      sesFromAddress: map.get(`${prefix}/ses-from`) || fromEnv.sesFromAddress,
    };
  } catch {
    cachedSecrets = fromEnv;
  }
  return cachedSecrets;
}

export async function cacheGet<T>(
  pk: string,
  sk: string,
  freshWithinMs: number,
  now: Date
): Promise<CacheReadResult<T> | null> {
  const ddb = getDdb();
  let item: Record<string, unknown> | undefined;

  if (ddb) {
    const res = await ddb.send(
      new GetCommand({
        TableName: process.env.TABLE_NAME,
        Key: { pk, sk },
      })
    );
    item = res.Item as Record<string, unknown> | undefined;
  } else {
    item = memoryTable.get(memKey(pk, sk));
  }

  if (!item || item.value === undefined || typeof item.fetchedAt !== 'string') {
    return null;
  }

  const ageMs = now.getTime() - new Date(item.fetchedAt).getTime();
  const expiredBySoft =
    typeof item.softExpiresAt === 'number' && now.getTime() / 1000 > item.softExpiresAt;
  const stale = ageMs > freshWithinMs || expiredBySoft;

  return {
    value: item.value as T,
    fetchedAt: item.fetchedAt,
    stale,
  };
}

export async function cacheSet<T>(
  pk: string,
  sk: string,
  value: T,
  ttlSeconds: number | null,
  now: Date
): Promise<void> {
  const nowSec = Math.floor(now.getTime() / 1000);
  // Keep item in DynamoDB 24h longer than soft TTL so stale fallback reads succeed
  const item: Record<string, unknown> = {
    pk,
    sk,
    value,
    fetchedAt: toIstIso(now),
    ...(ttlSeconds !== null
      ? {
          softExpiresAt: nowSec + ttlSeconds,
          expiresAt: nowSec + ttlSeconds + 86400,
        }
      : {}),
  };

  const ddb = getDdb();
  if (ddb) {
    await ddb.send(
      new PutCommand({
        TableName: process.env.TABLE_NAME,
        Item: item,
      })
    );
  } else {
    memoryTable.set(memKey(pk, sk), item);
  }
}

export async function putItem(
  pk: string,
  sk: string,
  data: Record<string, unknown>,
  ttlSeconds?: number,
  now: Date = new Date()
): Promise<void> {
  const item: Record<string, unknown> = {
    pk,
    sk,
    ...data,
    ...(ttlSeconds !== undefined
      ? { expiresAt: Math.floor(now.getTime() / 1000) + ttlSeconds }
      : {}),
  };
  const ddb = getDdb();
  if (ddb) {
    await ddb.send(new PutCommand({ TableName: process.env.TABLE_NAME, Item: item }));
  } else {
    memoryTable.set(memKey(pk, sk), item);
  }
}

export async function getItem<T extends Record<string, unknown>>(
  pk: string,
  sk: string
): Promise<T | null> {
  const ddb = getDdb();
  if (ddb) {
    const res = await ddb.send(
      new GetCommand({ TableName: process.env.TABLE_NAME, Key: { pk, sk } })
    );
    return (res.Item as T | undefined) ?? null;
  }
  return (memoryTable.get(memKey(pk, sk)) as T | undefined) ?? null;
}

export async function queryByPrefix<T extends Record<string, unknown>>(
  pk: string,
  skPrefix: string,
  opts?: { scanIndexForward?: boolean; limit?: number }
): Promise<T[]> {
  const ddb = getDdb();
  if (ddb) {
    const res = await ddb.send(
      new QueryCommand({
        TableName: process.env.TABLE_NAME,
        KeyConditionExpression: 'pk = :pk AND begins_with(sk, :prefix)',
        ExpressionAttributeValues: { ':pk': pk, ':prefix': skPrefix },
        ScanIndexForward: opts?.scanIndexForward ?? true,
        ...(opts?.limit ? { Limit: opts.limit } : {}),
      })
    );
    return (res.Items as T[] | undefined) ?? [];
  }

  const out: T[] = [];
  for (const [k, v] of memoryTable.entries()) {
    if (k.startsWith(`${pk}::${skPrefix}`)) {
      out.push(v as T);
    }
  }
  out.sort((a, b) => String(a.sk).localeCompare(String(b.sk)));
  if (opts?.scanIndexForward === false) out.reverse();
  if (opts?.limit) return out.slice(0, opts.limit);
  return out;
}

export async function deleteItem(pk: string, sk: string): Promise<void> {
  const ddb = getDdb();
  if (ddb) {
    await ddb.send(new DeleteCommand({ TableName: process.env.TABLE_NAME, Key: { pk, sk } }));
  } else {
    memoryTable.delete(memKey(pk, sk));
  }
}

export async function deleteAllForUser(deviceId: string): Promise<void> {
  const pk = `USER#${deviceId}`;
  const items = await queryByPrefix(pk, '');
  const ddb = getDdb();
  if (ddb) {
    for (let i = 0; i < items.length; i += 25) {
      const chunk = items.slice(i, i + 25);
      await ddb.send(
        new BatchWriteCommand({
          RequestItems: {
            [process.env.TABLE_NAME!]: chunk.map((it) => ({
              DeleteRequest: { Key: { pk: it.pk, sk: it.sk } },
            })),
          },
        })
      );
    }
  } else {
    for (const it of items) {
      memoryTable.delete(memKey(String(it.pk), String(it.sk)));
    }
  }
}

export function createDynamoQuotaStore(): QuotaStore {
  return {
    async getCount(monthKey: string): Promise<number> {
      const item = await getItem<{ count?: number }>(monthKey, 'COUNT');
      return typeof item?.count === 'number' ? item.count : 0;
    },
    async incrementAndGet(monthKey: string): Promise<number> {
      const ddb = getDdb();
      if (ddb) {
        const res = await ddb.send(
          new UpdateCommand({
            TableName: process.env.TABLE_NAME,
            Key: { pk: monthKey, sk: 'COUNT' },
            UpdateExpression: 'ADD #c :inc',
            ExpressionAttributeNames: { '#c': 'count' },
            ExpressionAttributeValues: { ':inc': 1 },
            ReturnValues: 'UPDATED_NEW',
          })
        );
        return Number(res.Attributes?.count ?? 1);
      }
      const existing = memoryTable.get(memKey(monthKey, 'COUNT'));
      const next = (typeof existing?.count === 'number' ? existing.count : 0) + 1;
      memoryTable.set(memKey(monthKey, 'COUNT'), {
        pk: monthKey,
        sk: 'COUNT',
        count: next,
      });
      return next;
    },
  };
}

export async function recordSourceHealth(health: Partial<SourceHealth> & { source: SourceName }): Promise<void> {
  const pk = `HEALTH#${health.source}`;
  const prev = await getItem<SourceHealth & Record<string, unknown>>(pk, 'LATEST');
  const merged: SourceHealth = {
    source: health.source,
    ok: health.ok ?? prev?.ok ?? true,
    lastSuccessAt: health.lastSuccessAt ?? prev?.lastSuccessAt ?? null,
    lastErrorAt: health.lastErrorAt ?? prev?.lastErrorAt ?? null,
    lastErrorCode:
      health.ok === true
        ? null
        : (health.lastErrorCode ?? prev?.lastErrorCode ?? null),
    latencyMs: health.latencyMs ?? prev?.latencyMs ?? null,
    callsThisMonth: health.callsThisMonth ?? prev?.callsThisMonth ?? null,
    quota: health.quota ?? prev?.quota ?? null,
    mode: health.mode ?? prev?.mode ?? 'live',
  };
  await putItem(pk, 'LATEST', merged as unknown as Record<string, unknown>);
}

export async function emitCloudWatchMetrics(input: {
  source: SourceName;
  latencyMs: number;
  ok: boolean;
  railQuotaUsed?: number;
}): Promise<void> {
  if (!process.env.AWS_LAMBDA_FUNCTION_NAME) return;
  try {
    const metricData = [
      {
        MetricName: 'SourceLatency',
        Dimensions: [{ Name: 'Source', Value: input.source }],
        Value: input.latencyMs,
        Unit: 'Milliseconds' as const,
      },
      {
        MetricName: 'SourceFailure',
        Dimensions: [{ Name: 'Source', Value: input.source }],
        Value: input.ok ? 0 : 1,
        Unit: 'Count' as const,
      },
    ];
    if (typeof input.railQuotaUsed === 'number') {
      metricData.push({
        MetricName: 'RailQuotaUsed',
        Dimensions: [{ Name: 'Source', Value: 'railradar' }],
        Value: input.railQuotaUsed,
        Unit: 'Count' as const,
      });
    }
    await getCw().send(
      new PutMetricDataCommand({
        Namespace: 'Foggy',
        MetricData: metricData,
      })
    );
  } catch {
    // Metrics never break user responses
  }
}

const MODULE_DIR = dirname(fileURLToPath(import.meta.url));
const FIXTURE_DIRS = [
  resolve(MODULE_DIR, './fixtures'),
  resolve(MODULE_DIR, '../fixtures'),
  resolve(MODULE_DIR, '../../fixtures'),
  resolve(MODULE_DIR, '../../../fixtures'),
];

const recordedThisProcess = new Set<string>();

export async function recordFixtureToS3(
  source: SourceName,
  url: string,
  body: unknown,
  now: Date
): Promise<void> {
  const bucket = process.env.FIXTURES_BUCKET;
  if (!bucket || !process.env.AWS_LAMBDA_FUNCTION_NAME) return;
  const hash = createHash('sha1')
    .update(url + JSON.stringify(body))
    .digest('hex')
    .slice(0, 12);
  const keyOnce = `${source}:${hash}`;
  if (recordedThisProcess.has(keyOnce)) return;
  recordedThisProcess.add(keyOnce);

  const day = toIstIso(now).slice(0, 10);
  const key = `fixtures/${day}/${source}/${hash}.json`;
  try {
    await getS3().send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        ContentType: 'application/json',
        Body: JSON.stringify({
          meta: { source, url: url.replace(/api-key=[^&]+/gi, 'api-key=REDACTED'), recordedAt: toIstIso(now) },
          body,
        }),
      })
    );
  } catch {
    // Fixture recording is best-effort
  }
}

export async function loadFixtureFromDiskOrS3<T>(
  filename: string,
  source?: SourceName
): Promise<T | null> {
  for (const dir of FIXTURE_DIRS) {
    try {
      const raw = await readFile(resolve(dir, filename), 'utf8');
      return JSON.parse(raw) as T;
    } catch {
      // Check next candidate fixture directory
    }
  }

  const bucket = process.env.FIXTURES_BUCKET;
  if (!bucket || !source || !process.env.AWS_LAMBDA_FUNCTION_NAME) return null;

  try {
    const list = await getS3().send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: 'fixtures/',
        MaxKeys: 50,
      })
    );
    const match = (list.Contents ?? []).find((obj) => obj.Key?.includes(`/${source}/`));
    if (!match?.Key) return null;
    const obj = await getS3().send(new GetObjectCommand({ Bucket: bucket, Key: match.Key }));
    const text = await obj.Body?.transformToString();
    if (!text) return null;
    const parsed = JSON.parse(text) as { body?: T } | T;
    return (parsed && typeof parsed === 'object' && 'body' in parsed && parsed.body !== undefined
      ? parsed.body
      : parsed) as T;
  } catch {
    return null;
  }
}

export async function scheduleOneOffWake(input: {
  scheduleName: string;
  fireAtIstIso: string; // e.g. 2026-12-18T05:00:00
  payload: Record<string, unknown>;
}): Promise<boolean> {
  const targetArn = process.env.WAKE_LAMBDA_ARN;
  const roleArn = process.env.SCHEDULER_ROLE_ARN;
  if (!targetArn || !roleArn || !process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return false;
  }
  const cleanAt = input.fireAtIstIso.replace(/([+-]\d{2}:\d{2}|Z)$/, '').slice(0, 19);
  try {
    await getScheduler().send(
      new CreateScheduleCommand({
        Name: input.scheduleName.slice(0, 64),
        ScheduleExpression: `at(${cleanAt})`,
        ScheduleExpressionTimezone: 'Asia/Kolkata',
        FlexibleTimeWindow: { Mode: 'OFF' },
        ActionAfterCompletion: 'DELETE',
        Target: {
          Arn: targetArn,
          RoleArn: roleArn,
          Input: JSON.stringify(input.payload),
        },
      })
    );
    return true;
  } catch {
    return false;
  }
}

export async function cancelSchedule(scheduleName: string): Promise<void> {
  if (!process.env.AWS_LAMBDA_FUNCTION_NAME) return;
  try {
    await getScheduler().send(new DeleteScheduleCommand({ Name: scheduleName.slice(0, 64) }));
  } catch {
    // Ignore if already fired or deleted
  }
}

export async function sendFoggyEmail(input: {
  to: string;
  subject: string;
  bodyText: string;
}): Promise<boolean> {
  const secrets = await loadSecrets();
  if (!secrets.sesFromAddress || !input.to || !process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return false;
  }
  try {
    await getSes().send(
      new SendEmailCommand({
        FromEmailAddress: secrets.sesFromAddress,
        Destination: { ToAddresses: [input.to] },
        Content: {
          Simple: {
            Subject: { Data: input.subject },
            Body: { Text: { Data: input.bodyText } },
          },
        },
      })
    );
    return true;
  } catch {
    return false;
  }
}

export function deterministicBriefing(input: {
  visibilityMeters: number | null;
  placeLabel: string;
  formsAt: string | null;
  clearsAt: string | null;
}): string {
  const vis = input.visibilityMeters !== null ? Math.round(input.visibilityMeters).toLocaleString('en-IN') : 'Unknown';
  const clears = input.clearsAt ? input.clearsAt : 'midday';
  if (input.visibilityMeters === null) {
    return `Visibility reading unavailable at ${input.placeLabel}. Forecast clears by ${clears}.`;
  }
  return `${vis} m at ${input.placeLabel}. Fog ${input.formsAt ? `forms after ${input.formsAt}` : 'holds'} and clears by ${clears}.`;
}

/** Generates a single-sentence briefing under 140 chars using Bedrock with deterministic fallback. */
export async function generateBriefing(input: {
  visibilityMeters: number | null;
  placeLabel: string;
  formsAt: string | null;
  clearsAt: string | null;
}): Promise<{ text: string; source: 'bedrock' | 'template' }> {
  const fallback = deterministicBriefing(input);
  if (process.env.BEDROCK_ENABLED !== 'true' || input.visibilityMeters === null) {
    return { text: fallback, source: 'template' };
  }

  const modelId =
    process.env.BEDROCK_MODEL_ID || 'apac.anthropic.claude-3-haiku-20240307-v1:0';
  const prompt = [
    'Write one calm factual sentence under 140 characters describing winter visibility.',
    'Rules: no exclamation marks, no emoji, name the place, visibility in metres, and a time.',
    `Place: ${input.placeLabel}`,
    `Current visibility: ${Math.round(input.visibilityMeters)} m`,
    `Fog forms at: ${input.formsAt ?? 'already present'}`,
    `Clears at: ${input.clearsAt ?? 'after 11:00'}`,
  ].join('\n');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await getBedrock().send(
      new InvokeModelCommand({
        modelId,
        contentType: 'application/json',
        accept: 'application/json',
        body: JSON.stringify({
          anthropic_version: 'bedrock-2023-05-31',
          max_tokens: 80,
          temperature: 0.2,
          messages: [{ role: 'user', content: prompt }],
        }),
      }),
      { abortSignal: controller.signal }
    );
    clearTimeout(timer);
    const decoded = JSON.parse(new TextDecoder().decode(res.body)) as {
      content?: { text?: string }[];
    };
    const candidate = (decoded.content?.[0]?.text ?? '').trim().replace(/\s+/g, ' ');
    const hasEmoji = /[\u{1F300}-\u{1FAFF}]/u.test(candidate);
    const hasNumber = /\d/.test(candidate);
    if (
      candidate.length > 10 &&
      candidate.length <= 140 &&
      !candidate.includes('!') &&
      !hasEmoji &&
      hasNumber
    ) {
      return { text: candidate, source: 'bedrock' };
    }
    return { text: fallback, source: 'template' };
  } catch {
    clearTimeout(timer);
    return { text: fallback, source: 'template' };
  }
}

export function defaultSettings(deviceId: string): UserSettings {
  return {
    deviceId,
    homePlace: null,
    savedPlaces: [
      { lat: 25.6127, lng: 85.1376, label: 'Gandhi Maidan, Patna', subtitle: 'Exam & transit hub' },
      { lat: 25.6039, lng: 85.1372, label: 'Patna Junction (PNBE)', subtitle: 'Railway station' },
      { lat: 28.6419, lng: 77.2219, label: 'New Delhi (NDLS)', subtitle: 'Railway station' },
    ],
    prepMinutes: 45,
    probabilityThreshold: 80,
    wakeChangeThresholdMinutes: 10,
    airWindowLeadMinutes: 20,
    quietHoursStart: '22:30',
    quietHoursEnd: '04:30',
    email: '',
    demoMode: process.env.DATA_MODE === 'fixtures',
  };
}

export function isQuietHours(now: Date, startHHmm: string, endHHmm: string): boolean {
  const istMs = now.getTime() + 330 * 60_000;
  const d = new Date(istMs);
  const mins = d.getUTCHours() * 60 + d.getUTCMinutes();
  const [sh, sm] = startHHmm.split(':').map(Number);
  const [eh, em] = endHHmm.split(':').map(Number);
  const start = (sh || 0) * 60 + (sm || 0);
  const end = (eh || 0) * 60 + (em || 0);
  if (start <= end) return mins >= start && mins < end;
  return mins >= start || mins < end;
}
