const test = require('node:test');
const assert = require('node:assert');
const { parseKupi, bestPerShop, demoDeals } = require('../src/kupi');

test('JSON-LD nabídky', () => {
  const html = `<script type="application/ld+json">{"@type":"Product","name":"Šunka","offers":[
    {"@type":"Offer","price":"29.90","seller":{"name":"Lidl"}},{"@type":"Offer","price":"34,90","seller":{"name":"Billa"}}]}</script>`;
  const r = parseKupi(html);
  assert.equal(r.strategy, 'fromJsonLd');
  assert.deepEqual(bestPerShop(r.offers).map(o => [o.shop, o.price]), [['Lidl', 29.9], ['Billa', 34.9]]);
});

test('bloky s třídami', () => {
  const html = `<div class="discount_row"><span class="discounts_shop_name">Kaufland</span><strong class="discount_price_value">19,90&nbsp;Kč</strong><div>-40 %</div><span>do 1. 12.</span></div>
  <div class="discount_row"><span class="discounts_shop_name">Penny</span><strong class="discount_price_value">24,90 Kč</strong></div>`;
  const r = parseKupi(html);
  assert.equal(r.strategy, 'fromClassBlocks');
  assert.deepEqual(r.offers.map(o => [o.shop, o.price]), [['Kaufland', 19.9], ['Penny', 24.9]]);
  assert.equal(r.offers[0].discount, 40);
});

test('obecný text – obchod před cenou', () => {
  const html = `<body><p>Šunka výběrová 100 g</p><p>Albert</p><p>39,90 Kč</p><p>Tesco</p><p>44,90 Kč</p></body>`;
  const r = parseKupi(html);
  assert.deepEqual(bestPerShop(r.offers).map(o => [o.shop, o.price]), [['Albert', 39.9], ['Tesco', 44.9]]);
});

test('bez nabídek', () => assert.equal(parseKupi('<p>Nic tu není</p>').offers.length, 0));

test('demo data jsou deterministická', () => assert.deepEqual(demoDeals('chléb'), demoDeals('chléb')));
