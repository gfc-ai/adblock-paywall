(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Feedback = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  function count(value) {
    var number = Number(value);
    if (!Number.isFinite(number) || number < 0) return 0;
    return Math.round(number);
  }

  function buildFeedbackPayload(input) {
    var source = input || {};
    var payload = {
      type: source.reportType === 'auto' ? 'auto' : 'feedback',
      comment: String(source.comment || '').slice(0, 4000),
      extensionVersion: String(source.extensionVersion || ''),
      timestamp: String(source.timestamp || '')
    };
    if (!source.includeDiagnostics && source.reportType !== 'auto') return payload;
    var counts = source.counts || {};
    payload.url = String(source.url || '').slice(0, 2000);
    payload.domain = String(source.domain || '').slice(0, 253);
    payload.userAgent = String(source.userAgent || '').slice(0, 400);
    payload.siteEnabled = Boolean(source.siteEnabled);
    payload.counts = {
      requestsBlocked: count(counts.requestsBlocked),
      cosmeticHidden: count(counts.cosmeticHidden),
      overlaysRemoved: count(counts.overlaysRemoved),
      revealedHiddenParagraphs: count(counts.revealedHiddenParagraphs)
    };
    payload.matchedSiteRules = (source.matchedSiteRules || []).slice(0, 20).map(function (rule) {
      return String(rule).slice(0, 253);
    });
    payload.detectedPaywallHints = source.detectedPaywallHints || {
      overflow: {},
      fixedOverlays: [],
      vendorScripts: []
    };
    payload.overlayHtmlSnippet = String(source.overlayHtmlSnippet || '').slice(0, 5000);
    payload.consoleErrors = (source.consoleErrors || []).slice(-20).map(function (error) {
      return String(error).slice(0, 500);
    });
    payload.hardPaywallDetected = Boolean(source.hardPaywallDetected);
    var perf = source.perf || {};
    payload.perf = {
      contentScriptMs: count(perf.contentScriptMs),
      scans: count(perf.scans),
      mutations: count(perf.mutations)
    };
    if (source.reportType === 'auto' || source.detectedSignals) {
      payload.detectedSignals = (source.detectedSignals || []).slice(0, 8).map(function (signal) {
        return String(signal).slice(0, 40);
      });
    }
    if (source.contentScriptReached === false) payload.contentScriptReached = false;
    return payload;
  }

  return { buildFeedbackPayload: buildFeedbackPayload };
});
