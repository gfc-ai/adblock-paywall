(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PaywallCleaner = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  var PAYWALL_RE = /paywall|regwall|piano|tp-modal|tp-backdrop|meter-wall|subscription-wall|gateway-content|o-barrier|cookie-banner|cookieconsent|didomi|onetrust|sp_message/i;

  var GENERIC_REMOVE = [
    '.tp-modal',
    '.tp-backdrop',
    '.tp-container-inner',
    '#paywall',
    '.paywall',
    '.paywall-overlay',
    '.paywall-container',
    '[class*="paywall"]',
    '[id*="paywall"]',
    '[class*="regwall"]',
    '[id*="regwall"]',
    '#gateway-content',
    '[data-testid="inline-barrier"]',
    '[data-testid="paywall"]',
    '.o-barrier',
    '#barrier-page',
    '#sp_message_container',
    '#onetrust-consent-sdk',
    '#onetrust-banner-sdk',
    '#CybotCookiebotDialog',
    '#CybotCookiebotDialogBodyUnderlay',
    '#didomi-host',
    '.didomi-popup-backdrop',
    '.fc-consent-root',
    '#qc-cmp2-container',
    '#usercentrics-root',
    '.cookie-banner',
    '#cookie-banner',
    '.cookie-consent-banner',
    '#cookieconsent',
    '.cc-window',
    '#cookie-law-info-bar',
    '.cky-consent-container'
  ];

  var SCROLL_CLASSES = [
    'no-scroll',
    'noscroll',
    'modal-open',
    'overflow-hidden',
    'tp-modal-open',
    'paywall-active'
  ];

  function unique(list) {
    var seen = Object.create(null);
    var out = [];
    (list || []).forEach(function (item) {
      if (!item || seen[item]) return;
      seen[item] = true;
      out.push(item);
    });
    return out;
  }

  function textLength(el) {
    return String((el && el.textContent) || '').replace(/\s+/g, ' ').trim().length;
  }

  function safeRemove(el) {
    if (!el || !el.parentNode) return false;
    var tag = el.tagName;
    if (!tag || tag === 'HTML' || tag === 'BODY' || tag === 'MAIN' || tag === 'ARTICLE' || tag === 'HEAD') {
      return false;
    }
    if (el.getAttribute && el.getAttribute('role') === 'main') return false;
    var article = el.querySelector && el.querySelector('article, [itemprop="articleBody"], main');
    if (article && textLength(article) > 350) return false;
    el.parentNode.removeChild(el);
    return true;
  }

  function remember(el, captured) {
    if (!captured || captured.length >= 6 || !el || !el.parentNode || !el.cloneNode) return;
    try {
      captured.push(el.cloneNode(true));
    } catch (err) {
      /* Un nodo raro no debe frenar la limpieza. */
    }
  }

  function removeSelector(doc, selector, captured) {
    var nodes;
    try {
      nodes = doc.querySelectorAll(selector);
    } catch (err) {
      return 0;
    }
    var removed = 0;
    Array.prototype.forEach.call(Array.from(nodes), function (el) {
      remember(el, captured);
      if (safeRemove(el)) removed += 1;
    });
    return removed;
  }

  function matchingSiteRules(hostname, siteRules) {
    var host = String(hostname || '').toLowerCase().replace(/\.$/, '').replace(/^www\./, '');
    var keys = Object.keys(siteRules || {}).sort(function (a, b) { return b.length - a.length; });
    var matched = [];
    keys.forEach(function (key) {
      var normalized = String(key).toLowerCase();
      if (host === normalized || host.endsWith('.' + normalized)) {
        matched.push({ site: normalized, rules: siteRules[key] || {} });
      }
    });
    return matched;
  }

  function applySelectors(doc, selectors, fn) {
    (selectors || []).forEach(function (selector) {
      var nodes;
      try {
        nodes = doc.querySelectorAll(selector);
      } catch (err) {
        return;
      }
      Array.prototype.forEach.call(nodes, fn);
    });
  }

  function unblurElement(el) {
    if (!el || !el.style) return;
    var filter = el.style.filter || '';
    var webkit = el.style.webkitFilter || '';
    if (/blur\(/i.test(filter)) el.style.setProperty('filter', 'none', 'important');
    if (/blur\(/i.test(webkit)) el.style.setProperty('-webkit-filter', 'none', 'important');
  }

  function unlimitElement(el) {
    if (!el || !el.style) return;
    if (el.style.maxHeight && el.style.maxHeight !== 'none') {
      el.style.setProperty('max-height', 'none', 'important');
    }
    ['overflow', 'overflow-y'].forEach(function (prop) {
      var value = el.style.getPropertyValue(prop);
      if (/hidden|clip/.test(value)) el.style.setProperty(prop, 'visible', 'important');
    });
  }

  function restoreScroll(doc) {
    [doc.documentElement, doc.body].forEach(function (el) {
      if (!el || !el.style) return;
      ['overflow', 'overflow-y'].forEach(function (prop) {
        var value = el.style.getPropertyValue(prop);
        if (/hidden|clip/.test(value)) el.style.setProperty(prop, 'visible', 'important');
      });
      if (el.style.position === 'fixed') el.style.setProperty('position', 'static', 'important');
      el.style.setProperty('height', 'auto', 'important');
      if (el.classList) {
        SCROLL_CLASSES.forEach(function (name) { el.classList.remove(name); });
      }
    });
  }

  function softenArticle(doc) {
    var nodes;
    try {
      nodes = doc.querySelectorAll('article, [itemprop="articleBody"], .article-body, .articulo-cuerpo, .a_c');
    } catch (err) {
      return;
    }
    Array.prototype.forEach.call(nodes, function (el) {
      unblurElement(el);
      unlimitElement(el);
    });
    var blurred;
    try {
      blurred = doc.querySelectorAll('[style*="blur"]');
    } catch (err) {
      return;
    }
    Array.prototype.forEach.call(blurred, unblurElement);
  }

  function cleanDocument(doc, options) {
    var settings = options || {};
    var captured = [];
    var removed = 0;
    var matched = matchingSiteRules(settings.hostname, settings.siteRules);
    var removeSelectors = GENERIC_REMOVE.slice();
    var unblurSelectors = [];
    var unlimitSelectors = [];

    matched.forEach(function (entry) {
      var rules = entry.rules || {};
      removeSelectors = removeSelectors.concat(rules.remove || []);
      unblurSelectors = unblurSelectors.concat(rules.unblur || []);
      unlimitSelectors = unlimitSelectors.concat(rules.unlimit || []);
      var classes = rules.removeClasses || {};
      Object.keys(classes).forEach(function (target) {
        var el = target === 'html' ? doc.documentElement : target === 'body' ? doc.body : null;
        if (!el || !el.classList) return;
        (classes[target] || []).forEach(function (name) { el.classList.remove(name); });
      });
    });

    unique(removeSelectors).forEach(function (selector) {
      removed += removeSelector(doc, selector, captured);
    });

    applySelectors(doc, unique(unblurSelectors), unblurElement);
    applySelectors(doc, unique(unlimitSelectors), unlimitElement);

    if (removed > 0 || settings.stickyScroll) {
      softenArticle(doc);
      restoreScroll(doc);
    }

    return {
      overlaysRemoved: removed,
      matchedSiteRules: unique(matched.map(function (entry) { return entry.site; })),
      scrollRestored: removed > 0 || Boolean(settings.stickyScroll),
      captured: captured
    };
  }

  function watchMutations(doc, run, debounceMs) {
    var view = doc.defaultView;
    if (!view || !view.MutationObserver || !doc.documentElement) {
      return { disconnect: function () {} };
    }
    var scheduled = false;
    var cleaning = false;
    var stopped = false;
    var observer = new view.MutationObserver(function () {
      if (stopped || cleaning || scheduled) return;
      scheduled = true;
      view.setTimeout(function () {
        scheduled = false;
        if (stopped) return;
        cleaning = true;
        try {
          run();
        } finally {
          cleaning = false;
        }
      }, debounceMs || 50);
    });
    observer.observe(doc.documentElement, { childList: true, subtree: true });
    return {
      disconnect: function () {
        stopped = true;
        observer.disconnect();
      }
    };
  }

  return {
    GENERIC_REMOVE: GENERIC_REMOVE,
    PAYWALL_RE: PAYWALL_RE,
    cleanDocument: cleanDocument,
    watchMutations: watchMutations,
    matchingSiteRules: matchingSiteRules
  };
});
