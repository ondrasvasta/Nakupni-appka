'use strict';
/* Nákupní seznam – PWA. Data se ukládají v prohlížeči (localStorage). */

// ---------- Obchody: barvy a zkratky pro logo v kolečku ----------
const SHOPS = {
  Lidl: { bg: '#0050aa', fg: '#ffe500', t: 'Lidl', img: 'logos/lidl.png' },
  Kaufland: { bg: '#e10915', fg: '#fff', t: 'K', img: 'logos/kaufland.png' },
  Albert: { bg: '#1e9e3e', fg: '#fff', t: 'A', img: 'logos/albert.png' },
  Billa: { bg: '#ffe500', fg: '#e30613', t: 'Billa', img: 'logos/billa.png' },
  Penny: { bg: '#cd1414', fg: '#fff', t: 'P', img: 'logos/penny.png' },
  Tesco: { bg: '#00539f', fg: '#fff', t: 'T', img: 'logos/tesco.png' },
  Globus: { bg: '#00843d', fg: '#ffd200', t: 'G', img: 'logos/globus.png' },
  Norma: { bg: '#e2001a', fg: '#fff', t: 'N', img: 'logos/norma.png' },
  COOP: { bg: '#f39200', fg: '#fff', t: 'CO', img: 'logos/coop.png' },
  Makro: { bg: '#003d7c', fg: '#ffcc00', t: 'M', img: 'logos/makro.png' },
  Ratio: { bg: '#e4002b', fg: '#fff', t: 'R', img: 'logos/ratio.png' },
  Terno: { bg: '#d6001c', fg: '#fff', t: 'Te', img: 'logos/terno.png' },
  Tamda: { bg: '#0081c6', fg: '#fff', t: 'Ta', img: 'logos/tamda.png' },
  Hruška: { bg: '#8dc63f', fg: '#fff', t: 'H', img: 'logos/hruska.png' },
  Flop: { bg: '#ffd400', fg: '#d0021b', t: 'F', img: 'logos/flop.png' },
  Trefa: { bg: '#e30613', fg: '#fff', t: 'Tr', img: 'logos/trefa.png' },
  Rossmann: { bg: '#c3002f', fg: '#fff', t: 'Ro', img: 'logos/rossmann.png' },
  dm: { bg: '#fff', fg: '#002878', t: 'dm', img: 'logos/dm.png' },
  Teta: { bg: '#e6007e', fg: '#fff', t: 'Te', img: 'logos/teta.png' },
  Pepco: { bg: '#0d2c6c', fg: '#fff', t: 'Pe', img: 'logos/pepco.png' },
  Action: { bg: '#003f88', fg: '#fff', t: 'Ac' },
  JIP: { bg: '#ed1c24', fg: '#fff', t: 'J', img: 'logos/jip.png' },
  Žabka: { bg: '#00843d', fg: '#fff', t: 'Ž', img: 'logos/zabka.png' },
  Bala: { bg: '#e30613', fg: '#fff', t: 'B' },
  CBA: { bg: '#ee1c25', fg: '#fff', t: 'CBA', img: 'logos/cba.png' },
  'Flop Top': { bg: '#fff', fg: '#333', t: 'Fl', img: 'logos/flop-top.png' },
  'ESO MARKET': { bg: '#fff', fg: '#333', t: 'ES', img: 'logos/eso-market.png' },
  'Košík.cz': { bg: '#fff', fg: '#333', t: 'Ko', img: 'logos/kosik-cz.png' },
  Vyplatíse: { bg: '#fff', fg: '#333', t: 'Vy', img: 'logos/vyplatise.png' },
};
const shopStyle = s => SHOPS[s] || { bg: '#666', fg: '#fff', t: String(s || '?').slice(0, 2) };

// ---------- Úložiště ----------
const KEY = 'nakupni-appka-v1';
const S = load();
function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && Array.isArray(d.lists)) return { learned: {}, usage: {}, ...d };
  } catch {}
  return { lists: [], learned: {}, usage: {} };
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} }
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

// ---------- Databáze produktů ----------
let DB = { categories: [], products: [] };
const ICON = {};
const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

function allProducts() {
  const map = new Map();
  for (const p of DB.products) map.set(norm(p.name), { ...p });
  for (const [k, v] of Object.entries(S.learned)) map.set(norm(k), { name: v.name || k, category: v.category, learned: true });
  return [...map.values()];
}

