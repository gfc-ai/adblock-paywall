'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { cleanDocument, watchMutations } = require('../src/lib/paywall-cleaner');
const { collectPaywallHints } = require('../src/lib/diagnostics');

function fixture(name) {
  return fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
}

function dom(html) {
  return new JSDOM(html).window.document;
}

function setBox(el, width, height) {
  el.getBoundingClientRect = function () {
    return {
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: width,
      bottom: height,
      width: width,
      height: height,
      toJSON: function () { return {}; }
    };
  };
}

const ELESPANOL_RULES = {
  'elespanol.com': {
    remove: ['.paywall', '.closed-content', '.tp-modal', '.tp-backdrop']
  }
};

test('quita Didomi en un sitio que no es elespanol y deja la cabecera', () => {
  const doc = dom(fixture('didomi-notice.html'));
  const result = cleanDocument(doc, {
    hostname: 'www.lavozdeejemplo.es',
    siteRules: ELESPANOL_RULES
  });
  assert.deepEqual(result.matchedSiteRules, []);
  assert.equal(doc.getElementById('didomi-host'), null);
  assert.equal(doc.getElementById('didomi-popup'), null);
  assert.equal(doc.querySelector('.didomi-popup-backdrop'), null);
  assert.equal(doc.querySelector('.didomi-notice-popup'), null);
  assert.equal(doc.body.classList.contains('didomi-popup-open'), false);
  assert.equal(doc.documentElement.classList.contains('didomi-popup-open'), false);
  assert.equal(doc.body.style.overflow, 'visible');
  assert.ok(doc.getElementById('didomi-css'));
  assert.ok(doc.querySelector('a.main-header__subscribe'));
  assert.match(doc.getElementById('story').textContent, /reportaje sigue visible/);
  assert.ok(result.overlaysRemoved >= 1);
});

test('quita el fondo y el diálogo de OneTrust juntos', () => {
  const doc = dom(fixture('onetrust-consent.html'));
  const result = cleanDocument(doc, { hostname: 'otro-medio.test', siteRules: {} });
  assert.equal(doc.querySelector('.onetrust-pc-dark-filter'), null);
  assert.equal(doc.getElementById('onetrust-consent-sdk'), null);
  assert.equal(doc.getElementById('onetrust-banner-sdk'), null);
  assert.equal(doc.body.style.overflow, 'visible');
  assert.ok(doc.querySelector('a.main-header__subscribe'));
  assert.match(doc.getElementById('story').textContent, /crónica queda/);
  assert.ok(result.overlaysRemoved >= 2);
});

test('quita Quantcast, Sourcepoint y el velo aunque el id lleve sufijo', () => {
  const html = '<!DOCTYPE html><html class="sp-message-open"><body>' +
    '<article><p>El texto del cable sigue aquí.</p></article>' +
    '<div class="qc-cmp2-container" role="dialog" aria-modal="true"><p>Quantcast</p></div>' +
    '<div id="sp_message_container_88421"><p>Sourcepoint</p></div>' +
    '<div class="sp_veil" style="position:fixed;inset:0"></div>' +
    '</body></html>';
  const doc = dom(html);
  cleanDocument(doc, { hostname: 'example.org', siteRules: {} });
  assert.equal(doc.querySelector('.qc-cmp2-container'), null);
  assert.equal(doc.getElementById('sp_message_container_88421'), null);
  assert.equal(doc.querySelector('.sp_veil'), null);
  assert.equal(doc.documentElement.classList.contains('sp-message-open'), false);
  assert.match(doc.querySelector('article').textContent, /texto del cable/);
});

test('quita un fondo de consentimiento a pantalla completa y su diálogo, no la página', () => {
  const html = '<!DOCTYPE html><body>' +
    '<article><p>Cuerpo de la noticia.</p></article>' +
    '<a class="main-header__subscribe" href="/alta">Suscríbete</a>' +
    '<div id="shell" class="page-shell" style="position:fixed"></div>' +
    '<div id="veil" class="privacy-consent-backdrop" style="position:fixed;inset:0"></div>' +
    '<div id="panel" class="privacy-consent-panel" role="dialog" aria-modal="true"><p>Aceptar cookies</p></div>' +
    '</body>';
  const doc = dom(html);
  setBox(doc.getElementById('shell'), 1024, 768);
  setBox(doc.getElementById('veil'), 1024, 768);
  setBox(doc.getElementById('panel'), 420, 280);
  setBox(doc.querySelector('a'), 150, 36);
  cleanDocument(doc, { hostname: 'example.org', siteRules: {} });
  assert.equal(doc.getElementById('veil'), null);
  assert.equal(doc.getElementById('panel'), null);
  assert.ok(doc.getElementById('shell'));
  assert.ok(doc.querySelector('a.main-header__subscribe'));
  assert.match(doc.querySelector('article').textContent, /Cuerpo de la noticia/);
});

