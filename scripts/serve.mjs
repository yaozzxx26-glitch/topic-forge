#!/usr/bin/env node
/**
 * Zero-dependency static server for local development.
 *
 * The browser needs `fetch('./data/...')` to work, which means a real HTTP
 * origin — opening `index.html` from disk is not enough. Node's http module is
 * all this needs, so nothing gets added to package.json.
 */

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

const MIME = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.jsonl', 'application/jsonl; charset=utf-8'],
  ['.csv', 'text/csv; charset=utf-8'],
  ['.md', 'text/markdown; charset=utf-8'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.ico', 'image/x-icon'],
]);

function parseArgs(argv) {
  const options = { port: 4174, host: '127.0.0.1', help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--port' || arg === '-p') options.port = Number(argv[++index]) || options.port;
    else if (arg === '--host') options.host = argv[++index] || options.host;
  }
  return options;
}

const HELP = `Topic Forge 本地预览

  node scripts/serve.mjs [--port 4174] [--host 127.0.0.1]

  --port, -p   端口，默认 4174
  --host       监听地址，默认 127.0.0.1
  --help, -h   显示这段说明
`;

/** Resolve a URL path inside ROOT, refusing anything that escapes it. */
function resolvePath(urlPath) {
  const decoded = decodeURIComponent(urlPath.split('?')[0].split('#')[0]);
  const relative = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const full = normalize(join(ROOT, relative));
  if (full !== ROOT && !full.startsWith(ROOT + sep)) return null;
  return full;
}

function createHandler() {
  return async (request, response) => {
    const started = process.hrtime.bigint();
    const withTiming = (status, body, headers = {}) => {
      response.writeHead(status, headers);
      if (request.method !== 'HEAD') response.end(body);
      else response.end();
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      console.log(`${status} ${request.method} ${request.url} ${ms.toFixed(1)}ms`);
    };

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      withTiming(405, 'Method Not Allowed', { 'content-type': 'text/plain; charset=utf-8' });
      return;
    }

    const full = resolvePath(request.url ?? '/');
    if (full === null) {
      withTiming(403, 'Forbidden', { 'content-type': 'text/plain; charset=utf-8' });
      return;
    }

    try {
      const body = await readFile(full);
      const type = MIME.get(extname(full).toLowerCase()) ?? 'application/octet-stream';
      withTiming(200, body, {
        'content-type': type,
        'cache-control': 'no-cache',
        'content-length': body.length,
      });
    } catch (error) {
      const status = error?.code === 'EISDIR' || error?.code === 'ENOENT' ? 404 : 500;
      withTiming(status, status === 404 ? 'Not Found' : 'Internal Server Error', {
        'content-type': 'text/plain; charset=utf-8',
      });
    }
  };
}

const options = parseArgs(process.argv.slice(2));

if (options.help) {
  console.log(HELP);
  process.exit(0);
}

const server = createServer(createHandler());

server.on('error', (error) => {
  if (error?.code === 'EADDRINUSE') {
    console.error(`端口 ${options.port} 已被占用，换一个：node scripts/serve.mjs --port 4175`);
    process.exit(1);
  }
  throw error;
});

server.listen(options.port, options.host, () => {
  console.log(`Topic Forge 已启动：http://${options.host}:${options.port}/`);
  console.log(`静态根目录：${ROOT}`);
  console.log('按 Ctrl+C 停止。');
});
