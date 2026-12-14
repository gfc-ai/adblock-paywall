'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { cleanDocument, watchMutations } = require('../src/lib/paywall-cleaner');

function dom(html) {
  return new JSDOM(html).window.document;
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const STORE = '<!DOCTYPE html><html><head><style>html,body{overflow:hidden}</style></head>' +
  '<body class="faas-home-page">' +
  '<main>' +
  Array.from({ length: 8 }, (_, i) => '<div class="product" hidden><p>Descripción oculta del producto ' + i + ' que ya forma parte de la ficha y no es un muro de pago.</p><p>Más texto de la ficha para que el bloque parezca contenido real de la tienda.</p></div>').join('') +
  '</main>' +
  Array.from({ length: 4 }, (_, i) => '<article class="card" hidden><p>Tarjeta de producto ' + i + ' con un párrafo largo que la tienda mantiene plegado hasta que el comprador lo abre.</p></article>').join('') +
  '</body></html>';

test('una tienda sin señales no revela párrafos ni deja el observer activo', async () => {
  const doc = dom(STORE);
  const result = cleanDocument(doc, { hostname: 'es.aliexpress.com', siteRules: {} });
  assert.deepEqual(result.paywallSignals, []);
  assert.equal(result.revealedHiddenParagraphs, 0);
  assert.equal(doc.querySelectorAll('.product[hidden]').length, 8);
  assert.equal(doc.querySelectorAll('article[hidden]').length, 4);
  assert.equal(doc.documentElement.style.overflow, '');
  assert.equal(doc.body.style.overflow, '');
  let calls = 0;
  const watcher = watchMutations(doc, () => {
    calls += 1;
    return cleanDocument(doc, { hostname: 'es.aliexpress.com', siteRules: {} });
  }, 10, { idleMs: 40, maxMs: 40 });
  await wait(90);
  assert.equal(watcher.active(), false);
  doc.body.appendChild(doc.createElement('div'));
  await wait(40);
  assert.equal(calls, 0);
  watcher.disconnect();
});

test('una página sin señales apaga el observer al cumplirse el plazo', async () => {
  const doc = dom('<!DOCTYPE html><html><head><style>html{overflow:hidden}</style></head><body><div id="app"></div></body></html>');
  const result = cleanDocument(doc, { hostname: 'gemini.google.com', siteRules: {} });
  assert.deepEqual(result.paywallSignals, []);
  assert.equal(result.revealedHiddenParagraphs, 0);
  assert.equal(doc.documentElement.style.overflow, '');
  let calls = 0;
  const watcher = watchMutations(doc, () => {
    calls += 1;
    return { overlaysRemoved: 0, revealedHiddenParagraphs: 0, paywallSignals: [], matchedSiteRules: [] };
  }, 10, { idleMs: 30, maxMs: 30 });
  assert.equal(watcher.active(), true);
  await wait(70);
  assert.equal(watcher.active(), false);
  doc.getElementById('app').textContent = 'nuevo mensaje';
  await wait(40);
  assert.equal(calls, 0);
});
