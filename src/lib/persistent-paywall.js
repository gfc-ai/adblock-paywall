(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PersistentPaywall = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  var KEYWORD_RE = /suscr[ií]bete|hazte suscriptor|contenido exclusivo|suscripci[oó]n|subscribe|sign in to continue|already a subscriber|subscribe to read|for subscribers/i;
  var VENDOR_SELECTOR = '.tp-modal, .tp-backdrop, .paywall, [class*="subscribe-wall"], .snippet-promotion, #cx-candybar, .wsj-paywall, [class*="paywall"]';
  var SCROLL_CLASS_RE = /no-scroll|overflow-hidden|paywall-locked|modal-open/;

  function textOf(el) {
    return String((el && el.textContent) || '').replace(/\s+/g, ' ').trim();
  }

  function classText(el) {
    if (!el) return '';
    if (typeof el.className === 'string') return el.className;
    if (el.getAttribute) return el.getAttribute('class') || '';
    return '';
  }

  function styleOf(el) {
    var view = el && el.ownerDocument && el.ownerDocument.defaultView;
    if (!view || !view.getComputedStyle) return null;
    try {
      return view.getComputedStyle(el);
    } catch (err) {
      return null;
    }
  }

  function hidden(el) {
    var cs = styleOf(el);
    if (!cs) return false;
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse') return true;
    var node = el.parentElement;
    while (node) {
      var parent = styleOf(node);
      if (parent && parent.display === 'none') return true;
      node = node.parentElement;
    }
    return false;
  }

  function shown(el) {
    if (!el || hidden(el)) return false;
    var cs = styleOf(el);
    if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return false;
    return true;
  }

  function walkJson(node, visit) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(function (item) { walkJson(item, visit); });
      return;
    }
    visit(node);
    Object.keys(node).forEach(function (key) { walkJson(node[key], visit); });
  }

  function readJsonLd(doc) {
    var info = { freeFalse: false, article: false };
    var scripts = doc.querySelectorAll ? doc.querySelectorAll('script[type="application/ld+json"]') : [];
    Array.prototype.forEach.call(scripts, function (script) {
      try {
        walkJson(JSON.parse(script.textContent || ''), function (node) {
          if (node.isAccessibleForFree === false || node.isAccessibleForFree === 'false') info.freeFalse = true;
          var type = node['@type'];
          var types = Array.isArray(type) ? type : [type];
          types.forEach(function (name) {
            if (/Article/i.test(String(name || ''))) info.article = true;
          });
        });
      } catch (err) {
        /* JSON-LD ilegible. */
      }
    });
    return info;
  }

  function isArticlePage(doc, ld) {
    if (doc.querySelector && doc.querySelector('article, [itemprop="articleBody"]')) return true;
    return !!(ld && ld.article);
  }

  function articleRoot(doc) {
    if (!doc.querySelector) return doc.body;
    return doc.querySelector('article, [itemprop="articleBody"], main') || doc.body;
  }

  function paragraphCensus(doc) {
    var root = articleRoot(doc);
    var visible = 0;
    var hiddenCount = 0;
    if (!root || !root.querySelectorAll) return { visible: 0, hidden: 0 };
    Array.prototype.forEach.call(root.querySelectorAll('p'), function (p) {
      var length = textOf(p).length;
      if (length < 40) return;
      if (hidden(p)) hiddenCount += 1;
      else visible += length;
    });
    return { visible: visible, hidden: hiddenCount };
  }

  function vendorNodes(doc) {
    var nodes = [];
    if (!doc.querySelectorAll) return nodes;
    try {
      nodes = doc.querySelectorAll(VENDOR_SELECTOR);
    } catch (err) {
      return [];
    }
    var visible = [];
    Array.prototype.forEach.call(nodes, function (el) {
      if (el.closest && el.closest('article, [itemprop="articleBody"]') && textOf(el).length > 600) return;
      if (shown(el)) visible.push(el);
    });
    return visible;
  }

  function scrollLocked(doc) {
    var nodes = [doc.documentElement, doc.body];
    var inlineOrClass = false;
    var paywallClass = false;
    for (var i = 0; i < nodes.length; i += 1) {
      var el = nodes[i];
      if (!el) continue;
      var inline = (el.getAttribute && el.getAttribute('style')) || '';
      if (/overflow(-y)?\s*:\s*(hidden|clip)/i.test(inline) || /position\s*:\s*fixed/i.test(inline)) inlineOrClass = true;
      var classes = classText(el);
      if (SCROLL_CLASS_RE.test(classes)) inlineOrClass = true;
      if (/paywall/.test(classes)) paywallClass = true;
    }
    return { active: inlineOrClass, paywallClass: paywallClass };
  }

  function coverage(el, doc) {
    var rect = null;
    try {
      rect = el.getBoundingClientRect && el.getBoundingClientRect();
    } catch (err) {
      rect = null;
    }
    var view = doc.defaultView || {};
    var vw = Number(view.innerWidth) || 0;
    var vh = Number(view.innerHeight) || 0;
    if (!rect || vw < 1 || vh < 1) return 0;
    return (Number(rect.width) || 0) * (Number(rect.height) || 0) / (vw * vh);
  }

  function isOverlayPosition(el) {
    var cs = styleOf(el);
    var pos = cs && cs.position;
    if (pos === 'fixed' || pos === 'sticky') return true;
    var inline = (el.getAttribute && el.getAttribute('style')) || '';
    return /position\s*:\s*(fixed|sticky)/i.test(inline);
  }

  function findOverlay(doc) {
    var nodes = doc.querySelectorAll ? doc.querySelectorAll('div, section, aside, dialog') : [];
    var best = null;
    var bestCover = 0;
    Array.prototype.forEach.call(nodes, function (el) {
      if (!shown(el) || !isOverlayPosition(el)) return;
      if (!KEYWORD_RE.test(textOf(el))) return;
      var cover = coverage(el, doc);
      if (cover > 0.3 && cover > bestCover) {
        best = el;
        bestCover = cover;
      }
    });
    return best;
  }

  function snippet(el) {
    if (!el || !el.outerHTML) return '';
    return String(el.outerHTML).replace(/\s+/g, ' ').trim().slice(0, 5000);
  }

  function detect(doc, context) {
    var extra = context || {};
    var revealed = Number(extra.revealedHiddenParagraphs) || 0;
    var ld = readJsonLd(doc);
    var census = paragraphCensus(doc);
    var vendors = vendorNodes(doc);
    var overlay = findOverlay(doc);
    var locked = scrollLocked(doc);
    var hard = ld.freeFalse && census.visible < 600 && census.hidden === 0 && revealed === 0 && vendors.length > 0;
    var signals = [];
    var strong = [];
    if (overlay) {
      signals.push('overlay');
      strong.push('overlay');
    }
    if (locked.active && (overlay || vendors.length || hard || locked.paywallClass)) signals.push('scroll-locked');
    if (hard) {
      signals.push('hard-paywall');
      strong.push('hard-paywall');
    }
    if (vendors.length) signals.push('vendor');
    var article = isArticlePage(doc, ld);
    var detected = article && (strong.length > 0 || signals.length >= 2);
    var sample = overlay || vendors[0] || null;
    return {
      detected: detected,
      hardPaywallDetected: hard,
      signals: signals,
      snippet: snippet(sample),
      articlePage: article
    };
  }

  return { detect: detect };
});