// Odhad kategorie pro položku, která v databázi není (např. „kuřecí řízek“ → maso).
function guessCategory(name) {
  const n = norm(name);
  const prods = allProducts();
  const exact = prods.find(p => norm(p.name) === n);
  if (exact) return exact.category;
  let best = null;
  for (const p of prods) {
    const pn = norm(p.name);
    if (pn.length >= 3 && new RegExp(`(^|\\s)${pn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(n) && (!best || pn.length > norm(best.name).length)) best = p;
  }
  if (best) return best.category;
  const words = n.split(/\s+/).filter(w => w.length >= 4);
  for (const w of words) {
    const stem = w.slice(0, Math.max(4, w.length - 2));
    const p = prods.find(p => norm(p.name).split(/\s+/).some(x => x.startsWith(stem)));
    if (p) return p.category;
  }
  return 'Ostatní';
}

function learn(name, category) {
  const k = norm(name);
  const inDb = DB.products.find(p => norm(p.name) === k);
  if (!inDb || inDb.category !== category) S.learned[k] = { name, category };
  S.usage[k] = (S.usage[k] || 0) + 1;
}

// ---------- Akce (slevy) ----------
// Ceny se aktualizují každé ráno v 6:00, do té doby platí uložené.
const REFRESH_HOUR = 6;
function lastRefresh() {
  const d = new Date(); d.setHours(REFRESH_HOUR, 0, 0, 0);
  if (d > Date.now()) d.setDate(d.getDate() - 1);
  return d.getTime();
}
const dealsCache = (() => { try { return JSON.parse(localStorage.getItem(KEY + '-deals')) || {}; } catch { return {}; } })();
const pending = new Set();
const failed = {}; // při chybě to minutu nezkoušet znovu
let dealsError = null;

// Mé obchody: S.myShops = null znamená všechny obchody
const watched = shop => !S.myShops || S.myShops.includes(shop);
function dealsFor(name) {
  const c = dealsCache[norm(name)];
  return c && c.t >= lastRefresh() ? c.v.filter(o => watched(o.shop)) : null;
}

async function loadDeals(names, force) {
  const need = [...new Set(names.map(norm))].filter(n => (force || (!dealsFor(n) && !(Date.now() - (failed[n] || 0) < 60000))) && !pending.has(n));
  if (!need.length) return;
  need.forEach(n => pending.add(n));
  render();
  try {
    const qs = need.map(n => 'q=' + encodeURIComponent(n)).join('&');
    const r = await fetch('api/deals?' + qs);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const data = await r.json();
    dealsError = null;
    for (const [q, v] of Object.entries(data.results)) {
      if (v.error) { dealsError = 'Akce teď nejdou načíst (' + v.error + ')'; failed[norm(q)] = Date.now(); continue; }
      dealsCache[norm(q)] = { t: Date.now(), v: v.offers || [] };
    }
    try { localStorage.setItem(KEY + '-deals', JSON.stringify(dealsCache)); } catch {}
  } catch (e) {
    dealsError = 'Akce teď nejdou načíst (' + e.message + ')';
    need.forEach(n => failed[n] = Date.now());
  } finally {
    need.forEach(n => pending.delete(n));
    render();
  }
}

// Který obchod je pro seznam nejvýhodnější: nejvíc položek s nejnižší cenou, pak úspora.
// Počítá se z celého seznamu včetně odškrtnutých položek, aby se doporučení během nákupu neměnilo.
function bestShops(list) {
  const score = {};
  for (const it of list.items) {
    const offers = dealsFor(it.name);
    if (!offers || !offers.length) continue;
    offers.forEach((o, idx) => {
      const s = score[o.shop] ||= { shop: o.shop, best: 0, any: 0, total: 0, items: [] };
      s.any++; s.total += o.price * (it.qty || 1); s.items.push(it.name);
      if (idx === 0) s.best++;
    });
  }
  return Object.values(score).sort((a, b) => b.best - a.best || b.any - a.any || a.total - b.total);
}

// ---------- Pomocné ----------
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const kc = v => v.toLocaleString('cs-CZ', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 }) + ' Kč';
const logo = (shop, cls = '') => {
  const st = shopStyle(shop);
  if (st.img) return `<span class="logo img ${cls}" title="${esc(shop)}"><img src="${st.img}" alt="${esc(shop)}"></span>`;
  return `<span class="logo ${cls}" title="${esc(shop)}" style="background:${st.bg};color:${st.fg}">${esc(st.t)}</span>`;
};
const icon = cat => `<img class="ci" src="${ICON[cat] || ICON['Ostatní']}" alt="">`;
const getList = id => S.lists.find(l => l.id === id);
const today = () => { const d = new Date(); return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.`; };

function toast(msg, action, fn) {
  document.querySelectorAll('.toast').forEach(x => x.remove());
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  if (action) {
    const b = document.createElement('button');
    b.className = 'toast-btn'; b.textContent = action;
    b.onclick = () => { t.remove(); fn(); };
    t.appendChild(b);
  }
  document.body.appendChild(t);
  setTimeout(() => t.remove(), action ? 4500 : 2200);
}

function openSheet(html, onMount) {
  $('#sheet').innerHTML = '<div class="grab"></div>' + html;
  $('#sheet').hidden = $('#sheet-backdrop').hidden = false;
  onMount && onMount($('#sheet'));
}
function closeSheet() { $('#sheet').hidden = $('#sheet-backdrop').hidden = true; $('#sheet').innerHTML = ''; }
document.addEventListener('click', e => { if (e.target.id === 'sheet-backdrop') closeSheet(); });

// ---------- Routing ----------
const route = () => (location.hash.slice(1) || '/').split('/').filter(Boolean);
window.addEventListener('hashchange', () => { addQuery = ''; addCat = null; render(); window.scrollTo(0, 0); });
const go = h => { location.hash = h; };

function nav(active) {
  const b = (id, i, t, h) => `<button class="${active === id ? 'on' : ''}" onclick="go('${h}')"><span class="i">${i}</span>${t}</button>`;
  return `<nav class="nav">${b('home', '🏠', 'Domů', '/')}${b('lists', '📋', 'Seznamy', '/seznamy')}${b('deals', '🏷️', 'Akce', '/akce')}${b('shops', '🏪', 'Mé obchody', '/obchody')}</nav>`;
}

function render() {
  const r = route();
  const app = $('#app');
  if (r[0] === 'seznam' && getList(r[1])) app.innerHTML = r[2] === 'pridat' ? viewAdd(getList(r[1])) : viewList(getList(r[1]));
  else if (r[0] === 'seznamy') app.innerHTML = viewAllLists();
  else if (r[0] === 'akce') app.innerHTML = viewDeals();
  else if (r[0] === 'obchody') app.innerHTML = viewShops();
  else app.innerHTML = viewHome();
  const inp = $('#add-input');
  if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
}

// ---------- Domů ----------
function listRow(l) {
  const done = l.items.filter(i => i.done).length;
  return `<div class="list-row">
    <button style="flex:1;text-align:left;min-width:0" onclick="go('/seznam/${l.id}')">
      <span class="name" style="display:block">${esc(l.name)}</span>
    </button>
    <span class="count">${done}/${l.items.length}</span>
    <button class="dots" onclick="listMenu('${l.id}')" aria-label="Možnosti">⋮</button>
  </div>`;
}

function viewHome() {
  const recent = [...S.lists].sort((a, b) => b.updated - a.updated).slice(0, 3);
  // přehled akcí ze všech rozpracovaných seznamů
  const active = S.lists.filter(l => l.items.some(i => !i.done));
  const merged = { items: active.flatMap(l => l.items) };
  const best = bestShops(merged).slice(0, 3);
  return `<header class="top"><h1>Nákupní seznam</h1></header>
  <section class="lists-card">
    ${recent.length ? recent.map(listRow).join('') : '<div class="empty">Zatím nemáš žádný seznam.<br>Vytvoř první tlačítkem níže.</div>'}
    <div class="card-actions">
      <button class="btn grey" onclick="go('/seznamy')">Všechny seznamy <span class="badge">${S.lists.length}</span></button>
      <button class="btn green" onclick="newList()">＋ Nový seznam</button>
    </div>
  </section>
  ${best.length ? `<h3 class="section-title">Kde se ti vyplatí nakoupit</h3>
  <section class="deal-summary">
    ${best.map(s => `<div class="row">${logo(s.shop, 'lg')}<div class="t"><b>${esc(s.shop)}</b><div class="muted">${s.any}× v akci${s.best ? `, ${s.best}× nejlevněji` : ''} · ${esc(s.items.slice(0, 4).join(', '))}${s.items.length > 4 ? '…' : ''}</div></div></div>`).join('')}
  </section>` : ''}
  ${nav('home')}`;
}

function viewAllLists() {
  const all = [...S.lists].sort((a, b) => b.updated - a.updated);
  return `<header class="top"><h1>Seznamy</h1></header>
  <section class="lists-card">
    ${all.length ? all.map(listRow).join('') : '<div class="empty">Žádné seznamy.</div>'}
    <div class="card-actions"><button class="btn green" onclick="newList()">＋ Nový seznam</button></div>
  </section>${nav('lists')}`;
}

function newList() {
  openSheet(`<h3>Nový seznam</h3>
    <form id="nl"><label class="field"><span>Název</span><input type="text" name="n" value="Nový seznam - ${today()}" maxlength="60"></label>
    <div class="actions"><button type="button" class="btn grey" onclick="closeSheet()">Zrušit</button><button class="btn green">Vytvořit</button></div></form>`,
  el => {
    const inp = el.querySelector('input'); inp.focus(); inp.select();
    el.querySelector('form').onsubmit = e => {
      e.preventDefault();
      const l = { id: uid(), name: inp.value.trim() || `Nový seznam - ${today()}`, items: [], created: Date.now(), updated: Date.now() };
      S.lists.push(l); save(); closeSheet(); go('/seznam/' + l.id);
    };
  });
}

function listMenu(id) {
  const l = getList(id);
  openSheet(`<h3>${esc(l.name)}</h3><div class="menu">
    <button onclick="renameList('${id}')">✏️ Přejmenovat</button>
    <button onclick="dupList('${id}')">📄 Duplikovat</button>
    <button onclick="shareList('${id}')">📤 Sdílet jako text</button>
    <button onclick="uncheckAll('${id}')">↩️ Odškrtnout vše</button>
    <button onclick="clearDone('${id}')">🧹 Smazat koupené</button>
    <button class="danger" onclick="delList('${id}')">🗑️ Smazat seznam</button></div>`);
}
function renameList(id) {
  const l = getList(id);
  openSheet(`<h3>Přejmenovat</h3><form><label class="field"><input type="text" value="${esc(l.name)}" maxlength="60"></label>
    <div class="actions"><button type="button" class="btn grey" onclick="closeSheet()">Zrušit</button><button class="btn green">Uložit</button></div></form>`,
  el => { const i = el.querySelector('input'); i.focus(); i.select();
    el.querySelector('form').onsubmit = e => { e.preventDefault(); l.name = i.value.trim() || l.name; l.updated = Date.now(); save(); closeSheet(); render(); }; });
}
function dupList(id) {
  const l = getList(id);
  const c = { ...l, id: uid(), name: l.name + ' (kopie)', items: l.items.map(i => ({ ...i, id: uid(), done: false })), created: Date.now(), updated: Date.now() };
  S.lists.push(c); save(); closeSheet(); render(); toast('Seznam zduplikován');
}
function delList(id) {
  if (!confirm('Opravdu smazat seznam?')) return;
  S.lists = S.lists.filter(l => l.id !== id); save(); closeSheet();
  if (route()[0] === 'seznam') go('/'); else render();
}
function uncheckAll(id) { getList(id).items.forEach(i => i.done = false); touch(id); closeSheet(); }
function clearDone(id) { const l = getList(id); l.items = l.items.filter(i => !i.done); touch(id); closeSheet(); }
async function shareList(id) {
  const l = getList(id);
  const text = l.name + '\n' + l.items.filter(i => !i.done).map(i => `• ${i.name}${i.qty > 1 ? ' ×' + i.qty : ''}`).join('\n');
  closeSheet();
  if (navigator.share) { try { await navigator.share({ title: l.name, text }); } catch {} }
  else { try { await navigator.clipboard.writeText(text); toast('Zkopírováno do schránky'); } catch { alert(text); } }
}
function touch(id) { getList(id).updated = Date.now(); save(); render(); }

// ---------- Detail seznamu ----------
function itemRow(l, it) {
  const offers = !it.done && dealsFor(it.name);
  const loading = !it.done && pending.has(norm(it.name));
  const shops = offers && offers.length ? `<button class="shops" onclick="showOffers('${l.id}','${it.id}')" aria-label="Akce">
      ${offers.slice(0, 3).map((o, i) => logo(o.shop, i === 0 ? 'best' : '')).join('')}</button>` : loading ? '<span class="muted spin">⟳</span>' : '';
  const o0 = offers && offers[0];
  const dealLine = o0 ? `<div class="deal-line">od ${kc(o0.price)}${o0.amount ? ` / ${esc(o0.amount)}` : ''} v ${esc(o0.shop)}${o0.discount ? ` (−${o0.discount} %)` : ''}</div>` : '';
  return `<div class="item-wrap" data-l="${l.id}" data-i="${it.id}"><div class="item-del" aria-hidden="true">🗑️</div><div class="item-ok" aria-hidden="true"></div><div class="item ${it.done ? 'done' : ''}">
    <button class="check" onclick="toggle('${l.id}','${it.id}')" aria-label="Koupeno"></button>
    <button class="body" onclick="editItem('${l.id}','${it.id}')">
      <span class="title">${esc(it.name)}</span>${it.qty > 1 || it.unit ? `<span class="qty">${esc(it.qty)}${it.unit ? ' ' + esc(it.unit) : '×'}</span>` : ''}
      ${it.note ? `<div class="note">${esc(it.note)}</div>` : ''}${dealLine}
    </button>
    ${shops}
    <span class="cat" title="${esc(it.category)}">${icon(it.category)}</span>
  </div></div>`;
}

// Smazání položky (s možností vrátit zpět)
function removeItem(lid, iid) {
  const l = getList(lid), idx = l.items.findIndex(i => i.id === iid);
  if (idx < 0) return;
  const [it] = l.items.splice(idx, 1);
  touch(lid);
  toast(`Smazáno: ${it.name}`, 'Vrátit', () => { l.items.splice(Math.min(idx, l.items.length), 0, it); touch(lid); });
}

// Swipe doleva = smazat položku, swipe doprava = koupeno
let swipe = null, swallowClick = false;
document.addEventListener('pointerdown', e => {
  const el = e.target.closest('.item-wrap > .item');
  if (!el || e.button > 0) return;
  swipe = { el, wrap: el.parentNode, x: e.clientX, y: e.clientY, dx: 0, active: false, id: e.pointerId };
});
document.addEventListener('pointermove', e => {
  if (!swipe || e.pointerId !== swipe.id) return;
  const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
  if (!swipe.active) {
    if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { swipe = null; return; }
    if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
      swipe.active = true; swipe.el.style.transition = 'none';
      try { swipe.el.setPointerCapture(e.pointerId); } catch {}
    } else return;
  }
  swipe.dx = dx;
  const w = swipe.wrap;
  w.classList.toggle('swiping', dx < 0);
  w.classList.toggle('swiping-right', dx > 0);
  // doprava jen o kus (jako v Listonicu), za hranicí se kolečko zaškrtne
  const shown = dx > 0 ? Math.min(dx, w.offsetWidth * 0.4) : dx;
  w.classList.toggle('ok-ready', dx > okThreshold(w));
  swipe.el.style.transform = `translateX(${shown}px)`;
});
function endSwipe(cancel) {
  if (!swipe) return;
  const { el, wrap, dx, active } = swipe;
  swipe = null;
  if (!active) return;
  swallowClick = true; setTimeout(() => swallowClick = false, 50);
  el.style.transition = 'transform .2s ease';
  if (!cancel && dx > okThreshold(wrap)) {
    const [lid, iid] = [wrap.dataset.l, wrap.dataset.i];
    el.style.transform = '';
    setTimeout(() => toggle(lid, iid), 220);
  } else if (!cancel && dx < -Math.min(120, wrap.offsetWidth * 0.3)) {
    el.style.transform = 'translateX(-100%)';
    wrap.style.transition = 'height .2s ease .15s'; wrap.style.height = wrap.offsetHeight + 'px';
    requestAnimationFrame(() => wrap.style.height = '0px');
    setTimeout(() => removeItem(wrap.dataset.l, wrap.dataset.i), 360);
  } else {
    el.style.transform = '';
    setTimeout(() => wrap.classList.remove('swiping', 'swiping-right', 'ok-ready'), 200);
  }
}
const okThreshold = w => Math.min(90, w.offsetWidth * 0.22);
document.addEventListener('pointerup', () => endSwipe(false));
document.addEventListener('pointercancel', () => endSwipe(true));
document.addEventListener('click', e => { if (swallowClick) { e.stopPropagation(); e.preventDefault(); } }, true);

function viewList(l) {
  const todo = l.items.filter(i => !i.done);
  const done = l.items.filter(i => i.done);
  // seřadit podle kategorií jako v obchodě
  const order = DB.categories.map(c => c.name);
  todo.sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category));
  const best = bestShops(l)[0];
  setTimeout(() => loadDeals(l.items.map(i => i.name)), 0);
  return `<header class="top list">
    <button class="icon-btn" onclick="go('/')" aria-label="Zpět">←</button>
    <h2>${esc(l.name)}</h2>
    <button class="icon-btn" onclick="loadDeals(getList('${l.id}').items.map(i=>i.name), true)" title="Obnovit akce">🏷️</button>
    <button class="icon-btn" onclick="listMenu('${l.id}')" aria-label="Možnosti">⋮</button>
  </header>
  ${best && best.best ? `<button class="deal-summary" style="display:block;width:calc(100% - 32px);text-align:left;margin-top:12px" onclick="go('/akce')"><div class="row">${logo(best.shop, 'lg')}<div class="t">Nejvýhodnější je <b>${esc(best.shop)}</b><div class="muted">${best.best} z ${l.items.length} položek tu máš nejlevněji v akci</div></div><span>›</span></div></button>` : ''}
  ${dealsError ? `<div class="muted" style="padding:10px 16px">⚠️ ${esc(dealsError)}</div>` : ''}
  ${!l.items.length ? '<div class="empty" style="padding-top:60px">Seznam je prázdný.<br>Přidej položky tlačítkem „Přidat“.</div>' : ''}
  ${todo.map(i => itemRow(l, i)).join('')}
  ${done.length ? `<div class="done-header"><span>Koupeno (${done.length})</span><button onclick="clearDone('${l.id}')">Smazat</button></div>${done.map(i => itemRow(l, i)).join('')}` : ''}
  <button class="fab" onclick="go('/seznam/${l.id}/pridat')">＋ Přidat</button>
  ${nav('lists')}`;
}

