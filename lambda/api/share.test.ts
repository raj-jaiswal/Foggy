import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import { MemoryWatchStore } from '../storage/watchStore.ts';
import { S3Client } from '@aws-sdk/client-s3';
import { localImage, signedImageUrl } from '../adapters/shareImages.ts';
import { lifetime, maxBytes, newToken, perMinute, shareHash } from '../core/share.ts';
import { sharesFor } from '../storage/shareStore.ts';
import { route } from './index.ts';

process.env.DATA_MODE='fixtures';
delete process.env.SHARE_BUCKET;
process.env.SITE_URL='https://example.org/';
const device=()=>randomBytes(32).toString('base64url');
const secret=device();
const connection={train1Id:'DEMO-IN',train2Id:'DEMO-OUT',serviceDate:'2026-12-18',
  interchange:'DDU',walkMinutes:8,boardingBuffer:4,fixtureCase:'blocked'};
const now=Date.parse('2026-12-18T06:00:00+05:30');
const wake={kind:'departure',deadline:'2026-12-18T09:00:00+05:30',mode:'car',routeId:'patna-demo'};

function client(store = new MemoryWatchStore(), owner=secret) {
  const post=(path:string,input:object)=>route({
    routeKey:`POST /${path}`,headers:{'x-device-id':owner},body:JSON.stringify(input),
  },store);
  const create=async (input:object=connection)=>{
    const save=await post('watches',{requestId:randomUUID(),...input});
    assert.equal(save.statusCode,201);
    return JSON.parse(save.body).watch.id as string;
  };
  const share=async (watchId:string)=>{
    const response=await post('share',{watchId});
    assert.equal(response.statusCode,201);
    assert.ok(!response.body.includes(owner));
    return JSON.parse(response.body);
  };
  const get=(token:string)=>route({routeKey:'GET /share',queryStringParameters:{t:token}},store);
  return {store,create,share,get,post};
}

test('share uses canonical random tokens, hash lookup and exact seven-day expiry',async t=>{
  let clock=now;
  t.mock.method(Date,'now',()=>clock);
  const api=client();
  const id=await api.create();
  const {token,pageUrl,imageUrl}=await api.share(id);
  assert.equal(Buffer.from(token,'base64url').length,32);
  assert.notEqual(token,(await api.share(id)).token);
  const hash=createHash('sha256').update(token).digest('hex');
  assert.equal(shareHash(token),hash);
  assert.equal(pageUrl,`https://example.org/s/?t=${token}`);
  assert.ok(imageUrl.endsWith(`/share-images/${hash}.png`));
  const record=await sharesFor(api.store).get(hash);
  assert.equal(record?.expiresAt,now/1000+7*86400);
  assert.ok(!JSON.stringify(record).includes(token));
  const result=await api.get(token);
  assert.equal(result.statusCode,200);
  const {snapshot}=JSON.parse(result.body);
  assert.deepEqual(Object.keys(snapshot).sort(),['attribution','chance','date','kind','placeLabel','verdictLine']);
  assert.equal(snapshot.chance,46);
  assert.equal(snapshot.placeLabel,'Pt. Deen Dayal Upadhyaya Jn');
  for (const privateValue of [id,secret,'DEMO-IN','DEMO-OUT','DEMO-B','USER#']) {
    assert.ok(!result.body.includes(privateValue));
  }
  clock+=lifetime*1000-1;
  assert.equal((await api.get(token)).statusCode,200);
  clock++;
  for (const bad of [token,newToken(),'bad','', 'a'.repeat(43)]) {
    assert.equal((await api.get(bad)).statusCode,404);
  }
  assert.equal((await api.post('share/card',{token,pngBase64:''})).statusCode,404);
});

test('wake snapshot contains only public wake fields',async t=>{
  t.mock.method(Date,'now',()=>now);
  const api=client();
  const {token}=await api.share(await api.create(wake));
  const {snapshot}=JSON.parse((await api.get(token)).body);
  assert.deepEqual(snapshot,{kind:'wake',chance:null,verdictLine:'Wake up',wakeTime:'07:26',
    placeLabel:'Patna',date:'2026-12-18',attribution:'Foggy · Synthetic wake plan'});
});

test('image upload checks device, decoded size, dimensions and conditional creation',async t=>{
  let clock=now;
  t.mock.method(Date,'now',()=>clock);
  const api=client();
  const id=await api.create();
  const {token}=await api.share(id);
  const other=client(api.store,device());
  assert.equal((await other.post('share',{watchId:id})).statusCode,404);
  const upload=(pngBase64:string)=>api.post('share/card',{token,pngBase64});
  assert.equal((await other.post('share/card',{token,pngBase64:'bad'})).statusCode,404);
  assert.equal((await upload(Buffer.alloc(maxBytes+1).toString('base64'))).statusCode,413);
  const invalidImage=await upload('bm90IGEgcG5n');
  assert.equal(invalidImage.statusCode,400);
  assert.match(JSON.parse(invalidImage.body).error.message,/invalid image/i);
  const png=Buffer.alloc(100);
  png.write('89504e470d0a1a0a0000000d49484452','hex');
  png.write('0000000049454e44ae426082',88,'hex');
  assert.equal((await upload(png.toString('base64'))).statusCode,400);
  png.writeUInt32BE(1080,16);
  png.writeUInt32BE(1350,20);
  const results=await Promise.all([upload(png.toString('base64')),upload(png.toString('base64'))]);
  assert.deepEqual(results.map(r=>r.statusCode).sort(),[201,409]);
  assert.deepEqual(localImage(api.store,shareHash(token) ?? ''),png);
  clock+=lifetime*1000;
  assert.equal(localImage(api.store,shareHash(token) ?? ''),null);
});

test('creation limit is atomic, device-scoped and resets next minute',async t=>{
  let clock=now;
  t.mock.method(Date,'now',()=>clock);
  const api=client();
  const watchId=await api.create();
  const requests=await Promise.all(Array.from({length:perMinute+1},()=>api.post('share',{watchId})));
  assert.equal(requests.filter(r=>r.statusCode===429).length,1);
  const other=client(api.store,device());
  await other.share(await other.create());
  clock+=60000;
  await api.share(watchId);
});

test('SITE_URL unset omits pageUrl and leaves the local memory image available',async()=>{
  delete process.env.SITE_URL;
  const api=client();
  const id=await api.create();
  const result=await api.share(id);
  assert.equal('pageUrl' in result,false);
  assert.match(result.imageUrl,/^http:\/\/127[.]0[.]0[.]1:3101\/share-images\/[a-f0-9]{64}[.]png$/);
  assert.equal((await api.store.read((await sharesFor(api.store).get(shareHash(result.token) ?? ''))?.owner ?? '',id))?.pageUrl,undefined);
});

test('private share image is a seven-day S3 GET signed locally with offline credentials',async t=>{
  process.env.SHARE_BUCKET='foggy-images-test';
  const signer=new S3Client({region:'ap-south-1',credentials:{accessKeyId:'test',secretAccessKey:randomUUID()}});
  t.after(()=>{signer.destroy();delete process.env.SHARE_BUCKET;});
  const hash='a'.repeat(64);
  const url=new URL(await signedImageUrl(hash,signer));
  assert.equal(url.hostname,'foggy-images-test.s3.ap-south-1.amazonaws.com');
  assert.equal(url.pathname,`/share/${hash}.png`);
  assert.equal(url.searchParams.get('X-Amz-Expires'),'604800');
  assert.ok(url.searchParams.has('X-Amz-Signature'));
});
