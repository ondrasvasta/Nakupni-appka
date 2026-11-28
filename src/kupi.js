// Scraper slevových akcí z agregátoru kupi.cz.
// Stránka se parsuje několika nezávislými strategiemi (JSON-LD, známé CSS třídy,
// obecná heuristika "obchod + cena"), aby přežil drobné změny v HTML.

const SHOPS = [
  'Albert', 'Billa', 'Lidl', 'Kaufland', 'Penny', 'Tesco', 'Globus', 'Norma',
  'COOP', 'Makro', 'Ratio', 'Terno', 'Tamda', 'Hruška', 'Flop', 'Trefa',
  'Rossmann', 'dm', 'Teta', 'Pepco', 'Action', 'JIP', 'Žabka', 'Bala', 'CBA',
];

const SHOP_RE = new RegExp(
  `(?:^|[^\\p{L}])(${SHOPS.map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?=$|[^\\p{L}])`,
  'giu'
);
const PRICE_RE = /(\d{1,5}(?:[  ]\d{3})*(?:[,.]\d{1,2})?)\s*(?:,-\s*)?(?:Kč|,-)/g;

function normShop(name) {
  if (!name) return null;
  const n = name.trim().toLowerCase();
  return SHOPS.find(s => s.toLowerCase() === n || n.startsWith(s.toLowerCase())) || null;
}

function parsePrice(str) {
  if (str == null) return null;
  const v = parseFloat(String(str).replace(/[\s ]/g, '').replace(',', '.'));
  return Number.isFinite(v) && v > 0 && v < 100000 ? v : null;
}

function decodeEntities(s) {
  return s
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d));
}

