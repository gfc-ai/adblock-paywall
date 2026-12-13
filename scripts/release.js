'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { main: build } = require('./build');

const ROOT = path.join(__dirname, '..');

function readUpdateBaseUrl() {
  const source = fs.readFileSync(path.join(ROOT, 'src', 'config.js'), 'utf8');
  const match = source.match(/updateBaseUrl:\s*'([^']+)'/);
  if (!match) throw new Error('No encuentro updateBaseUrl en src/config.js');
  return match[1].replace(/\/$/, '');
}

function changelogFor(version) {
  const text = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
  const pattern = new RegExp('## ' + version.replace(/\./g, '\\.') + '\\s*\\n([\\s\\S]*?)(?=\\n## |$)');
  const match = text.match(pattern);
  return match ? match[1].trim() : '';
}

function signingKeyPath() {
  const flag = process.argv.indexOf('--key');
  if (flag !== -1 && process.argv[flag + 1]) return process.argv[flag + 1];
  if (process.env.UPDATE_SIGNING_KEY) return process.env.UPDATE_SIGNING_KEY;
  throw new Error('Indica la clave privada con UPDATE_SIGNING_KEY o --key. No se versiona.');
}

function signFile(filePath, keyPath) {
  const signaturePath = filePath + '.sig';
  execFileSync('openssl', ['dgst', '-sha256', '-sign', keyPath, '-out', signaturePath, filePath], {
    stdio: 'pipe'
  });
  const signature = fs.readFileSync(signaturePath).toString('base64');
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
  const publicPath = signaturePath + '.pub';
  execFileSync('openssl', ['pkey', '-in', keyPath, '-pubout', '-out', publicPath], { stdio: 'pipe' });
  execFileSync('openssl', ['dgst', '-sha256', '-verify', publicPath, '-signature', signaturePath, filePath], {
    stdio: 'pipe'
  });
  fs.rmSync(signaturePath, { force: true });
  fs.rmSync(publicPath, { force: true });
  return { sha256: sha256, signature: signature };
}

function main() {
  const built = build();
  const keyPath = signingKeyPath();
  const signed = signFile(built.zipPath, keyPath);
  const base = readUpdateBaseUrl();
  const latest = {
    version: built.version,
    url: base + '/' + path.basename(built.zipPath),
    sha256: signed.sha256,
    signature: signed.signature,
    changelog: changelogFor(built.version)
  };
  const out = path.join(ROOT, 'release', 'latest.json');
  fs.writeFileSync(out, JSON.stringify(latest, null, 2) + '\n');
  process.stdout.write('Firmado ' + path.basename(built.zipPath) + '\n' + out + '\n');
  return latest;
}

if (require.main === module) main();

module.exports = { signFile, readUpdateBaseUrl, changelogFor };