function toggle(lid, iid) { const it = getList(lid).items.find(i => i.id === iid); it.done = !it.done; touch(lid); }

function showOffers(lid, iid) {
  const it = getList(lid).items.find(i => i.id === iid);
  const offers = dealsFor(it.name) || [];
  openSheet(`<h3 class="h-ico"><span class="cat sm">${icon(it.category)}</span> ${esc(it.name)} – akce</h3>
    ${offers.map((o, i) => `<div class="offer">${logo(o.shop, 'lg' + (i === 0 ? ' best' : ''))}
      <div class="t"><b>${esc(o.shop)}</b>${o.name && norm(o.name) !== norm(it.name) ? `<div class="muted">${esc(o.name)}</div>` : ''}
        ${o.amount ? `<div class="muted">${esc(o.amount)}${o.unitPrice ? ` · ${kc(o.unitPrice)}/${esc(o.unit)}` : ''}</div>` : ''}${o.validTo ? `<div class="muted">${/končí|dnes|zítra/i.test(o.validTo) ? esc(o.validTo) : 'platí do ' + esc(o.validTo)}</div>` : ''}</div>
      <span class="p">${kc(o.price)}</span>${o.discount ? `<span class="pct">−${o.discount}%</span>` : ''}</div>`).join('')}
    <p class="muted">Zdroj: kupi.cz. Obchody jsou seřazené podle ceny za kg, litr nebo kus.</p>
    <div class="actions"><a class="btn grey" style="text-decoration:none" target="_blank" rel="noopener" href="https://www.kupi.cz/hledej?f=${encodeURIComponent(it.name)}">Otevřít na kupi.cz</a></div>`);
}

