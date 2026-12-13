'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { cleanDocument, watchMutations } = require('../src/lib/paywall-cleaner');

function fixture(name) {
  return fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
}

function dom(html) {
  return new JSDOM(html).window.document;
}

function clean(name, options) {
  const doc = dom(fixture(name));
  const result = cleanDocument(doc, Object.assign({
    hostname: 'example.org',
    siteRules: {}
  }, options || {}));
  return { doc: doc, result: result };
}

test('el camino genérico revela la ficha de El Español sin la regla del sitio', () => {
  const rules = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'paywall-sites.json'), 'utf8'));
  delete rules['elespanol.com'];
  const doc = dom(fixture('elespanol-invertia-opinion.html'));
  const result = cleanDocument(doc, { hostname: 'www.elespanol.com', siteRules: rules });
  assert.deepEqual(result.matchedSiteRules, []);
  assert.ok(result.revealedHiddenParagraphs >= 2);
  assert.match(doc.getElementById('paragraph_2').textContent, /expolio y despilfarro/);
  assert.equal(doc.querySelector('.content-not-granted-paywall').style.display, 'block');
  assert.equal(doc.body.classList.contains('closed-content'), false);
  assert.equal(doc.getElementById('fbody').getAttribute('data-user-access'), 'true');
  const teaser = doc.querySelector('.full-suscriptor-container');
  assert.ok(!teaser || teaser.style.display === 'none');
  assert.equal(doc.getElementById('didomi-host'), null);
});

test('display none detrás de un aviso de suscripción', () => {
  const { doc, result } = clean('hidden-display-none.html');
  assert.ok(result.revealedHiddenParagraphs >= 3);
  assert.equal(doc.querySelector('.rest').style.display, 'block');
  assert.match(doc.querySelector('.rest').textContent, /display none/);
  assert.equal(doc.querySelector('.subscribe-box').style.display, 'none');
});

test('max-height, overflow y degradado ::after', () => {
  const { doc, result } = clean('hidden-max-height-gradient.html');
  const body = doc.querySelector('.story-body');
  assert.ok(result.revealedHiddenParagraphs >= 3);
  assert.equal(body.style.maxHeight, 'none');
  assert.equal(body.style.overflow, 'visible');
  assert.equal(body.getAttribute('data-abp-reveal'), '1');
  assert.ok(doc.getElementById('abp-hidden-reveal'));
  assert.match(doc.getElementById('abp-hidden-reveal').textContent, /::after/);
});

test('line-clamp deja ver el párrafo entero', () => {
  const { doc } = clean('hidden-line-clamp.html');
  const lead = doc.querySelector('.clamped');
  assert.equal(lead.style.getPropertyValue('-webkit-line-clamp'), 'unset');
  assert.match(lead.textContent, /line-clamp/);
});

test('el desenfoque del artículo se anula', () => {
  const { doc } = clean('hidden-blur.html');
  assert.equal(doc.querySelector('.blurred').style.filter, 'none');
  assert.match(doc.body.textContent, /filtro blur/);
});

test('body.paywall-locked se quita solo si había texto escondido', () => {
  const { doc, result } = clean('hidden-paywall-locked.html');
  assert.ok(result.revealedHiddenParagraphs >= 2);
  assert.equal(doc.body.classList.contains('paywall-locked'), false);
  assert.equal(doc.querySelector('[aria-hidden="true"]'), null);
  assert.match(doc.body.textContent, /paywall-locked el cuerpo/);
});

test('data-user-access=false y el degradado no bloquean la lectura', () => {
  const { doc, result } = clean('hidden-data-user-access.html');
  const story = doc.querySelector('.Story');
  assert.ok(result.revealedHiddenParagraphs >= 2);
  assert.equal(story.getAttribute('data-user-access'), 'true');
  assert.equal(story.hasAttribute('data-locked'), false);
  assert.equal(doc.querySelector('.gated').style.userSelect, 'text');
  assert.equal(doc.querySelector('.gated').getAttribute('data-abp-reveal'), '1');
});

test('un menú oculto y un acordeón de una página normal no se tocan', () => {
  const { doc, result } = clean('hidden-negative-page.html');
  assert.equal(result.revealedHiddenParagraphs, 0);
  assert.equal(doc.querySelector('.mobile-menu').style.display, 'none');
  assert.equal(doc.querySelector('.accordion-panel').style.display, 'none');
  assert.equal(doc.querySelector('.cookie-dialog').style.display, 'none');
  assert.equal(doc.querySelector('[role="tabpanel"]').hasAttribute('hidden'), true);
  assert.match(doc.querySelector('article').textContent, /párrafo visible/);
});

test('con el sitio apagado no se revela el texto', () => {
  const { doc, result } = clean('hidden-display-none.html', { siteEnabled: false });
  assert.equal(result.revealedHiddenParagraphs, 0);
  assert.equal(doc.querySelector('.rest').style.display, 'none');
  assert.equal(doc.querySelector('.subscribe-box').style.display, '');
});

test('el observer vuelve a revelar si el estilo regresa', async () => {
  const doc = dom(fixture('hidden-display-none.html'));
  const run = () => cleanDocument(doc, { hostname: 'example.org', siteRules: {}, siteEnabled: true });
  run();
  const watcher = watchMutations(doc, run, 20);
  const rest = doc.querySelector('.rest');
  rest.style.setProperty('display', 'none');
  await new Promise((resolve) => setTimeout(resolve, 250));
  watcher.disconnect();
  assert.equal(rest.style.display, 'block');
  assert.match(rest.textContent, /display none/);
});
