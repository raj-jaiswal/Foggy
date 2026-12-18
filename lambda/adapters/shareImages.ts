// The Node.js Lambda runtime provides AWS SDK v3. Never load the S3 client in local memory mode.
import { createRequire } from 'node:module';
import type { WatchStore } from '../storage/watchStore.ts';

const images = new WeakMap<WatchStore, Map<string,{png:Buffer; expiresAt:number}>>();

export function localImage(store:WatchStore, hash:string) {
  const map = images.get(store);
  const entry = map?.get(hash);
  if (entry && entry.expiresAt > Date.now()/1000) return entry.png;
  map?.delete(hash);
  return null;
}

export async function putImage(store:WatchStore, hash:string, png:Buffer, expiresAt:number) {
  const Bucket = process.env.SHARE_BUCKET;
  if (store.mode === 'memory') {
    const map = images.get(store) ?? new Map<string,{png:Buffer;expiresAt:number}>();
    for (const [id,item] of map) if (item.expiresAt <= Date.now()/1000) map.delete(id);
    if (map.has(hash)) return false;
    map.set(hash,{png,expiresAt});
    images.set(store,map);
    return true;
  }
  if (!Bucket) throw Error('Missing image bucket');
  const { S3Client, PutObjectCommand } = createRequire(import.meta.url)('@aws-sdk/client-s3');
  try {
    await new S3Client({}).send(new PutObjectCommand({
      Bucket, Key:`share/${hash}.png`, Body:png, ContentType:'image/png',
      CacheControl:'no-store', IfNoneMatch:'*',
    }));
    return true;
  } catch (error) {
    if (error instanceof Error && ['PreconditionFailed','ConditionalRequestConflict'].includes(error.name)) return false;
    throw error;
  }
}
