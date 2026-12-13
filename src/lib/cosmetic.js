(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Cosmetic = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  function selectorsFor(hostname, genericSelectors, siteSelectors) {
    var list = (genericSelectors || []).slice();
    var host = String(hostname || '').toLowerCase().replace(/\.$/, '').replace(/^www\./, '');
    var keys = Object.keys(siteSelectors || {}).sort(function (a, b) { return b.length - a.length; });
    keys.forEach(function (key) {
      var normalized = String(key).toLowerCase();
      if (host === normalized || host.endsWith('.' + normalized)) {
        (siteSelectors[key] || []).forEach(function (selector) { list.push(selector); });
      }
    });
    return list;
  }

  function hideCosmetic(doc, selectors, state) {
    var seen = state && state.seen ? state.seen : new WeakSet();
    if (state) state.seen = seen;
    var hidden = 0;
    (selectors || []).forEach(function (selector) {
      var nodes;
      try {
        nodes = doc.querySelectorAll(selector);
      } catch (err) {
        return;
      }
      Array.prototype.forEach.call(nodes, function (el) {
        if (!el || !el.style || seen.has(el)) return;
        seen.add(el);
        el.style.setProperty('display', 'none', 'important');
        hidden += 1;
      });
    });
    return hidden;
  }

  function cssForSelectors(selectors) {
    return (selectors || []).map(function (selector) {
      return selector + '{display:none !important;}';
    }).join('\n') + '\n';
  }

  return {
    selectorsFor: selectorsFor,
    hideCosmetic: hideCosmetic,
    cssForSelectors: cssForSelectors
  };
});
