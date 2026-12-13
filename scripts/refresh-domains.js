'use strict';

const fs = require('fs');
const path = require('path');
const https = require('https');
const {
  AD_RULE_BUDGET,
  TRACKER_RULE_BUDGET,
  parseDenyText,
  parseFilterLine,
  readDomainLines,
  selectDomains,
  coveredBy
} = require('./filter-to-dnr');

const ROOT = path.join(__dirname, '..');
const SOURCES = [
  {
    file: 'easylist.txt',
    url: 'https://easylist-downloads.adblockplus.org/easylist.txt',
    kind: 'ads'
  },
  {
    file: 'easylistspanish.txt',
    url: 'https://easylist-downloads.adblockplus.org/easylistspanish.txt',
    kind: 'ads'
  },
  {
    file: 'easyprivacy.txt',
    url: 'https://easylist-downloads.adblockplus.org/easyprivacy.txt',
    kind: 'trackers'
  }
];

const REQUIRED_ADS = [
  'doubleclick.net',
  'googlesyndication.com',
  'seedtag.com',
  'pubmatic.com',
  'taboola.com',
  'criteo.com'
];
const REQUIRED_TRACKERS = ['google-analytics.com', 'googletagmanager.com', 'scorecardresearch.com'];

function argValue(flag) {
  const index = process.argv.indexOf(flag);
  return index === -1 ? '' : process.argv[index + 1] || '';
}

function fetchText(url) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, { headers: { 'user-agent': 'adblock-paywall-build' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        resolve(fetchText(res.headers.location));
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error('HTTP ' + res.statusCode + ' al descargar ' + url));
        return;
      }
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    });
    request.on('error', reject);
  });
}

function extractDomains(text, deny) {
  const found = [];
  for (const line of String(text).split(/\n/)) {
    const domain = parseFilterLine(line, deny);
    if (domain) found.push(domain);
  }
  return found;
}

function writeList(filePath, title, domains) {
  const header = [
    '# ' + title,
    '# Derivado de EasyList / EasyPrivacy / EasyList Spanish (https://easylist.to/).',
    '# Solo dominios de reglas ||dominio^ seguras. Generado: ' + new Date().toISOString(),
    '# Count: ' + domains.length,
    ''
  ];
  fs.writeFileSync(filePath, header.concat(domains).join('\n') + '\n');
}

async function loadSources(cacheDir) {
  fs.mkdirSync(cacheDir, { recursive: true });
  const texts = { ads: [], trackers: [] };
  for (const source of SOURCES) {
    const cached = path.join(cacheDir, source.file);
    let text = '';
    if (fs.existsSync(cached) && !process.argv.includes('--download')) {
      text = fs.readFileSync(cached, 'utf8');
    } else {
      process.stderr.write('Descargando ' + source.url + '\n');
      text = await fetchText(source.url);
      fs.writeFileSync(cached, text);
    }
    texts[source.kind].push(text);
  }
  return texts;
}

async function main() {
  const cacheDir = argValue('--cache') || path.join(ROOT, 'data', '.list-cache');
  const deny = parseDenyText(fs.readFileSync(path.join(ROOT, 'data', 'domain-denylist.txt'), 'utf8'));
  const adSeeds = readDomainLines(fs.readFileSync(path.join(ROOT, 'data', 'seed-ad-domains.txt'), 'utf8'));
  const trackerSeeds = readDomainLines(fs.readFileSync(path.join(ROOT, 'data', 'seed-tracker-domains.txt'), 'utf8'));
  const sources = await loadSources(cacheDir);
  const adCandidates = sources.ads.flatMap((text) => extractDomains(text, deny));
  const trackerCandidates = sources.trackers.flatMap((text) => extractDomains(text, deny));
  const ads = selectDomains(adCandidates, { seeds: adSeeds, max: AD_RULE_BUDGET, deny: deny });
  const adSet = new Set(ads);
  const trackers = selectDomains(
    trackerCandidates.filter((domain) => !coveredBy(domain, adSet)),
    { seeds: trackerSeeds.filter((domain) => !coveredBy(domain, adSet)), max: TRACKER_RULE_BUDGET, deny: deny }
  );
  const missingAds = REQUIRED_ADS.filter((domain) => !ads.includes(domain));
  const missingTrackers = REQUIRED_TRACKERS.filter((domain) => !trackers.includes(domain));
  if (missingAds.length || missingTrackers.length) {
    throw new Error('Faltan dominios obligatorios: ' + missingAds.concat(missingTrackers).join(', '));
  }
  writeList(path.join(ROOT, 'data', 'ad-domains.txt'), 'Dominios de anuncios', ads);
  writeList(path.join(ROOT, 'data', 'tracker-domains.txt'), 'Dominios de rastreadores', trackers);
  process.stdout.write('Anuncios: ' + ads.length + '\nRastreadores: ' + trackers.length + '\n');
}

main().catch((err) => {
  process.stderr.write(String(err && err.stack || err) + '\n');
  process.exit(1);
});