function editItem(lid, iid) {
  const l = getList(lid), it = l.items.find(i => i.id === iid);
  let cat = it.category;
  openSheet(`<form>
    <label class="field"><span>Název</span><input type="text" name="name" value="${esc(it.name)}"></label>
    <div class="field"><span>Množství</span><div class="stepper">
      <button type="button" data-d="-1">−</button><input type="text" name="qty" inputmode="decimal" value="${esc(it.qty || 1)}"><button type="button" data-d="1">＋</button>
      <input type="text" name="unit" placeholder="ks, kg, l…" value="${esc(it.unit || '')}" style="width:110px"></div></div>
    <label class="field"><span>Poznámka</span><input type="text" name="note" value="${esc(it.note || '')}" placeholder="např. značka, gramáž"></label>
    <div class="field"><span>Kategorie (zapamatuji si ji)</span></div>
    <div class="cat-grid">${DB.categories.map(c => `<button type="button" data-cat="${esc(c.name)}" class="${c.name === cat ? 'on' : ''}"><span class="e">${icon(c.name)}</span>${esc(c.name)}</button>`).join('')}</div>
    <div class="actions"><button type="button" class="btn grey" id="del">🗑️ Smazat</button><button class="btn blue">Uložit</button></div>
  </form>`, el => {
    const f = el.querySelector('form');
    el.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { const q = f.qty; q.value = Math.max(1, (parseFloat(String(q.value).replace(',', '.')) || 1) + +b.dataset.d); });
    el.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { cat = b.dataset.cat; el.querySelectorAll('[data-cat]').forEach(x => x.classList.toggle('on', x === b)); });
    el.querySelector('#del').onclick = () => { closeSheet(); removeItem(lid, iid); };
    f.onsubmit = e => {
      e.preventDefault();
      const name = f.name.value.trim() || it.name;
      Object.assign(it, { name, qty: parseFloat(String(f.qty.value).replace(',', '.')) || 1, unit: f.unit.value.trim(), note: f.note.value.trim(), category: cat });
      learn(name, cat); S.usage[norm(name)]--; closeSheet(); touch(lid);
    };
  });
}

