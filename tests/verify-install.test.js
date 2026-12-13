'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawnSync, execFileSync } = require('child_process');
const { signFile } = require('../scripts/release');
const { makeZip } = require('./helpers/zip');

const script = path.join(__dirname, '..', 'updater', 'verify-install.sh');

function manifest(version) {
  return JSON.stringify({ manifest_version: 3, name: 'Adblock Paywall', version: version });
}

function signedZip(dir, entries) {
  const id = crypto.randomBytes(4).toString('hex');
  const zipPath = path.join(dir, id + '.zip');
  const keyPath = path.join(dir, id + '.pem');
  const pubPath = path.join(dir, id + '.pub');
  const sigPath = path.join(dir, id + '.sig');
  fs.writeFileSync(zipPath, makeZip(entries));
  execFileSync('openssl', ['genpkey', '-algorithm', 'EC', '-pkeyopt', 'ec_paramgen_curve:P-256', '-out', keyPath]);
  const signed = signFile(zipPath, keyPath);
  execFileSync('openssl', ['pkey', '-in', keyPath, '-pubout', '-out', pubPath]);
  fs.writeFileSync(sigPath, Buffer.from(signed.signature, 'base64'));
  return { zipPath, pubPath, sigPath, sha256: signed.sha256 };
}

function run(args) {
  const result = spawnSync('sh', [script, ...args], { encoding: 'utf8' });
  let json = null;
  try {
    json = JSON.parse(result.stdout);
  } catch (err) {
    json = null;
  }
  return { status: result.status, json: json, stderr: result.stderr, stdout: result.stdout };
}

test('instala un zip firmado y conserva la copia anterior', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'abp-ok-'));
  const dest = path.join(dir, 'ext');
  const backup = path.join(dir, 'backups');
  fs.mkdirSync(dest);
  fs.writeFileSync(path.join(dest, 'manifest.json'), manifest('1.0.0'));
  fs.writeFileSync(path.join(dest, 'marker.txt'), 'viejo');
  const signed = signedZip(dir, [
    { name: 'manifest.json', data: manifest('1.0.1') },
    { name: 'ok.txt', data: 'nuevo' }
  ]);
  const result = run([
    '--zip', signed.zipPath,
    '--sha256', signed.sha256,
    '--signature-file', signed.sigPath,
    '--public-key', signed.pubPath,
    '--dest', dest,
    '--backup-dir', backup,
    '--expect-version', '1.0.1'
  ]);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(result.json.ok, true);
  assert.equal(result.json.version, '1.0.1');
  assert.equal(fs.readFileSync(path.join(dest, 'ok.txt'), 'utf8'), 'nuevo');
  assert.equal(fs.existsSync(path.join(dest, 'marker.txt')), false);
  assert.equal(fs.readFileSync(path.join(result.json.backup, 'marker.txt'), 'utf8'), 'viejo');
  const same = run([
    '--zip', signed.zipPath,
    '--sha256', signed.sha256,
    '--signature-file', signed.sigPath,
    '--public-key', signed.pubPath,
    '--dest', dest,
    '--backup-dir', backup
  ]);
  assert.equal(same.status, 6);
  assert.equal(same.json.ok, false);
  assert.match(same.json.error, /versión más reciente/);
  const rolled = run(['--rollback', '--dest', dest, '--backup-dir', backup]);
  assert.equal(rolled.status, 0, rolled.stdout + rolled.stderr);
  assert.equal(fs.readFileSync(path.join(dest, 'marker.txt'), 'utf8'), 'viejo');
});

test('rechaza sha256, firma y path traversal sin tocar el destino', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'abp-bad-'));
  const dest = path.join(dir, 'ext');
  const backup = path.join(dir, 'backups');
  fs.mkdirSync(dest);
  fs.writeFileSync(path.join(dest, 'manifest.json'), manifest('1.0.0'));
  fs.writeFileSync(path.join(dest, 'marker.txt'), 'intacto');
  const signed = signedZip(dir, [{ name: 'manifest.json', data: manifest('1.2.0') }]);
  const badHash = run([
    '--zip', signed.zipPath,
    '--sha256', 'ab'.repeat(32),
    '--signature-file', signed.sigPath,
    '--public-key', signed.pubPath,
    '--dest', dest,
    '--backup-dir', backup
  ]);
  assert.equal(badHash.status, 2);
  assert.match(badHash.json.error, /SHA-256/);

  const resigned = signedZip(dir, [{ name: 'manifest.json', data: manifest('1.3.0') }]);
  const badSig = run([
    '--zip', resigned.zipPath,
    '--sha256', crypto.createHash('sha256').update(fs.readFileSync(resigned.zipPath)).digest('hex'),
    '--signature-file', signed.sigPath,
    '--public-key', signed.pubPath,
    '--dest', dest,
    '--backup-dir', backup
  ]);
  assert.equal(badSig.status, 3);
  assert.match(badSig.json.error, /Firma/);

  const slipDir = path.join(dir, 'slip');
  fs.mkdirSync(slipDir);
  const slip = signedZip(slipDir, [{ name: '../evil.txt', data: 'pwned' }]);
  const outside = path.join(dir, 'evil.txt');
  const traversal = run([
    '--zip', slip.zipPath,
    '--sha256', slip.sha256,
    '--signature-file', slip.sigPath,
    '--public-key', slip.pubPath,
    '--dest', dest,
    '--backup-dir', backup
  ]);
  assert.equal(traversal.status, 4);
  assert.equal(fs.existsSync(outside), false);
  assert.equal(fs.readFileSync(path.join(dest, 'marker.txt'), 'utf8'), 'intacto');
});
