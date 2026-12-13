'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { extensionIdFromKey } = require('../scripts/extension-id');

test('escribe el manifiesto nativo con el id fijo y copia la extensión', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'abp-home-'));
  const dist = path.join(home, 'dist');
  fs.mkdirSync(dist);
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'manifest.json'), 'utf8'));
  fs.writeFileSync(path.join(dist, 'manifest.json'), JSON.stringify(manifest));
  fs.writeFileSync(path.join(dist, 'hola.txt'), 'ok');
  const installDir = path.join(home, 'Applications', 'AdblockPaywall');
  execFileSync('sh', [
    path.join(__dirname, '..', 'updater', 'install-updater.sh'),
    '--dist', dist,
    '--home', home,
    installDir
  ], { encoding: 'utf8' });
  const nmhPath = path.join(home, 'Library', 'Application Support', 'Google', 'Chrome', 'NativeMessagingHosts', 'com.gfelix.adblock_updater.json');
  const nmh = JSON.parse(fs.readFileSync(nmhPath, 'utf8'));
  const id = extensionIdFromKey(manifest.key);
  assert.deepEqual(nmh.allowed_origins, ['chrome-extension://' + id + '/']);
  assert.equal(nmh.name, 'com.gfelix.adblock_updater');
  assert.equal(nmh.type, 'stdio');
  assert.equal(fs.existsSync(nmh.path), true);
  assert.equal(fs.statSync(nmh.path).mode & 0o111, 0o111);
  const config = JSON.parse(fs.readFileSync(path.join(home, 'Library', 'Application Support', 'AdblockPaywall', 'config.json'), 'utf8'));
  assert.equal(config.installDir, installDir);
  assert.equal(config.updateManifestUrl, 'https://raw.githubusercontent.com/gfc-ai/adblock-paywall/main/releases/latest.json');
  assert.equal(fs.readFileSync(path.join(installDir, 'hola.txt'), 'utf8'), 'ok');
});
