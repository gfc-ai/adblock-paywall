(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Version = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  function parseVersion(value) {
    if (typeof value !== 'string') return null;
    var match = /^(\d+)\.(\d+)\.(\d+)$/.exec(value.trim());
    if (!match) return null;
    return [Number(match[1]), Number(match[2]), Number(match[3])];
  }

  function compareVersions(left, right) {
    var a = parseVersion(left);
    var b = parseVersion(right);
    if (!a || !b) return null;
    for (var i = 0; i < 3; i += 1) {
      if (a[i] > b[i]) return 1;
      if (a[i] < b[i]) return -1;
    }
    return 0;
  }

  function isNewer(latest, current) {
    var order = compareVersions(latest, current);
    return order !== null && order > 0;
  }

  return {
    parseVersion: parseVersion,
    compareVersions: compareVersions,
    isNewer: isNewer
  };
});
