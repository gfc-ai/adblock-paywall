'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const host = path.join(__dirname, '..', 'updater', 'host.sh');

function callHost(message, env) {
  return new Promise((resolve, reject) => {
    const proc = spawn('sh', [host], { env: Object.assign({}, process.env, env || {}) });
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
