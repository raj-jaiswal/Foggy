import type { ShareSnapshot } from '@foggy/types';

export function cardText(s:ShareSnapshot) {
  const wake = s.kind === 'wake';
  const [verdict,margin] = s.verdictLine.split(' · ');
  const value = wake ? s.wakeTime : margin || s.verdictLine;
  const detail = wake ? 'Wake up · IST' : margin ? verdict : '';
  const date = new Intl.DateTimeFormat('en-GB',{
    day:'numeric',month:'long',year:'numeric',timeZone:'UTC',
  }).format(new Date(s.date));
  return {value,detail,date,category:wake ? 'Wake card' : 'Train connection',
    title:wake ? `Wake up at ${value} IST` : s.verdictLine};
}

type Surface = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Token = (name:string)=>string;

export function drawCard(ctx:Surface, s:ShareSnapshot, demo:boolean, token:Token, icon?:SVGSVGElement) {
  const {value,detail,date,category} = cardText(s);
  const ink = token('color-ink');
  const accent = token('color-accent');
  const sky = token('color-sky');
  const muted = token('color-muted');
  const mono = token('font-ibm-plex-mono');
  const sans = token('font-instrument');
  const display = token('font-winter-display');
  function box(x:number,y:number,w:number,h:number,r:number,color:string) {
    ctx.fillStyle=color;
    ctx.beginPath();
    ctx.roundRect(x,y,w,h,r);
    ctx.fill();
  }
  function line(str:string,x:number,y:number,font:string,color:string,width=820) {
    ctx.font=font;
    ctx.fillStyle=color;
    ctx.fillText(str,x,y,width);
  }
  box(0,0,1080,1350,0,sky);
  box(60,60,960,1230,48,token('color-surface'));
  box(120,132,540,74,36,token('color-frost-tint'));
  line(category.toUpperCase(),154,182,`600 36px ${mono}`,accent,470);
  if (icon) {
    for (const rect of icon.querySelectorAll('rect')) {
      ctx.fillStyle=rect.getAttribute('fill') || ink;
      ctx.fillRect(784+rect.x.baseVal.value*10,96+rect.y.baseVal.value*10,
        rect.width.baseVal.value*10,rect.height.baseVal.value*10);
    }
  }
  if (demo) line('SYNTHETIC DEMO',128,295,`600 31px ${mono}`,muted);
  const size = s.kind === 'wake' ? 204 : detail ? 109 : 94;
  line(value,115,detail ? 571 : 610,`800 ${size}px ${display}`,ink,845);
  if (detail) line(detail,128,686,`600 56px ${sans}`,accent);
  for (let x=120;x<960;x+=36) box(x,787,18,5,2,sky);
  for (const x of [60,1020]) {
    ctx.beginPath();
    ctx.arc(x,790,31,0,Math.PI*2);
    ctx.fillStyle=sky;
    ctx.fill();
  }
  line('PLACE',128,909,`500 33px ${mono}`,muted);
  line('DATE',480,909,`500 33px ${mono}`,muted);
  if (s.kind === 'connection' && s.placeLabel.length > 12) {
    const split = s.placeLabel.lastIndexOf(' ',Math.ceil(s.placeLabel.length/2));
    if (split > 0) {
      line(s.placeLabel.slice(0,split),128,976,`700 45px ${sans}`,ink,312);
      line(s.placeLabel.slice(split+1),128,1034,`700 45px ${sans}`,ink,312);
    } else line(s.placeLabel,128,994,`700 45px ${sans}`,ink,312);
  } else line(s.placeLabel,128,994,`700 59px ${sans}`,ink,312);
  line(date,480,994,`700 53px ${sans}`,ink,478);
  box(128,1104,824,3,1,token('color-line'));
  line(s.attribution,128,1200,`500 38px ${sans}`,muted);
}

export async function cardPng(snapshot:ShareSnapshot, demo:boolean, icon?:SVGSVGElement) {
  const styles=getComputedStyle(document.documentElement);
  const token:Token=name=>styles.getPropertyValue(`--${name}`).trim();
  const family=(name:string)=>(token(name).split(',')[0] ?? '').trim();
  await Promise.all([`800 64px ${family('font-winter-display')}`,`600 36px ${family('font-instrument')}`,
    `500 32px ${family('font-ibm-plex-mono')}`].map(font=>document.fonts.load(font).catch(()=>[])));
  await document.fonts.ready;
  let blob:Blob | undefined;
  if (typeof OffscreenCanvas !== 'undefined') {
    try {
      const canvas=new OffscreenCanvas(1080,1350);
      const ctx=canvas.getContext('2d');
      if (ctx) {
        drawCard(ctx,snapshot,demo,token,icon);
        blob=await canvas.convertToBlob({type:'image/png'});
      }
    } catch { /* Older browsers may expose an incomplete OffscreenCanvas. */ }
  }
  if (!blob) {
    const canvas=document.createElement('canvas');
    canvas.width=1080;
    canvas.height=1350;
    const ctx=canvas.getContext('2d');
    if (!ctx) throw Error('Canvas unavailable');
    drawCard(ctx,snapshot,demo,token,icon);
    blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b ? resolve(b) : reject(),'image/png'));
  }
  const reader=new FileReader();
  return new Promise<string>((resolve,reject)=>{
    reader.onload=()=>resolve(String(reader.result).split(',')[1]);
    reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