// ---------- Přidávání položek ----------
let addQuery = '', addCat = null;
function viewAdd(l) {
  const q = norm(addQuery);
  const inList = new Map(l.items.filter(i => !i.done).map(i => [norm(i.name), i]));
  let prods = allProducts();
  if (q) {
    const wordStart = p => (' ' + norm(p.name)).includes(' ' + q);
    const ws = prods.filter(wordStart);
    prods = (ws.length ? ws : prods.filter(p => norm(p.name).includes(q)))
      .sort((a, b) => (norm(b.name).startsWith(q) - norm(a.name).startsWith(q)) || ((S.usage[norm(b.name)] || 0) - (S.usage[norm(a.name)] || 0)) || a.name.length - b.name.length);
  } else if (addCat) {
    prods = prods.filter(p => p.category === addCat).sort((a, b) => a.name.localeCompare(b.name, 'cs'));
  } else {
    // nejčastěji kupované
    prods = prods.filter(p => S.usage[norm(p.name)]).sort((a, b) => S.usage[norm(b.name)] - S.usage[norm(a.name)]).slice(0, 40);
  }
  const exact = q && prods.some(p => norm(p.name) === q);
  const sugg = p => { const i = inList.get(norm(p.name)); return `<button class="sugg ${i ? 'in' : ''}" onclick="addItem('${l.id}', this.dataset.n, this.dataset.c)" data-n="${esc(p.name)}" data-c="${esc(p.category)}">
      <span class="cat">${icon(p.category)}</span><span class="t">${esc(p.name)}${i && i.qty > 1 ? ` <span class="muted">×${i.qty}</span>` : ''}<span class="c">${esc(p.category)}${p.learned ? ' · zapamatováno' : ''}</span></span><span class="plus">${i ? '✓' : '＋'}</span></button>`; };
  const guessed = q && !exact ? guessCategory(addQuery) : null;
  return `<div class="add-top">
    <button class="icon-btn" onclick="go('/seznam/${l.id}')" aria-label="Hotovo">←</button>
    <input id="add-input" placeholder="Co potřebuješ koupit?" value="${esc(addQuery)}" autocomplete="off" enterkeyhint="done"
      oninput="addQuery=this.value; render()" onkeydown="if(event.key==='Enter'&&this.value.trim()){addItem('${l.id}', this.value.trim()); addQuery=''; render();}">
  </div>
  ${!q ? `<div class="cat-chips"><button class="chip ${!addCat ? 'on' : ''}" onclick="addCat=null;render()">⭐ Časté</button>${DB.categories.map(c => `<button class="chip ${addCat === c.name ? 'on' : ''}" onclick="addCat=this.dataset.c;render()" data-c="${esc(c.name)}">${icon(c.name)} ${esc(c.name)}</button>`).join('')}</div>` : ''}
  ${guessed ? sugg({ name: addQuery.trim(), category: guessed }).replace('class="c">', 'class="c">Nová položka · ') : ''}
  ${prods.slice(0, 80).map(sugg).join('')}
  ${!q && !addCat && !prods.length ? '<div class="empty">Začni psát nebo vyber kategorii.<br>Položky, které přidáváš, si zapamatuji.</div>' : ''}
  <div style="padding:20px 16px"><button class="btn blue" style="width:100%" onclick="go('/seznam/${l.id}')">Hotovo</button></div>`;
}

