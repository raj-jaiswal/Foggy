import { deflateSync } from 'node:zlib';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

const WIDTH = 1080;
const HEIGHT = 1350;

// Minimal crisp 5x7 uppercase/ASCII bitmap glyphs for server-rendered PNG text with zero native dependencies
const FONT_5X7: Record<string, string[]> = {
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ',': ['00000', '00000', '00000', '00000', '00000', '01100', '01000'],
  ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '/': ['00001', '00010', '00100', '00100', '01000', '10000', '00000'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
};

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function fillRect(
  rgba: Uint8Array,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  g: number,
  b: number
): void {
  const x0 = Math.max(0, x);
  const y0 = Math.max(0, y);
  const x1 = Math.min(WIDTH, x + w);
  const y1 = Math.min(HEIGHT, y + h);
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) {
      const idx = (yy * WIDTH + xx) * 4;
      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = 255;
    }
  }
}

function drawText(
  rgba: Uint8Array,
  text: string,
  x: number,
  y: number,
  scale: number,
  r: number,
  g: number,
  b: number
): void {
  const upper = text.toUpperCase();
  let cursorX = x;
  for (const ch of upper) {
    const glyph = FONT_5X7[ch] ?? FONT_5X7[' '];
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 5; col++) {
        if (glyph[row][col] === '1') {
          fillRect(
            rgba,
            cursorX + col * scale,
            y + row * scale,
            scale,
            scale,
            r,
            g,
            b
          );
        }
      }
    }
    cursorX += 6 * scale;
  }
}

/** Renders a 1080x1350 PNG share card in the Foggy palette with zero external binaries. */
export function renderSharePng(input: {
  headline: string;
  detailLine: string;
  place: string;
  dateLabel: string;
  attribution: string;
}): Buffer {
  const rgba = new Uint8Array(WIDTH * HEIGHT * 4);
  // Fill page background #F6F7F6
  fillRect(rgba, 0, 0, WIDTH, HEIGHT, 0xf6, 0xf7, 0xf6);
  // Card border #E1E4E3 + surface #FFFFFF
  fillRect(rgba, 64, 96, WIDTH - 128, HEIGHT - 192, 0xe1, 0xe4, 0xe3);
  fillRect(rgba, 66, 98, WIDTH - 132, HEIGHT - 196, 0xff, 0xff, 0xff);
  // Lantern accent bar #B45309
  fillRect(rgba, 128, 176, 96, 8, 0xb4, 0x53, 0x09);

  drawText(rgba, input.place.slice(0, 26), 128, 224, 5, 0x6b, 0x75, 0x7d);
  drawText(rgba, input.dateLabel.slice(0, 24), 128, 288, 4, 0x6b, 0x75, 0x7d);

  // Wrap headline at ~18 chars per line at scale 8
  const words = input.headline.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if ((current + ' ' + w).trim().length > 17) {
      if (current) lines.push(current);
      current = w;
    } else {
      current = (current + ' ' + w).trim();
    }
  }
  if (current) lines.push(current);

  lines.slice(0, 4).forEach((line, i) => {
    drawText(rgba, line, 128, 430 + i * 88, 8, 0x10, 0x15, 0x1a);
  });

  drawText(rgba, input.detailLine.slice(0, 32), 128, 860, 4, 0x3c, 0x45, 0x4c);
  fillRect(rgba, 128, 1080, WIDTH - 256, 2, 0xe1, 0xe4, 0xe3);
  drawText(rgba, input.attribution.slice(0, 38), 128, 1136, 3, 0x6b, 0x75, 0x7d);

  // Encode raw PNG scanlines (filter byte 0 per row)
  const stride = WIDTH * 4 + 1;
  const raw = Buffer.alloc(stride * HEIGHT);
  for (let y = 0; y < HEIGHT; y++) {
    raw[y * stride] = 0;
    raw.set(rgba.subarray(y * WIDTH * 4, (y + 1) * WIDTH * 4), y * stride + 1);
  }
  const compressed = deflateSync(raw, { level: 6 });

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(WIDTH, 0);
  ihdr.writeUInt32BE(HEIGHT, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

let s3: S3Client | null = null;

export async function renderAndUploadShareCard(input: {
  watchId: string;
  headline: string;
  detailLine: string;
  place: string;
  dateLabel: string;
  attribution: string;
}): Promise<{ url: string; key: string }> {
  const png = renderSharePng(input);
  const key = `shares/${input.watchId}-${Date.now()}.png`;
  const bucket = process.env.SHARE_BUCKET;
  const cdnBase = process.env.SHARE_CDN_BASE_URL || '';

  if (bucket && process.env.AWS_LAMBDA_FUNCTION_NAME) {
    if (!s3) s3 = new S3Client({ region: process.env.AWS_REGION || 'ap-south-1' });
    await s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: png,
        ContentType: 'image/png',
        CacheControl: 'public, max-age=86400',
      })
    );
    return {
      key,
      url: cdnBase ? `${cdnBase.replace(/\/$/, '')}/${key}` : `/${key}`,
    };
  }

  return {
    key,
    url: `data:image/png;base64,${png.toString('base64')}`,
  };
}
