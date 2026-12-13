(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Sanitize = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  function stripSensitive(rootNode) {
    if (!rootNode) return;
    var nodes = [rootNode];
    if (rootNode.querySelectorAll) {
      rootNode.querySelectorAll('*').forEach(function (node) { nodes.push(node); });
    }
    nodes.forEach(function (node) {
      var tag = String(node.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') {
        if (node.removeAttribute) node.removeAttribute('value');
        if (node.setAttribute) node.setAttribute('value', '');
        if ('value' in node) node.value = '';
        if (tag === 'textarea' || tag === 'select') node.textContent = '';
      }
      if (tag === 'script') node.textContent = '';
      if (node.getAttribute && /^data:/i.test(node.getAttribute('src') || '')) {
        node.setAttribute('src', '');
      }
    });
  }

  function sanitizeOverlayHtml(elements, maxLen) {
    var limit = maxLen || 5000;
    var list = Array.isArray(elements) ? elements : [elements];
    var parts = [];
    var used = 0;
    for (var i = 0; i < list.length; i += 1) {
      var el = list[i];
      if (!el || !el.cloneNode) continue;
      var clone = el.cloneNode(true);
      stripSensitive(clone);
      var html = String(clone.outerHTML || '').replace(/\s+/g, ' ').trim();
      if (!html) continue;
      if (used + html.length > limit) html = html.slice(0, Math.max(0, limit - used));
      if (!html) break;
      parts.push(html);
      used += html.length;
      if (used >= limit) break;
    }
    return parts.join('\n').slice(0, limit);
  }

  return {
    stripSensitive: stripSensitive,
    sanitizeOverlayHtml: sanitizeOverlayHtml
  };
});
