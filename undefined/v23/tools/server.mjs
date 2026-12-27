// Локальный сервер. Приложение лежит в подпапке, как на GitHub Pages.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
export const BASE = '/iron-budget/';
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
};

// intercept(path, res) может ответить сам (вернуть true) или подменить содержимое (вернуть строку)
export function startServer({ port = 0, intercept } = {}) {
  const server = createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    if (!pathname.startsWith(BASE)) return res.writeHead(404).end();
    const path = pathname.slice(BASE.length) || 'index.html';
    const custom = await intercept?.(path, res);
    if (custom === true) return;
    try {
      const body = custom ?? await readFile(new URL(path, root));
      res.writeHead(200, { 'Content-Type': TYPES[extname(path)] || 'application/octet-stream' }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => {
      resolve({ server, url: `http://localhost:${server.address().port}${BASE}` });
    });
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log((await startServer({ port: 8080 })).url);
}