function stripTags(html) {
  return decodeEntities(html.replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

// 0) Přesný parser struktury kupi.cz (řádky .discount_row v blocích produktů)
function fromKupiRows(html) {
  const names = {};
  const prodRe = /data-product-id="(\d+)"[\s\S]{0,3000}?<div class="product_name[^"]*">[\s\S]*?<strong>([\s\S]*?)<\/strong>/g;
  let m;
  while ((m = prodRe.exec(html))) if (!names[m[1]]) names[m[1]] = stripTags(m[2]);
  const out = [];
  const parts = html.split(/<div class="discount_row\b/).slice(1);
  for (const part of parts) {
    const row = part.slice(0, 12000);
    const attr = k => (row.match(new RegExp(`data-${k}="([^"]*)"`)) || [])[1];
    if (attr('sponzored') === 'true') continue;
    const validity = row.match(/class="discounts_validity\s+([^"]*)"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/);
    if (validity && !/valid_discount/.test(validity[1])) continue; // jen akce platné teď
    const shopRaw = stripTags((row.match(/class="discounts_shop_name"[^>]*>([\s\S]*?)<\/span>\s*<\/a>/) || [])[1] || '')
      || ((row.match(/<img[^>]+alt="([^"]+?) leták"/) || [])[1] || '');
    const price = parsePrice(stripTags((row.match(/class="discount_price_value"[^>]*>([\s\S]*?)<\//) || [])[1] || '').replace(/Kč/, ''));
    if (!shopRaw || !price) continue;
    const pct = stripTags((row.match(/class="discount_percentage"[^>]*>([\s\S]*?)<\//) || [])[1] || '').match(/(\d+)/);
    const amount = stripTags((row.match(/class="discount_amount"[^>]*>([\s\S]*?)<\//) || [])[1] || '').replace(/^\/\s*/, '');
    const valid = validity ? stripTags(validity[2]).replace(/^do\s+/i, '') : null;
    const leaflet = (row.match(/href="(\/letak\/[^"]+)"/) || [])[1];
    const logo = (row.match(/<img[^>]+src="(https:\/\/img\.kupi\.cz\/[^"]*loga_shopy[^"]+)"/) || [])[1] || null;
    out.push({
      shop: normShop(shopRaw) || shopRaw.trim(), price, discount: pct ? +pct[1] : null,
      name: names[attr('product')] || null, amount: amount || null, validTo: valid,
      url: leaflet ? 'https://www.kupi.cz' + decodeEntities(leaflet) : null, logo,
    });
  }
  return out;
}

// 1) JSON-LD (schema.org Product / Offer)
function fromJsonLd(html) {
  const out = [];
  const re = /<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    let data;
    try { data = JSON.parse(m[1]); } catch { continue; }
    const walk = (node, ctxName) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) return node.forEach(n => walk(n, ctxName));
      const name = node.name || ctxName;
      const type = [].concat(node['@type'] || []);
      if (type.includes('Offer')) {
        const shop = normShop(node.seller?.name || node.offeredBy?.name || '');
        const price = parsePrice(node.price ?? node.lowPrice);
        if (shop && price) out.push({ shop, price, name: ctxName || name, validTo: node.priceValidUntil || null, url: node.url || null });
      }
      for (const k of Object.keys(node)) if (typeof node[k] === 'object') walk(node[k], type.includes('Product') ? name : ctxName);
    };
    walk(data);
  }
  return out;
}

// 2) Bloky podle tříd typických pro kupi.cz (discount / shop / price)
function fromClassBlocks(html) {
  const out = [];
  const blockRe = /<(div|li|article|tr)[^>]+class="[^"]*\b(?:discount_row|discounts_row|log_discount|group_discounts|discount-item|offer)\b[^"]*"[^>]*>([\s\S]*?)(?=<\1[^>]+class="[^"]*\b(?:discount_row|discounts_row|log_discount|group_discounts|discount-item|offer)\b|$)/gi;
  let m;
  while ((m = blockRe.exec(html))) {
    const block = m[2].slice(0, 6000);
    const shopM = block.match(/class="[^"]*shop[^"]*"[^>]*>([\s\S]*?)</i) || block.match(/alt="([^"]+)"/i);
    const priceM = block.match(/class="[^"]*price[^"]*"[^>]*>([\s\S]*?)<\/(?:strong|span|div|b)>/i);
    const shop = normShop(shopM && stripTags(shopM[1])) || firstShop(stripTags(block));
    const price = priceM && parsePrice((stripTags(priceM[1]).match(/\d[\d\s ]*(?:[,.]\d{1,2})?/) || [])[0]);
    if (shop && price) out.push({ shop, price, ...extras(stripTags(block)) });
  }
  return out;
}

function firstShop(text) {
  SHOP_RE.lastIndex = 0;
  const m = SHOP_RE.exec(text);
  return m ? normShop(m[1]) : null;
}

function extras(text) {
  const pct = text.match(/-\s?(\d{1,2})\s?%/);
  const valid = text.match(/(?:do|platí do|–|-)\s*(\d{1,2}\.\s?\d{1,2}\.(?:\s?\d{2,4})?)/);
  return { discount: pct ? +pct[1] : null, validTo: valid ? valid[1].replace(/\s/g, '') : null };
}

// 3) Obecná heuristika nad textem: ke každé ceně najdi nejbližší předchozí obchod.
function fromText(html) {
  const body = html.replace(/<head[\s\S]*?<\/head>/i, '');
  const text = stripTags(body);
  const shops = [];
  SHOP_RE.lastIndex = 0;
  let m;
  while ((m = SHOP_RE.exec(text))) shops.push({ i: m.index, shop: normShop(m[1]) });
  const out = [];
  PRICE_RE.lastIndex = 0;
  while ((m = PRICE_RE.exec(text))) {
    const price = parsePrice(m[1]);
    if (!price) continue;
    // obchod v okolí 250 znaků před cenou nebo 80 za ní
    let best = null, dist = Infinity;
    for (const s of shops) {
      const d = s.i <= m.index ? m.index - s.i : (s.i - m.index) * 3;
      if (d < dist && (s.i <= m.index ? d < 250 : s.i - m.index < 80)) { dist = d; best = s; }
    }
    if (best) out.push({ shop: best.shop, price, ...extras(text.slice(Math.max(0, m.index - 120), m.index + 60)) });
  }
  return out;
}

function parseKupi(html) {
  for (const strategy of [fromKupiRows, fromJsonLd, fromClassBlocks, fromText]) {
    const res = strategy(html);
    if (res.length) return { strategy: strategy.name, offers: res };
  }
  return { strategy: null, offers: [] };
}

// Nejlepší (nejnižší) nabídka pro každý obchod, seřazeno od nejlevnější.
function bestPerShop(offers) {
  const map = new Map();
  for (const o of offers) {
    const cur = map.get(o.shop);
    if (!cur || o.price < cur.price) map.set(o.shop, o);
  }
  return [...map.values()].sort((a, b) => a.price - b.price);
}

function slug(q) {
  return q.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

async function fetchKupi(query) {
  const urls = [
    `https://www.kupi.cz/hledej?f=${encodeURIComponent(query)}`,
    `https://www.kupi.cz/sleva/${slug(query)}`,
  ];
  let lastErr;
  for (const url of urls) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; NakupniAppka/1.0)',
          'Accept-Language': 'cs-CZ,cs;q=0.9',
        },
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) { lastErr = new Error(`HTTP ${res.status}`); continue; }
      const { offers, strategy } = parseKupi(await res.text());
      if (offers.length) return { source: url, strategy, offers: bestPerShop(offers) };
    } catch (e) { lastErr = e; }
  }
  if (lastErr) throw lastErr;
  return { source: urls[0], strategy: null, offers: [] };
}

// Deterministická demo data (pro offline vývoj: DEALS_MODE=demo)
function demoDeals(query) {
  let h = 0;
  for (const c of query) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  if (h % 4 === 0) return { source: 'demo', strategy: 'demo', offers: [] };
  const pool = ['Lidl', 'Kaufland', 'Albert', 'Billa', 'Penny', 'Tesco', 'Globus'];
  const base = 15 + (h % 120);
  const n = 1 + (h % 3);
  const offers = [];
  for (let i = 0; i < n; i++) {
    const shop = pool[(h >>> (i * 3)) % pool.length];
    if (offers.some(o => o.shop === shop)) continue;
    const discount = 15 + ((h >>> (i * 2)) % 40);
    offers.push({ shop, name: query, price: Math.round(base * (1 - discount / 100) * 10) / 10 + 0.9, discount, validTo: '1.12.' });
  }
  return { source: 'demo', strategy: 'demo', offers: bestPerShop(offers) };
}

module.exports = { parseKupi, bestPerShop, fetchKupi, demoDeals, SHOPS };
