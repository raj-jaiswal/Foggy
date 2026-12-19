import { S3Client, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { WatchStore } from '../storage/watchStore.ts';

let client:S3Client | undefined;
function s3() {
  client ??= new S3Client({});
  return client;
}

export function signedImageUrl(hash:string, signer=s3()) {
  const Bucket=process.env.SHARE_BUCKET;
  if (!Bucket || !/^[a-f0-9]{64}$/.test(hash)) throw Error('Invalid share image configuration');
  const command=new GetObjectCommand({Bucket,Key:`share/${hash}.png`});
  return getSignedUrl(signer,command,{expiresIn:604800});
}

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
  try {
    await s3().send(new PutObjectCommand({
      Bucket, Key:`share/${hash}.png`, Body:png, ContentType:'image/png',
      CacheControl:'no-store', IfNoneMatch:'*',
    }));
    return true;
  } catch (error) {
    if (error instanceof Error && ['PreconditionFailed','ConditionalRequestConflict'].includes(error.name)) return false;
    throw error;
  }
}
