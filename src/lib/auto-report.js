(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AutoReport = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  var WEEK = 7 * 24 * 60 * 60 * 1000;
  var DAILY_CAP = 5;

  function dayKey(now) {
    return new Date(now).toISOString().slice(0, 10);
  }

  function normalize(state, now) {
    var src = state || {};
    var day = dayKey(now);
    var sameDay = src.day === day;
    return {
      urls: Object.assign({}, src.urls || {}),
      domains: Object.assign({}, src.domains || {}),
      hardDomains: Object.assign({}, src.hardDomains || {}),
      day: day,
      dayCount: sameDay ? Number(src.dayCount) || 0 : 0
    };
  }

  function evaluate(state, input) {
    var now = input.now;
    var saved = normalize(state, now);
    var reasons = [];
    if (saved.urls[input.url]) reasons.push('url');
    if (saved.dayCount >= DAILY_CAP) reasons.push('daily');
    if (input.hardPaywall) {
      if (saved.hardDomains[input.domain]) reasons.push('hard-domain');
    } else if (saved.domains[input.domain] && (now - saved.domains[input.domain]) < WEEK) {
      reasons.push('domain-week');
    }
    return { allow: reasons.length === 0, reasons: reasons, state: saved };
  }

  function record(state, input) {
    var saved = normalize(state, input.now);
    saved.urls[input.url] = input.now;
    saved.domains[input.domain] = input.now;
    saved.dayCount += 1;
    if (input.hardPaywall) saved.hardDomains[input.domain] = input.now;
    var urls = Object.keys(saved.urls);
    if (urls.length > 300) {
      urls.sort(function (a, b) { return saved.urls[a] - saved.urls[b]; });
      urls.slice(0, urls.length - 300).forEach(function (url) { delete saved.urls[url]; });
    }
    return saved;
  }

  return { evaluate: evaluate, record: record, WEEK: WEEK, DAILY_CAP: DAILY_CAP };
});
