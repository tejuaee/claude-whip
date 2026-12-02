#!/usr/bin/env node
// Renders the tray icons from the shared shape. No dependencies.
// - macOS: black + alpha "Template" PNGs, which macOS tints to match the menu bar.
// - Windows / Linux: Claude-orange PNGs that read on light and dark taskbars.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const S = require('../src/renderer/shape');

const inRect = (r, x, y) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
function inPoly(poly, x, y) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function covered(x, y, face) {
  const solid = inRect(S.body, x, y) || S.arms.some((r) => inRect(r, x, y)) || S.legs.some((r) => inRect(r, x, y));
  if (!solid) return false;
  const eyeHole = S.eyes.some((e, i) => {
    if (face === 'hurt') {
      const s = i === 0 ? 1 : -1;
      return inPoly(S.chevron, (x - e.x) * s, y - e.y);
    }
    return inRect({ x: e.x - S.eye.w / 2, y: e.y - S.eye.h / 2, w: S.eye.w, h: S.eye.h }, x, y);
  });
  return !eyeHole;
}

function render(size, face, rgb = [0, 0, 0]) {
  const pad = size / 18;
  const u = (size - 2 * pad) / S.bounds.w;
  const ox = size / 2, oy = size / 2;
  const SS = 6; // supersampling for smooth edges
  const rows = [];
  for (let py = 0; py < size; py++) {
    const row = Buffer.alloc(1 + size * 4); // filter byte 0 + RGBA
    for (let px = 0; px < size; px++) {
      let hits = 0;
      for (let sy = 0; sy < SS; sy++)
        for (let sx = 0; sx < SS; sx++)
          if (covered((px + (sx + 0.5) / SS - ox) / u, (py + (sy + 0.5) / SS - oy) / u, face)) hits++;
      const o = 1 + px * 4;
      row[o] = rgb[0]; row[o + 1] = rgb[1]; row[o + 2] = rgb[2];
      row[o + 3] = Math.round((255 * hits) / (SS * SS));
    }
    rows.push(row);
  }
  return png(size, size, Buffer.concat(rows));
}

const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(buf) {
  let c = -1;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(w, h, raw) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const ORANGE = [0xd9, 0x77, 0x57];
const out = path.join(__dirname, '..', 'assets');
fs.mkdirSync(out, { recursive: true });
for (const [name, face] of [['tray', 'normal'], ['trayHurt', 'hurt']]) {
  fs.writeFileSync(path.join(out, `${name}Template.png`), render(18, face));
  fs.writeFileSync(path.join(out, `${name}Template@2x.png`), render(36, face));
  fs.writeFileSync(path.join(out, `${name}.png`), render(16, face, ORANGE));
  fs.writeFileSync(path.join(out, `${name}@2x.png`), render(32, face, ORANGE));
}
console.log(`Icons written to ${out}`);
