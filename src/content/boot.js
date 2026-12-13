(function () {
  'use strict';

  if (window.__abpPaywallBooted) return;
  window.__abpPaywallBooted = true;

  var state = {
    removed: 0,
    hidden: 0,
    matched: [],
    revealed: 0,
    revealedSeen: new WeakSet(),
    snippets: [],
    errors: [],
    siteRules: {},
    cosmeticSelectors: [],
    vendorDomains: [],
    stickyScroll: false,
    watcher: null,
    cosmeticState: { seen: new WeakSet() },
    hardPaywallDetected: false,
    detectedSignals: [],
    persistentSnippet: '',
    autoReportSent: false
  };

  var settleTimer = null;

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
        stickyScroll: state.stickyScroll,
        siteEnabled: true,
        revealedSeen: state.revealedSeen
      });
      state.removed += result.overlaysRemoved;
      state.revealed += result.revealedHiddenParagraphs || 0;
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
      scheduleSettleCheck();
    } catch (err) {
      recordError(err);
    }
  }

  function pageSnapshot() {
    var found = { hardPaywallDetected: false, detected: false, signals: [], snippet: '' };
    try {
      if (typeof PersistentPaywall !== 'undefined') {
        found = PersistentPaywall.detect(document, { revealedHiddenParagraphs: state.revealed });
      }
    } catch (err) {
      recordError(err);
    }
    state.hardPaywallDetected = !!found.hardPaywallDetected;
    state.detectedSignals = found.signals || [];
    state.persistentSnippet = found.snippet || '';
    return found;
  }

  function considerAutoReport() {
    chrome.storage.local.get({ disabledHosts: [] }, function (data) {
      if (chrome.runtime.lastError) return;
      if (Domain.hostDisabled(location.hostname, data.disabledHosts || [])) return;
      var found = pageSnapshot();
      if (!found.detected || state.autoReportSent) return;
      var hints = { overflow: {}, fixedOverlays: [], vendorScripts: [] };
      try {
        if (typeof Diagnostics !== 'undefined') hints = Diagnostics.collectPaywallHints(document, state.vendorDomains);
      } catch (err) {
        recordError(err);
      }
      chrome.runtime.sendMessage({
        type: 'auto-feedback',
        url: location.href,
        domain: Domain.normalizeHost(location.hostname),
        userAgent: navigator.userAgent,
        hardPaywallDetected: found.hardPaywallDetected,
        detectedSignals: found.signals,
        overlayHtmlSnippet: found.snippet,
        counts: {
          cosmeticHidden: state.hidden,
          overlaysRemoved: state.removed,
          revealedHiddenParagraphs: state.revealed
        },
        matchedSiteRules: state.matched,
        detectedPaywallHints: hints,
        consoleErrors: state.errors.slice(-20)
      }, function (res) {
        void chrome.runtime.lastError;
        if (res && (res.ok || res.skipped)) state.autoReportSent = true;
      });
    });
  }

  function scheduleSettleCheck() {
    if (settleTimer) clearTimeout(settleTimer);
    settleTimer = setTimeout(considerAutoReport, 1200);
  }

  function loadJson(file) {
    return fetch(chrome.runtime.getURL(file)).then(function (res) {
      if (!res.ok) throw new Error('No se pudo leer ' + file);
      return res.json();
    });
  }

  function applyPageData(data) {
    state.siteRules = (data && data.siteRules) || {};
    var generic = (data && data.cosmeticGeneric && data.cosmeticGeneric.selectors) || [];
    state.cosmeticSelectors = Cosmetic.selectorsFor(location.hostname, generic, (data && data.cosmeticSites) || {});
    state.vendorDomains = ((data && data.vendors) || []).map(function (vendor) { return vendor.domain; });
    run();
  }

  function loadPageDataFromFiles() {
    Promise.all([
      loadJson('data/paywall-sites.json'),
      loadJson('data/cosmetic-generic.json'),
      loadJson('data/cosmetic-sites.json'),
      loadJson('data/paywall-vendors.json')
    ]).then(function (all) {
      applyPageData({
        siteRules: all[0],
        cosmeticGeneric: all[1],
        cosmeticSites: all[2],
        vendors: all[3]
      });
    }).catch(recordError);
  }

  function loadPageData() {
    try {
      chrome.runtime.sendMessage({ type: 'get-page-data' }, function (data) {
        var runtimeError = chrome.runtime.lastError;
        if (runtimeError || !data || data.ok !== true) {
          if (runtimeError) recordError(runtimeError.message || runtimeError);
          loadPageDataFromFiles();
          return;
        }
        applyPageData(data);
      });
    } catch (err) {
      recordError(err);
      loadPageDataFromFiles();
    }
  }

  self.addEventListener('error', function (event) {
    recordError(event.message || 'error');
  });

  chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
    if (!message || message.type !== 'collect-diagnostics') return;
    try {
      var found = pageSnapshot();
      var html = state.snippets.join('\n').slice(0, 5000);
      if (!html && found.snippet) html = found.snippet;
      sendResponse({
        ok: true,
        contentScriptReached: true,
        href: location.href,
        cosmeticHidden: state.hidden,
        overlaysRemoved: state.removed,
        revealedHiddenParagraphs: state.revealed,
        matchedSiteRules: state.matched,
        detectedPaywallHints: Diagnostics.collectPaywallHints(document, state.vendorDomains),
        overlayHtmlSnippet: html,
        consoleErrors: state.errors.slice(-20),
        hardPaywallDetected: found.hardPaywallDetected,
        detectedSignals: found.signals,
        autoReportSent: state.autoReportSent === true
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
    loadPageData();
    setTimeout(considerAutoReport, 6500);
  });
})();
