import { createServer } from 'node:http';
import { handler } from '../lambda/api/index.ts';

const origin = 'http://127.0.0.1:3100';
const base = 'http://127.0.0.1:3101';
process.env.DATA_MODE ??= 'fixtures';

createServer(async (req, res) => {
  res.setHeader('Vary', 'Origin');
  if (req.headers.origin !== undefined && req.headers.origin !== origin) {
    res.writeHead(403, { 'content-type': 'application/json' }).end(JSON.stringify({
      ok: false, error: { code: 'FORBIDDEN', message: 'Origin denied', retryable: false },
    }));
    return;
  }
  if (req.headers.origin === origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }

  const url = new URL(base + req.url);
  const result = await handler({
    routeKey: `${req.method} ${url.pathname}`,
    queryStringParameters: Object.fromEntries(url.searchParams),
  });
  res.writeHead(result.statusCode, result.headers).end(result.body);
}).listen(3101, '127.0.0.1', () => console.log(`Foggy API listening on ${base}`));
