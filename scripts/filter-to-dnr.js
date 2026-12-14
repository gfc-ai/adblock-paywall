'use strict';

const MAX_STATIC_RULES = 27000;
const RULES_PER_FILE = 5000;
const AD_RULE_BUDGET = 18000;
const TRACKER_RULE_BUDGET = 8000;

const ALLOWED_OPTIONS = new Set([
  'third-party',
  '3p',
  'script',
  'image',
  'stylesheet',
  'xmlhttprequest',
  'xhr',
  'media',
  'object',
  'object-subrequest',
  'font',
  'ping',
  'websocket',
  'other',
  'subdocument',
  'webrtc'
]);

const PRIORITY_KEYWORDS = /(?:^|\.)(?:doubleclick|googlesyndication|googleadservices|googletagservices|googletagmanager|google-analytics|adservice|adnxs|adsrvr|pubmatic|rubiconproject|openx|criteo|taboola|outbrain|seedtag|amazon-adsystem|casalemedia|smartadserver|moatads|adsafeprotected|scorecardresearch|quantserve|chartbeat|hotjar|mixpanel|segment|facebook\.net|2mdn|serving-sys|flashtalking|teads|fwmrm|freewheel|sunmedia|adform|contextweb|bidswitch|sharethrough|yieldmo|triplelift|sovrn|gumgum|appnexus|smartclip|connatix|primis|permutive|demdex|omtrdc|everesttech|krxd|bluekai|rlcdn|mathtag|imrworldwide|parsely|newrelic|fullstory|mouseflow|clarity|adsystem|tinypass|piano|poool|cxense|bat\.bing)(?:\.|$)/;

function parseDenyText(text) {
  const exact = new Set();
  const tree = new Set();
  for (const raw of String(text || '').split(/\n/)) {
    const line = raw.trim().toLowerCase();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('*.')) tree.add(line.slice(2));
    else exact.add(line);
  }
  return { exact, tree };
}

function isDenied(domain, deny) {
  if (!deny) return false;
  if (deny.exact.has(domain)) return true;
  const parts = domain.split('.');
  for (let i = 0; i < parts.length; i += 1) {
    if (deny.tree.has(parts.slice(i).join('.'))) return true;
  }
  return false;
}

function isPlausibleDomain(domain) {
  if (!domain || domain.length > 190 || domain.length < 4) return false;
  if (domain.includes('..')) return false;
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?))+$/.test(domain);
}

