'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(body) >>> 0, 0);
  return Buffer.concat([length, body, crc]);
}

function png(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const center = (size - 1) / 2;
  const radius = size * 0.42;
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x += 1) {
      const dx = x - center;
      const dy = y - center;
      const inside = (dx * dx) + (dy * dy) <= radius * radius;
      const offset = row + 1 + (x * 4);
      if (!inside) continue;
      const bar = Math.abs(dy) < size * 0.08 && Math.abs(dx) < radius * 0.62;
      raw[offset] = bar ? 255 : 20;
      raw[offset + 1] = bar ? 255 : 109;
      raw[offset + 2] = bar ? 255 : 74;
      raw[offset + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

function main() {
  const dir = path.join(__dirname, '..', 'icons');
  fs.mkdirSync(dir, { recursive: true });
  [16, 48, 128].forEach((size) => {
    fs.writeFileSync(path.join(dir, 'icon' + size + '.png'), png(size));
  });
}

if (require.main === module) main();

module.exports = { main };
