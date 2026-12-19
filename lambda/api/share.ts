import type { ApiEvent } from './watches.ts';
import { partitionFor } from './watches.ts';
import type { WatchStore } from '../storage/watchStore.ts';
import { sharesFor } from '../storage/shareStore.ts';
import { lifetime, maxBytes, newToken, shareHash, snapshotFor } from '../core/share.ts';
import { putImage, signedImageUrl } from '../adapters/shareImages.ts';

function send(statusCode:number, data:object) {
  return {statusCode,headers:{'content-type':'application/json','cache-control':'no-store'},
    body:JSON.stringify({ok:statusCode<400,...data})};
}

function error(status:number, code:string, message:string) {
  return send(status,{error:{code,message,retryable:status===503 || status===429}});
}
const missing = () => error(404,'NOT_FOUND','This share is unavailable or has expired.');
const invalid = () => error(400,'BAD_INPUT','Supply the requested share fields.');
const unavailable = () => error(503,'STORE_UNAVAILABLE','Sharing is temporarily unavailable.');

function pngBody(raw:unknown) {
  if (typeof raw !== 'string') return null;
  if (raw.length > 4*Math.ceil(maxBytes/3)) return 'large';
  const png = Buffer.from(raw,'base64');
  if (png.length > maxBytes) return 'large';
  if (png.length < 57 || png.toString('base64') !== raw ||
      png.subarray(0,16).toString('hex') !== '89504e470d0a1a0a0000000d49484452' ||
      png.readUInt32BE(16)!==1080 || png.readUInt32BE(20)!==1350 ||
      png.subarray(-12).toString('hex') !== '0000000049454e44ae426082') return null;
  return png;
}

export async function shareResponse(event:ApiEvent, store:WatchStore|null) {
  const read = event.routeKey === 'GET /share';
  const create = event.routeKey === 'POST /share';
  const owner = read ? null : partitionFor(event.headers);
  let input:Record<string,unknown> = {};
  if (!read) {
    try {
      const raw = event.body ?? '';
      input = JSON.parse(event.isBase64Encoded ? Buffer.from(raw,'base64').toString() : raw);
      if (!input || typeof input !== 'object') return invalid();
    } catch { return invalid(); }
  }
  const token = create ? newToken() : read ? event.queryStringParameters?.t : input.token;
  const hash = shareHash(token);
  if (!hash) return missing();
  if (!read && !owner) return error(401,'UNAUTHORIZED','A valid device token is required.');
  if (!store) return unavailable();
  const site = process.env.SITE_URL?.trim().replace(/\/+$/, '');
  const image = () => store.mode === 'memory'
    ? `${process.env.SHARE_ORIGIN ?? 'http://127.0.0.1:3101'}/share-images/${hash}.png`
    : signedImageUrl(hash);
  try {
    const shares = sharesFor(store);
    if (create && owner) {
      if (typeof input.watchId !== 'string' || !input.watchId || Object.keys(input).length !== 1) return invalid();
      const watch = await store.read(owner,input.watchId);
      if (!watch) return missing();
      const now = Math.floor(Date.now()/1000);
      const mode = watch.kind === 'connection' ? watch.verdict.dataMode : watch.plan.dataMode;
      const pageUrl=site ? `${site}/s/?t=${token}` : undefined;
      const imageUrl=await image();
      const saved = await shares.create(hash,{owner,mode,snapshot:snapshotFor(watch),expiresAt:now+lifetime},now,watch,pageUrl);
      if (!saved) return error(429,'RATE_LIMIT','Share limit reached. Try again next minute.');
      return send(201,{dataMode:mode,token,pageUrl,imageUrl});
    }
    const entry = await shares.get(hash);
    if (!entry || !(entry.expiresAt > Date.now()/1000)) return missing();
    const dataMode = entry.mode;
    if (read) return send(200,{dataMode,snapshot:entry.snapshot,imageUrl:await image()});
    if (entry.owner !== owner) return missing();
    const png = pngBody(input.pngBase64);
    if (png === 'large') return error(413,'TOO_LARGE','The PNG exceeds 2 MB.');
    if (!png) return error(400,'BAD_INPUT','Invalid image. Upload a 1080 x 1350 PNG.');
    const imageUrl=await image();
    if (!await putImage(store,hash,png,entry.expiresAt)) return error(409,'IMAGE_EXISTS','Image already uploaded.');
    return send(201,{dataMode,imageUrl});
  } catch { return unavailable(); }
}
