const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const publicDirectory = path.join(__dirname, 'public');
process.env.APP_URL = process.env.APP_URL || `http://localhost:${process.env.PORT || 3000}`;
const routes = require('./lib/api-router');
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp'
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, process.env.APP_URL || 'http://localhost:3000');
  const handler = routes.get(`${req.method} ${url.pathname}`);
  if (handler) {
    await handler(req, res);
    return;
  }

  if (!['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(405, { allow: 'GET, HEAD', 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Método não permitido.' }));
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400);
    res.end();
    return;
  }

  const relativePath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const file = path.resolve(publicDirectory, relativePath);
  if (!file.startsWith(`${publicDirectory}${path.sep}`) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Não encontrado');
    return;
  }

  res.writeHead(200, {
    'content-type': contentTypes[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'x-content-type-options': 'nosniff'
  });
  if (req.method === 'HEAD') res.end();
  else fs.createReadStream(file).pipe(res);
});

server.listen(Number(process.env.PORT || 3000), '0.0.0.0', () => {
  console.log(`Claquete local em http://localhost:${server.address().port}`);
});