function addItem(lid, name, category) {
  name = name.trim();
  if (!name) return;
  const l = getList(lid);
  const ex = l.items.find(i => !i.done && norm(i.name) === norm(name));
  if (ex) ex.qty = (ex.qty || 1) + 1;
  else {
    const cat = category || guessCategory(name);
    l.items.unshift({ id: uid(), name, category: cat, qty: 1, done: false });
    learn(name, cat);
  }
  addQuery = '';
  touch(lid);
  toast(ex ? `${name}: ${ex.qty}×` : `Přidáno: ${name}`);
}

// ---------- Přehled akcí ----------
function viewDeals() {
  const active = S.lists.filter(l => l.items.some(i => !i.done));
  const items = active.flatMap(l => l.items.filter(i => !i.done).map(i => ({ ...i, list: l })));
  const allItems = active.flatMap(l => l.items); // pořadí obchodů z celých seznamů
  setTimeout(() => loadDeals(allItems.map(i => i.name)), 0);
  const ranking = bestShops({ items: allItems });
  const withDeals = items.filter(i => (dealsFor(i.name) || []).length);
  return `<header class="top"><h1>Akce</h1><button class="icon-btn" onclick="loadDeals(${esc(JSON.stringify(allItems.map(i => i.name)))}, true)" title="Obnovit">⟳</button></header>
  ${dealsError ? `<div class="muted" style="padding:0 20px 12px">⚠️ ${esc(dealsError)}</div>` : ''}
  ${S.myShops ? `<button class="demo-note" style="display:block;text-align:left;width:calc(100% - 32px)" onclick="go('/obchody')">Ukazuju jen akce z tvých ${S.myShops.length} obchodů. Upravit ›</button>` : ''}
  ${!items.length ? '<div class="empty">Přidej položky do seznamu a já najdu, kde jsou ve slevě.</div>' : ''}
  ${ranking.length ? `<h3 class="section-title">Pořadí obchodů</h3><section class="deal-summary">${ranking.map((s, i) => `<div class="row">${logo(s.shop, 'lg' + (i === 0 ? ' best' : ''))}<div class="t"><b>${esc(s.shop)}</b><div class="muted">${s.best}× nejlevněji · ${s.any}× v akci</div></div></div>`).join('')}</section>` : ''}
  ${withDeals.length ? `<h3 class="section-title">Položky v akci</h3><section class="deal-summary">${withDeals.map(i => { const o = dealsFor(i.name)[0]; return `<button class="row" style="width:100%;text-align:left" onclick="showOffers('${i.list.id}','${i.id}')"><span class="cat">${icon(i.category)}</span><div class="t">${esc(i.name)}<div class="muted">${esc(i.list.name)}</div></div><b>${kc(o.price)}</b>${logo(o.shop, 'best')}</button>`; }).join('')}</section>` : ''}
  ${items.length && pending.size ? '<div class="empty"><span class="spin">⟳</span> Hledám akce…</div>' : ''}
  ${nav('deals')}`;
}

