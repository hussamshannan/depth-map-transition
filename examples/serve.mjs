// A tiny static server for the demo and the basic example: npm run demo, then open the address it prints.
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.mjs': 'text/javascript', '.jpg': 'image/jpeg', '.png': 'image/png', '.wasm': 'application/wasm' };
const port = Number(process.env.PORT) || 4321;
createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  if (url.pathname === '/') { response.writeHead(302, { location: '/demo/' }).end(); return; }
  let path = normalize(join(root, decodeURIComponent(url.pathname)));
  if (path.endsWith(sep)) path += 'index.html';
  const file = path.startsWith(root) && (await stat(path).catch(() => null));
  if (!file || !file.isFile()) { response.writeHead(404).end('Not found'); return; }
  response.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream', 'content-length': file.size, 'cache-control': 'no-cache' });
  createReadStream(path).pipe(response);
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
