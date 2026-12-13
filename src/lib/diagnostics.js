(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Diagnostics = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  var HINT_RE = /paywall|regwall|piano|tp-modal|tp-backdrop|cookie|consent|didomi|onetrust|sp_message|gateway|barrier|subscribe|suscri/i;

  function classText(el) {
    if (!el) return '';
    if (typeof el.className === 'string') return el.className;
    if (el.getAttribute) return el.getAttribute('class') || '';
    return '';
  }

  function isHint(el) {
    var blob = ((el.id || '') + ' ' + classText(el)).toLowerCase();
    if (HINT_RE.test(blob)) return true;
    var style = (el.getAttribute && el.getAttribute('style')) || '';
    return /position\s*:\s*fixed/i.test(style);
  }

  function collectPaywallHints(doc, vendorDomains) {
    var vendors = vendorDomains || [];
    var html = doc.documentElement;
    var body = doc.body;
    var fixed = [];
    var nodes = doc.querySelectorAll ? doc.querySelectorAll('[id], [class], [style]') : [];
    var limit = Math.min(nodes.length, 2500);
    for (var i = 0; i < limit; i += 1) {
      var el = nodes[i];
      if (!el || el === html || el === body || !isHint(el)) continue;
      fixed.push({
        tag: el.tagName,
        id: el.id || '',
        className: classText(el).slice(0, 180)
      });
      if (fixed.length >= 25) break;
    }
    var scripts = [];
    var scriptNodes = doc.querySelectorAll ? doc.querySelectorAll('script[src]') : [];
    Array.prototype.forEach.call(scriptNodes, function (script) {
      var src = script.getAttribute('src') || '';
      for (var v = 0; v < vendors.length; v += 1) {
        if (vendors[v] && src.indexOf(vendors[v]) !== -1) {
          scripts.push(src.slice(0, 300));
          break;
        }
      }
    });
    return {
      overflow: {
        html: html && html.style ? html.style.overflow || '' : '',
        htmlY: html && html.style ? html.style.overflowY || '' : '',
        body: body && body.style ? body.style.overflow || '' : '',
        bodyY: body && body.style ? body.style.overflowY || '' : ''
      },
      fixedOverlays: fixed,
      vendorScripts: scripts
    };
  }

  return { collectPaywallHints: collectPaywallHints };
});
