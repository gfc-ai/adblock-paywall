(function (root) {
  'use strict';
  var APP_CONFIG = {
    feedbackWebhookUrl: 'https://api2.cursor.sh/automations/webhook/9b2d7b8b-1b80-59e5-8cc2-44d0125748cb',
    updateBaseUrl: 'https://raw.githubusercontent.com/gfc-ai/adblock-paywall/main/releases',
    nativeHostName: 'com.gfelix.adblock_updater',
    updateCheckMinutes: 360
  };
  APP_CONFIG.updateManifestUrl = APP_CONFIG.updateBaseUrl.replace(/\/$/, '') + '/latest.json';
  if (typeof module !== 'undefined' && module.exports) module.exports = APP_CONFIG;
  else root.APP_CONFIG = APP_CONFIG;
})(typeof self !== 'undefined' ? self : globalThis);
