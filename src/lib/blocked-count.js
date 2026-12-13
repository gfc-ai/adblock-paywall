(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BlockedCount = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  function tabIdFromMatch(info) {
    if (!info) return null;
    if (typeof info.tabId === 'number') return info.tabId;
    if (info.request && typeof info.request.tabId === 'number') return info.request.tabId;
    return null;
  }

  function countMatchesForTab(list, tabId, scoped) {
    var wanted = Number(tabId);
    var matched = 0;
    (list || []).forEach(function (item) {
      var id = tabIdFromMatch(item);
      if (id !== null && Number(id) === wanted && wanted >= 0) matched += 1;
    });
    if (scoped && matched === 0) return (list || []).length;
    return matched;
  }

  return {
    tabIdFromMatch: tabIdFromMatch,
    countMatchesForTab: countMatchesForTab
  };
});
