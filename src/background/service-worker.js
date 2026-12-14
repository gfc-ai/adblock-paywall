'use strict';

importScripts(
  '../config.js',
  '../lib/version.js',
  '../lib/domain.js',
  '../lib/blocked-count.js',
  '../lib/feedback.js',
  '../lib/auto-report.js'
);

var blockedMem = new Map();
var blockedDirty = new Set();
var blockedTimer = null;
var tabStats = new Map();

function explainNativeError(err) {
  var message = String((err && err.message) || err || '');
  if (/Specified native messaging host not found|native messaging host/i.test(message)) {
    return 'No está instalado el actualizador. En el Mac, ejecuta updater/install-updater.sh.';
  }
  return message || 'El actualizador no respondió';
}

function bumpBlocked(tabId) {
  if (typeof tabId !== 'number' || tabId < 0) return;
  blockedMem.set(tabId, (blockedMem.get(tabId) || 0) + 1);
  blockedDirty.add(tabId);
  if (blockedTimer) return;
  blockedTimer = setTimeout(function () {
    blockedTimer = null;
    var payload = {};
    blockedDirty.forEach(function (id) {
      payload['blocked:' + id] = blockedMem.get(id) || 0;
    });
    blockedDirty.clear();
    if (Object.keys(payload).length) chrome.storage.session.set(payload);
  }, 500);
}

if (chrome.declarativeNetRequest.onRuleMatchedDebug) {
  chrome.declarativeNetRequest.onRuleMatchedDebug.addListener(function (info) {
    bumpBlocked(BlockedCount.tabIdFromMatch(info));
  });
}

async function matchedForTab(tabId) {
  var best = 0;
  try {
    var scoped = await chrome.declarativeNetRequest.getMatchedRules({ tabId: tabId });
    var scopedList = scoped && scoped.rulesMatchedInfo ? scoped.rulesMatchedInfo : [];
    best = BlockedCount.countMatchesForTab(scopedList, tabId, true);
  } catch (err) {
    /* getMatchedRules solo existe en extensiones descomprimidas con feedback. */
  }
  if (best > 0) return best;
  try {
    var all = await chrome.declarativeNetRequest.getMatchedRules({});
    var allList = all && all.rulesMatchedInfo ? all.rulesMatchedInfo : [];
    var count = BlockedCount.countMatchesForTab(allList, tabId, false);
    if (count > best) best = count;
  } catch (err) {
    /* Sin el permiso de feedback no hay recuento reciente. */
  }
  return best;
}

async function blockedCount(tabId) {
  tabId = Number(tabId);
  if (!isFinite(tabId) || tabId < 0) return 0;
  var count = blockedMem.get(tabId) || 0;
  if (!blockedMem.has(tabId)) {
    try {
      var stored = await chrome.storage.session.get('blocked:' + tabId);
      count = Number(stored['blocked:' + tabId]) || 0;
    } catch (err) {
      count = 0;
    }
    blockedMem.set(tabId, count);
  }
  var recent = await matchedForTab(tabId);
  if (recent > count) {
    count = recent;
    blockedMem.set(tabId, count);
  }
  return count;
}

async function refreshAllowRules() {
  var data = await chrome.storage.local.get({ disabledHosts: [] });
  var hosts = [];
  (data.disabledHosts || []).forEach(function (host) {
    var normalized = Domain.normalizeHost(host);
    if (Domain.isSafeHost(normalized) && hosts.indexOf(normalized) === -1) hosts.push(normalized);
  });
  var existing = await chrome.declarativeNetRequest.getDynamicRules();
  var addRules = hosts.slice(0, 4500).map(function (host, index) {
    return {
      id: index + 1,
      priority: 100,
      action: { type: 'allow' },
      condition: { initiatorDomains: [host] }
    };
  });
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: existing.map(function (rule) { return rule.id; }),
    addRules: addRules
  });
}

