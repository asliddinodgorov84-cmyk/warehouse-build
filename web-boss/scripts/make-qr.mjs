// Writes a printable QR code PNG for the site, fully offline.
// Usage: node scripts/make-qr.mjs [url] [output]
// Defaults: https://warehouse-boss.onrender.com/ → ../install-qr.png (project root).
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import qrcode from 'qrcode-generator';

const here = dirname(fileURLToPath(import.meta.url));
const url = process.argv[2] || 'https://warehouse-boss.onrender.com/';
const out = resolve(process.argv[3] || resolve(here, '../../install-qr.png'));
const SCALE = 16;
const QUIET = 4;

const qr = qrcode(0, 'M');
qr.addData(url);
qr.make();
const count = qr.getModuleCount();
const side = (count + QUIET * 2) * SCALE;

// Grayscale, one byte per pixel, each row prefixed with filter type 0.
const raw = Buffer.alloc((side + 1) * side, 255);
for (let y = 0; y < side; y += 1) {
  raw[y * (side + 1)] = 0;
  const row = Math.floor(y / SCALE) - QUIET;
  for (let x = 0; x < side; x += 1) {
    const col = Math.floor(x / SCALE) - QUIET;
    const dark = row >= 0 && col >= 0 && row < count && col < count && qr.isDark(row, col);
    raw[y * (side + 1) + 1 + x] = dark ? 0 : 255;
  }
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, tail]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(side, 0);
ihdr.writeUInt32BE(side, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 0; // grayscale
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);
writeFileSync(out, png);
console.log(`${out} — ${side}×${side}, ${url}`);
