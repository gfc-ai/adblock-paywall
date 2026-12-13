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
    '[id^="sp_message_container"]',
    '.sp_veil',
    '#onetrust-consent-sdk',
    '#onetrust-banner-sdk',
    '.onetrust-pc-dark-filter',
    '#CybotCookiebotDialog',
    '#CybotCookiebotDialogBodyUnderlay',
    '#didomi-host',
    '.didomi-host',
    '.didomi-popup-backdrop',
    '.didomi-notice-popup',
    '.fc-consent-root',
    '#qc-cmp2-container',
    '.qc-cmp2-container',
    '#usercentrics-root',
    '.cookie-banner',
    '#cookie-banner',
    '.cookie-consent-banner',
    '#cookieconsent',
    '.cc-window',
    '#cookie-law-info-bar',
    '.cky-consent-container'
  ];

  var CONSENT_SCROLL_CLASSES = [
    'didomi-popup-open',
    'sp-message-open'
  ];

  var SCROLL_CLASSES = [
    'no-scroll',
    'noscroll',
    'modal-open',
    'overflow-hidden',
    'tp-modal-open',
    'paywall-active'
  ].concat(CONSENT_SCROLL_CLASSES);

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

  var CONSENT_RE = /consent|cookie-?banner|cookieconsent|cookie-notice|cookie-law|didomi|onetrust|qc-cmp|quantcast|sp_message|sp_veil|sp-message|gdpr|cookiebot|usercentrics|iubenda|osano|axeptio|cky-|trustarc|evidon|fc-consent|fc-dialog|dark-filter|notice-popup|popup-backdrop|privacy-manager/i;
  var BACKDROP_RE = /backdrop|dark-filter|overlay|veil|notice-popup|popup-backdrop/i;
  var ARTICLE_WRAPPER_RE = /not-granted|paywall-content|premium-content/i;
  var TEASER_RE = /full-suscriptor|paywall-teaser|subscribe-box|subscription-box/i;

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

  function coversViewport(el, doc) {
    var box = boxOf(el);
    var vp = viewportOf(doc);
    if (box.width < 1 || box.height < 1 || vp.width < 1 || vp.height < 1) return false;
    return box.width / vp.width >= 0.8 && box.height / vp.height >= 0.8;
  }

  function isOverlayPosition(el) {
    var style = (el.getAttribute && el.getAttribute('style')) || '';
    if (/position\s*:\s*(fixed|absolute)/i.test(style)) return true;
    var view = el.ownerDocument && el.ownerDocument.defaultView;
    if (!view || !view.getComputedStyle) return false;
    try {
      var position = view.getComputedStyle(el).position;
      return position === 'fixed' || position === 'absolute';
    } catch (err) {
      return false;
    }
  }

  function consentText(el) {
    var role = (el.getAttribute && el.getAttribute('role')) || '';
    return ((el.id || '') + ' ' + classText(el) + ' ' + role).toLowerCase();
  }

  function isConsentRelated(el) {
    return !!el && CONSENT_RE.test(consentText(el));
  }

  function hidesArticle(el) {
    if (!el || !el.querySelector) return false;
    var article;
    try {
      article = el.querySelector('article, [itemprop="articleBody"], main');
    } catch (err) {
      return false;
    }
    return !!(article && textLength(article) > 350);
  }

  function parentElementOf(el) {
    if (!el) return null;
    if (el.parentElement) return el.parentElement;
    var parent = el.parentNode;
    if (parent && parent.host) return parent.host;
    return null;
  }

  function containsNode(ancestor, node) {
    if (!ancestor || !node || ancestor === node) return false;
    if (ancestor.contains && ancestor.contains(node)) return true;
    var current = node;
    while (current) {
      if (current === ancestor) return true;
      if (current.parentNode && current.parentNode.host) current = current.parentNode.host;
      else current = current.parentElement || null;
    }
    return false;
  }

  function queryAllDeep(root, selector) {
    var out = [];
    if (!root || !root.querySelectorAll) return out;
    var found;
    try {
      found = root.querySelectorAll(selector);
    } catch (err) {
      return out;
    }
    Array.prototype.forEach.call(found, function (el) { out.push(el); });
    var all;
    try {
      all = root.querySelectorAll('*');
    } catch (err) {
      return out;
    }
    Array.prototype.forEach.call(all, function (el) {
      if (!el.shadowRoot) return;
      queryAllDeep(el.shadowRoot, selector).forEach(function (hit) { out.push(hit); });
    });
    return out;
  }

  function eachElementDeep(root, fn) {
    if (!root || !root.querySelectorAll) return;
    var all;
    try {
      all = root.querySelectorAll('*');
    } catch (err) {
      return;
    }
    Array.prototype.forEach.call(all, function (el) {
      fn(el);
      if (el.shadowRoot) eachElementDeep(el.shadowRoot, fn);
    });
  }

  function isArticleContentWrapper(el) {
    if (!el || isNonRendered(el) || !el.querySelectorAll || !el.ownerDocument) return false;
    if (el === el.ownerDocument.body || el === el.ownerDocument.documentElement) return false;
    if (!ARTICLE_WRAPPER_RE.test(classText(el))) return false;
    var paras;
    try {
      paras = el.querySelectorAll('p');
    } catch (err) {
      return false;
    }
    var total = 0;
    var longOnes = 0;
    Array.prototype.forEach.call(paras, function (p) {
      var length = textLength(p);
      total += length;
      if (length >= 80) longOnes += 1;
    });
    return longOnes >= 1 && total >= 120;
  }

  function revealDisplay(el) {
    var tag = el.tagName || '';
    if (tag === 'LI') return 'list-item';
    if (tag === 'TD' || tag === 'TH') return 'table-cell';
    if (tag === 'TR') return 'table-row';
    if (/^(SPAN|A|STRONG|EM|B|I|SMALL|SUB|SUP|ABBR|CITE|TIME|MARK|U|S|BR|WBR)$/.test(tag)) return 'inline';
    return 'block';
  }

  function revealNode(el) {
    if (!el || !el.style || isNonRendered(el)) return;
    el.style.setProperty('display', revealDisplay(el), 'important');
    el.style.setProperty('visibility', 'visible', 'important');
    el.style.setProperty('max-height', 'none', 'important');
    el.style.setProperty('overflow', 'visible', 'important');
    el.style.setProperty('overflow-y', 'visible', 'important');
    el.style.setProperty('filter', 'none', 'important');
    el.style.setProperty('-webkit-filter', 'none', 'important');
    el.style.setProperty('-webkit-line-clamp', 'unset', 'important');
    el.style.setProperty('mask', 'none', 'important');
    el.style.setProperty('-webkit-mask', 'none', 'important');
    el.style.setProperty('mask-image', 'none', 'important');
    el.style.setProperty('-webkit-mask-image', 'none', 'important');
  }

  function unlockClosedStory(el) {
    var doc = el.ownerDocument;
    [doc.documentElement, doc.body].forEach(function (node) {
      if (node && node.classList) node.classList.remove('closed-content');
    });
    var current = el;
    while (current && current !== doc) {
      if (current.classList && current.classList.contains('closed-content')) {
        current.classList.remove('closed-content');
      }
      if (current.getAttribute && current.getAttribute('data-user-access') === 'false') {
        current.setAttribute('data-user-access', 'true');
      }
      current = parentElementOf(current);
    }
  }

  function hideTeaserNear(el) {
    var parent = el.parentElement || (el.parentNode && el.parentNode.host);
    if (!parent || !parent.children) return;
    Array.prototype.forEach.call(parent.children, function (sib) {
      if (sib === el || isArticleContentWrapper(sib)) return;
      if (!TEASER_RE.test(classText(sib))) return;
      safeRemove(sib);
    });
  }

  function revealArticleWrapper(el) {
    if (!isArticleContentWrapper(el)) return;
    unlockClosedStory(el);
    hideTeaserNear(el);
    revealNode(el);
    var nodes;
    try {
      nodes = el.querySelectorAll('*');
    } catch (err) {
      return;
    }
    Array.prototype.forEach.call(nodes, revealNode);
  }

  function revealArticleWrappers(doc) {
    var found = [];
    eachElementDeep(doc, function (el) {
      if (isArticleContentWrapper(el)) found.push(el);
    });
    found.forEach(revealArticleWrapper);
  }

  function safeRemove(el) {
    if (!el || !el.parentNode || isNonRendered(el)) return false;
    var tag = el.tagName;
    if (!tag || tag === 'HTML' || tag === 'BODY' || tag === 'MAIN' || tag === 'ARTICLE' || tag === 'HEAD') {
      return false;
    }
    if (el.getAttribute && el.getAttribute('role') === 'main') return false;
    if (isArticleContentWrapper(el)) return false;
    if (hidesArticle(el)) return false;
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
    var nodes = queryAllDeep(doc, selector);
    var removed = 0;
    nodes.forEach(function (el) {
      if (isNonRendered(el) || el.tagName === 'HTML' || el.tagName === 'BODY') return;
      if (isArticleContentWrapper(el)) {
        revealArticleWrapper(el);
        return;
      }
      remember(el, captured);
      if (safeRemove(el)) removed += 1;
    });
    return removed;
  }

  function isDialogOrBackdrop(el, doc) {
    var role = el.getAttribute && el.getAttribute('role');
    if (role === 'dialog') return true;
    if (BACKDROP_RE.test(consentText(el))) return true;
    return coversViewport(el, doc) && isOverlayPosition(el);
  }

  function expandConsentCluster(doc, seeds) {
    var cluster = [];
    function add(el) {
      if (!el || isNonRendered(el) || el === doc.body || el === doc.documentElement) return;
      if (cluster.indexOf(el) !== -1) return;
      cluster.push(el);
    }
    seeds.forEach(function (el) {
      add(el);
      var parent = parentElementOf(el);
      while (parent && parent !== doc.body && parent !== doc.documentElement) {
        if (isConsentRelated(parent) && !hidesArticle(parent)) add(parent);
        parent = parentElementOf(parent);
      }
      var container = el.parentElement || (el.parentNode && el.parentNode.host);
      if (!container || !container.children) return;
      Array.prototype.forEach.call(container.children, function (sib) {
        if (sib === el || isNonRendered(sib) || !isConsentRelated(sib)) return;
        if (isDialogOrBackdrop(sib, doc)) add(sib);
      });
    });
    return cluster.filter(function (el) {
      return !cluster.some(function (other) {
        return other !== el && containsNode(other, el);
      });
    });
  }

  function removeFullViewportConsent(doc, captured) {
    var seeds = [];
    eachElementDeep(doc, function (el) {
      if (isNonRendered(el) || el === doc.body || el === doc.documentElement) return;
      if (!isConsentRelated(el) || !isOverlayPosition(el) || !coversViewport(el, doc)) return;
      seeds.push(el);
    });
    if (!seeds.length) return 0;
    var removed = 0;
    expandConsentCluster(doc, seeds).forEach(function (el) {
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

  function stripConsentScrollLocks(doc) {
    [doc.documentElement, doc.body].forEach(function (el) {
      if (!el || !el.classList) return;
      CONSENT_SCROLL_CLASSES.forEach(function (name) { el.classList.remove(name); });
    });
  }

  function hasConsentScrollLock(doc) {
    var nodes = [doc.documentElement, doc.body];
    for (var i = 0; i < nodes.length; i += 1) {
      var el = nodes[i];
      if (!el || !el.classList) continue;
      for (var c = 0; c < CONSENT_SCROLL_CLASSES.length; c += 1) {
        if (el.classList.contains(CONSENT_SCROLL_CLASSES[c])) return true;
      }
    }
    return false;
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
    var revealSelectors = [];
    var attributeRules = [];

    matched.forEach(function (entry) {
      var rules = entry.rules || {};
      removeSelectors = removeSelectors.concat(rules.remove || []);
      unblurSelectors = unblurSelectors.concat(rules.unblur || []);
      unlimitSelectors = unlimitSelectors.concat(rules.unlimit || []);
      revealSelectors = revealSelectors.concat(rules.reveal || []);
      if (rules.setAttributes) attributeRules.push(rules.setAttributes);
      var classes = rules.removeClasses || {};
      Object.keys(classes).forEach(function (target) {
        var el = target === 'html' ? doc.documentElement : target === 'body' ? doc.body : null;
        if (!el || !el.classList) return;
        (classes[target] || []).forEach(function (name) { el.classList.remove(name); });
      });
    });

    revealArticleWrappers(doc);
    applySelectors(doc, unique(revealSelectors), function (el) {
      if (isArticleContentWrapper(el)) revealArticleWrapper(el);
      else revealNode(el);
    });
    attributeRules.forEach(function (groups) {
      Object.keys(groups || {}).forEach(function (selector) {
        var attrs = groups[selector] || {};
        applySelectors(doc, [selector], function (el) {
          Object.keys(attrs).forEach(function (name) {
            if (el.getAttribute && el.getAttribute(name) !== String(attrs[name])) {
              el.setAttribute(name, attrs[name]);
            }
          });
        });
      });
    });

    unique(removeSelectors).forEach(function (selector) {
      removed += removeSelector(doc, selector, captured);
    });
    removed += removeFullViewportConsent(doc, captured);
    stripConsentScrollLocks(doc);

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
    var delay = debounceMs || 50;
    var scheduled = false;
    var cleaning = false;
    var pending = false;
    var stopped = false;
    var bodyClassObserved = false;
    var observedShadows = typeof WeakSet === 'function' ? new WeakSet() : null;

    var childObserver = new view.MutationObserver(function () {
      if (stopped) return;
      if (cleaning) {
        pending = true;
        return;
      }
      schedule();
    });

    var classObserver = new view.MutationObserver(function () {
      if (stopped || !hasConsentScrollLock(doc)) return;
      if (cleaning) {
        pending = true;
        return;
      }
      schedule();
    });

    function attachShadows(root) {
      if (!observedShadows || !root || !root.querySelectorAll) return;
      var all;
      try {
        all = root.querySelectorAll('*');
      } catch (err) {
        return;
      }
      Array.prototype.forEach.call(all, function (el) {
        if (!el.shadowRoot || observedShadows.has(el.shadowRoot)) return;
        try {
          childObserver.observe(el.shadowRoot, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['class', 'data-user-access']
          });
          observedShadows.add(el.shadowRoot);
        } catch (err) {
          return;
        }
        attachShadows(el.shadowRoot);
      });
    }

    function observeLockClasses() {
      try {
        classObserver.observe(doc.documentElement, { attributes: true, attributeFilter: ['class'] });
      } catch (err) {
        /* Sin documento no hay clase de scroll que vigilar. */
      }
      if (!doc.body || bodyClassObserved) return;
      try {
        classObserver.observe(doc.body, { attributes: true, attributeFilter: ['class'] });
        bodyClassObserved = true;
      } catch (err) {
        /* El body puede no existir en document_start. */
      }
    }

    function schedule() {
      if (stopped || scheduled) return;
      scheduled = true;
      view.setTimeout(function () {
        scheduled = false;
        if (stopped) return;
        cleaning = true;
        pending = false;
        try {
          run();
          attachShadows(doc);
          observeLockClasses();
        } finally {
          cleaning = false;
          if (pending && !stopped) schedule();
        }
      }, delay);
    }

    childObserver.observe(doc.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'data-user-access']
    });
    attachShadows(doc);
    observeLockClasses();
    return {
      disconnect: function () {
        stopped = true;
        childObserver.disconnect();
        classObserver.disconnect();
      }
    };
  }

  return {
    GENERIC_REMOVE: GENERIC_REMOVE,
    PAYWALL_RE: PAYWALL_RE,
    cleanDocument: cleanDocument,
    watchMutations: watchMutations,
    matchingSiteRules: matchingSiteRules,
    isArticleContentWrapper: isArticleContentWrapper
  };
});
