const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 4173);
const HOST = '127.0.0.1';
const ROOT = __dirname;
const YAHOO_CHART_URL = 'https://query1.finance.yahoo.com/v8/finance/chart/QQQ?range=1y&interval=1d';

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, headers);
  res.end(body);
}

async function proxyQqqData(res) {
  try {
    const response = await fetch(YAHOO_CHART_URL, {
      headers: {
        'User-Agent': 'Mozilla/5.0 QQQ Dashboard',
        'Accept': 'application/json',
      },
    });

    if (!response.ok) {
      send(res, response.status, JSON.stringify({ error: `Yahoo Finance ${response.status}` }), {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      return;
    }

    const body = await response.text();
    send(res, 200, body, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
  } catch (error) {
    send(res, 502, JSON.stringify({ error: error.message }), {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
  }
}

function serveStatic(req, res) {
  const url = new URL(req.url, `http://${HOST}:${PORT}`);
  const pathname = decodeURIComponent(url.pathname);
  const safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
  const requestedPath = safePath === '/' || safePath === '\\' || safePath === ''
    ? 'index.html'
    : safePath.replace(/^[/\\]+/, '');
  const filePath = path.join(ROOT, requestedPath);

  if (!filePath.startsWith(ROOT)) {
    send(res, 403, 'Forbidden', { 'Content-Type': 'text/plain; charset=utf-8' });
    return;
  }

  fs.readFile(filePath, (error, data) => {
    if (error) {
      send(res, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    send(res, 200, data, {
      'Content-Type': CONTENT_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
  });
}

const server = http.createServer((req, res) => {
  if (req.url.startsWith('/api/qqq')) {
    proxyQqqData(res);
    return;
  }

  serveStatic(req, res);
});

server.listen(PORT, HOST, () => {
  console.log(`QQQ dashboard running at http://${HOST}:${PORT}/`);
});
