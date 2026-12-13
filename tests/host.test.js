'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const { signFile } = require('../scripts/release');
const { makeZip } = require('./helpers/zip');

const host = path.join(__dirname, '..', 'updater', 'host.sh');

function callHost(message, env, script) {
  return new Promise((resolve, reject) => {
    const proc = spawn('sh', [script || host], { env: Object.assign({}, process.env, env || {}) });
    const payload = Buffer.from(JSON.stringify(message), 'utf8');
    const header = Buffer.alloc(4);
    header.writeUInt32LE(payload.length, 0);
    const chunks = [];
    const errs = [];
    proc.stdout.on('data', (chunk) => chunks.push(chunk));
    proc.stderr.on('data', (chunk) => errs.push(chunk));
    proc.on('error', reject);
    proc.on('close', (code) => {
      const out = Buffer.concat(chunks);
      if (out.length < 4) {
        reject(new Error('sin respuesta ' + code + ' ' + Buffer.concat(errs).toString()));
        return;
      }
      const len = out.readUInt32LE(0);
      const body = out.subarray(4, 4 + len).toString('utf8');
      resolve({ code: code, json: JSON.parse(body), stderr: Buffer.concat(errs).toString() });
    });
    proc.stdin.write(Buffer.concat([header, payload]));
    proc.stdin.end();
  });
}

test('el host responde al ping', async () => {
  const result = await callHost({ action: 'ping' });
  assert.equal(result.json.ok, true);
  assert.equal(result.json.host, 'com.gfelix.adblock_updater');
  assert.equal(result.json.configured, false);
});

test('rechaza un manifiesto que no sea https', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'abp-host-'));
  const config = path.join(dir, 'config.json');
  fs.writeFileSync(config, JSON.stringify({
    installDir: path.join(dir, 'ext'),
    updateManifestUrl: 'http://example.com/latest.json',
    publicKeyPath: path.join(dir, 'key.pem'),
    backupDir: path.join(dir, 'backups')
  }));
  const result = await callHost({ action: 'update' }, { ADBLOCK_UPDATER_CONFIG: config });
  assert.equal(result.json.ok, false);
  assert.match(result.json.error, /https/);
});

function hostCopy(dir) {
  const bin = path.join(dir, 'host-bin');
  fs.mkdirSync(bin, { recursive: true });
  ['host.sh', 'verify-install.sh'].forEach((name) => {
    fs.copyFileSync(path.join(__dirname, '..', 'updater', name), path.join(bin, name));
  });
  return path.join(bin, 'host.sh');
}

function fakeCurl(dir, served) {
  const bin = path.join(dir, 'fake-bin');
  fs.mkdirSync(bin, { recursive: true });
  const script = [
    '#!/bin/sh',
    'out=""; url=""',
    'while [ $# -gt 0 ]; do',
    '  case "$1" in',
    '    -o) out="$2"; shift 2 ;;',
    '    --proto|--retry|--max-time) shift 2 ;;',
    '    -*) shift ;;',
    '    *) url="$1"; shift ;;',
    '  esac',
    'done',
    'src="' + served + '/$(basename "$url")"',
    '[ -f "$src" ] || exit 22',
    'cp "$src" "$out"'
  ].join('\n') + '\n';
  fs.writeFileSync(path.join(bin, 'curl'), script, { mode: 0o755 });
  return bin;
}

test('actualiza de punta a punta con un manifiesto local (lee latest.json por stdin)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'abp-host-update-'));
  const served = path.join(dir, 'served');
  const ext = path.join(dir, 'ext');
  fs.mkdirSync(served);
  fs.mkdirSync(ext);
  fs.writeFileSync(path.join(ext, 'manifest.json'), JSON.stringify({ manifest_version: 3, name: 'Adblock Paywall', version: '1.0.0' }));
  const keyPath = path.join(dir, 'key.pem');
  const pubPath = path.join(dir, 'pub.pem');
  execFileSync('openssl', ['genpkey', '-algorithm', 'EC', '-pkeyopt', 'ec_paramgen_curve:P-256', '-out', keyPath]);
  execFileSync('openssl', ['pkey', '-in', keyPath, '-pubout', '-out', pubPath]);
  const zipPath = path.join(served, 'adblock-paywall-v9.9.9.zip');
  fs.writeFileSync(zipPath, makeZip([
    { name: 'manifest.json', data: JSON.stringify({ manifest_version: 3, name: 'Adblock Paywall', version: '9.9.9' }) },
    { name: 'src/config.js', data: "export const CONFIG = { updateBaseUrl: 'https://updates.example.test/releases' };\n" },
    { name: 'updater/host.sh', data: fs.readFileSync(host) }
  ]));
  const signed = signFile(zipPath, keyPath);
  fs.writeFileSync(path.join(served, 'latest.json'), JSON.stringify({
    version: '9.9.9',
    url: 'https://updates.example.test/releases/adblock-paywall-v9.9.9.zip',
    sha256: signed.sha256,
    signature: signed.signature,
    changelog: '- prueba'
  }));
  const config = path.join(dir, 'config.json');
  fs.writeFileSync(config, JSON.stringify({
    installDir: ext,
    updateManifestUrl: 'https://old.example.test/latest.json',
    publicKeyPath: pubPath,
    backupDir: path.join(dir, 'backups')
  }));
  const result = await callHost({ action: 'update' }, {
    ADBLOCK_UPDATER_CONFIG: config,
    PATH: fakeCurl(dir, served) + path.delimiter + process.env.PATH
  }, hostCopy(dir));
  assert.equal(result.json.ok, true, JSON.stringify(result.json) + result.stderr);
  assert.equal(result.json.version, '9.9.9');
  const installed = JSON.parse(fs.readFileSync(path.join(ext, 'manifest.json'), 'utf8'));
  assert.equal(installed.version, '9.9.9');
  const newConfig = JSON.parse(fs.readFileSync(config, 'utf8'));
  assert.equal(newConfig.updateManifestUrl, 'https://updates.example.test/releases/latest.json');
  assert.equal(newConfig.installDir, ext);
});

test('ningún perl de updater/*.sh lee <> con argumentos y stdin redirigido a la vez', () => {
  const dirPath = path.join(__dirname, '..', 'updater');
  const offenders = [];
  fs.readdirSync(dirPath).filter((name) => name.endsWith('.sh')).forEach((name) => {
    const text = fs.readFileSync(path.join(dirPath, name), 'utf8');
    const pattern = /perl\b[^'\n]*?-\w*e '([^']*)'([^\n]*)/g;
    let match;
    while ((match = pattern.exec(text)) !== null) {
      const body = match[1];
      const tail = match[2];
      if (!/<>/.test(body)) continue;
      const redirect = tail.search(/(^|\s)<\s*["$\w/]/);
      if (redirect === -1) continue;
      const args = tail.slice(0, redirect).trim();
      if (args.length > 0) {
        const line = text.slice(0, match.index).split('\n').length;
        offenders.push(name + ':' + line);
      }
    }
  });
  assert.deepEqual(offenders, [], 'perl con <> lee @ARGV en vez de STDIN: ' + offenders.join(', '));
});
