// A tiny static server for the built dashboard, so the page can be opened at a desktop and a phone size.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = normalize(process.env.SERVE_ROOT ?? fileURLToPath(new URL('./out', import.meta.url)));
const port = Number(process.env.PORT ?? process.argv[process.argv.indexOf('--port') + 1] ?? 8099);
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg' };

createServer(async (req, res) => {
  try {
    const url = decodeURIComponent((req.url ?? '/').split('?')[0]);
    if (url === '/' || url === '') { res.writeHead(302, { location: '/dashboard/index.html' }).end(); return; }
    const target = join(root, url);
    if (!target.startsWith(root)) { res.writeHead(403).end('no'); return; }
    const info = await stat(target);
    const file = info.isDirectory() ? join(target, 'index.html') : target;
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`radar on http://127.0.0.1:${port}`));
