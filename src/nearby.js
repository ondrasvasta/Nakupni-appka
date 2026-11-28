// Obchody v okolí: PSČ / obec → souřadnice (OpenStreetMap Nominatim)
// → prodejny v okruhu (OpenStreetMap Overpass) → které řetězce máš blízko.
// Pravidla služeb: identifikovat se v User-Agent, max. 1 dotaz za sekundu, výsledky cachovat.

const UA = 'NakupniAppka/1.0 (osobni nakupni seznam)';
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Rozpoznání řetězce z tagů OSM (brand / name / operator). Pořadí je důležité (Flop Top před Flop).
const BRANDS = [
  ['Lidl', /\blidl\b/], ['Kaufland', /\bkaufland\b/], ['Albert', /\balbert\b(?! heijn)/], ['Billa', /\bbilla\b/],
  ['Penny', /\bpenny\b/], ['Tesco', /\btesco\b/], ['Globus', /\bglobus\b/], ['Norma', /\bnorma\b/],
  ['COOP', /\bcoop\b|\bjednota\b|\btempo\b/], ['Makro', /\bmakro\b/], ['Ratio', /\bratio\b/], ['Terno', /\bterno\b/],
  ['Tamda', /\btamda\b/], ['Hruška', /\bhruska\b/], ['Flop Top', /\bflop top\b/], ['Flop', /\bflop\b/],
  ['Trefa', /\btrefa\b/], ['Rossmann', /\brossmann\b/], ['dm', /^dm\b|\bdm drogerie\b|\bdm-drogerie\b/],
  ['Teta', /\bteta\b/], ['Pepco', /\bpepco\b/], ['Action', /^action\b/], ['JIP', /\bjip\b/], ['Žabka', /\bzabka\b/],
  ['Bala', /\bbala\b/], ['CBA', /\bcba\b/], ['ESO MARKET', /\beso\b/], ['Vyplatíse', /\bvyplatise\b/],
];

function brandOf(tags = {}) {
  for (const key of ['brand', 'name', 'operator']) {
    const v = fold(tags[key]);
    if (!v) continue;
    const hit = BRANDS.find(([, re]) => re.test(v));
    if (hit) return hit[0];
  }
  return null;
}

function distanceKm(a, b) {
  const R = 6371, rad = x => x * Math.PI / 180;
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Prodejny z odpovědi Overpass → nejbližší pobočka a počet poboček pro každý řetězec
function summarize(elements, center) {
  const map = {};
  for (const el of elements || []) {
    const shop = brandOf(el.tags);
    const lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon;
    if (!shop || lat == null) continue;
    const km = distanceKm(center, { lat, lon });
    const s = map[shop] ||= { shop, km: Infinity, count: 0 };
    s.count++;
    if (km < s.km) { s.km = km; s.where = [el.tags['addr:street'], el.tags['addr:city']].filter(Boolean).join(', ') || null; }
  }
  return Object.values(map).map(s => ({ ...s, km: Math.round(s.km * 10) / 10 })).sort((a, b) => a.km - b.km);
}

const isPostcode = q => /^\d{3}\s?\d{2}$/.test(q.trim());

async function getJson(url, opts = {}) {
  const res = await fetch(url, { ...opts, headers: { 'User-Agent': UA, 'Accept-Language': 'cs', ...(opts.headers || {}) }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function geocode(q) {
  const p = new URLSearchParams({ format: 'json', limit: '1', countrycodes: 'cz', addressdetails: '1' });
  if (isPostcode(q)) p.set('postalcode', q.replace(/\s/g, '')); else p.set('q', q);
  const [r] = await getJson('https://nominatim.openstreetmap.org/search?' + p);
  if (!r) return null;
  const a = r.address || {};
  const name = a.city || a.town || a.village || a.municipality || a.suburb || r.display_name.split(',')[0];
  return { name, postcode: a.postcode || null, lat: +r.lat, lon: +r.lon };
}

async function shopsAround(center, radiusKm) {
  const r = Math.round(Math.min(Math.max(radiusKm, 1), 30) * 1000);
  const query = `[out:json][timeout:25];nwr["shop"~"^(supermarket|convenience|chemist|discount|department_store|variety_store|wholesale|general)$"](around:${r},${center.lat},${center.lon});out center tags;`;
  let lastErr;
  for (const url of OVERPASS) { // hlavní server bývá přetížený, pak zkusit zrcadlo
    try {
      const d = await getJson(url, { method: 'POST', body: new URLSearchParams({ data: query }) });
      return summarize(d.elements, center);
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

const cache = new Map();
async function nearby(q, radiusKm = 10) {
  const key = fold(q).replace(/\s+/g, ' ').trim() + '|' + radiusKm;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < 7 * 24 * 3600 * 1000) return hit.v; // prodejny se mění pomalu
  const place = await geocode(q);
  if (!place) return { error: 'Místo jsem nenašel. Zkus název obce nebo PSČ (např. 280 02).' };
  const v = { place, radius: radiusKm, shops: await shopsAround(place, radiusKm) };
  cache.set(key, { t: Date.now(), v });
  return v;
}

module.exports = { nearby, brandOf, summarize, distanceKm, isPostcode };
