'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { cleanDocument } = require('../src/lib/paywall-cleaner');
const { collectPaywallHints } = require('../src/lib/diagnostics');

function fixture(name) {
  return fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
}

function dom(html) {
  return new JSDOM(html).window.document;
}

test('ABC no borra el texto que está dentro de .paywall[hidden]', () => {
  const rules = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'paywall-sites.json'), 'utf8'));
  const doc = dom(fixture('abc-paywall-hidden.html'));
  const before = collectPaywallHints(doc, []);
  assert.equal(before.overflow.body, '');
  assert.match(before.overflow.bodyComputed, /hidden/);
  assert.match(before.overflow.classes, /modal-open/);
  const result = cleanDocument(doc, { hostname: 'www.abc.es', siteRules: rules });
  assert.deepEqual(result.matchedSiteRules, ['abc.es']);
  assert.ok(doc.querySelector('div.paywall'));
  assert.equal(doc.querySelector('div.paywall').hasAttribute('hidden'), false);
  assert.match(doc.querySelector('span.paywall').textContent, /Ramón Prado Bugallo/);
  assert.match(doc.body.textContent, /ocaso del narcotraficante/);
  assert.equal(doc.body.classList.contains('modal-open'), false);
  const computed = doc.defaultView.getComputedStyle(doc.body);
  assert.equal(/hidden|clip/.test(computed.overflow || ''), false);
  assert.notEqual(computed.position, 'fixed');
  assert.equal(result.captured.some((node) => node.classList && node.classList.contains('paywall') && node.querySelector && node.querySelector('p')), false);
});

test('si el HTML está cortado, se recupera articleBody del JSON-LD de la misma página', () => {
  const doc = dom(fixture('jsonld-article-body.html'));
  const result = cleanDocument(doc, { hostname: 'example.org', siteRules: {} });
  assert.ok(result.revealedHiddenParagraphs >= 1);
  assert.match(doc.querySelector('[data-abp-jsonld]').textContent, /cuerpo completo que el servidor no pintó/);
  assert.match(doc.querySelector('article').textContent, /segundo tramo/);
});
