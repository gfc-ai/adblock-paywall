'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { cleanDocument, watchMutations } = require('../src/lib/paywall-cleaner');
const { hideCosmetic, selectorsFor } = require('../src/lib/cosmetic');
const { collectPaywallHints } = require('../src/lib/diagnostics');

function dom(html) {
  return new JSDOM(html).window.document;
}

const article = `
  <article id="story" style="max-height:80px;overflow:hidden;filter:blur(6px)">
    <p>El texto completo del artículo debería leerse sin desenfoque ni corte.</p>
  </article>
  <div id="paywall" class="paywall-overlay" style="position:fixed;z-index:20">
    <p>Suscríbete</p>
    <input type="email" value="secreto@example.com">
  </div>
  <div id="cookie" class="cookie-banner">cookies</div>
`;

test('quita overlays, restaura scroll y desenfoca el artículo', () => {
  const doc = dom('<!DOCTYPE html><html style="overflow:hidden"><body style="overflow:hidden" class="tp-modal-open">' + article + '</body></html>');
  const result = cleanDocument(doc, { hostname: 'example.com', siteRules: {} });
  assert.equal(doc.getElementById('paywall'), null);
  assert.equal(doc.getElementById('cookie'), null);
  assert.ok(result.overlaysRemoved >= 2);
  assert.match(doc.getElementById('story').textContent, /texto completo/);
  assert.equal(doc.getElementById('story').style.filter, 'none');
  assert.equal(doc.getElementById('story').style.maxHeight, 'none');
  assert.equal(doc.documentElement.style.overflow, 'visible');
  assert.equal(doc.body.style.overflow, 'visible');
  assert.equal(doc.body.classList.contains('tp-modal-open'), false);
  assert.ok(result.captured.some((node) => /secreto@example.com/.test(node.outerHTML)));
});

test('aplica la regla del sitio y no la de otro dominio', () => {
  const html = '<!DOCTYPE html><body><div class="site-only-gate">muro</div><p>nota</p></body>';
  const rules = { 'elpais.com': { remove: ['.site-only-gate'] } };
  const onSiteDoc = dom(html);
  const onSite = cleanDocument(onSiteDoc, { hostname: 'www.elpais.com', siteRules: rules });
  const otherDoc = dom(html);
  const other = cleanDocument(otherDoc, { hostname: 'example.com', siteRules: rules });
  assert.deepEqual(onSite.matchedSiteRules, ['elpais.com']);
  assert.equal(onSiteDoc.querySelector('.site-only-gate'), null);
  assert.equal(other.matchedSiteRules.length, 0);
  assert.ok(otherDoc.querySelector('.site-only-gate'));
});

test('no borra el artículo aunque el contenedor se llame paywall', () => {
  const longText = 'palabra '.repeat(80);
  const doc = dom('<!DOCTYPE html><body><div class="paywall"><article>' + longText + '</article></div></body>');
  cleanDocument(doc, { hostname: 'example.com', siteRules: {} });
  assert.ok(doc.querySelector('article'));
  assert.match(doc.body.textContent, /palabra/);
});

test('el observer vuelve a limpiar un overlay insertado después', async () => {
  const doc = dom('<!DOCTYPE html><html><body><article>hola</article></body></html>');
  const run = () => cleanDocument(doc, { hostname: 'example.com', siteRules: {} });
  const watcher = watchMutations(doc, run, 20);
  const overlay = doc.createElement('div');
  overlay.className = 'paywall';
  overlay.textContent = 'suscríbete';
  doc.body.appendChild(overlay);
  await new Promise((resolve) => setTimeout(resolve, 200));
  watcher.disconnect();
  assert.equal(doc.querySelector('.paywall'), null);
});

test('oculta anuncios conocidos sin repetir el conteo', () => {
  const doc = dom('<!DOCTYPE html><body><ins class="adsbygoogle">ad</ins><div class="publicidad">x</div><p>texto</p></body>');
  const selectors = selectorsFor('www.marca.com', ['ins.adsbygoogle'], { 'marca.com': ['.publicidad'] });
  const state = { seen: new WeakSet() };
  assert.equal(hideCosmetic(doc, selectors, state), 2);
  assert.equal(hideCosmetic(doc, selectors, state), 0);
  assert.equal(doc.querySelector('ins').style.display, 'none');
  assert.equal(hideCosmetic(doc, [':::'], state), 0);
});

test('describe overlays que siguen y scripts de proveedores', () => {
  const doc = dom('<!DOCTYPE html><body style="overflow:hidden"><div id="resto" class="meter-wall" style="position:fixed">x</div><script src="https://experience.tinypass.com/x.js"></script></body>');
  const wall = doc.getElementById('resto');
  wall.getBoundingClientRect = () => ({
    x: 0, y: 0, top: 0, left: 0, right: 640, bottom: 360, width: 640, height: 360, toJSON() { return {}; }
  });
  const hints = collectPaywallHints(doc, ['tinypass.com']);
  assert.equal(hints.overflow.body, 'hidden');
  assert.ok(hints.fixedOverlays.some((item) => item.id === 'resto'));
  assert.deepEqual(hints.vendorScripts, ['https://experience.tinypass.com/x.js']);
});
