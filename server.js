// Nákupní appka – jednoduchý server bez závislostí.
// Servíruje frontend z ./public a poskytuje API pro slevové akce.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { fetchKupi, demoDeals } = require('./src/kupi');
const { nearby } = require('./src/nearby');

const PORT = process.env.PORT || 3000;
const MODE = process.env.DEALS_MODE || 'live'; // live | demo
const REFRESH_HOUR = +(process.env.PRICE_REFRESH_HOUR ?? 6); // každé ráno v 6:00 (Praha)
const CACHE_TTL = 26 * 60 * 60 * 1000; // pojistka, běžně cache obnoví ranní aktualizace
const PUBLIC = path.join(__dirname, 'public');
const DATA = path.join(__dirname, 'data');
const QUERIES_FILE = path.join(DATA, 'queries.json');
const cache = new Map();

// Položky, které uživatelé hledali – ty se každé ráno aktualizují.
let known = {};
try { known = JSON.parse(fs.readFileSync(QUERIES_FILE, 'utf8')); } catch {}
let saveTimer;
function remember(q) {
  known[q] = Date.now();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(QUERIES_FILE, JSON.stringify(known)); } catch (e) { console.error(e); }
  }, 1000);
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
};

async function getDeals(q, force) {
  const key = q.toLowerCase().trim();
  remember(key);
  const hit = cache.get(key);
  if (!force && hit && Date.now() - hit.t < CACHE_TTL && hit.t >= refreshStartedAt) return hit.v;
  let v;
  if (MODE === 'demo') v = demoDeals(key);
  else {
    try { v = await fetchKupi(key); }
    catch (e) { v = { error: String(e.message || e), offers: [] }; }
  }
  if (!v.error) { v.updated = new Date().toISOString(); cache.set(key, { t: Date.now(), v }); }
  return v;
}

// ---- Ranní aktualizace cen ----
const pragueNow = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date()).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: +p.hour };
};
let lastRefreshDate = null, refreshStartedAt = 0;
async function refreshAll() {
  refreshStartedAt = Date.now(); // starší ceny už nevracet
  const month = 30 * 24 * 3600 * 1000;
  for (const [q, t] of Object.entries(known)) if (Date.now() - t > month) delete known[q]; // dlouho nehledané vynechat
  const queue = Object.keys(known);
  console.log(`[${new Date().toISOString()}] Ranní aktualizace cen: ${queue.length} položek`);
  // pomalu, max 2 dotazy souběžně
  await Promise.all(Array.from({ length: 2 }, async () => {
    while (queue.length) {
      const q = queue.shift();
      const t = known[q];
      await getDeals(q, true);
      known[q] = t; // aktualizace se nepočítá jako hledání
      await new Promise(r => setTimeout(r, 500));
    }
  }));
  console.log('Ranní aktualizace hotová.');
}
function checkSchedule() {
  const { date, hour } = pragueNow();
  if (hour >= REFRESH_HOUR && lastRefreshDate !== date) {
    const first = lastRefreshDate === null;
    lastRefreshDate = date;
    if (!first || hour === REFRESH_HOUR) refreshAll().catch(e => console.error(e));
  }
}

function json(res, code, data) {
  res.writeHead(code, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');

  if (url.pathname === '/api/nearby') {
    const q = (url.searchParams.get('q') || '').trim().slice(0, 80);
    const r = Math.min(30, Math.max(1, +url.searchParams.get('r') || 10));
    if (!q) return json(res, 400, { error: 'Zadej obec nebo PSČ.' });
    try { return json(res, 200, await nearby(q, r)); }
    catch (e) { return json(res, 502, { error: `Vyhledání okolí selhalo (${e.message}).` }); }
  }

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
  server.listen(PORT, () => console.log(`Nákupní appka běží na http://localhost:${PORT} (akce: ${MODE}, aktualizace cen denně v ${REFRESH_HOUR}:00)`));
  checkSchedule();
  setInterval(checkSchedule, 60 * 1000);
}
module.exports = { server, refreshAll, pragueNow };
