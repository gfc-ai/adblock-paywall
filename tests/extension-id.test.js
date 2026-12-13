'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { extensionIdFromKey } = require('../scripts/extension-id');

const EXPECTED = 'gchgokamfaeieomeadgnhipjadhemena';

test('el id deriva de la clave fija del manifest', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'manifest.json'), 'utf8'));
  assert.equal(manifest.version, '1.0.2');
  assert.equal(extensionIdFromKey(manifest.key), EXPECTED);
  const packageJson = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.equal(packageJson.version, manifest.version);
});

test('el instalador calcula el mismo id que Node', () => {
  const manifestPath = path.join(__dirname, '..', 'manifest.json');
  const fromPerl = execFileSync('perl', [
    '-MJSON::PP',
    '-MDigest::SHA=sha256',
    '-MMIME::Base64=decode_base64',
    '-e',
    `local $/; my $m = decode_json(<>); my $der = decode_base64($m->{key});
     my $hex = unpack("H*", substr(sha256($der), 0, 16));
     my $id = "";
     for my $i (0 .. 31) { $id .= chr(ord("a") + hex(substr($hex, $i, 1))); }
     print $id;`
  ], { input: fs.readFileSync(manifestPath), encoding: 'utf8' });
  assert.equal(fromPerl, EXPECTED);
});

test('la clave pública embebida en el host coincide con el archivo', () => {
  const script = fs.readFileSync(path.join(__dirname, '..', 'updater', 'verify-install.sh'), 'utf8');
  const embedded = script.slice(script.indexOf('-----BEGIN PUBLIC KEY-----'), script.indexOf('-----END PUBLIC KEY-----') + '-----END PUBLIC KEY-----'.length);
  const file = fs.readFileSync(path.join(__dirname, '..', 'updater', 'keys', 'update-public.pem'), 'utf8').trim();
  assert.equal(embedded.trim(), file);
});
