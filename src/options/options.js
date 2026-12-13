'use strict';

var manifest = chrome.runtime.getManifest();
document.getElementById('version').textContent = manifest.version;
document.getElementById('ext-id').textContent = chrome.runtime.id;
document.getElementById('update-url').textContent = APP_CONFIG.updateManifestUrl;

var tokenEl = document.getElementById('token');
var saveStatus = document.getElementById('save-status');
var rollbackStatus = document.getElementById('rollback-status');

var autoEl = document.getElementById('auto-feedback');

chrome.storage.local.get({ feedbackToken: '', autoFeedbackEnabled: true }, function (data) {
  tokenEl.value = data.feedbackToken || '';
  if (autoEl) autoEl.checked = data.autoFeedbackEnabled !== false;
});

if (autoEl) {
  autoEl.addEventListener('change', function () {
    chrome.storage.local.set({ autoFeedbackEnabled: autoEl.checked });
  });
}

document.getElementById('save').addEventListener('click', function () {
  var token = tokenEl.value.trim();
  chrome.storage.local.set({ feedbackToken: token }, function () {
    saveStatus.textContent = token ? 'Guardada en este navegador.' : 'Clave borrada.';
    saveStatus.className = 'status ok';
  });
});

document.getElementById('rollback').addEventListener('click', async function () {
  rollbackStatus.textContent = 'Restaurando…';
  rollbackStatus.className = 'status';
  var result = await chrome.runtime.sendMessage({ type: 'rollback' });
  if (!result || result.ok !== true) {
    rollbackStatus.textContent = (result && result.error) || 'No se pudo restaurar.';
    rollbackStatus.className = 'status err';
    return;
  }
  rollbackStatus.textContent = 'Versión anterior restaurada. Recargando…';
  rollbackStatus.className = 'status ok';
  chrome.runtime.reload();
});
