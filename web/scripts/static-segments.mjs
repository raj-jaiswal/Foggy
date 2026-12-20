import { copyFileSync, readdirSync } from 'node:fs';
import { join, sep } from 'node:path';

// Keep the same Vercel headers when deploying out/ directly.
copyFileSync('vercel.json', join('out', 'vercel.json'));

// On Windows, Next can export nested segment paths while Link requests dotted filenames.
// Keep the original payloads and provide the same bytes at the browser's static URLs.
for (const file of readdirSync('out', { recursive: true })) {
  const parts = file.split(sep);
  const start = parts.findIndex(part => part.startsWith('__next.'));
  if (start < 0 || start === parts.length - 1 || !file.endsWith('.txt')) continue;
  const target = join('out', ...parts.slice(0, start), parts.slice(start).join('.'));
  copyFileSync(join('out', file), target);
}