// Převod položek se starými názvy kategorií (např. „Ovoce“ → „Ovoce a zelenina“)
function migrateCategories() {
  const known = new Set(DB.categories.map(c => c.name));
  const fix = (name, cat) => {
    if (known.has(cat)) return cat;
    const exact = DB.products.find(p => norm(p.name) === norm(name));
    return exact ? exact.category : (DB.migrate || {})[cat] || 'Ostatní';
  };
  let changed = false;
  for (const l of S.lists) for (const it of l.items) { const c = fix(it.name, it.category); if (c !== it.category) { it.category = c; changed = true; } }
  for (const v of Object.values(S.learned)) { const c = fix(v.name, v.category); if (c !== v.category) { v.category = c; changed = true; } }
  if (changed) save();
}

// ---------- Mé obchody ----------
const SHOP_GROUPS = [
  ['Supermarkety a diskonty', ['Lidl', 'Kaufland', 'Albert', 'Billa', 'Penny', 'Tesco', 'Globus', 'Norma', 'COOP', 'Makro', 'Ratio', 'Terno', 'Tamda', 'Hruška', 'Flop', 'Flop Top', 'Trefa', 'JIP', 'Žabka', 'Bala', 'CBA', 'ESO MARKET', 'Vyplatíse']],
  ['Drogerie', ['Rossmann', 'dm', 'Teta']],
  ['Online', ['Košík.cz']],
  ['Ostatní', ['Pepco', 'Action']],
];
const ALL_SHOPS = SHOP_GROUPS.flatMap(g => g[1]);

