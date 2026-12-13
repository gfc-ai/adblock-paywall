'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', 'src', 'popup');

test('el formulario de feedback está siempre visible', () => {
  const html = fs.readFileSync(path.join(root, 'popup.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'popup.css'), 'utf8');
  const js = fs.readFileSync(path.join(root, 'popup.js'), 'utf8');
  assert.match(css, /\[hidden\]\s*\{[^}]*display:\s*none\s*!important/);
  assert.equal(html.includes('id="feedback-open"'), false);
  assert.equal(html.includes('>Cancelar<'), false);
  assert.match(html, /<form id="feedback">/);
  assert.equal(/<form id="feedback"[^>]*\shidden/.test(html), false);
  assert.match(html, /id="comment"/);
  assert.match(html, /id="diagnostics"/);
  assert.match(html, /<button id="send"[^>]*>Enviar feedback<\/button>/);
  assert.match(html, /Este sitio corta el artículo en el servidor/);
  assert.match(html, /informe automático/);
  const options = fs.readFileSync(path.join(__dirname, '..', 'src', 'options', 'options.html'), 'utf8');
  assert.match(options, /id="auto-feedback"/);
  assert.match(options, /Enviar feedback automático cuando el paywall siga visible/);
  assert.match(js, /commentEl\.value = ''/);
  assert.match(js, /Enviado\. Gracias\./);
  assert.equal(js.includes('feedback-open'), false);
  assert.equal(js.includes('cancelBtn'), false);
});
