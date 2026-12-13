(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Diagnostics = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  var HINT_RE = /paywall|regwall|piano|tp-modal|tp-backdrop|cookie|consent|didomi|onetrust|sp_message|gateway|barrier|subscribe|suscri/i;

  var NON_RENDERED = {
    STYLE: true,
    SCRIPT: true,
    LINK: true,
    META: true,
    TEMPLATE: true,
    NOSCRIPT: true,
    TITLE: true,
    HEAD: true,
    BASE: true,
    SOURCE: true,
    TRACK: true,
    PARAM: true
  };

  var INLINE_CONTROL = {
    A: true,
    BUTTON: true,
    INPUT: true,
    SELECT: true,
    TEXTAREA: true,
    LABEL: true,
    SPAN: true,
    SMALL: true,
    IMG: true
  };

  function classText(el) {
    if (!el) return '';
    if (typeof el.className === 'string') return el.className;
    if (el.getAttribute) return el.getAttribute('class') || '';
    return '';
  }

  function isNonRendered(el) {
    return !el || !el.tagName || NON_RENDERED[el.tagName] === true;
  }

  function viewportOf(doc) {
    var view = doc && doc.defaultView;
    return {
      width: view ? Number(view.innerWidth) || 0 : 0,
      height: view ? Number(view.innerHeight) || 0 : 0
    };
  }

  function boxOf(el) {
    var rect = null;
    try {
      rect = el.getBoundingClientRect && el.getBoundingClientRect();
    } catch (err) {
      rect = null;
    }
    var width = rect ? Number(rect.width) : 0;
    var height = rect ? Number(rect.height) : 0;
    return {
      width: width > 0 ? width : 0,
      height: height > 0 ? height : 0
    };
  }

  function isOverlaySized(el, doc) {
    if (isNonRendered(el)) return false;
    var box = boxOf(el);
    var vp = viewportOf(doc);
    if (box.width < 1 || box.height < 1 || vp.width < 1 || vp.height < 1) return false;
    var widthRatio = box.width / vp.width;
    var heightRatio = box.height / vp.height;
    if (INLINE_CONTROL[el.tagName]) {
      return widthRatio >= 0.8 && heightRatio >= 0.8;
    }
    if (box.width < 180 || box.height < 72) return false;
    var areaRatio = (box.width * box.height) / (vp.width * vp.height);
    return areaRatio >= 0.04 || (box.width >= 280 && box.height >= 140);
  }

  function isArticleContentWrapper(el) {
    if (!el || isNonRendered(el) || !el.querySelectorAll) return false;
    if (!/not-granted|paywall-content|premium-content/i.test((el.id || '') + ' ' + classText(el))) return false;
    var paras;
    try {
      paras = el.querySelectorAll('p');
    } catch (err) {
      return false;
    }
    var total = 0;
    var longOnes = 0;
    Array.prototype.forEach.call(paras, function (p) {
      var length = String(p.textContent || '').replace(/\s+/g, ' ').trim().length;
      total += length;
      if (length >= 80) longOnes += 1;
    });
    return longOnes >= 1 && total >= 120;
  }

  function isHint(el, doc) {
    if (isNonRendered(el) || el === doc.body || el === doc.documentElement) return false;
    if (isArticleContentWrapper(el)) return false;
    var blob = ((el.id || '') + ' ' + classText(el)).toLowerCase();
    var style = (el.getAttribute && el.getAttribute('style')) || '';
    var keyword = HINT_RE.test(blob);
    var inlineFixed = /position\s*:\s*fixed/i.test(style);
    if (!keyword && !inlineFixed) return false;
    return isOverlaySized(el, doc);
  }

  function collectCandidates(root, out, limit) {
    if (!root || !root.querySelectorAll || out.length >= limit) return;
    var nodes;
    try {
      nodes = root.querySelectorAll('[id], [class], [style]');
    } catch (err) {
      return;
    }
    Array.prototype.forEach.call(nodes, function (el) {
      if (out.length >= limit) return;
      out.push(el);
      if (el.shadowRoot) collectCandidates(el.shadowRoot, out, limit);
    });
  }

  function collectPaywallHints(doc, vendorDomains) {
    var vendors = vendorDomains || [];
    var html = doc.documentElement;
    var body = doc.body;
    var fixed = [];
    var nodes = [];
    collectCandidates(doc, nodes, 2500);
    for (var i = 0; i < nodes.length; i += 1) {
      var el = nodes[i];
      if (!el || !isHint(el, doc)) continue;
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
    function computedBox(el) {
      var view = el && el.ownerDocument && el.ownerDocument.defaultView;
      if (!view || !view.getComputedStyle) return { overflow: '', overflowY: '', position: '' };
      try {
        var cs = view.getComputedStyle(el);
        return {
          overflow: cs.overflow || '',
          overflowY: cs.overflowY || '',
          position: cs.position || ''
        };
      } catch (err) {
        return { overflow: '', overflowY: '', position: '' };
      }
    }
    var htmlBox = computedBox(html);
    var bodyBox = computedBox(body);
    return {
      overflow: {
        html: html && html.style ? html.style.overflow || '' : '',
        htmlY: html && html.style ? html.style.overflowY || '' : '',
        body: body && body.style ? body.style.overflow || '' : '',
        bodyY: body && body.style ? body.style.overflowY || '' : '',
        htmlComputed: htmlBox.overflow,
        bodyComputed: bodyBox.overflow,
        htmlPosition: htmlBox.position,
        bodyPosition: bodyBox.position,
        classes: ((html && classText(html)) + ' ' + (body && classText(body))).trim()
      },
      fixedOverlays: fixed,
      vendorScripts: scripts
    };
  }

  return { collectPaywallHints: collectPaywallHints };
});