function viewShops() {
  const n = S.myShops ? S.myShops.length : ALL_SHOPS.length;
  const L = S.location;
  const near = L && L.shops ? Object.fromEntries(L.shops.map(x => [x.shop, x])) : null;
  return `<header class="top"><h1>Mé obchody</h1></header>
  <section class="loc-card">
    <form id="loc-form" onsubmit="event.preventDefault(); findNearby(this)">
      <label for="loc-q" class="loc-label">Moje lokalita</label>
      <div class="loc-row"><input id="loc-q" name="q" type="text" placeholder="Obec nebo PSČ, např. Kolín nebo 280 02" value="${esc(L ? L.query : '')}" autocomplete="postal-code" enterkeyhint="search">
        <button class="btn green loc-go" ${locLoading ? 'disabled' : ''}>${locLoading ? '<span class="spin">⟳</span>' : 'Najít'}</button></div>
      <div class="loc-radius">Okruh ${[2, 5, 10, 20].map(r => `<button type="button" class="chip ${(L ? L.radius : 10) === r ? 'on' : ''}" onclick="setRadius(${r})">${r} km</button>`).join('')}</div>
    </form>
    ${locError ? `<p class="loc-msg warn">${esc(locError)}</p>` : ''}
    ${L && L.shops ? `<p class="loc-msg">Do ${L.radius} km od <b>${esc(L.place.name)}</b>${L.place.postcode ? ` (${esc(L.place.postcode)})` : ''} je ${L.shops.length ? `${L.shops.length} ${L.shops.length < 5 ? 'obchody' : 'obchodů'} z kupi.cz` : 'žádný obchod z kupi.cz'}.</p>
      ${L.shops.length ? `<button class="btn blue" style="width:100%" onclick="watchNearby()">Sledovat jen obchody v okolí</button>` : ''}` : ''}
  </section>
  <p class="shops-intro">Vyber obchody, kam chodíš nakupovat. Akce z ostatních obchodů ti nebudu ukazovat.</p>
  <div class="shops-bar"><span class="muted">${S.myShops ? `Sleduješ ${n} z ${ALL_SHOPS.length}` : 'Sleduješ všechny obchody'}</span>
    <span><button class="link-btn" onclick="setAllShops(true)">Vybrat vše</button> · <button class="link-btn" onclick="setAllShops(false)">Zrušit vše</button></span></div>
  ${S.myShops && !S.myShops.length ? '<div class="demo-note warn">Nemáš vybraný žádný obchod, takže neuvidíš žádné akce.</div>' : ''}
  ${SHOP_GROUPS.map(([g, shops]) => `<h3 class="section-title small">${g}</h3><section class="shop-list">
    ${(near ? [...shops].sort((x, y) => (near[x] ? near[x].km : 1e9) - (near[y] ? near[y].km : 1e9)) : shops).map(s => { const on = watched(s); return `<button class="shop-row" role="switch" aria-checked="${on}" onclick="toggleShop(this.dataset.s)" data-s="${esc(s)}">
      ${logo(s, 'lg')}<span class="t">${esc(s)}${near ? `<span class="dist">${near[s] ? `${near[s].km.toLocaleString('cs-CZ')} km${near[s].count > 1 ? ` · ${near[s].count} pobočky` : ''}` : `dál než ${L.radius} km`}</span>` : ''}</span><span class="switch ${on ? 'on' : ''}"></span></button>`; }).join('')}
  </section>`).join('')}
  ${nav('shops')}`;
}
function toggleShop(shop) {
  const cur = S.myShops ? [...S.myShops] : [...ALL_SHOPS];
  const i = cur.indexOf(shop);
  if (i >= 0) cur.splice(i, 1); else cur.push(shop);
  S.myShops = cur.length === ALL_SHOPS.length ? null : cur;
  save(); render();
}
// Lokalita: najde obchody v okolí zadané obce / PSČ (server → OpenStreetMap)
let locLoading = false, locError = null, locRadius = null;
function setRadius(r) {
  locRadius = r;
  if (S.location) { S.location.radius = r; if (S.location.query) return findNearby(null, S.location.query); }
  render();
}
async function findNearby(form, query) {
  const q = (query || form.q.value).trim();
  if (!q) { locError = 'Zadej obec nebo PSČ.'; return render(); }
  const r = locRadius || (S.location && S.location.radius) || 10;
  locLoading = true; locError = null; render();
  try {
    const res = await fetch(`api/nearby?q=${encodeURIComponent(q)}&r=${r}`);
    const d = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    if (!res.ok || d.error) throw new Error(d.error || `HTTP ${res.status}`);
    S.location = { query: q, radius: r, place: d.place, shops: d.shops, t: Date.now() };
    save();
  } catch (e) {
    locError = e.message.startsWith('HTTP') ? `Okolí teď nejde vyhledat (${e.message}).` : e.message;
  } finally { locLoading = false; render(); }
}
function watchNearby() {
  const near = (S.location.shops || []).map(x => x.shop).filter(s => ALL_SHOPS.includes(s));
  S.myShops = near.length === ALL_SHOPS.length ? null : near;
  save(); render(); toast(`Sleduješ ${near.length} obchodů v okolí`);
}
function setAllShops(on) { S.myShops = on ? null : []; save(); render(); }

// ---------- Start ----------
fetch('products.json').then(r => r.json()).then(d => {
  DB = d;
  d.categories.forEach(c => ICON[c.name] = c.icon);
  migrateCategories();
  render();
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
