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

  var scanRoots = null;

  function collectScanRoots(doc) {
    var roots = [doc];
    function walk(root) {
      var all;
      try {
        all = root.querySelectorAll('*');
      } catch (err) {
        return;
      }
      Array.prototype.forEach.call(all, function (el) {
        if (!el.shadowRoot) return;
        roots.push(el.shadowRoot);
        walk(el.shadowRoot);
      });
    }
    walk(doc);
    return roots;
  }

  function queryAllDeep(root, selector) {
    var out = [];
    if (!root || !root.querySelectorAll) return out;
    var roots = scanRoots && (root === scanRoots[0] || root.nodeType === 9) ? scanRoots : null;
    if (!roots) {
      try {
        Array.prototype.forEach.call(root.querySelectorAll(selector), function (el) { out.push(el); });
      } catch (err) {
        return out;
      }
      return out;
    }
    roots.forEach(function (scope) {
      try {
        Array.prototype.forEach.call(scope.querySelectorAll(selector), function (el) { out.push(el); });
      } catch (err) {
        /* Selector no aplicable en este árbol. */
      }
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

  function holdsArticleProse(el) {
    if (!el || isNonRendered(el) || !el.ownerDocument) return false;
    if (el === el.ownerDocument.body || el === el.ownerDocument.documentElement) return false;
    if (isArticleContentWrapper(el)) return true;
    var paras = [];
    try {
      paras = el.querySelectorAll ? el.querySelectorAll('p') : [];
    } catch (err) {
      paras = [];
    }
    var total = 0;
    var longOnes = 0;
    Array.prototype.forEach.call(paras, function (p) {
      var length = textLength(p);
      total += length;
      if (length >= 80) longOnes += 1;
    });
    if (longOnes >= 2 && total >= 160) return true;
    var own = textLength(el);
    if (own < 80 || paras.length) return false;
    var parent = el.parentElement;
    var inParagraph = parent && parent.tagName === 'P';
    var inArticle = false;
    try {
      inArticle = !!(el.closest && el.closest('article, [itemprop="articleBody"]'));
    } catch (err) {
      inArticle = false;
    }
    if (!(inParagraph || (el.tagName === 'SPAN' && inArticle))) return false;
    return !/suscr[ií]bete|subscribe to|sign in to continue/i.test(String(el.textContent || '').slice(0, 60));
  }

  function revealKeptContent(el) {
    if (!el) return;
    if (el.hasAttribute && el.hasAttribute('hidden')) el.removeAttribute('hidden');
    if (isArticleContentWrapper(el)) {
      revealArticleWrapper(el);
      return;
    }
    revealNode(el);
    var nodes = [];
    try {
      nodes = el.querySelectorAll ? el.querySelectorAll('p, h2, h3, li, blockquote, figure') : [];
    } catch (err) {
      nodes = [];
    }
    Array.prototype.forEach.call(nodes, function (node) {
      if (node.hasAttribute && node.hasAttribute('hidden')) node.removeAttribute('hidden');
      revealNode(node);
    });
  }

  function revealDisplay(el) {
    var tag = el.tagName || '';
    if (tag === 'LI') return 'list-item';
    if (tag === 'TD' || tag === 'TH') return 'table-cell';
    if (tag === 'TR') return 'table-row';
    if (/^(SPAN|A|STRONG|EM|B|I|SMALL|SUB|SUP|ABBR|CITE|TIME|MARK|U|S|BR|WBR)$/.test(tag)) return 'inline';
    return 'block';
  }

  function setImportant(el, prop, value) {
    if (!el || !el.style || isNonRendered(el)) return;
    if (el.style.getPropertyValue(prop) === value && el.style.getPropertyPriority(prop) === 'important') return;
    el.style.setProperty(prop, value, 'important');
  }

  function isAdSlot(el) {
    if (!el || !el.closest) return false;
    try {
      return !!el.closest('.article-body__adv, .article-adv, .publicidad, .adsbygoogle, [data-video-adv], #taboola-mid-article-organic-thumbnail');
    } catch (err) {
      return false;
    }
  }

  function revealNode(el) {
    if (!el || !el.style || isNonRendered(el) || isAdSlot(el)) return;
    if (el.hasAttribute && el.hasAttribute('hidden')) el.removeAttribute('hidden');
    setImportant(el, 'display', revealDisplay(el));
    setImportant(el, 'visibility', 'visible');
    setImportant(el, 'max-height', 'none');
    setImportant(el, 'overflow', 'visible');
    setImportant(el, 'overflow-y', 'visible');
    setImportant(el, 'filter', 'none');
    setImportant(el, '-webkit-filter', 'none');
    setImportant(el, '-webkit-line-clamp', 'unset');
    setImportant(el, 'mask', 'none');
    setImportant(el, '-webkit-mask', 'none');
    setImportant(el, 'mask-image', 'none');
    setImportant(el, '-webkit-mask-image', 'none');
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
    if (holdsArticleProse(el)) return false;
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
      if (holdsArticleProse(el)) {
        revealKeptContent(el);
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

  var SCROLL_LOCK_RE = /no-scroll|noscroll|overflow-hidden|modal-open|paywall-locked|scroll-lock|disable-scroll|blocked-scroll|fixed-body/;

  function hasScrollLockClass(doc) {
    var nodes = [doc.documentElement, doc.body];
    for (var i = 0; i < nodes.length; i += 1) {
      var el = nodes[i];
      if (!el) continue;
      if (SCROLL_LOCK_RE.test(classText(el))) return true;
      if (!el.classList) continue;
      for (var c = 0; c < SCROLL_CLASSES.length; c += 1) {
        if (el.classList.contains(SCROLL_CLASSES[c])) return true;
      }
    }
    return false;
  }

  function hasInlineScrollLock(doc) {
    var nodes = [doc.documentElement, doc.body];
    for (var i = 0; i < nodes.length; i += 1) {
      var el = nodes[i];
      if (!el || !el.getAttribute) continue;
      var inline = el.getAttribute('style') || '';
      if (/overflow(-y)?\s*:\s*(hidden|clip)/i.test(inline) || /position\s*:\s*fixed/i.test(inline)) return true;
    }
    return false;
  }

  function restoreScroll(doc) {
    [doc.documentElement, doc.body].forEach(function (el) {
      if (!el || !el.style) return;
      ['overflow', 'overflow-y'].forEach(function (prop) {
        var value = el.style.getPropertyValue(prop);
        if (/hidden|clip/.test(value)) setImportant(el, prop, 'visible');
      });
      if (el.style.position === 'fixed') setImportant(el, 'position', 'static');
      var height = el.style.getPropertyValue('height');
      if (height && height !== 'auto' && hasScrollLockClass(doc)) setImportant(el, 'height', 'auto');
      if (el.classList) {
        Array.prototype.slice.call(el.classList).forEach(function (name) {
          if (SCROLL_CLASSES.indexOf(name) !== -1 || SCROLL_LOCK_RE.test(name)) el.classList.remove(name);
        });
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

  var LOCK_CLASS_RE = /closed|locked|paywall|premium-only|subscriber-only|not-granted|restricted|truncat/i;
  var SKIP_REGION_RE = /(?:^|[\s_-])(?:nav|menu|modal|dialog|accordion|faq|cookie|consent|tablist|tabpanel|tabs|dropdown|submenu|sr-only|visually-hidden|screen-reader)(?:$|[\s_-])/i;
  var TEASER_HINT_RE = /subscribe|suscri|teaser|regwall|paywall|full-suscriptor|meter-wall|premium-prompt|fade|gradient/i;

  function computedStyle(el) {
    var view = el && el.ownerDocument && el.ownerDocument.defaultView;
    if (!view || !view.getComputedStyle) return null;
    try {
      return view.getComputedStyle(el);
    } catch (err) {
      return null;
    }
  }

  function isSrOnly(el) {
    return /sr-only|visually-hidden|screen-reader|screenreader/i.test(classText(el) + ' ' + ((el && el.id) || ''));
  }

  function inSkippedRegion(el, root) {
    var node = el;
    while (node && node !== root) {
      if (isNonRendered(node) || isSrOnly(node)) return true;
      var tag = node.tagName;
      if (tag === 'NAV' || tag === 'HEADER' || tag === 'FOOTER' || tag === 'ASIDE' || tag === 'DIALOG' || tag === 'TEMPLATE' || tag === 'NOSCRIPT') {
        return true;
      }
      if (tag === 'DETAILS' && !node.open) return true;
      var role = (node.getAttribute && node.getAttribute('role')) || '';
      if (/^(navigation|dialog|tablist|menu|tabpanel)$/.test(role)) return true;
      if (SKIP_REGION_RE.test(classText(node) + ' ' + (node.id || ''))) return true;
      node = node.parentElement;
    }
    return isSrOnly(el);
  }

  function isChromeRegion(el) {
    if (!el || isNonRendered(el)) return true;
    var tag = el.tagName;
    if (tag === 'NAV' || tag === 'HEADER' || tag === 'FOOTER' || tag === 'ASIDE' || tag === 'DIALOG') return true;
    var role = (el.getAttribute && el.getAttribute('role')) || '';
    if (/^(navigation|dialog|tablist|menu)$/.test(role)) return true;
    return SKIP_REGION_RE.test(classText(el) + ' ' + (el.id || '')) || isSrOnly(el);
  }

  function contentStats(el) {
    var nodes;
    try {
      nodes = el.querySelectorAll('p, h2, h3, li, blockquote, figure');
    } catch (err) {
      return { n: 0, total: 0, long: 0 };
    }
    var n = 0;
    var total = 0;
    var long = 0;
    Array.prototype.forEach.call(nodes, function (node) {
      if (inSkippedRegion(node, el)) return;
      var length = textLength(node);
      if (length < 20) return;
      n += 1;
      total += length;
      if (length >= 80) long += 1;
    });
    return { n: n, total: total, long: long };
  }

  function jsonLdPaywall(doc) {
    var scripts = doc.querySelectorAll ? doc.querySelectorAll('script[type="application/ld+json"]') : [];
    var flagged = false;
    function walk(node) {
      if (!node || typeof node !== 'object' || flagged) return;
      if (Array.isArray(node)) {
        node.forEach(walk);
        return;
      }
      if (node.isAccessibleForFree === false || node.isAccessibleForFree === 'False' || node.isAccessibleForFree === 'false') {
        flagged = true;
        return;
      }
      Object.keys(node).forEach(function (key) { walk(node[key]); });
    }
    Array.prototype.forEach.call(scripts, function (script) {
      try {
        walk(JSON.parse(script.textContent || ''));
      } catch (err) {
        /* Un JSON-LD roto no decide el artículo. */
      }
    });
    return flagged;
  }

  function cssRules(doc) {
    var out = [];
    var sheets = doc.styleSheets;
    if (!sheets) return out;
    for (var i = 0; i < sheets.length; i += 1) {
      var rules;
      try {
        rules = sheets[i].cssRules;
      } catch (err) {
        continue;
      }
      if (!rules) continue;
      for (var r = 0; r < rules.length; r += 1) out.push(rules[r]);
    }
    return out;
  }

  function hasGradientPseudo(el) {
    if (!el || !el.ownerDocument) return false;
    var rules = cssRules(el.ownerDocument);
    for (var i = 0; i < rules.length; i += 1) {
      var rule = rules[i];
      if (!rule || !rule.selectorText || !rule.cssText || !/gradient/i.test(rule.cssText)) continue;
      if (!/::?(?:before|after)/i.test(rule.selectorText)) continue;
      var parts = rule.selectorText.split(',');
      for (var p = 0; p < parts.length; p += 1) {
        var base = parts[p].replace(/::?(?:before|after)\s*$/i, '').trim();
        if (!base) continue;
        try {
          if (el.matches(base)) return true;
        } catch (err) {
          /* Selector no aplicable. */
        }
      }
    }
    return false;
  }

  function isVisuallyHidden(el) {
    var cs = computedStyle(el);
    if (!cs) return false;
    if (cs.display === 'none') return true;
    if (cs.visibility === 'hidden' || cs.visibility === 'collapse') return true;
    if (String(cs.opacity) === '0') return true;
    if (/blur\(/i.test(cs.filter || '')) return true;
    var clamp = cs.webkitLineClamp || (cs.getPropertyValue && cs.getPropertyValue('-webkit-line-clamp')) || '';
    if (clamp && clamp !== 'none' && clamp !== 'unset' && clamp !== '0') return true;
    var maxH = cs.maxHeight || '';
    var overflow = (cs.overflow || '') + ' ' + (cs.overflowY || '');
    if (/hidden|clip/.test(overflow)) {
      if (maxH === '0px' || cs.height === '0px') return true;
      var amount = parseFloat(maxH);
      if (maxH && maxH !== 'none' && !isNaN(amount)) {
        if (/px$/.test(String(maxH).trim()) && amount > 0 && amount <= 240) return true;
        if (/(em|rem)$/.test(String(maxH).trim()) && amount > 0 && amount <= 8) return true;
      }
    }
    var mask = (cs.maskImage || '') + (cs.webkitMaskImage || '');
    if (cs.getPropertyValue) {
      mask += cs.getPropertyValue('mask-image') || '';
      mask += cs.getPropertyValue('-webkit-mask-image') || '';
    }
    if (/gradient/i.test(mask)) return true;
    var userSelect = cs.userSelect || (cs.getPropertyValue && cs.getPropertyValue('user-select')) || '';
    if (userSelect === 'none' && (hasGradientPseudo(el) || hasGradientPseudo(el.parentElement))) return true;
    return false;
  }

  function isEffectivelyHidden(el, root) {
    var node = el;
    while (node) {
      if (isVisuallyHidden(node)) return true;
      if (node === root) break;
      node = node.parentElement;
    }
    return false;
  }

  function findArticleRoot(doc, broad) {
    var selectors = ['article', '[itemprop="articleBody"]'];
    if (broad) selectors.push('main', '[role="main"]');
    var best = null;
    var bestTotal = 0;
    selectors.forEach(function (selector) {
      var nodes;
      try {
        nodes = doc.querySelectorAll(selector);
      } catch (err) {
        return;
      }
      Array.prototype.forEach.call(nodes, function (el) {
        if (isChromeRegion(el)) return;
        var stats = contentStats(el);
        if (stats.total > bestTotal && stats.total >= 120) {
          best = el;
          bestTotal = stats.total;
        }
      });
    });
    if (best) {
      var inner = null;
      try {
        inner = best.querySelector('article, [itemprop="articleBody"]');
      } catch (err) {
        inner = null;
      }
      if (inner && inner !== best && !isChromeRegion(inner)) {
        var innerStats = contentStats(inner);
        if (innerStats.total >= bestTotal * 0.6 && innerStats.total >= 120) return inner;
      }
      return best;
    }
    return best;
  }

  function forceShow(el) {
    if (!el || !el.style || isNonRendered(el) || isAdSlot(el)) return;
    if (el.hasAttribute && el.hasAttribute('hidden')) el.removeAttribute('hidden');
    setImportant(el, 'display', revealDisplay(el));
    setImportant(el, 'visibility', 'visible');
    setImportant(el, 'opacity', '1');
    setImportant(el, 'max-height', 'none');
    setImportant(el, 'height', 'auto');
    setImportant(el, 'overflow', 'visible');
    setImportant(el, 'overflow-y', 'visible');
    setImportant(el, 'filter', 'none');
    setImportant(el, '-webkit-filter', 'none');
    setImportant(el, '-webkit-line-clamp', 'unset');
    setImportant(el, '-webkit-box-orient', 'unset');
    setImportant(el, 'mask', 'none');
    setImportant(el, '-webkit-mask', 'none');
    setImportant(el, 'mask-image', 'none');
    setImportant(el, '-webkit-mask-image', 'none');
    setImportant(el, 'user-select', 'text');
    setImportant(el, '-webkit-user-select', 'text');
    if (el.getAttribute && el.getAttribute('aria-hidden') === 'true') el.removeAttribute('aria-hidden');
  }

  function ensureRevealStyle(doc) {
    if (!doc.getElementById || doc.getElementById('abp-hidden-reveal')) return;
    var style = doc.createElement('style');
    style.id = 'abp-hidden-reveal';
    style.textContent = '[data-abp-reveal="1"]::before,[data-abp-reveal="1"]::after{content:none !important;display:none !important;background:none !important;background-image:none !important;height:0 !important;max-height:0 !important;}';
    (doc.head || doc.documentElement).appendChild(style);
  }

  function neutralizeGradients(doc, root) {
    var marked = false;
    cssRules(doc).forEach(function (rule) {
      if (!rule || !rule.selectorText || !rule.cssText || !/gradient/i.test(rule.cssText)) return;
      if (!/::?(?:before|after)/i.test(rule.selectorText)) return;
      rule.selectorText.split(',').forEach(function (part) {
        var base = part.replace(/::?(?:before|after)\s*$/i, '').trim();
        if (!base) return;
        var matches = [];
        try {
          matches = root.querySelectorAll(base);
        } catch (err) {
          matches = [];
        }
        Array.prototype.forEach.call(matches, function (el) {
          if (el !== root && !root.contains(el)) return;
          if (isAdSlot(el) || inSkippedRegion(el, root)) return;
          el.setAttribute('data-abp-reveal', '1');
          marked = true;
        });
        try {
          if (root.matches && root.matches(base)) {
            root.setAttribute('data-abp-reveal', '1');
            marked = true;
          }
        } catch (err) {
          /* El contenedor no encaja con ese selector. */
        }
      });
    });
    if (marked) ensureRevealStyle(doc);
  }

  function stripLockMarkers(doc, root) {
    function stripClasses(el) {
      if (!el || !el.classList) return;
      Array.prototype.slice.call(el.classList).forEach(function (name) {
        if (LOCK_CLASS_RE.test(name)) el.classList.remove(name);
      });
    }
    function unlockAttrs(el) {
      if (!el || !el.getAttribute) return;
      if (el.getAttribute('data-user-access') === 'false') el.setAttribute('data-user-access', 'true');
      if (el.hasAttribute && el.hasAttribute('data-paywall')) el.removeAttribute('data-paywall');
      if (el.hasAttribute && el.hasAttribute('data-locked')) el.removeAttribute('data-locked');
    }
    var current = root;
    while (current && current !== doc) {
      stripClasses(current);
      unlockAttrs(current);
      current = current.parentElement;
    }
    stripClasses(doc.documentElement);
    stripClasses(doc.body);
    unlockAttrs(doc.documentElement);
    unlockAttrs(doc.body);
    var locked = [];
    try {
      locked = root.querySelectorAll('[data-user-access="false"], [data-paywall], [data-locked], [aria-hidden="true"]');
    } catch (err) {
      locked = [];
    }
    Array.prototype.forEach.call(locked, function (el) {
      if (inSkippedRegion(el, root) || isSrOnly(el)) return;
      unlockAttrs(el);
      if (el.getAttribute('aria-hidden') === 'true') el.removeAttribute('aria-hidden');
    });
  }

  function hideTeasers(doc, root) {
    var nodes = [];
    var parent = root.parentElement || doc.body;
    if (parent && parent.children) {
      Array.prototype.forEach.call(parent.children, function (el) { nodes.push(el); });
    }
    var inner;
    try {
      inner = root.querySelectorAll('div, aside, section');
    } catch (err) {
      inner = [];
    }
    Array.prototype.forEach.call(inner, function (el) { nodes.push(el); });
    nodes.forEach(function (el) {
      if (!el || el === root || isNonRendered(el) || isAdSlot(el)) return;
      if (root.contains && root.contains(el) && isArticleContentWrapper(el)) return;
      var stats = contentStats(el);
      if (stats.long >= 2 || stats.total > 500) return;
      var blob = classText(el) + ' ' + (el.id || '');
      var fade = /gradient|fade|fader/i.test(blob) || hasGradientPseudo(el);
      if (!TEASER_HINT_RE.test(blob) && !fade) return;
      if (fade && textLength(el) > 80 && !TEASER_HINT_RE.test(blob)) return;
      setImportant(el, 'display', 'none');
    });
  }

  function revealHiddenArticle(doc, seen, broad) {
    if (!doc || !doc.body) return 0;
    var root = findArticleRoot(doc, broad);
    if (!root) return 0;
    var track = seen || new WeakSet();
    var targets = [];
    var nodes;
    try {
      nodes = root.querySelectorAll('p, h2, h3, li, figure, blockquote, div');
    } catch (err) {
      return 0;
    }
    var limit = Math.min(nodes.length, 250);
    for (var i = 0; i < limit; i += 1) {
      var el = nodes[i];
      if (el === root || isNonRendered(el) || isAdSlot(el) || inSkippedRegion(el, root) || isSrOnly(el)) continue;
      var stats = el.tagName === 'DIV' ? contentStats(el) : null;
      var substantial = stats
        ? (stats.n >= 3 || (stats.long >= 1 && stats.total >= 80))
        : textLength(el) >= 80;
      if (!substantial || !isEffectivelyHidden(el, root)) continue;
      targets.push(el);
    }
    if (!targets.length) return 0;
    var added = 0;
    function mark(el) {
      if (!el || track.has(el) || textLength(el) < 40) return;
      track.add(el);
      added += 1;
    }
    targets.forEach(function (el) {
      var current = el;
      while (current) {
        if (isVisuallyHidden(current)) forceShow(current);
        if (current === root) break;
        current = current.parentElement;
      }
      forceShow(el);
      if (el.tagName === 'DIV') {
        var pieces;
        try {
          pieces = el.querySelectorAll('p, h2, h3, li, blockquote, figure');
        } catch (err) {
          pieces = [];
        }
        Array.prototype.forEach.call(pieces, function (piece) {
          if (!inSkippedRegion(piece, root) && !isAdSlot(piece)) {
            forceShow(piece);
            mark(piece);
          }
        });
      } else {
        mark(el);
      }
    });
    if (!added) return 0;
    stripLockMarkers(doc, root);
    hideTeasers(doc, root);
    neutralizeGradients(doc, root);
    return added;
  }

  function longestArticleBody(doc) {
    var best = '';
    var scripts = doc.querySelectorAll ? doc.querySelectorAll('script[type="application/ld+json"]') : [];
    function walk(node) {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        node.forEach(walk);
        return;
      }
      if (typeof node.articleBody === 'string' && node.articleBody.length > best.length) best = node.articleBody;
      Object.keys(node).forEach(function (key) { walk(node[key]); });
    }
    Array.prototype.forEach.call(scripts, function (script) {
      try {
        walk(JSON.parse(script.textContent || ''));
      } catch (err) {
        /* JSON-LD ilegible. */
      }
    });
    return best.replace(/\s+/g, ' ').trim();
  }

  function fillFromJsonLd(doc) {
    var body = longestArticleBody(doc);
    if (body.length < 500) return 0;
    var article = null;
    try {
      article = doc.querySelector('article, [itemprop="articleBody"]');
    } catch (err) {
      article = null;
    }
    if (!article || textLength(article) >= 600) return 0;
    if (article.querySelector('[data-abp-jsonld]')) return 0;
    var holder = doc.createElement('div');
    holder.setAttribute('data-abp-jsonld', '1');
    var parts = body.split(/(?<=\.)\s+(?=[A-ZÁÉÍÓÚÑ«"])/);
    if (parts.length < 2) parts = [body];
    parts.forEach(function (part) {
      var text = String(part || '').trim();
      if (text.length < 40) return;
      var p = doc.createElement('p');
      p.textContent = text;
      holder.appendChild(p);
    });
    if (!holder.childNodes.length) {
      var only = doc.createElement('p');
      only.textContent = body;
      holder.appendChild(only);
    }
    article.appendChild(holder);
    return holder.querySelectorAll('p').length;
  }

  var MARKER_SELECTOR = '[class*="paywall"], [id*="paywall"], [class*="regwall"], [id*="regwall"], [class*="not-granted"], [class*="premium-content"], [class*="subscribe-box"], [class*="full-suscriptor"], [data-paywall], [data-locked], [data-user-access="false"]';
  var CONSENT_PROBE = '[class*="consent"], [id*="consent"], [class*="cookie"], [id*="cookie"], [class*="didomi"], [id*="didomi"], [class*="onetrust"], [id*="onetrust"], [class*="sp_"], [id^="sp_message"], [class*="qc-cmp"], [class*="gdpr"], [class*="usercentrics"]';
  var RELEVANT_RE = /paywall|regwall|consent|cookie|didomi|onetrust|sp_message|sp_veil|qc-cmp|not-granted|premium-content|subscribe-box|full-suscriptor|piano|tinypass|closed-content/i;

  function markerBlob(el) {
    return ((el && el.id) || '') + ' ' + classText(el);
  }

  function hasPaywallMarker(doc) {
    var nodes = [doc.documentElement, doc.body];
    for (var i = 0; i < nodes.length; i += 1) {
      if (nodes[i] && RELEVANT_RE.test(markerBlob(nodes[i])) && /paywall|regwall|not-granted|premium|subscribe|closed-content|full-suscriptor/i.test(markerBlob(nodes[i]))) {
        return true;
      }
    }
    try {
      return !!(doc.querySelector && doc.querySelector(MARKER_SELECTOR));
    } catch (err) {
      return false;
    }
  }

  function vendorScriptPresent(doc, domains) {
    if (!domains || !domains.length || !doc.querySelectorAll) return false;
    var scripts;
    try {
      scripts = doc.querySelectorAll('script[src]');
    } catch (err) {
      return false;
    }
    var limit = Math.min(scripts.length, 40);
    for (var i = 0; i < limit; i += 1) {
      var src = scripts[i].getAttribute('src') || '';
      for (var d = 0; d < domains.length; d += 1) {
        if (domains[d] && src.indexOf(domains[d]) !== -1) return true;
      }
    }
    return false;
  }

  function articleLooksTruncated(article) {
    var nodes;
    try {
      nodes = article.querySelectorAll('p, div, h2, h3, section');
    } catch (err) {
      return false;
    }
    var limit = Math.min(nodes.length, 40);
    for (var i = 0; i < limit; i += 1) {
      var el = nodes[i];
      if (textLength(el) < 80) continue;
      if (el.hasAttribute && el.hasAttribute('hidden')) return true;
      var style = (el.getAttribute && el.getAttribute('style')) || '';
      if (/display\s*:\s*none|visibility\s*:\s*hidden|max-height\s*:\s*\d|filter\s*:[^;]*blur|-webkit-line-clamp\s*:\s*[1-9]/i.test(style)) return true;
      if (isVisuallyHidden(el)) return true;
    }
    return false;
  }

  function paywallSignals(doc, options) {
    var settings = options || {};
    var reasons = [];
    if (!doc) return { active: false, reasons: reasons };
    if (matchingSiteRules(settings.hostname, settings.siteRules).length) reasons.push('site-rule');
    if (jsonLdPaywall(doc)) reasons.push('json-ld');
    if (vendorScriptPresent(doc, settings.vendorDomains)) reasons.push('vendor');
    if (hasPaywallMarker(doc)) reasons.push('marker');
    if (!reasons.length && doc.querySelectorAll) {
      var articles;
      try {
        articles = doc.querySelectorAll('article, [itemprop="articleBody"]');
      } catch (err) {
        articles = [];
      }
      if (articles.length > 0 && articles.length <= 2 && articleLooksTruncated(articles[0])) {
        reasons.push('truncated-article');
      }
    }
    return { active: reasons.length > 0, reasons: reasons };
  }

  function consentPresent(doc) {
    try {
      return !!(doc.querySelector && doc.querySelector(CONSENT_PROBE));
    } catch (err) {
      return false;
    }
  }

  function nodeLooksRelevant(node) {
    if (!node || node.nodeType !== 1) return false;
    if (RELEVANT_RE.test(markerBlob(node))) return true;
    if (node.tagName === 'ARTICLE') return true;
    if (node.shadowRoot) {
      try {
        if (node.shadowRoot.querySelector('[class*="didomi"], [class*="paywall"], [class*="consent"], [role="dialog"]')) return true;
      } catch (err) {
        /* Shadow no consultable. */
      }
    }
    if (node.querySelector && node.childElementCount) {
      try {
        if (node.querySelector('article, [class*="paywall"], [id*="paywall"], [class*="consent"], [id*="didomi"], [class*="cookie"], #didomi-host, .onetrust-pc-dark-filter')) return true;
      } catch (err) {
        return false;
      }
    }
    return false;
  }

  function cleanDocument(doc, options) {
    var settings = options || {};
    var captured = [];
    var removed = 0;
    var revealed = 0;
    var signalInfo = settings.siteEnabled === false ? { active: false, reasons: [] } : paywallSignals(doc, settings);
    var allowReveal = signalInfo.active;
    var broad = signalInfo.reasons.indexOf('json-ld') !== -1
      || signalInfo.reasons.indexOf('site-rule') !== -1
      || signalInfo.reasons.indexOf('vendor') !== -1
      || signalInfo.reasons.indexOf('marker') !== -1;
    scanRoots = collectScanRoots(doc);
    try {
    if (allowReveal) revealed = revealHiddenArticle(doc, settings.revealedSeen, broad);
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

    if (allowReveal) revealArticleWrappers(doc);
    if (allowReveal || revealSelectors.length) {
      applySelectors(doc, unique(revealSelectors), function (el) {
        if (isArticleContentWrapper(el)) revealArticleWrapper(el);
        else revealNode(el);
      });
    }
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
    if (removed > 0 || consentPresent(doc) || allowReveal) {
      removed += removeFullViewportConsent(doc, captured);
    }
    if (removed > 0 || hasConsentScrollLock(doc)) stripConsentScrollLocks(doc);

    if (unblurSelectors.length) applySelectors(doc, unique(unblurSelectors), unblurElement);
    if (unlimitSelectors.length) applySelectors(doc, unique(unlimitSelectors), unlimitElement);

    if (allowReveal) revealed += fillFromJsonLd(doc);

    var acted = removed > 0 || revealed > 0 || settings.stickyScroll;
    if (acted && allowReveal) softenArticle(doc);
    var scrollRestored = acted && (hasScrollLockClass(doc) || hasInlineScrollLock(doc));
    if (scrollRestored) restoreScroll(doc);

    return {
      overlaysRemoved: removed,
      revealedHiddenParagraphs: revealed,
      matchedSiteRules: unique(matched.map(function (entry) { return entry.site; })),
      paywallSignals: signalInfo.reasons,
      scrollRestored: scrollRestored,
      captured: captured
    };
    } finally {
      scanRoots = null;
    }
  }

  function watchMutations(doc, run, debounceMs, options) {
    var view = doc.defaultView;
    var idle = { disconnect: function () {}, active: function () { return false; }, arm: function () {} };
    if (!view || !view.MutationObserver || !doc.documentElement) return idle;
    var settings = options || {};
    var delay = debounceMs === undefined ? 200 : debounceMs;
    var idleMs = settings.idleMs === undefined ? 8000 : settings.idleMs;
    var maxMs = settings.maxMs === undefined ? 20000 : settings.maxMs;
    var maxScans = settings.maxScans === undefined ? 8 : settings.maxScans;
    var scheduled = false;
    var cleaning = false;
    var pending = false;
    var stopped = false;
    var sawWork = false;
    var scans = 0;
    var idleTimer = null;
    var started = Date.now();
    var observedShadows = typeof WeakSet === 'function' ? new WeakSet() : null;
    var observedAttr = typeof WeakSet === 'function' ? new WeakSet() : null;
    var attrObserver = null;

    function stop() {
      if (stopped) return;
      stopped = true;
      childObserver.disconnect();
      classObserver.disconnect();
      if (attrObserver) attrObserver.disconnect();
      if (idleTimer) view.clearTimeout(idleTimer);
      idleTimer = null;
    }

    function armIdle() {
      if (stopped) return;
      if (idleTimer) view.clearTimeout(idleTimer);
      var wait = sawWork ? Math.max(0, maxMs - (Date.now() - started)) : idleMs;
      if (wait <= 0) {
        stop();
        return;
      }
      idleTimer = view.setTimeout(stop, wait);
    }

    function noteMutations(records) {
      if (settings.onMutations) settings.onMutations(records ? records.length : 0);
    }

    function attachShadow(root) {
      if (!root || (observedShadows && observedShadows.has(root))) return;
      try {
        childObserver.observe(root, { childList: true, subtree: true });
        if (observedShadows) observedShadows.add(root);
      } catch (err) {
        /* El shadow puede cerrarse. */
      }
    }

    function attachExistingShadows() {
      var all;
      try {
        all = doc.querySelectorAll('*');
      } catch (err) {
        return;
      }
      Array.prototype.forEach.call(all, function (el) {
        if (el.shadowRoot) attachShadow(el.shadowRoot);
      });
    }

    function ensureAttrWatch() {
      if (!sawWork || stopped) return;
      if (!attrObserver) {
        attrObserver = new view.MutationObserver(function (records) {
          if (stopped) return;
          noteMutations(records);
          if (cleaning) {
            pending = true;
            return;
          }
          schedule();
        });
      }
      var roots = [];
      try {
        roots = doc.querySelectorAll('article, [itemprop="articleBody"]');
      } catch (err) {
        roots = [];
      }
      if (!roots.length && doc.body) roots = [doc.body];
      Array.prototype.forEach.call(roots, function (el) {
        if (observedAttr && observedAttr.has(el)) return;
        try {
          attrObserver.observe(el, {
            attributes: true,
            subtree: true,
            attributeFilter: ['class', 'style', 'hidden', 'aria-hidden', 'data-user-access', 'data-paywall', 'data-locked']
          });
          if (observedAttr) observedAttr.add(el);
        } catch (err) {
          /* Sin nodo no hay estilo que vigilar. */
        }
      });
    }

    function arm() {
      if (stopped) return;
      sawWork = true;
      ensureAttrWatch();
      armIdle();
    }

    function classMatters(el) {
      var text = classText(el);
      return hasConsentScrollLock(doc) || SCROLL_LOCK_RE.test(text) || /paywall|closed-content|didomi-popup-open|sp-message-open/.test(text);
    }

    var childObserver = new view.MutationObserver(function (records) {
      if (stopped) return;
      noteMutations(records);
      var relevant = sawWork;
      var addedShadow = false;
      if (!relevant) {
        for (var i = 0; i < records.length && !relevant; i += 1) {
          var nodes = records[i].addedNodes || [];
          for (var n = 0; n < nodes.length; n += 1) {
            if (nodes[n] && nodes[n].shadowRoot) addedShadow = true;
            if (nodeLooksRelevant(nodes[n])) relevant = true;
          }
        }
      } else {
        for (var r = 0; r < records.length; r += 1) {
          var extra = records[r].addedNodes || [];
          for (var a = 0; a < extra.length; a += 1) {
            if (extra[a] && extra[a].shadowRoot) addedShadow = true;
          }
        }
      }
      if (addedShadow) {
        records.forEach(function (record) {
          Array.prototype.forEach.call(record.addedNodes || [], function (node) {
            if (node && node.shadowRoot) attachShadow(node.shadowRoot);
          });
        });
      }
      if (!relevant) return;
      if (cleaning) {
        pending = true;
        return;
      }
      schedule();
    });

    var classObserver = new view.MutationObserver(function (records) {
      if (stopped) return;
      noteMutations(records);
      var relevant = sawWork;
      if (!relevant) {
        for (var i = 0; i < records.length; i += 1) {
          if (classMatters(records[i].target)) relevant = true;
        }
      }
      if (!relevant) return;
      if (cleaning) {
        pending = true;
        return;
      }
      schedule();
    });

    function schedule() {
      if (stopped || scheduled) return;
      if (scans >= maxScans || Date.now() - started > maxMs) {
        stop();
        return;
      }
      scheduled = true;
      view.setTimeout(function () {
        function fire() {
          scheduled = false;
          if (stopped) return;
          cleaning = true;
          pending = false;
          scans += 1;
          var result;
          try {
            result = run();
          } finally {
            cleaning = false;
          }
          if (result && (result.overlaysRemoved || result.revealedHiddenParagraphs || (result.paywallSignals && result.paywallSignals.length) || (result.matchedSiteRules && result.matchedSiteRules.length))) {
            sawWork = true;
            ensureAttrWatch();
          }
          if (pending && !stopped) schedule();
          else armIdle();
        }
        if (view.requestIdleCallback) view.requestIdleCallback(fire, { timeout: Math.max(delay, 1) + 400 });
        else fire();
      }, delay);
    }

    try {
      childObserver.observe(doc.documentElement, { childList: true, subtree: true });
    } catch (err) {
      return idle;
    }
    try {
      classObserver.observe(doc.documentElement, { attributes: true, attributeFilter: ['class'] });
      if (doc.body) classObserver.observe(doc.body, { attributes: true, attributeFilter: ['class'] });
    } catch (err) {
      /* El body puede no existir en document_start. */
    }
    attachExistingShadows();
    if (paywallSignals(doc, settings.getOptions ? settings.getOptions() : settings).active) arm();
    else armIdle();
    return {
      disconnect: stop,
      active: function () { return !stopped; },
      arm: arm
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
