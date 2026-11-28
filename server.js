// Nákupní appka – jednoduchý server bez závislostí.
// Servíruje frontend z ./public a poskytuje API pro slevové akce.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { fetchKupi, demoDeals } = require('./src/kupi');

const PORT = process.env.PORT || 3000;
const MODE = process.env.DEALS_MODE || 'live'; // live | demo
const CACHE_TTL = 6 * 60 * 60 * 1000; // akce se mění zhruba týdně, 6 h stačí
const PUBLIC = path.join(__dirname, 'public');
const cache = new Map();

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
};

async function getDeals(q) {
  const key = q.toLowerCase().trim();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < CACHE_TTL) return hit.v;
  let v;
  if (MODE === 'demo') v = demoDeals(key);
  else {
    try { v = await fetchKupi(key); }
    catch (e) { v = { error: String(e.message || e), offers: [] }; }
  }
  if (!v.error) cache.set(key, { t: Date.now(), v });
  return v;
}

function json(res, code, data) {
  res.writeHead(code, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');

  if (url.pathname === '/api/deals') {
    const qs = url.searchParams.getAll('q').map(s => s.trim()).filter(Boolean).slice(0, 60);
    const results = {};
    // max 4 dotazy souběžně, ať agregátor nezahltíme
    const queue = [...new Set(qs)];
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (queue.length) { const q = queue.shift(); results[q] = await getDeals(q); }
    }));
    return json(res, 200, { mode: MODE, results });
  }

  let file = path.normalize(path.join(PUBLIC, decodeURIComponent(url.pathname)));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  if (url.pathname === '/' || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(PUBLIC, 'index.html');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

if (require.main === module) {
  server.listen(PORT, () => console.log(`Nákupní appka běží na http://localhost:${PORT} (akce: ${MODE})`));
}
module.exports = server;
