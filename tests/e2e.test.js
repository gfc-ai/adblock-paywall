'use strict';

/* global document */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const puppeteer = require('puppeteer-core');
const { main: build } = require('../scripts/build');
const { extensionIdFromKey } = require('../scripts/extension-id');

const root = path.join(__dirname, '..');
const skip = !process.env.DISPLAY && process.platform !== 'darwin' && process.platform !== 'win32';

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const roots = ['/tmp/chrome', path.join(os.homedir(), '.cache', 'puppeteer')];
  const found = [];
  function walk(dir, depth) {
    if (depth > 5 || !fs.existsSync(dir)) return;
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      let stat;
      try { stat = fs.statSync(full); } catch (err) { continue; }
      if (stat.isDirectory()) walk(full, depth + 1);
      else if (name === 'chrome' && stat.isFile()) found.push(full);
    }
  }
  roots.forEach((dir) => walk(dir, 0));
  return found.sort().pop() || '/usr/bin/google-chrome-stable';
}

test('la extensión cargada bloquea doubleclick y quita el overlay', { skip: skip, timeout: 180000 }, async () => {
  build();
  const dist = path.join(root, 'dist');
  const manifest = JSON.parse(fs.readFileSync(path.join(dist, 'manifest.json'), 'utf8'));
  const expectedId = extensionIdFromKey(manifest.key);
  const html = fs.readFileSync(path.join(__dirname, 'fixtures', 'article.html'));
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(html);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const browser = await puppeteer.launch({
    executablePath: findChrome(),
    headless: false,
    args: [
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--no-first-run',
      '--disable-features=DisableLoadExtensionCommandLineSwitch',
      '--disable-extensions-except=' + dist,
      '--load-extension=' + dist
    ]
  });
  try {
    const target = await browser.waitForTarget(
      (item) => item.type() === 'service_worker' && item.url().startsWith('chrome-extension://'),
      { timeout: 20000 }
    );
    const extensionId = new URL(target.url()).host;
    assert.equal(extensionId, expectedId);
    const page = await browser.newPage();
    const blocked = [];
    page.on('requestfailed', (request) => {
      const failure = request.failure();
      if (failure && /BLOCKED_BY_CLIENT/.test(failure.errorText) && /doubleclick\.net/.test(request.url())) {
        blocked.push(request.url());
      }
    });
    await page.goto('http://127.0.0.1:' + port + '/article', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !document.getElementById('paywall') && !document.getElementById('cookie'), { timeout: 15000 });
    const state = await page.evaluate(() => ({
      text: document.getElementById('story').textContent,
      filter: document.getElementById('story').style.filter,
      maxHeight: document.getElementById('story').style.maxHeight,
      overflow: document.documentElement.style.overflow,
      bodyClass: document.body.className
    }));
    assert.match(state.text, /texto completo/);
    assert.equal(state.filter, 'none');
    assert.equal(state.maxHeight, 'none');
    assert.equal(state.overflow, 'visible');
    assert.equal(state.bodyClass.includes('tp-modal-open'), false);
    assert.ok(blocked.length > 0, 'doubleclick.net no fue bloqueado');
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