async function checkForUpdate() {
  var manifest = chrome.runtime.getManifest();
  try {
    var response = await fetch(APP_CONFIG.updateManifestUrl, { cache: 'no-store' });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    var data = await response.json();
    if (!data || !Version.isNewer(data.version, manifest.version)) {
      await chrome.storage.local.set({ pendingUpdate: null });
      await chrome.action.setBadgeText({ text: '' });
      return { ok: true, update: null };
    }
    var pending = {
      version: data.version,
      changelog: String(data.changelog || '').slice(0, 2000),
      checkedAt: new Date().toISOString()
    };
    await chrome.storage.local.set({ pendingUpdate: pending });
    await chrome.action.setBadgeText({ text: '↑' });
    await chrome.action.setBadgeBackgroundColor({ color: '#b3261e' });
    return { ok: true, update: pending };
  } catch (err) {
    return { ok: false, error: String(err.message || err), update: null };
  }
}

async function nativeCall(message) {
  try {
    return await chrome.runtime.sendNativeMessage(APP_CONFIG.nativeHostName, message);
  } catch (err) {
    return { ok: false, error: explainNativeError(err) };
  }
}

async function applyUpdate() {
  var result = await nativeCall({ action: 'update' });
  if (!result || result.ok !== true) {
    return { ok: false, error: (result && result.error) || 'Fallo desconocido del actualizador' };
  }
  chrome.runtime.reload();
  return { ok: true, version: result.version };
}

async function setEnabled(message) {
  var host = Domain.normalizeHost(message.host);
  if (!Domain.isSafeHost(host)) return { ok: false, error: 'Dominio no válido' };
  var data = await chrome.storage.local.get({ disabledHosts: [] });
  var disabled = (data.disabledHosts || []).map(Domain.normalizeHost);
  var next = message.enabled
    ? disabled.filter(function (item) { return item !== host; })
    : disabled.indexOf(host) === -1 ? disabled.concat(host) : disabled;
  await chrome.storage.local.set({ disabledHosts: next });
  await refreshAllowRules();
  if (typeof message.tabId === 'number' && message.tabId >= 0) {
    await chrome.tabs.reload(message.tabId);
  }
  return { ok: true, enabled: Boolean(message.enabled) };
}

async function readExtensionJson(path) {
  var response = await fetch(chrome.runtime.getURL(path));
  if (!response.ok) throw new Error('No se pudo leer ' + path);
  return response.json();
}

async function getPageData() {
  var files = await Promise.all([
    readExtensionJson('data/paywall-sites.json'),
    readExtensionJson('data/cosmetic-generic.json'),
    readExtensionJson('data/cosmetic-sites.json'),
    readExtensionJson('data/paywall-vendors.json')
  ]);
  return {
    ok: true,
    siteRules: files[0] || {},
    cosmeticGeneric: files[1] || {},
    cosmeticSites: files[2] || {},
    vendors: files[3] || []
  };
}

async function getStatus(message) {
  var tabId = message.tabId;
  var manifest = chrome.runtime.getManifest();
  var stored = await chrome.storage.local.get({ disabledHosts: [], pendingUpdate: null });
  var stats = tabStats.get(tabId) || {};
  var sessionStats = await chrome.storage.session.get('stats:' + tabId);
  var saved = sessionStats['stats:' + tabId] || {};
  return {
    ok: true,
    version: manifest.version,
    enabled: !Domain.hostDisabled(message.host || '', stored.disabledHosts || []),
    blocked: typeof tabId === 'number' ? await blockedCount(tabId) : 0,
    cosmeticHidden: stats.cosmeticHidden || saved.cosmeticHidden || 0,
    overlaysRemoved: stats.overlaysRemoved || saved.overlaysRemoved || 0,
    update: stored.pendingUpdate,
    nativeHostName: APP_CONFIG.nativeHostName
  };
}