function parseFilterLine(line, deny) {
  const trimmed = String(line || '').trim();
  if (!trimmed || trimmed.charAt(0) === '!' || trimmed.charAt(0) === '[') return null;
  if (trimmed.startsWith('@@')) return null;
  if (trimmed.includes('#')) return null;
  const match = trimmed.match(/^\|\|([a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+)\^(?:\$([a-z0-9,~_-]+))?$/i);
  if (!match) return null;
  const domain = match[1].toLowerCase();
  if (match[2]) {
    const parts = match[2].toLowerCase().split(',');
    for (const part of parts) {
      const name = part.startsWith('~') ? part.slice(1) : part;
      if (!ALLOWED_OPTIONS.has(name)) return null;
    }
  }
  if (!isPlausibleDomain(domain)) return null;
  if (isDenied(domain, deny)) return null;
  return domain;
}

function readDomainLines(text) {
  const out = [];
  for (const raw of String(text || '').split(/\n/)) {
    const line = raw.trim().toLowerCase();
    if (!line || line.startsWith('#')) continue;
    if (isPlausibleDomain(line)) out.push(line);
  }
  return out;
}

function coveredBy(domain, selected) {
  if (selected.has(domain)) return true;
  const parts = domain.split('.');
  for (let i = 1; i < parts.length; i += 1) {
    if (selected.has(parts.slice(i).join('.'))) return true;
  }
  return false;
}

function selectDomains(candidates, options) {
  const max = options && options.max ? options.max : AD_RULE_BUDGET;
  const seeds = (options && options.seeds ? options.seeds : [])
    .map((domain) => String(domain || '').toLowerCase())
    .filter((domain) => isPlausibleDomain(domain) && !isDenied(domain, options && options.deny))
    .sort((a, b) => a.length - b.length || a.localeCompare(b));
  const selected = new Set();
  const chosen = [];

  function add(domain) {
    if (!domain || coveredBy(domain, selected)) return false;
    for (const existing of [...selected]) {
      if (existing.endsWith('.' + domain)) selected.delete(existing);
    }
    for (let i = chosen.length - 1; i >= 0; i -= 1) {
      if (chosen[i].endsWith('.' + domain)) chosen.splice(i, 1);
    }
    selected.add(domain);
    chosen.push(domain);
    return true;
  }

  for (const domain of seeds) add(domain);

  const keywords = [];
  const rest = [];
  for (const domain of candidates || []) {
    const normalized = String(domain || '').toLowerCase();
    if (!isPlausibleDomain(normalized) || isDenied(normalized, options && options.deny)) continue;
    if (PRIORITY_KEYWORDS.test(normalized)) keywords.push(normalized);
    else rest.push(normalized);
  }
  const byLength = (a, b) => a.length - b.length || a.localeCompare(b);
  keywords.sort(byLength);
  rest.sort(byLength);
  for (const domain of keywords) {
    if (chosen.length >= max) break;
    add(domain);
  }
  for (const domain of rest) {
    if (chosen.length >= max) break;
    add(domain);
  }
  return chosen.sort();
}

function applicableDomains(domains, deny) {
  const out = [];
  for (const domain of domains || []) {
    const normalized = String(domain || '').toLowerCase();
    if (!isPlausibleDomain(normalized) || isDenied(normalized, deny)) continue;
    out.push(normalized);
  }
  return out;
}

function domainsToBlockRules(domains, options) {
  const idStart = options && options.idStart ? options.idStart : 1;
  const priority = options && options.priority ? options.priority : 1;
  const rules = [];
  let id = idStart;
  for (const domain of domains) {
    const urlFilter = '||' + domain + '^';
    if (urlFilter.length > 200) continue;
    rules.push({
      id: id,
      priority: priority,
      action: { type: 'block' },
      condition: {
        urlFilter: urlFilter,
        domainType: 'thirdParty',
        excludedResourceTypes: ['main_frame'],
        isUrlFilterCaseSensitive: false
      }
    });
    id += 1;
  }
  return { rules: rules, nextId: id };
}

function vendorsToRules(vendors, idStart) {
  const domains = selectDomains(
    (vendors || []).map((vendor) => vendor.domain),
    { seeds: (vendors || []).map((vendor) => vendor.domain), max: 500 }
  );
  const rules = [];
  let id = idStart;
  for (const domain of domains) {
    rules.push({
      id: id,
      priority: 2,
      action: { type: 'block' },
      condition: {
        urlFilter: '||' + domain + '^',
        domainType: 'thirdParty',
        resourceTypes: ['script', 'xmlhttprequest', 'sub_frame', 'other', 'ping'],
        isUrlFilterCaseSensitive: false
      }
    });
    id += 1;
  }
  return { rules: rules, nextId: id };
}

function chunkRules(rules, size) {
  const chunkSize = size || RULES_PER_FILE;
  const chunks = [];
  for (let i = 0; i < rules.length; i += chunkSize) chunks.push(rules.slice(i, i + chunkSize));
  return chunks;
}

function assertRuleSet(rules, max) {
  const limit = max || MAX_STATIC_RULES;
  if (rules.length > limit) {
    throw new Error('Demasiadas reglas estáticas: ' + rules.length + ' > ' + limit);
  }
  const ids = new Set();
  for (const rule of rules) {
    if (!Number.isInteger(rule.id) || rule.id < 1) throw new Error('id de regla inválido');
    if (ids.has(rule.id)) throw new Error('id duplicado ' + rule.id);
    ids.add(rule.id);
    if (rule.condition.regexFilter) throw new Error('regexFilter no está permitido');
    if (!rule.condition.urlFilter || rule.condition.urlFilter.length > 200) {
      throw new Error('urlFilter inválido');
    }
  }
  return true;
}

module.exports = {
  MAX_STATIC_RULES,
  RULES_PER_FILE,
  AD_RULE_BUDGET,
  TRACKER_RULE_BUDGET,
  PRIORITY_KEYWORDS,
  parseDenyText,
  isDenied,
  isPlausibleDomain,
  parseFilterLine,
  readDomainLines,
  coveredBy,
  selectDomains,
  applicableDomains,
  domainsToBlockRules,
  vendorsToRules,
  chunkRules,
  assertRuleSet
};
