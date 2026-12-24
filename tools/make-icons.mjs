// node tools/make-icons.mjs : draws the kingfisher icon as PNGs, no dependencies.
import { deflateSync, crc32 } from "node:zlib"; import { writeFileSync } from "node:fs";
const side = (p, a, b) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
const poly = (p, v) => { const s = v.map((a, i) => side(p, a, v[(i + 1) % v.length]) >= 0); return s.every(Boolean) || !s.some(Boolean); };
// same shapes as MARK in js/app.js, in a 100 unit box
const colour = (x, y) => {
  const p = [x, y];
  if (poly(p, [[4, 74], [46, 32], [60, 46]])) return [238, 247, 248];
  const r = 24, cy = 32 + Math.sqrt(r * r - 21 * 21);
  if (((x - 67) ** 2 + (y - cy) ** 2 <= r * r && y <= 32) || poly(p, [[46, 32], [88, 32], [88, 46], [60, 46]])) return [69, 191, 236];
  if (x >= 46 && y >= 46 && x + y >= 106 && (x - 46) ** 2 + (y - 46) ** 2 <= 42 * 42) return [255, 138, 31];
  return null;
};
for (const n of [180, 192, 512]) {
  const q = 4, raw = Buffer.alloc((n * 3 + 1) * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const c = [0, 0, 0];
    for (let a = 0; a < q * q; a++) { const u = (i + (a % q + .5) / q) / n, v = (j + (Math.floor(a / q) + .5) / q) / n, k = colour((u - .5) * 160 + 48, (v - .5) * 160 + 53) ?? [10 + 6 * (1 - v), 47 + 16 * (1 - v), 66 + 20 * (1 - v)]; k.forEach((x, m) => c[m] += x / q / q); }
    c.forEach((x, m) => raw[j * (n * 3 + 1) + 1 + i * 3 + m] = Math.round(x));
  }
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), l = Buffer.alloc(4), z = Buffer.alloc(4); l.writeUInt32BE(d.length); z.writeUInt32BE(crc32(b)); return Buffer.concat([l, b, z]); }, h = Buffer.alloc(13);
  h.writeUInt32BE(n, 0); h.writeUInt32BE(n, 4); h[8] = 8; h[9] = 2;
  writeFileSync(new URL(`../icons/icon-${n}.png`, import.meta.url), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", h), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
}