test('no trata style, template ni enlaces pequeños como overlay', () => {
  const doc = dom(fixture('diagnostics-false-positives.html'));
  setBox(doc.getElementById('didomi-css'), 1024, 768);
  setBox(doc.querySelector('a.main-header__subscribe'), 160, 40);
  setBox(doc.querySelector('button.header-subscribe'), 120, 32);
  setBox(doc.getElementById('shell'), 1024, 768);
  setBox(doc.getElementById('resto'), 720, 420);
  const result = cleanDocument(doc, { hostname: 'medio.example', siteRules: {} });
  assert.equal(result.overlaysRemoved, 0);
  assert.ok(doc.getElementById('didomi-css'));
  assert.ok(doc.getElementById('didomi-loader'));
  assert.ok(doc.getElementById('consent-style'));
  assert.ok(doc.getElementById('onetrust-flag'));
  assert.ok(doc.getElementById('sp_message_container_template'));
  assert.ok(doc.querySelector('a.main-header__subscribe'));
  assert.ok(doc.querySelector('button.header-subscribe'));
  assert.ok(doc.getElementById('shell'));
  assert.ok(doc.getElementById('resto'));
  assert.ok(doc.getElementById('story'));

  const hints = collectPaywallHints(doc, []);
  const tags = hints.fixedOverlays.map((item) => item.tag);
  assert.equal(tags.includes('STYLE'), false);
  assert.equal(tags.includes('SCRIPT'), false);
  assert.equal(tags.includes('LINK'), false);
  assert.equal(tags.includes('META'), false);
  assert.equal(tags.includes('TEMPLATE'), false);
  assert.equal(hints.fixedOverlays.some((item) => item.id === 'didomi-css'), false);
  assert.equal(hints.fixedOverlays.some((item) => /main-header__subscribe|header-subscribe/.test(item.className)), false);
  assert.ok(hints.fixedOverlays.some((item) => item.id === 'resto'));
});

test('entra en un shadow root abierto y quita el popup de Didomi', () => {
  const doc = dom('<!DOCTYPE html><html><body><article><p>nota corta</p></article><div id="cmp-root"></div></body></html>');
  const host = doc.getElementById('cmp-root');
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = '<div id="didomi-popup" class="didomi-popup-backdrop didomi-notice-popup" role="dialog" aria-modal="true">cookies</div>';
  cleanDocument(doc, { hostname: 'example.org', siteRules: {} });
  assert.equal(shadow.querySelector('.didomi-popup-backdrop'), null);
  assert.equal(shadow.querySelector('.didomi-notice-popup'), null);
  assert.ok(doc.getElementById('cmp-root'));
  assert.match(doc.querySelector('article').textContent, /nota corta/);
});

test('vuelve a quitar un Didomi inyectado después y la clase de scroll', async () => {
  const doc = dom('<!DOCTYPE html><html><body><article><p>hola</p></article></body></html>');
  const run = () => cleanDocument(doc, { hostname: 'www.diario-prueba.test', siteRules: ELESPANOL_RULES });
  const watcher = watchMutations(doc, run, 20);
  const host = doc.createElement('div');
  host.id = 'didomi-host';
  host.className = 'didomi-host';
  host.innerHTML = '<div id="didomi-popup" class="didomi-popup-backdrop didomi-notice-popup didomi-popup__backdrop" role="dialog" aria-modal="true">aviso</div>';
  doc.body.classList.add('didomi-popup-open');
  doc.body.appendChild(host);
  await new Promise((resolve) => setTimeout(resolve, 250));
  watcher.disconnect();
  assert.equal(doc.getElementById('didomi-host'), null);
  assert.equal(doc.getElementById('didomi-popup'), null);
  assert.equal(doc.body.classList.contains('didomi-popup-open'), false);
  assert.match(doc.querySelector('article').textContent, /hola/);
});

test('quita un popup metido después dentro de un shadow root', async () => {
  const doc = dom('<!DOCTYPE html><html><body><article><p>hola</p></article><div id="cmp-root"></div></body></html>');
  const host = doc.getElementById('cmp-root');
  host.attachShadow({ mode: 'open' });
  const run = () => cleanDocument(doc, { hostname: 'example.org', siteRules: {} });
  const watcher = watchMutations(doc, run, 20);
  const popup = doc.createElement('div');
  popup.className = 'didomi-popup-backdrop didomi-notice-popup';
  popup.setAttribute('role', 'dialog');
  popup.setAttribute('aria-modal', 'true');
  popup.textContent = 'cookies';
  host.shadowRoot.appendChild(popup);
  await new Promise((resolve) => setTimeout(resolve, 250));
  watcher.disconnect();
  assert.equal(host.shadowRoot.querySelector('.didomi-popup-backdrop'), null);
  assert.ok(doc.querySelector('article'));
});
