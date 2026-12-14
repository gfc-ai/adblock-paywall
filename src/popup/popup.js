'use strict';

var versionEl = document.getElementById('version');
var siteEl = document.getElementById('site');
var enabledEl = document.getElementById('enabled');
var blockedEl = document.getElementById('blocked');
var hiddenEl = document.getElementById('hidden');
var overlaysEl = document.getElementById('overlays');
var updateEl = document.getElementById('update');
var updateTitle = document.getElementById('update-title');
var updateNotes = document.getElementById('update-notes');
var updateBtn = document.getElementById('update-btn');
var updateStatus = document.getElementById('update-status');
var updateError = document.getElementById('update-error');
var hostEl = document.getElementById('host');
var feedbackForm = document.getElementById('feedback');
var commentEl = document.getElementById('comment');
var diagnosticsEl = document.getElementById('diagnostics');
var sendBtn = document.getElementById('send');
var feedbackStatus = document.getElementById('feedback-status');
var optionsBtn = document.getElementById('options');

var currentTab = null;
var manifest = chrome.runtime.getManifest();
versionEl.textContent = 'v' + manifest.version;

function setStatus(el, text, kind) {
  el.textContent = text || '';
  el.className = 'status' + (kind ? ' ' + kind : '');
}

function showUpdate(pending) {
  if (!pending || !Version.isNewer(pending.version, manifest.version)) {
    updateEl.hidden = true;
    return;
  }
  updateEl.hidden = false;
  updateTitle.textContent = 'Nueva versión ' + pending.version + ' disponible';
  updateNotes.textContent = pending.changelog || '';
}

async function message(payload) {
  return chrome.runtime.sendMessage(payload);
}

async function refresh() {
  var tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  currentTab = tabs[0] || null;
  var url = currentTab && currentTab.url ? currentTab.url : '';
  var host = '';
  var filterable = false;
  try {
    var parsed = new URL(url);
    filterable = parsed.protocol === 'http:' || parsed.protocol === 'https:';
    host = parsed.hostname;
  } catch (err) {
    filterable = false;
  }
  siteEl.textContent = host ? Domain.normalizeHost(host) : 'Esta página no se puede filtrar';
  enabledEl.disabled = !filterable;
  if (!filterable) {
    enabledEl.checked = false;
    blockedEl.textContent = '–';
    hiddenEl.textContent = '–';
    overlaysEl.textContent = '–';
    return;
  }
  var status = await message({
    type: 'get-status',
    tabId: currentTab.id,
    host: host
  });
  enabledEl.checked = Boolean(status && status.enabled);
  blockedEl.textContent = String((status && status.blocked) || 0);
  hiddenEl.textContent = String((status && status.cosmeticHidden) || 0);
  overlaysEl.textContent = String((status && status.overlaysRemoved) || 0);
  showUpdate(status && status.update);
  var page = await readPage(currentTab.id);
  var hardEl = document.getElementById('hard-paywall');
  var autoEl = document.getElementById('auto-report');
  if (hardEl) hardEl.hidden = !(page && page.hardPaywallDetected);
  var storedLog = await chrome.storage.local.get({ autoFeedbackLog: {} });
  var sentUrls = (storedLog.autoFeedbackLog && storedLog.autoFeedbackLog.urls) || {};
  if (autoEl) autoEl.hidden = !sentUrls[url];
}

async function readPage(tabId) {
  try {
    return await chrome.tabs.sendMessage(tabId, { type: 'collect-diagnostics' });
  } catch (err) {
    return {
      ok: false,
      contentScriptReached: false,
      error: String((err && err.message) || err || 'El content script no respondió')
    };
  }
}

enabledEl.addEventListener('change', async function () {
  if (!currentTab) return;
  var host = '';
  try { host = new URL(currentTab.url).hostname; } catch (err) { return; }
  enabledEl.disabled = true;
  await message({
    type: 'set-enabled',
    host: host,
    enabled: enabledEl.checked,
    tabId: currentTab.id
  });
});

