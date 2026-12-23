import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname, join, normalize, sep } from 'node:path'; import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../public', import.meta.url)), port = +process.env.PORT || 5173;
const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.bin': 'application/octet-stream' };
createServer(async (q, s) => {
  try { let p = normalize(join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname))); if (p !== root + sep && !p.startsWith(root + sep)) throw 0; if (p.endsWith(sep)) p += 'index.html';
    const b = await readFile(p); s.writeHead(200, { 'content-type': T[extname(p)] || 'application/octet-stream', 'cache-control': 'no-cache' }).end(b);
  } catch { s.writeHead(404).end('Not found'); }
}).listen(port, '127.0.0.1', () => console.log(`Rosin is playing at http://localhost:${port}`));
