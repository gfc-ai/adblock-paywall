'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { detect } = require('../src/lib/persistent-paywall');

function doc(html) {
  const window = new JSDOM(html, { url: 'https://example.test/a' }).window;
  window.innerWidth = 1024;
  window.innerHeight = 768;
  return window.document;
}

function cover(el, width, height) {
  el.getBoundingClientRect = function () {
    return { width: width, height: height, top: 0, left: 0, right: width, bottom: height, x: 0, y: 0, toJSON: function () { return {}; } };
  };
}

test('un overlay grande con texto de suscripción y el scroll cerrado cuenta como muro', () => {
  const document = doc(
    '<article><p>' + ('visible '.repeat(80)) + '</p></article>' +
    '<div id="wall" class="paywall" style="position:fixed">Subscribe to continue reading this story.</div>' +
    '<style>body{overflow:hidden}</style>'
  );
  document.body.style.overflow = 'hidden';
  cover(document.getElementById('wall'), 900, 500);
  const result = detect(document, { revealedHiddenParagraphs: 0 });
  assert.equal(result.detected, true);
  assert.equal(result.hardPaywallDetected, false);
  assert.ok(result.signals.indexOf('overlay') !== -1);
  assert.ok(result.signals.indexOf('scroll-locked') !== -1);
  assert.match(result.snippet, /Subscribe/);
});

test('JSON-LD de pago con cuerpo corto y un vendor es un muro de servidor', () => {
  const document = doc(
    '<script type="application/ld+json">{"@type":"NewsArticle","isAccessibleForFree":false}</script>' +
    '<article><p>Solo un adelanto breve.</p></article>' +
    '<div class="wsj-paywall">Subscribe to read</div>'
  );
  const result = detect(document, { revealedHiddenParagraphs: 0 });
  assert.equal(result.hardPaywallDetected, true);
  assert.equal(result.detected, true);
  assert.ok(result.signals.indexOf('hard-paywall') !== -1);
  assert.ok(result.signals.indexOf('vendor') !== -1);
});

test('un artículo largo sin muro no dispara el aviso', () => {
  const document = doc('<article><p>' + ('párrafo visible '.repeat(40)) + '</p><p>' + ('más texto '.repeat(40)) + '</p></article>');
  const result = detect(document, { revealedHiddenParagraphs: 0 });
  assert.equal(result.detected, false);
  assert.equal(result.hardPaywallDetected, false);
  assert.deepEqual(result.signals, []);
});

test('el overflow oculto sin muro no es una señal', () => {
  const document = doc('<style>html,body{overflow:hidden}</style><article><p>' + ('texto suficiente del artículo '.repeat(20)) + '</p></article>');
  document.documentElement.style.overflow = 'hidden';
  const computedOnly = detect(document, { revealedHiddenParagraphs: 0 });
  assert.deepEqual(computedOnly.signals, []);
  assert.equal(computedOnly.detected, false);
  document.documentElement.style.overflow = '';
  document.body.style.overflow = 'hidden';
  const inlineOnly = detect(document, { revealedHiddenParagraphs: 0 });
  assert.deepEqual(inlineOnly.signals, []);
  assert.equal(inlineOnly.detected, false);
});

test('si todavía hay párrafos ocultos no es un muro de servidor', () => {
  const document = doc(
    '<script type="application/ld+json">{"@type":"NewsArticle","isAccessibleForFree":false}</script>' +
    '<article><p>Adelanto.</p><div style="display:none"><p>' + ('párrafo escondido del artículo '.repeat(8)) + '</p></div></article>' +
    '<div class="paywall">Subscribe</div>'
  );
  const result = detect(document, { revealedHiddenParagraphs: 0 });
  assert.equal(result.hardPaywallDetected, false);
});