updateBtn.addEventListener('click', async function () {
  updateBtn.disabled = true;
  updateBtn.textContent = 'Descargando e instalando…';
  setStatus(updateStatus, '', '');
  var result = await message({ type: 'apply-update' });
  if (!result || result.ok !== true) {
    updateBtn.disabled = false;
    updateBtn.textContent = 'Actualizar';
    setStatus(updateStatus, (result && result.error) || 'No se pudo actualizar', 'err');
  } else {
    setStatus(updateStatus, 'Listo. Recargando…', 'ok');
  }
});

optionsBtn.addEventListener('click', function () {
  chrome.runtime.openOptionsPage();
});

feedbackForm.addEventListener('submit', function (event) {
  event.preventDefault();
  sendFeedback();
});

async function sendFeedback() {
  var comment = commentEl.value.trim();
  if (comment.length < 3) {
    setStatus(feedbackStatus, 'Escribe un comentario.', 'err');
    return;
  }
  var stored = await chrome.storage.local.get({ feedbackToken: '' });
  if (!stored.feedbackToken) {
    setStatus(feedbackStatus, 'Falta la clave. Ábrela en Opciones y pégala.', 'err');
    return;
  }
  sendBtn.disabled = true;
  setStatus(feedbackStatus, 'Enviando…', '');
  var url = currentTab && currentTab.url ? currentTab.url : '';
  var host = '';
  try { host = new URL(url).hostname; } catch (err) { host = ''; }
  var diag = currentTab && diagnosticsEl.checked ? await readPage(currentTab.id) : null;
  var errors = (diag && diag.consoleErrors) || [];
  if (diag && diag.contentScriptReached === false && diag.error) errors = errors.concat(diag.error);
  var status = currentTab ? await message({ type: 'get-status', tabId: currentTab.id, host: host }) : {};
  var payload = Feedback.buildFeedbackPayload({
    comment: comment,
    extensionVersion: manifest.version,
    timestamp: new Date().toISOString(),
    includeDiagnostics: diagnosticsEl.checked,
    url: url,
    domain: Domain.normalizeHost(host),
    userAgent: navigator.userAgent,
    siteEnabled: Boolean(status && status.enabled),
    counts: {
      requestsBlocked: status && status.blocked,
      cosmeticHidden: diag && diag.ok ? diag.cosmeticHidden : status && status.cosmeticHidden,
      overlaysRemoved: diag && diag.ok ? diag.overlaysRemoved : status && status.overlaysRemoved,
      revealedHiddenParagraphs: diag && diag.ok ? diag.revealedHiddenParagraphs : 0
    },
    matchedSiteRules: diag && diag.matchedSiteRules,
    detectedPaywallHints: diag && diag.detectedPaywallHints,
    overlayHtmlSnippet: diag && diag.overlayHtmlSnippet,
    consoleErrors: errors,
    hardPaywallDetected: diag && diag.hardPaywallDetected,
    detectedSignals: diag && diag.detectedSignals,
    contentScriptReached: diag ? diag.contentScriptReached : undefined,
    perf: diag && diag.perf
  });
  try {
    var response = await fetch(APP_CONFIG.feedbackWebhookUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer ' + stored.feedbackToken
      },
      body: JSON.stringify(payload)
    });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    setStatus(feedbackStatus, 'Enviado. Gracias.', 'ok');
    commentEl.value = '';
  } catch (err) {
    setStatus(feedbackStatus, 'Error: ' + (err.message || 'no se pudo enviar'), 'err');
  } finally {
    sendBtn.disabled = false;
  }
}

refresh().catch(function (err) {
  siteEl.textContent = err.message || 'No se pudo leer la pestaña';
});

message({ type: 'check-update' }).then(function (result) {
  if (result && result.update) showUpdate(result.update);
  else if (result && result.ok === false) {
    updateError.hidden = false;
    updateError.textContent = 'No se pudo buscar actualizaciones.';
  }
}).catch(function () {});

message({ type: 'ping-host' }).then(function (result) {
  if (result && result.ok && result.configured) hostEl.textContent = 'Actualizador: listo';
  else if (result && result.ok) hostEl.textContent = 'Actualizador: sin configurar';
  else hostEl.textContent = 'Actualizador: no instalado';
}).catch(function () {
  hostEl.textContent = 'Actualizador: no instalado';
});
