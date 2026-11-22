import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, extname } from 'node:path';

const root = fileURLToPath(new URL('.', import.meta.url));
export function createServer() {
  return http.createServer(async (req, res) => {
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self' 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'; frame-ancestors 'none'");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    try {
      const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      const allowed = path === '/' || /^\/(src|web)\/[\w-]+\.(mjs|html)$/.test(path) || path === '/node_modules/papaparse/papaparse.min.js';
      if (req.method !== 'GET' || !allowed) { res.writeHead(404); res.end('Not found'); return; }
      const file = resolve(root, '.' + (path === '/' ? '/web/index.html' : path));
      const body = await readFile(file);
      res.setHeader('Content-Type', extname(file) === '.html' ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8');
      res.end(body);
    } catch { res.writeHead(404); res.end('Not found'); }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 4173);
  createServer().listen(port, '127.0.0.1', () => console.log(`Local test page: http://127.0.0.1:${port}`));
}
