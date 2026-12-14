// Minimal static file server (Node built-ins only) for local development.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)));
const PORT = Number(process.env.PORT) || 8000;

// Only the files the app needs are served.
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
};

const server = createServer(async (request, response) => {
  try {
    const { pathname } = new URL(request.url, 'http://localhost');
    const requestedPath = pathname === '/' ? 'index.html' : decodeURIComponent(pathname);
    const filePath = resolve(join(PROJECT_ROOT, normalize(requestedPath)));

    // Block path traversal and unsupported file types (e.g. package.json, tests).
    const contentType = MIME_TYPES[extname(filePath)];
    if (!filePath.startsWith(PROJECT_ROOT + sep) || !contentType || filePath.endsWith('.test.js')) {
      response.writeHead(404).end('Not found');
      return;
    }

    const fileContents = await readFile(filePath);
    response.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-cache' }).end(fileContents);
  } catch {
    response.writeHead(404).end('Not found');
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Calculator running at http://localhost:${PORT}`);
});
