'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { generateAll } = require('./generate-rules');
const { main: makeIcons } = require('./gen-icons');

const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

const COPY = [
  'src/config.js',
  'src/background/service-worker.js',
  'src/content/boot.js',
  'src/content/cosmetic.css',
  'src/lib/domain.js',
  'src/lib/version.js',
  'src/lib/sanitize.js',
  'src/lib/paywall-cleaner.js',
  'src/lib/persistent-paywall.js',
  'src/lib/blocked-count.js',
  'src/lib/auto-report.js',
  'src/lib/cosmetic.js',
  'src/lib/diagnostics.js',
  'src/lib/feedback.js',
  'src/popup/popup.html',
  'src/popup/popup.css',
  'src/popup/popup.js',
  'src/options/options.html',
  'src/options/options.css',
  'src/options/options.js',
  'data/paywall-sites.json',
  'data/cosmetic-generic.json',
  'data/cosmetic-sites.json',
  'data/paywall-vendors.json',
  'updater/host.sh',
  'updater/verify-install.sh',
  'updater/install-updater.sh',
  'updater/keys/update-public.pem',
  'icons/icon16.png',
  'icons/icon48.png',
  'icons/icon128.png'
];

function copyFile(relativePath) {
  const from = path.join(ROOT, relativePath);
  const to = path.join(DIST, relativePath);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}

function main() {
  makeIcons();
  const summary = generateAll();
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });
  COPY.forEach(copyFile);
  fs.cpSync(path.join(ROOT, 'generated', 'rules'), path.join(DIST, 'rules'), { recursive: true });

  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  manifest.declarative_net_request = { rule_resources: summary.resources };
  fs.writeFileSync(path.join(DIST, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

  const zipName = 'adblock-paywall-v' + manifest.version + '.zip';
  const releaseDir = path.join(ROOT, 'release');
  fs.mkdirSync(releaseDir, { recursive: true });
  const zipPath = path.join(releaseDir, zipName);
  fs.rmSync(zipPath, { force: true });
  execFileSync('zip', ['-qr', zipPath, '.'], { cwd: DIST });
  process.stdout.write('dist/ listo. ' + zipName + ' (' + summary.total + ' reglas)\n');
  return { zipPath: zipPath, version: manifest.version, summary: summary };
}

if (require.main === module) main();

module.exports = { main };
