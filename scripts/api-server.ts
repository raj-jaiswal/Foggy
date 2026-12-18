import { createServer } from 'node:http';
import { route } from '../lambda/api/index.ts';
import { configuredStore } from '../lambda/storage/dynamoWatchStore.ts';
import { MemoryWatchStore } from '../lambda/storage/watchStore.ts';

const store = process.env.TABLE_NAME === undefined
  ? new MemoryWatchStore() : configuredStore(process.env.TABLE_NAME);

const origin = 'http://127.0.0.1:3100';
const base = 'http://127.0.0.1:3101';


export const server = createServer(async (req, res) => {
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
  let body = '';
  const match = /^\/watches\/([^/]+)(?:\/(switch|recheck))?$/.exec(url.pathname);
  const watches = url.pathname === '/watches';
  const settings = url.pathname === '/settings';
  if (settings || watches || match || url.pathname === '/connection/evaluate') {
    const method = req.headers['access-control-request-method'];
    if (req.method === 'OPTIONS' && req.headers.origin === origin &&
        ((method === 'POST' && (!match || match[2]) && !settings) || (method === 'GET' && (settings || watches || (match && !match[2]))) ||
         (method === 'PUT' && settings) || (method === 'DELETE' && (watches || settings)))) {
      res.writeHead(204, {
        'Access-Control-Allow-Methods': method,
        'Access-Control-Allow-Headers': settings || watches || match ? 'Content-Type, x-device-id' : 'Content-Type',
      }).end();
      return;
    }
    if (req.method === 'POST' || req.method === 'PUT') {
      req.setEncoding('utf8');
      try {
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 16384) {
            res.writeHead(413, {'content-type':'application/json'}).end(JSON.stringify({
              ok:false, error:{code:'BAD_INPUT',message:'Request too large.',retryable:false},
            }));
            return;
          }
        }
      } catch {
        res.destroy();
        return;
      }
    }
  }
  const result = await route({
    headers: { 'x-device-id': typeof req.headers['x-device-id'] === 'string' ? req.headers['x-device-id'] : undefined },
    pathParameters: match ? { id:match[1] } : undefined,
    body,
    routeKey: `${req.method} ${match ? `/watches/{id}${match[2] ? `/${match[2]}` : ''}` : url.pathname}`,
    queryStringParameters: Object.fromEntries(url.searchParams),
  }, store);
  res.writeHead(result.statusCode, result.headers).end(result.body);
});
