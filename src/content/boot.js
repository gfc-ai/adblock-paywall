(function () {
  'use strict';

  if (window.__abpPaywallBooted) return;
  window.__abpPaywallBooted = true;

  var state = {
    removed: 0,
    hidden: 0,
    matched: [],
    snippets: [],
    errors: [],
    siteRules: {},
    cosmeticSelectors: [],
    vendorDomains: [],
    stickyScroll: false,
    watcher: null,
    cosmeticState: { seen: new WeakSet() }
  };

  function recordError(err) {
    var text = String((err && (err.stack || err.message)) || err || 'error').slice(0, 500);
    if (state.errors.length < 20) state.errors.push(text);
  }

  function publishStats() {
    try {
      chrome.runtime.sendMessage({
        type: 'stats',
        cosmeticHidden: state.hidden,
        overlaysRemoved: state.removed
      }, function () {
        void chrome.runtime.lastError;
      });
    } catch (err) {
      recordError(err);
    }
  }

  function run() {
    try {
      var result = PaywallCleaner.cleanDocument(document, {
        hostname: location.hostname,
        siteRules: state.siteRules,
        stickyScroll: state.stickyScroll
      });
      state.removed += result.overlaysRemoved;
      if (result.matchedSiteRules && result.matchedSiteRules.length) {
        state.matched = result.matchedSiteRules;
      }
      if (result.overlaysRemoved > 0) state.stickyScroll = true;
      if (result.captured && result.captured.length && Sanitize && Sanitize.sanitizeOverlayHtml) {
        var html = Sanitize.sanitizeOverlayHtml(result.captured, 5000);
        if (html) state.snippets = [html];
      }
      if (state.cosmeticSelectors.length) {
        state.hidden += Cosmetic.hideCosmetic(document, state.cosmeticSelectors, state.cosmeticState);
      }
      publishStats();
    } catch (err) {
      recordError(err);
    }
  }

  function loadJson(file) {
    return fetch(chrome.runtime.getURL(file)).then(function (res) {
      if (!res.ok) throw new Error('No se pudo leer ' + file);
      return res.json();
    });
  }

  self.addEventListener('error', function (event) {
    recordError(event.message || 'error');
  });

  chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
    if (!message || message.type !== 'collect-diagnostics') return;
    try {
      sendResponse({
        ok: true,
        cosmeticHidden: state.hidden,
        overlaysRemoved: state.removed,
        matchedSiteRules: state.matched,
        detectedPaywallHints: Diagnostics.collectPaywallHints(document, state.vendorDomains),
        overlayHtmlSnippet: state.snippets.join('\n').slice(0, 5000),
        consoleErrors: state.errors.slice(-20)
      });
    } catch (err) {
      recordError(err);
      sendResponse({ ok: false, error: String(err.message || err) });
    }
  });

  chrome.storage.onChanged.addListener(function (changes, area) {
    if (area !== 'local' || !changes.disabledHosts) return;
    if (Domain.hostDisabled(location.hostname, changes.disabledHosts.newValue || [])) {
      if (state.watcher) state.watcher.disconnect();
    }
  });

  chrome.storage.local.get({ disabledHosts: [] }, function (data) {
    if (chrome.runtime.lastError) return;
    if (Domain.hostDisabled(location.hostname, data.disabledHosts || [])) return;
    run();
    state.watcher = PaywallCleaner.watchMutations(document, run, 80);
    Promise.all([
      loadJson('data/paywall-sites.json'),
      loadJson('data/cosmetic-generic.json'),
      loadJson('data/cosmetic-sites.json'),
      loadJson('data/paywall-vendors.json')
    ]).then(function (all) {
      state.siteRules = all[0] || {};
      var generic = (all[1] && all[1].selectors) || [];
      state.cosmeticSelectors = Cosmetic.selectorsFor(location.hostname, generic, all[2] || {});
      state.vendorDomains = (all[3] || []).map(function (vendor) { return vendor.domain; });
      run();
    }).catch(recordError);
  });
})();
