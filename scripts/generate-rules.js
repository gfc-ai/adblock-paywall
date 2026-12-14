'use strict';

const fs = require('fs');
const path = require('path');
const {
  MAX_STATIC_RULES,
  RULES_PER_FILE,
  readDomainLines,
  parseDenyText,
  applicableDomains,
  domainsToBlockRules,
  vendorsToRules,
  chunkRules,
  assertRuleSet
} = require('./filter-to-dnr');
const { cssForSelectors } = require('../src/lib/cosmetic');

const ROOT = path.join(__dirname, '..');

function readList(name) {
  return readDomainLines(fs.readFileSync(path.join(ROOT, 'data', name), 'utf8'));
}

function generateAll() {
  const deny = parseDenyText(fs.readFileSync(path.join(ROOT, 'data', 'domain-denylist.txt'), 'utf8'));
  const ads = applicableDomains(readList('ad-domains.txt'), deny);
  const trackers = applicableDomains(readList('tracker-domains.txt'), deny);
  const vendors = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'paywall-vendors.json'), 'utf8'));
  const cosmetic = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'cosmetic-generic.json'), 'utf8'));
  const adRules = domainsToBlockRules(ads, { idStart: 1, priority: 1 });
  const trackerRules = domainsToBlockRules(trackers, { idStart: adRules.nextId, priority: 1 });
  const vendorRules = vendorsToRules(vendors, trackerRules.nextId);
  const all = adRules.rules.concat(trackerRules.rules, vendorRules.rules);
  assertRuleSet(all, MAX_STATIC_RULES);

  const rulesDir = path.join(ROOT, 'generated', 'rules');
  fs.rmSync(rulesDir, { recursive: true, force: true });
  fs.mkdirSync(rulesDir, { recursive: true });

  const resources = [];
  function writeChunks(rules, prefix) {
    chunkRules(rules, RULES_PER_FILE).forEach((chunk, index) => {
      const filename = prefix + '-' + (index + 1) + '.json';
      fs.writeFileSync(path.join(rulesDir, filename), JSON.stringify(chunk));
      resources.push({
        id: prefix + '_' + (index + 1),
        enabled: true,
        path: 'rules/' + filename
      });
    });
  }
  writeChunks(adRules.rules, 'ads');
  writeChunks(trackerRules.rules, 'trackers');
  writeChunks(vendorRules.rules, 'paywall');

  const css = cssForSelectors(cosmetic.selectors || []);
  fs.writeFileSync(path.join(ROOT, 'src', 'content', 'cosmetic.css'), css);
  fs.writeFileSync(path.join(ROOT, 'generated', 'rule_resources.json'), JSON.stringify(resources, null, 2));
  return {
    total: all.length,
    ads: adRules.rules.length,
    trackers: trackerRules.rules.length,
    vendors: vendorRules.rules.length,
    resources: resources
  };
}

if (require.main === module) {
  const summary = generateAll();
  process.stdout.write(
    'Reglas: ' + summary.total +
    ' (anuncios ' + summary.ads +
    ', rastreadores ' + summary.trackers +
    ', paywall ' + summary.vendors + ')\n'
  );
}

module.exports = { generateAll };
