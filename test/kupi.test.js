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

test('skutečná struktura kupi.cz (discount_row)', () => {
  const html = `<div class="product--wrap" data-product="37211" data-product-id="37211">
    <div class="product_name wide"><h2><a><strong>Šunka Zvonařka nejvyšší jakosti LE&amp;CO</strong></a></h2></div></div>
  <div class="discount_row log_discount only_discount " data-product="37211" data-shop="1" data-sponzored="false">
    <div class="discounts_shop_image"><a href="/letaky/tesco"><img src="https://img.kupi.cz/kupi/thumbs/loga_shopy/tesco-logo_80.png" alt="Tesco leták"></a></div>
    <span class="discounts_shop_name"><a href="/letaky/tesco"><span> Tesco </span></a></span>
    <strong class="discount_price_value">25,90&nbsp;Kč</strong>
    <div class="discount_amount">&nbsp;/&nbsp;100 g</div><div class="discount_percentage">&ndash;35&nbsp;%</div>
    <div class="discounts_validity  valid_discount"><div class="flex"><div> do úterý 1.&nbsp;12. </div></div></div>
    <a href="/letak/tesco-supermarket-letak-423?page=2&amp;map=1" class="btn">V letáku</a></div>
  <div class="discount_row log_discount" data-product="37211" data-sponzored="true">
    <span class="discounts_shop_name"><a><span>Billa</span></a></span><strong class="discount_price_value">5,00 Kč</strong></div>`;
  const r = parseKupi(html);
  assert.equal(r.strategy, 'fromKupiRows');
  assert.equal(r.offers.length, 1); // sponzorovaná akce se ignoruje
  const o = r.offers[0];
  assert.deepEqual([o.shop, o.price, o.discount, o.amount, o.validTo, o.name], ['Tesco', 25.9, 35, '100 g', 'úterý 1. 12.', 'Šunka Zvonařka nejvyšší jakosti LE&CO']);
  assert.equal(o.url, 'https://www.kupi.cz/letak/tesco-supermarket-letak-423?page=2&map=1');
});

const { matchesQuery, parseAmount } = require('../src/kupi');
test('shoda názvu s hledanou položkou', () => {
  assert.ok(matchesQuery('Máslo Tatra', 'máslo'));
  assert.ok(!matchesQuery('Margarín máslová příchuť Perla', 'máslo'));
  assert.ok(matchesQuery('Mléko polotučné', 'mléko'));
  assert.ok(!matchesQuery('Mléčná čokoláda Milka', 'mléko'));
  assert.ok(!matchesQuery('Šunkový salám', 'šunka'));
  assert.ok(matchesQuery('Rohlík tukový', 'rohlíky'));
  assert.ok(matchesQuery('Toaletní papír 3vrstvý Zewa', 'toaletní papír'));
});
test('balení a cena za jednotku', () => {
  assert.deepEqual(parseAmount('250 g'), { qty: 0.25, unit: 'kg' });
  assert.deepEqual(parseAmount('6x 0.5 l'), { qty: 3, unit: 'l' });
  assert.deepEqual(parseAmount('10 ks'), { qty: 10, unit: 'ks' });
  const best = bestPerShop([
    { shop: 'Albert', price: 259, unit: 'l', unitPrice: 51.8 }, { shop: 'Albert', price: 25.9, unit: 'l', unitPrice: 51.8 },
    { shop: 'Tesco', price: 245.9, unit: 'l', unitPrice: 81.97 }, { shop: 'Tesco', price: 10.9, unit: 'l', unitPrice: 21.8 }]);
  assert.deepEqual(best.map(o => o.shop), ['Tesco', 'Albert']);
});

const { brandOf, summarize, isPostcode } = require('../src/nearby');
test('rozpoznání řetězců z OpenStreetMap', () => {
  assert.equal(brandOf({ brand: 'Lidl' }), 'Lidl');
  assert.equal(brandOf({ name: 'Flop TOP Kolín' }), 'Flop Top');
  assert.equal(brandOf({ name: 'COOP Jednota' }), 'COOP');
  assert.equal(brandOf({ brand: 'Albert Heijn' }), null);
  assert.equal(brandOf({ name: 'Potraviny U Nováků' }), null);
  assert.equal(brandOf({ brand: 'dm' }), 'dm');
  assert.equal(brandOf({ name: 'Žabka' }), 'Žabka');
  assert.ok(isPostcode('280 02') && isPostcode('28002') && !isPostcode('Kolín'));
});
test('nejbližší pobočka a počet poboček', () => {
  const c = { lat: 50.028, lon: 15.2 };
  const r = summarize([
    { tags: { brand: 'Lidl', 'addr:street': 'Polepská' }, lat: 50.03, lon: 15.21 },
    { tags: { brand: 'Lidl' }, center: { lat: 50.06, lon: 15.25 } },
    { tags: { brand: 'Kaufland' }, lat: 50.02, lon: 15.19 },
    { tags: { name: 'Večerka' }, lat: 50.028, lon: 15.2 },
  ], c);
  assert.deepEqual(r.map(s => [s.shop, s.count]), [['Lidl', 2], ['Kaufland', 1]]); // seřazeno podle vzdálenosti
  assert.ok(r[0].km > 0.5 && r[0].km < 1);
  assert.equal(r[0].where, 'Polepská');
});
