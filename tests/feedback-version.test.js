'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { sanitizeOverlayHtml } = require('../src/lib/sanitize');
const { buildFeedbackPayload } = require('../src/lib/feedback');
const { compareVersions, isNewer, parseVersion } = require('../src/lib/version');
const { hostDisabled, normalizeHost, isSafeHost } = require('../src/lib/domain');

test('el HTML de diagnóstico no conserva valores y cabe en 5 KB', () => {
  const doc = new JSDOM('<div class="paywall"><input value="secreto"><textarea>clave</textarea><script>alert(1)</script><p>Suscríbete</p></div>').window.document;
  const html = sanitizeOverlayHtml([doc.body.firstChild], 5000);
  assert.equal(html.includes('secreto'), false);
  assert.equal(html.includes('clave'), false);
  assert.equal(html.includes('alert'), false);
  assert.match(html, /Suscr/);
  const truncated = sanitizeOverlayHtml([doc.body.firstChild], 40);
  assert.ok(truncated.length <= 40);
  assert.equal(truncated.includes('secreto'), false);
});

test('el payload omite el diagnóstico cuando el usuario lo desmarca', () => {
  const bare = buildFeedbackPayload({
    comment: 'hola',
    extensionVersion: '1.0.0',
    timestamp: '2026-12-13T00:00:00.000Z',
    includeDiagnostics: false,
    url: 'https://elpais.com/x',
    overlayHtmlSnippet: '<div>'
  });
  assert.equal(bare.type, 'feedback');
  assert.equal(bare.url, undefined);
  assert.equal(bare.overlayHtmlSnippet, undefined);

  const full = buildFeedbackPayload({
    comment: 'x'.repeat(5000),
    extensionVersion: '1.0.0',
    timestamp: '2026-12-13T00:00:00.000Z',
    includeDiagnostics: true,
    url: 'https://elpais.com/a',
    domain: 'elpais.com',
    userAgent: 'ua',
    siteEnabled: true,
    counts: { requestsBlocked: 3, cosmeticHidden: 1, overlaysRemoved: 2, revealedHiddenParagraphs: 4 },
    matchedSiteRules: ['elpais.com'],
    overlayHtmlSnippet: 'y'.repeat(9000),
    consoleErrors: ['e1']
  });
  assert.equal(full.comment.length, 4000);
  assert.equal(full.overlayHtmlSnippet.length, 5000);
  assert.equal(full.counts.requestsBlocked, 3);
  assert.equal(full.counts.revealedHiddenParagraphs, 4);
  assert.equal(full.siteEnabled, true);
  assert.deepEqual(full.matchedSiteRules, ['elpais.com']);
  assert.deepEqual(full.perf, { contentScriptMs: 0, scans: 0, mutations: 0 });

  const timed = buildFeedbackPayload({
    comment: 'lento',
    extensionVersion: '1.0.7',
    timestamp: '2026-12-14T00:00:00.000Z',
    includeDiagnostics: true,
    perf: { contentScriptMs: 12.4, scans: 3, mutations: 9 }
  });
  assert.deepEqual(timed.perf, { contentScriptMs: 12, scans: 3, mutations: 9 });
});

test('el aviso automático marca el tipo y las señales', () => {
  const payload = buildFeedbackPayload({
    reportType: 'auto',
    comment: 'Automático: el paywall sigue visible tras aplicar la extensión',
    extensionVersion: '1.0.5',
    timestamp: '2026-12-13T00:00:00.000Z',
    includeDiagnostics: true,
    url: 'https://www.wsj.com/a',
    domain: 'wsj.com',
    hardPaywallDetected: true,
    detectedSignals: ['hard-paywall', 'vendor'],
    overlayHtmlSnippet: '<div class="paywall">Subscribe</div>'
  });
  assert.equal(payload.type, 'auto');
  assert.equal(payload.hardPaywallDetected, true);
  assert.deepEqual(payload.detectedSignals, ['hard-paywall', 'vendor']);
  assert.match(payload.overlayHtmlSnippet, /Subscribe/);
});

test('compara versiones semánticas', () => {
  assert.equal(compareVersions('1.0.0', '1.0.1'), -1);
  assert.equal(compareVersions('1.0.9', '1.0.10'), -1);
  assert.equal(compareVersions('1.2.0', '1.1.9'), 1);
  assert.equal(compareVersions('1.0.0', '1.0.0'), 0);
  assert.equal(compareVersions('1.0', '1.0.0'), null);
  assert.equal(parseVersion('no'), null);
  assert.equal(isNewer('1.1.0', '1.0.9'), true);
  assert.equal(isNewer('1.0.0', '1.0.0'), false);
});

test('el interruptor cubre el dominio y sus subdominios', () => {
  assert.equal(normalizeHost('WWW.ElPais.com.'), 'elpais.com');
  assert.equal(hostDisabled('www.elpais.com', ['elpais.com']), true);
  assert.equal(hostDisabled('elpais.com', ['marca.com']), false);
  assert.equal(isSafeHost('elpais.com'), true);
  assert.equal(isSafeHost('bad host'), false);
  assert.equal(isSafeHost('localhost'), true);
});
