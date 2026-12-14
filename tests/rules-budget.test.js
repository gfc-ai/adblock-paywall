'use strict';

const fs = require('fs');
const path = require('path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { readDomainLines, domainsToBlockRules, assertRuleSet, MAX_STATIC_RULES } = require('../scripts/filter-to-dnr');
const { cssForSelectors } = require('../src/lib/cosmetic');

const root = path.join(__dirname, '..');

test('las listas caben en el cupo estático y cubren redes conocidas', () => {
  const ads = readDomainLines(fs.readFileSync(path.join(root, 'data', 'ad-domains.txt'), 'utf8'));
  const trackers = readDomainLines(fs.readFileSync(path.join(root, 'data', 'tracker-domains.txt'), 'utf8'));
  for (const domain of ['doubleclick.net', 'googlesyndication.com', 'seedtag.com', 'pubmatic.com', 'taboola.com', 'criteo.com']) {
    assert.ok(ads.includes(domain), domain);
  }
  for (const domain of ['google-analytics.com', 'googletagmanager.com', 'scorecardresearch.com']) {
    assert.ok(trackers.includes(domain), domain);
  }
  for (const banned of ['google.com', 'amazonaws.com', 'cloudfront.net', 'facebook.com', 'tce.alicdn.com', 'alicdn.com', 'aliexpress.com']) {
    assert.equal(ads.includes(banned), false, banned);
    assert.equal(trackers.includes(banned), false, banned);
  }
  const adRules = domainsToBlockRules(ads, { idStart: 1 });
  const trackerRules = domainsToBlockRules(trackers, { idStart: adRules.nextId });
  const all = adRules.rules.concat(trackerRules.rules);
  assert.ok(all.length > 1000);
  assert.ok(all.length <= MAX_STATIC_RULES);
  assertRuleSet(all);
  const cosmetic = JSON.parse(fs.readFileSync(path.join(root, 'data', 'cosmetic-generic.json'), 'utf8'));
  const css = fs.readFileSync(path.join(root, 'src', 'content', 'cosmetic.css'), 'utf8');
  assert.equal(css, cssForSelectors(cosmetic.selectors));
});