async function handle(message, sender) {
  var type = message && message.type;
  if (type === 'stats' && sender.tab) {
    var stats = {
      cosmeticHidden: message.cosmeticHidden || 0,
      overlaysRemoved: message.overlaysRemoved || 0
    };
    tabStats.set(sender.tab.id, stats);
    var payload = {};
    payload['stats:' + sender.tab.id] = stats;
    await chrome.storage.session.set(payload);
    return { ok: true };
  }
  if (type === 'get-status') return getStatus(message);
  if (type === 'get-page-data') return getPageData();
  if (type === 'set-enabled') return setEnabled(message);
  if (type === 'check-update') return checkForUpdate();
  if (type === 'apply-update') return applyUpdate();
  if (type === 'rollback') return nativeCall({ action: 'rollback' });
  if (type === 'ping-host') return nativeCall({ action: 'ping' });
  if (type === 'auto-feedback') return sendAutoFeedback(message);
  return { ok: false, error: 'Mensaje desconocido' };
}

async function sendAutoFeedback(message) {
  var stored = await chrome.storage.local.get({
    feedbackToken: '',
    autoFeedbackEnabled: true,
    autoFeedbackLog: null
  });
  if (stored.autoFeedbackEnabled === false) return { ok: false, skipped: 'disabled' };
  if (!stored.feedbackToken) return { ok: false, skipped: 'no-token' };
  var manifest = chrome.runtime.getManifest();
  var input = {
    domain: String(message.domain || ''),
    url: String(message.url || ''),
    now: Date.now(),
    hardPaywall: Boolean(message.hardPaywallDetected)
  };
  var decision = AutoReport.evaluate(stored.autoFeedbackLog, input);
  if (!decision.allow) return { ok: false, skipped: decision.reasons.join(',') };
  var payload = Feedback.buildFeedbackPayload({
    reportType: 'auto',
    comment: 'Automático: el paywall sigue visible tras aplicar la extensión',
    extensionVersion: manifest.version,
    timestamp: new Date(input.now).toISOString(),
    includeDiagnostics: true,
    url: input.url,
    domain: input.domain,
    userAgent: message.userAgent || '',
    siteEnabled: true,
    counts: message.counts || {},
    matchedSiteRules: message.matchedSiteRules || [],
    detectedPaywallHints: message.detectedPaywallHints || {},
    overlayHtmlSnippet: message.overlayHtmlSnippet || '',
    consoleErrors: message.consoleErrors || [],
    hardPaywallDetected: input.hardPaywall,
    detectedSignals: message.detectedSignals || [],
    perf: message.perf || {}
  });
  var response = await fetch(APP_CONFIG.feedbackWebhookUrl, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: 'Bearer ' + stored.feedbackToken
    },
    body: JSON.stringify(payload)
  });
  if (!response.ok) return { ok: false, error: 'HTTP ' + response.status };
  await chrome.storage.local.set({ autoFeedbackLog: AutoReport.record(decision.state, input) });
  return { ok: true };
}

chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
  handle(message, sender).then(sendResponse).catch(function (err) {
    sendResponse({ ok: false, error: String(err.message || err) });
  });
  return true;
});

chrome.tabs.onRemoved.addListener(function (tabId) {
  tabStats.delete(tabId);
  blockedMem.delete(tabId);
});

function scheduleUpdateCheck() {
  chrome.alarms.create('update-check', { periodInMinutes: APP_CONFIG.updateCheckMinutes });
  checkForUpdate();
  refreshAllowRules().catch(function () {});
}

chrome.runtime.onInstalled.addListener(scheduleUpdateCheck);
chrome.runtime.onStartup.addListener(scheduleUpdateCheck);
chrome.alarms.onAlarm.addListener(function (alarm) {
  if (alarm.name === 'update-check') checkForUpdate();
});
chrome.storage.onChanged.addListener(function (changes, area) {
  if (area === 'local' && changes.disabledHosts) {
    refreshAllowRules().catch(function () {});
  }
});
