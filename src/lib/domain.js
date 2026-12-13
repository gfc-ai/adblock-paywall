(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Domain = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  function normalizeHost(hostname) {
    return String(hostname || '')
      .trim()
      .toLowerCase()
      .replace(/\.$/, '')
      .replace(/^www\./, '');
  }

  function isSafeHost(host) {
    if (host === 'localhost') return true;
    return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(host);
  }

  function hostMatches(hostname, ruleHost) {
    var host = String(hostname || '').toLowerCase().replace(/\.$/, '');
    var rule = String(ruleHost || '').toLowerCase().replace(/\.$/, '');
    if (!host || !rule) return false;
    return host === rule || host.endsWith('.' + rule);
  }

  function hostDisabled(hostname, disabledHosts) {
    var host = String(hostname || '').toLowerCase();
    return (disabledHosts || []).some(function (rule) {
      return hostMatches(host, rule) || hostMatches(host, normalizeHost(rule));
    });
  }

  return {
    normalizeHost: normalizeHost,
    isSafeHost: isSafeHost,
    hostMatches: hostMatches,
    hostDisabled: hostDisabled
  };
});
