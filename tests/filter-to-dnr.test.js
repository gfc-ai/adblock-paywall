'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseDenyText,
  parseFilterLine,
  selectDomains,
  applicableDomains,
  isDenied,
  domainsToBlockRules,
  vendorsToRules,
  assertRuleSet,
  chunkRules
} = require('../scripts/filter-to-dnr');

const deny = parseDenyText([
  'google.com',
  '*.cloudfront.net',
  '*.amazonaws.com'
].join('\n'));

test('extrae dominios de reglas seguras y descarta el resto', () => {
  assert.equal(parseFilterLine('||doubleclick.net^', deny), 'doubleclick.net');
  assert.equal(
    parseFilterLine('||google-analytics.com^$script,third-party,xmlhttprequest', deny),
    'google-analytics.com'
  );
  assert.equal(parseFilterLine('||adservice.google.com^', deny), 'adservice.google.com');
  assert.equal(parseFilterLine('||google.com^', deny), null);
  assert.equal(parseFilterLine('||cdn.cloudfront.net^', deny), null);
  assert.equal(parseFilterLine('||amazonaws.com^$domain=animeflv.net', deny), null);
  assert.equal(parseFilterLine('||doubleclick.net^$popup', deny), null);
  assert.equal(parseFilterLine('||googlesyndication.com/pagead/', deny), null);
  assert.equal(parseFilterLine('! comentario', deny), null);
  assert.equal(parseFilterLine('@@||good.example^', deny), null);
  assert.equal(parseFilterLine('example.com##.ad', deny), null);
});

test('prioriza semillas y descarta subdominios cubiertos', () => {
  const selected = selectDomains(
    ['ads.doubleclick.net', 'aaaa.com', 'zzzzzzzzzzzzzzzzzzzzzz.example', 'cdn.example.net'],
    { seeds: ['googlesyndication.com', 'doubleclick.net'], max: 3, deny: deny }
  );
  assert.ok(selected.includes('doubleclick.net'));
  assert.ok(selected.includes('googlesyndication.com'));
  assert.equal(selected.includes('ads.doubleclick.net'), false);
  assert.equal(selected.length, 3);
});

test('las reglas DNR bloquean sin regex y con ids únicos', () => {
  const { rules, nextId } = domainsToBlockRules(['doubleclick.net', 'seedtag.com'], { idStart: 5 });
  assert.equal(rules.length, 2);
  assert.equal(rules[0].id, 5);
  assert.equal(rules[0].condition.urlFilter, '||doubleclick.net^');
  assert.equal(rules[0].condition.domainType, 'thirdParty');
  assert.deepEqual(rules[0].condition.excludedResourceTypes, ['main_frame']);
  assert.equal(rules[0].condition.regexFilter, undefined);
  assert.equal(nextId, 7);
  const vendors = vendorsToRules([{ domain: 'piano.io' }, { domain: 'buy.piano.io' }], nextId);
  assert.equal(vendors.rules.length, 1);
  assert.deepEqual(vendors.rules[0].condition.resourceTypes, ['script', 'xmlhttprequest', 'sub_frame', 'other', 'ping']);
  assertRuleSet(rules.concat(vendors.rules));
  assert.equal(chunkRules(rules, 1).length, 2);
  const denyFile = parseDenyText(require('fs').readFileSync(require('path').join(__dirname, '..', 'data', 'domain-denylist.txt'), 'utf8'));
  assert.equal(isDenied('tce.alicdn.com', denyFile), true);
  assert.equal(isDenied('aliexpress.com', denyFile), true);
  assert.equal(isDenied('mmstat.com', denyFile), false);
  assert.deepEqual(applicableDomains(['tce.alicdn.com', 'doubleclick.net'], denyFile), ['doubleclick.net']);
  assert.equal(rules.some((rule) => rule.condition.regexFilter), false);
});
