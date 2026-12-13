'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { cleanDocument, watchMutations } = require('../src/lib/paywall-cleaner');
const { collectPaywallHints } = require('../src/lib/diagnostics');
const { hideCosmetic, selectorsFor } = require('../src/lib/cosmetic');

const root = path.join(__dirname, '..');
const siteRules = JSON.parse(fs.readFileSync(path.join(root, 'data', 'paywall-sites.json'), 'utf8'));
const cosmeticSites = JSON.parse(fs.readFileSync(path.join(root, 'data', 'cosmetic-sites.json'), 'utf8'));
const cosmeticGeneric = JSON.parse(fs.readFileSync(path.join(root, 'data', 'cosmetic-generic.json'), 'utf8'));

function fixture(name) {
  return fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
}

function dom(html) {
  return new JSDOM(html).window.document;
}

function setBox(el, width, height) {
  el.getBoundingClientRect = function () {
    return {
      x: 0, y: 0, top: 0, left: 0, right: width, bottom: height, width: width, height: height,
      toJSON: function () { return {}; }
    };
  };
}

function cleanEspanol(html, hostname) {
  const doc = dom(html);
  const result = cleanDocument(doc, { hostname: hostname, siteRules: siteRules });
  return { doc: doc, result: result };
}

test('El Español /invertia/opinion/ revela el texto y quita Didomi', () => {
  const { doc, result } = cleanEspanol(fixture('elespanol-invertia-opinion.html'), 'www.elespanol.com');
  const hidden = doc.querySelector('.content-not-granted-paywall');
  assert.ok(hidden);
  assert.equal(hidden.style.getPropertyValue('display'), 'block');
  assert.equal(hidden.style.getPropertyPriority('display'), 'important');
  assert.equal(hidden.style.visibility, 'visible');
  assert.equal(hidden.style.maxHeight, 'none');
  assert.equal(hidden.style.overflow, 'visible');
  assert.equal(hidden.style.filter, 'none');
  assert.equal(hidden.style.getPropertyValue('mask'), 'none');
  assert.match(doc.getElementById('paragraph_2').textContent, /expolio y despilfarro/);
  assert.match(doc.getElementById('paragraph_3').textContent, /ingresos tributarios/);
  assert.equal(doc.getElementById('paragraph_2').style.display, 'block');
  assert.equal(doc.body.classList.contains('closed-content'), false);
  assert.equal(doc.getElementById('fbody').getAttribute('data-user-access'), 'true');
  assert.equal(doc.querySelector('.full-suscriptor-container'), null);
  assert.equal(doc.getElementById('didomi-host'), null);
  assert.equal(result.captured.some((node) => /content-not-granted-paywall/.test(node.className || '')), false);
  assert.deepEqual(result.matchedSiteRules, ['elespanol.com']);
  const hints = collectPaywallHints(doc, []);
  setBox(hidden, 700, 900);
  const hintsSized = collectPaywallHints(doc, []);
  assert.equal(hints.fixedOverlays.some((item) => /not-granted/.test(item.className)), false);
  assert.equal(hintsSized.fixedOverlays.some((item) => /not-granted/.test(item.className)), false);
});

test('El Español /reportajes/ muestra el texto, oculta el teaser y los anuncios', () => {
  const { doc, result } = cleanEspanol(fixture('elespanol-reportajes.html'), 'www.elespanol.com');
  assert.match(doc.getElementById('paragraph_2').textContent, /recogiendo papeles/);
  assert.match(doc.getElementById('paragraph_3').textContent, /noche del 29-N/);
  assert.equal(doc.querySelector('.content-not-granted-paywall').style.display, 'block');
  assert.equal(doc.querySelector('.full-suscriptor-container'), null);
  assert.equal(doc.body.classList.contains('closed-content'), false);
  assert.equal(doc.getElementById('fbody').getAttribute('data-user-access'), 'true');
  assert.equal(doc.getElementById('paragraph_1').style.getPropertyValue('-webkit-line-clamp'), 'unset');
  assert.deepEqual(result.matchedSiteRules, ['elespanol.com']);
  const selectors = selectorsFor('www.elespanol.com', cosmeticGeneric.selectors, cosmeticSites);
  const hidden = hideCosmetic(doc, selectors, { seen: new WeakSet() });
  assert.ok(hidden >= 2);
  assert.equal(doc.querySelector('.article-adv').style.display, 'none');
  assert.equal(doc.getElementById('taboola-mid-article-organic-thumbnail').style.display, 'none');
  assert.match(doc.getElementById('paragraph_2').textContent, /recogiendo papeles/);
});

test('la misma regla vale para un subdominio de elespanol.com', () => {
  const { doc, result } = cleanEspanol(fixture('elespanol-invertia-opinion.html'), 'invertia.elespanol.com');
  assert.deepEqual(result.matchedSiteRules, ['elespanol.com']);
  assert.match(doc.getElementById('paragraph_2').textContent, /expolio/);
  const selectors = selectorsFor('invertia.elespanol.com', [], cosmeticSites);
  hideCosmetic(doc, selectors, { seen: new WeakSet() });
  assert.equal(doc.querySelector('[data-video-adv="exco"]').style.display, 'none');
  assert.equal(doc.querySelector('.article-body__adv').style.display, 'none');
});

test('un bloque premium-content con párrafos se revela y un muro corto se quita', () => {
  const html = '<!DOCTYPE html><body>' +
    '<div class="premium-content"><p>' + ('palabra '.repeat(40)) + '</p><p>Sigue el relato del artículo con otro párrafo largo.</p></div>' +
    '<div class="paywall-content"><p>Suscríbete</p></div>' +
    '<div class="paywall">Suscríbete para continuar</div>' +
    '</body>';
  const doc = dom(html);
  const result = cleanDocument(doc, { hostname: 'example.org', siteRules: {} });
  const kept = doc.querySelector('.premium-content');
  assert.ok(kept);
  assert.equal(kept.style.display, 'block');
  assert.equal(kept.style.visibility, 'visible');
  assert.match(kept.textContent, /palabra/);
  assert.equal(doc.querySelector('.paywall-content'), null);
  assert.equal(doc.querySelector('.paywall'), null);
  assert.equal(result.captured.some((node) => /premium-content/.test(node.className || '')), false);
});

test('si El Español vuelve a cerrar el artículo, el observer lo reabre', async () => {
  const doc = dom(fixture('elespanol-reportajes.html'));
  const run = () => cleanDocument(doc, { hostname: 'www.elespanol.com', siteRules: siteRules });
  run();
  const watcher = watchMutations(doc, run, 20);
  const story = doc.getElementById('fbody');
  const body = doc.querySelector('.content-not-granted-paywall');
  story.setAttribute('data-user-access', 'false');
  doc.body.classList.add('closed-content');
  body.style.setProperty('display', 'none');
  await new Promise((resolve) => setTimeout(resolve, 250));
  watcher.disconnect();
  assert.equal(doc.body.classList.contains('closed-content'), false);
  assert.equal(story.getAttribute('data-user-access'), 'true');
  assert.equal(body.style.display, 'block');
  assert.match(doc.getElementById('paragraph_2').textContent, /recogiendo papeles/);
});
