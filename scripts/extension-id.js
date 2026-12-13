'use strict';

const crypto = require('crypto');

function extensionIdFromKey(keyBase64) {
  const der = Buffer.from(String(keyBase64 || '').replace(/\s+/g, ''), 'base64');
  if (!der.length) throw new Error('Clave pública vacía');
  const hex = crypto.createHash('sha256').update(der).digest().subarray(0, 16).toString('hex');
  let id = '';
  for (const char of hex) id += String.fromCharCode('a'.charCodeAt(0) + parseInt(char, 16));
  return id;
}

module.exports = { extensionIdFromKey };
