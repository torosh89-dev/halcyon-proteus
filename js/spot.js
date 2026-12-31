// Finds beach sprint buoys in a picture: tall shapes that stand out from the water around them. Plain pixel work, no DOM, so tests can drive it.
// Shapes are picked out at several levels of contrast, then a small trained scorer (buoy-model.js, see tools/train) says how buoy-like each one is.
// A picture is {data (RGBA), width, height}. A find is {x, y, w, h, rgb, score, fat}: x is its middle, y its waterline, in pixels; score runs 0 to 1; fat is its area over its height squared.
import { LAYERS, MEAN, SPREAD, SURE } from "./buoy-model.js";

const LEAST = 6, LEVELS = [2.4, 3.2, 4.5, 7, 11, 17], sq = v => v * v, mid = a => { const s = [...a].sort((p, q) => p - q); return s[s.length >> 1]; };

/** How far each pixel stands out from its own row either side, measured against how much that stretch of water varies anyway: glitter and ripples raise the bar where they are, and only there.
 *  Returns z plus what the features need. reach: how much of the row to compare with, in pixels. skip: pixels to leave out of the average. */
function stand({ data, width: W }, top, end, reach, skip) {
  const N = W * (end - top), z = new Float32Array(N), dc = new Float32Array(N), dl = new Float32Array(N), nc = new Float32Array(N), nl = new Float32Array(N), s = Array.from({ length: 7 }, () => new Float64Array(W + 1)), a = new Float32Array(W), b = new Float32Array(W), l = new Float32Array(W);
  for (let y = top; y < end; y++) {
    const o = (y - top) * W;
    for (let x = 0, i = y * W * 4; x < W; x++, i += 4) {
      const r = data[i], g = data[i + 1], u = data[i + 2], k = skip?.[o + x] ? 0 : 1; a[x] = r - u; b[x] = g - (r + u) / 2; l[x] = 0.3 * r + 0.6 * g + 0.1 * u;
      s[0][x + 1] = s[0][x] + k; s[1][x + 1] = s[1][x] + a[x] * k; s[2][x + 1] = s[2][x] + b[x] * k; s[3][x + 1] = s[3][x] + l[x] * k; s[4][x + 1] = s[4][x] + a[x] * a[x] * k; s[5][x + 1] = s[5][x] + b[x] * b[x] * k; s[6][x + 1] = s[6][x] + l[x] * l[x] * k;
    }
    for (let x = 0; x < W; x++) {
      const p = Math.max(0, x - reach), q = Math.min(W, x + reach), n = s[0][q] - s[0][p]; if (n < 8) continue; const m = i => (s[i][q] - s[i][p]) / n, ma = m(1), mb = m(2), ml = m(3), va = Math.max(0, m(4) - ma * ma), vb = Math.max(0, m(5) - mb * mb), vl = Math.max(0, m(6) - ml * ml), da = a[x] - ma, db = b[x] - mb, d = l[x] - ml, dim = Math.max(0.12, Math.min(1, sq(ml / 100)));                // in poor light everything differs by less
      z[o + x] = Math.sqrt(da * da / (va + 20 * dim) + db * db / (vb + 12 * dim) + d * d / (vl + 80 * dim)); dc[o + x] = Math.hypot(da, db); dl[o + x] = d; nc[o + x] = Math.sqrt(va + vb); nl[o + x] = Math.sqrt(vl);
    }
  }
  return { z, dc, dl, nc, nl };
}

/** Joined-up patches above the threshold, bridging small gaps so a stripe or a logo doesn't cut a buoy in two. */
function patches(c, W, H, limit) {
  const seen = new Uint8Array(W * H), out = [], stack = [];
  for (let s = 0; s < c.length; s++) {
    if (seen[s] || c[s] < limit) continue; seen[s] = 1; stack.push(s); let x0 = W, x1 = 0, y0 = H, y1 = 0, n = 0, sum = 0, high = 0;
    while (stack.length) {
      const p = stack.pop(), x = p % W, y = (p - x) / W; n++; sum += c[p]; if (c[p] > high) high = c[p]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -1; dx <= 1; dx++) { const u = x + dx, v = y + dy; if (u < 0 || u >= W || v < 0 || v >= H) continue; const q = v * W + u; if (!seen[q] && c[q] >= limit) { seen[q] = 1; stack.push(q); } }
    }
    if (n > 3) out.push({ x0, x1, y0, y1, n, mean: sum / n, high });
  }
  return out;
}
function colour({ data, width: W }, p) {
  const q = Math.floor((p.x1 - p.x0) / 4), rgb = [0, 0, 0]; let n = 0;
  for (let y = p.y0; y <= p.y1; y++) for (let x = p.x0 + q; x <= p.x1 - q; x++, n++) for (let k = 0; k < 3; k++) rgb[k] += data[(y * W + x) * 4 + k];
  return rgb.map(v => Math.round(v / n));
}

/** Edges that run right across the picture: the horizon, a far shore, the water's edge. Each is {at: (x) => row, y (at the middle), size}, top one first. Found left and right apart, so a tilted picture still works. */
export function seaLines({ data, width: W, height: H }) {
  const n = Math.max(3, Math.round(H * 0.012)), M = 16, bins = Array.from({ length: M }, (_, b) => {            // running sums down each of 16 upright strips
    const x0 = Math.floor(b * W / M), x1 = Math.floor((b + 1) * W / M), step = Math.max(1, (x1 - x0) >> 3), sum = [new Float64Array(3)]; for (let y = 0; y < H; y++) { const v = [[], [], []]; for (let x = x0; x < x1; x += step) for (let k = 0; k < 3; k++) v[k].push(data[(y * W + x) * 4 + k]); const q = sum[y]; sum.push(Float64Array.from([0, 1, 2], k => q[k] + mid(v[k]))); } return sum; });
  const jump = (b, y) => [0, 1, 2].map(k => (bins[b][y + n][k] - 2 * bins[b][y][k] + bins[b][y - n][k]) / n), side = from => {
    const all = []; for (let y = n; y <= H - n; y++) { const d = Array.from({ length: M / 2 }, (_, i) => jump(from + i, y)), v = [0, 1, 2].map(k => mid(d.map(q => q[k]))); all.push({ y, v, size: Math.hypot(...v) }); }
    return all.filter((p, i) => p.size > 7 && !all.slice(Math.max(0, i - n), i + n + 1).some(q => q.size > p.size)).sort((p, q) => q.size - p.size).slice(0, 14); };
  const L = side(0), R = side(M / 2), out = []; for (const l of L) for (const r of R) {
    const m = (r.y - l.y) / (W / 2), same = (l.v[0] * r.v[0] + l.v[1] * r.v[1] + l.v[2] * r.v[2]) / (l.size * r.size), size = Math.min(l.size, r.size); if (Math.abs(m) > 0.24 || same < 0.8) continue; const at = x => l.y + m * (x - W / 4), way = [0, 1, 2].map(k => l.v[k] + r.v[k]), len = Math.hypot(...way);
    let agree = 0; for (let b = 0; b < M; b++) { const y = Math.round(at((b + 0.5) * W / M)); if (y < n || y > H - n) continue; const d = jump(b, y); if ((d[0] * way[0] + d[1] * way[1] + d[2] * way[2]) / len > 0.4 * size) agree++; } if (agree >= 12) out.push({ at, y: at(W / 2), m, size: size * (agree / M) * (1 - 2 * Math.abs(m)) });
  }
  const best = []; for (const e of out.sort((p, q) => q.size - p.size)) if (!best.some(b => Math.abs(b.y - e.y) < 2 * n || Math.sign(b.at(0) - e.at(0)) !== Math.sign(b.at(W) - e.at(W)))) best.push(e);
  return best.filter(e => e.size > 0.3 * (best[0]?.size ?? 0)).sort((p, q) => p.y - q.y);
}
/** The two lines a buoy is judged against: where the sky ends, and where the water most likely starts. */
function shore(img, horizon, rowsPerDegree) {
  const H = img.height, W = img.width; let e = seaLines(img); if (horizon) { const h = horizon(W / 2), m = (horizon(W) - horizon(0)) / W; e = e.filter(q => Math.abs(q.y - h) < 2.5 * rowsPerDegree && Math.abs(q.m - m) < 0.06); if (!e.length) return { sky: horizon, sea: horizon, sure: 1 }; const big = Math.max(...e.map(q => q.size)); return { sky: e.find(q => q.size > 0.4 * big).at, sea: e.filter(q => q.size > 0.5 * big).at(-1).at, sure: 2 }; }
  e = e.filter(q => q.y < 0.85 * H); if (!e.length) return null; const big = Math.max(...e.map(q => q.size)); return { sky: e.find(q => q.size > 0.4 * big).at, sea: e.filter(q => q.size > 0.5 * big).at(-1).at, sure: 0 };
}

/** Every upright shape in the picture with the measurements the scorer goes by. Sizes are all relative, so near and far buoys look alike to it. */
export function shapes(img, { horizon = null, rowsPerDegree = 0, reach = 0, free = false } = {}) {
  const { width: W, height: H } = img, line = free ? null : shore(img, horizon, rowsPerDegree); let top = 0, end = H; if (horizon && !free) { const a = horizon(0), b = horizon(W); top = Math.max(0, Math.floor(Math.min(a, b) - 8 * rowsPerDegree)); end = Math.min(H, Math.ceil(Math.max(a, b) + 14 * rowsPerDegree)); if (end - top < 12) return []; }
  const R = Math.max(24, Math.round(reach || W / 14)), rows = end - top; let f = stand(img, top, end, R); f = stand(img, top, end, R, f.z.map(v => +(v > 3.5))); const { z, dc, dl, nc, nl } = f, D = img.data, out = [], seen = new Set();
  const mean = (g, x0, x1, y0, y1) => { x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(W - 1, x1); y1 = Math.min(rows - 1, y1); let s = 0, n = 0; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++, n++) s += g[y * W + x]; return n ? s / n : 0; };
  for (const t of LEVELS) {
    const all = patches(z, W, rows, t), tall = all.filter(p => p.y1 - p.y0 + 1 >= LEAST).sort((p, q) => q.high * Math.sqrt(q.n) - p.high * Math.sqrt(p.n));
    for (const p of tall.slice(0, 160)) {
      const w = p.x1 - p.x0 + 1, h = p.y1 - p.y0 + 1, key = `${p.x0},${p.x1},${p.y0},${p.y1}`, x = (p.x0 + p.x1 + 1) / 2, y = p.y1 + 1 + top; if (w < 3 || h / w < 0.8 || h / w > 8 || h > H * 0.8 || p.n / (w * h) < 0.3 || p.x0 < 2 || p.x1 > W - 3 || p.y0 + top < 2 || y > H - 2 || seen.has(key)) continue;
      if (line?.sure && y < line.sky(x) - 0.8 * rowsPerDegree) continue; seen.add(key);                          // a guess at the horizon only counts against a shape; the phone's own tilt rules it out
      const run = [0, 0, 0, 0, 0]; let blue = 0, warm = 0, c1 = 0, c2 = 0, a1 = 0, b1 = 0, l1 = 0, l2 = 0, a2 = 0, b2 = 0, upper = 0, foot = 0, cx = 0, n = 0; for (let v = p.y0; v <= p.y1; v++) for (let u = p.x0; u <= p.x1; u++) { const o = v * W + u; if (z[o] < t) continue; const i = ((v + top) * W + u) * 4, r = D[i], g = D[i + 1], q = D[i + 2], A = r - q, B = g - (r + q) / 2, L = 0.3 * r + 0.6 * g + 0.1 * q; n++; const part = Math.min(4, Math.floor(5 * (v - p.y0) / h)); run[part]++; if (part < 2) { warm += A; blue += B; } if (part > 3) { warm -= A * 2; blue -= B * 2; } a1 += A; b1 += B; l1 += L; a2 += A * A; b2 += B * B; l2 += L * L; c1 += dc[o]; c2 += dl[o]; cx += u; if (v < p.y0 + h / 2) upper++; if (v > p.y1 - Math.max(1, h * 0.2)) foot++; }
      const s = Math.max(2, Math.round(w * 0.6)), v = Math.max(2, Math.round(h * 0.25)), left = mean(z, p.x0 - 1 - s, p.x0 - 2, p.y0, p.y1), right = mean(z, p.x1 + 2, p.x1 + 1 + s, p.y0, p.y1), like = all.filter(q => q !== p && q.y1 - q.y0 + 1 > 0.35 * h && q.y1 - q.y0 + 1 < 2.5 * h && Math.abs(q.y1 - p.y1) < 1.5 * h && Math.abs(q.x0 + q.x1 - p.x0 - p.x1) < 12 * h).length;
      const sky = line ? y - line.sky(x) : 0, sea = line ? y - line.sea(x) : 0, clip = (q, m) => Math.max(-m, Math.min(m, q));
      out.push({ x, y, w, h, box: { x0: p.x0, x1: p.x1, y0: p.y0 + top, y1: p.y1 + top }, t, f: [Math.log(h / w), p.n / (w * h), Math.log(h), Math.log(p.mean), Math.log(p.high), t, c1 / n, Math.hypot(a1, b1) / n, c2 / n, Math.max(left, right) / p.mean, Math.min(left, right) / p.mean, mean(z, p.x0, p.x1, p.y1 + 2, p.y1 + 1 + v) / p.mean, mean(z, p.x0, p.x1, p.y0 - 1 - v, p.y0 - 2) / p.mean, Math.sqrt(Math.max(0, a2 / n - sq(a1 / n) + b2 / n - sq(b1 / n))), Math.sqrt(Math.max(0, l2 / n - sq(l1 / n))), mean(nc, p.x0, p.x1, p.y0, p.y1), mean(nl, p.x0, p.x1, p.y0, p.y1), clip(sky / h, 8), clip(sea / h, 8), line ? 1 + line.sure : 0, upper / n, Math.abs(cx / n - (p.x0 + p.x1) / 2) / w, foot / (w * Math.max(1, Math.round(h * 0.2))), Math.min(20, like), ...run.map(q => q / n), Math.hypot(warm, blue) / n, Math.max(mean(z, p.x0 - 1 - 2 * s, p.x0 - 2, p.y1 - v, p.y1), mean(z, p.x1 + 2, p.x1 + 1 + 2 * s, p.y1 - v, p.y1)) / p.mean, mean(dl, p.x0, p.x1, p.y0, p.y0 + v) - mean(dl, p.x0, p.x1, p.y1 - v, p.y1)] });
    }
  }
  return out;
}
/** A shape and its surroundings as the scorer sees them: 28 rows by 24, three channels, as differences from the water at either side. */
export const PH = 28, PW = 24;
export function patch({ data, width: W, height: H }, { x0, x1, y0, y1 }) {
  const h = y1 - y0 + 1, cell = 1.6 * h / PH, left = (x0 + x1 + 1) / 2 - cell * PW / 2, top = y0 - 0.35 * h, out = new Float32Array(PH * PW * 3), sub = Math.min(3, Math.max(1, Math.ceil(cell))), edge = [0, 0, 0];
  for (let r = 0; r < PH; r++) for (let c = 0; c < PW; c++) for (let k = 0; k < 3; k++) {
    let s = 0; for (let j = 0; j < sub; j++) for (let i = 0; i < sub; i++) {
      const x = Math.min(W - 1.001, Math.max(0, left + cell * (c + (i + 0.5) / sub) - 0.5)), y = Math.min(H - 1.001, Math.max(0, top + cell * (r + (j + 0.5) / sub) - 0.5)), u = Math.floor(x), v = Math.floor(y), a = x - u, b = y - v, o = (v * W + u) * 4 + k; s += (data[o] * (1 - a) + data[o + 4] * a) * (1 - b) + (data[o + W * 4] * (1 - a) + data[o + W * 4 + 4] * a) * b; }
    s /= sub * sub; out[(r * PW + c) * 3 + k] = s; if (c < 3 || c >= PW - 3) edge[k] += s / (PH * 6);
  }
  const gain = 14 + 0.12 * (edge[0] + edge[1] + edge[2]); for (let i = 0; i < out.length; i++) out[i] = (out[i] - edge[i % 3]) / gain; return out;
}
let net = null; const load = () => net ??= LAYERS.map(({ w, s, b }) => { const q = Uint8Array.from(atob(w), c => c.charCodeAt(0)), n = s.length; return { w: Float32Array.from(q, (v, i) => (v << 24 >> 24) * s[i % n]), b, n }; });
/** One 3 by 3 layer over an h by w picture of m channels, negatives cut to nothing, then halved by keeping the strongest of each four if asked. */
function sweep(x, h, w, m, { w: k, b, n }, halve) {
  const y = new Float32Array(h * w * n); for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { const o = (r * w + c) * n; for (let i = 0; i < n; i++) y[o + i] = b[i]; for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const u = r + j - 1, v = c + i - 1; if (u < 0 || u >= h || v < 0 || v >= w) continue; for (let a = 0; a < m; a++) { const q = x[(u * w + v) * m + a]; if (!q) continue; const e = ((j * 3 + i) * m + a) * n; for (let z = 0; z < n; z++) y[o + z] += q * k[e + z]; } } for (let i = 0; i < n; i++) if (y[o + i] < 0) y[o + i] = 0; }
  if (!halve) return y; const H = h >> 1, W = w >> 1, t = new Float32Array(H * W * n); for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) for (let i = 0; i < n; i++) { const o = (r * 2 * w + c * 2) * n + i; t[(r * W + c) * n + i] = Math.max(y[o], y[o + n], y[o + w * n], y[o + w * n + n]); } return t;
}
/** 0 to 1: how sure the scorer is that a shape is a buoy, from its patch and its measurements. */
export function buoyness(p, f) {
  const [a, b, c, d, e] = load(), x = sweep(sweep(sweep(p, PH, PW, 3, a, true), PH / 2, PW / 2, a.n, b, true), PH / 4, PW / 4, b.n, c), h = new Float32Array(d.n), all = x.length; for (let z = 0; z < d.n; z++) h[z] = d.b[z];
  for (let i = 0; i < all + f.length; i++) { const v = i < all ? x[i] : Math.max(-4, Math.min(4, (f[i - all] - MEAN[i - all]) / SPREAD[i - all])); if (v) for (let z = 0; z < d.n; z++) h[z] += v * d.w[i * d.n + z]; }
  let s = e.b[0]; for (let z = 0; z < d.n; z++) if (h[z] > 0) s += h[z] * e.w[z]; return 1 / (1 + Math.exp(-s));
}

/** A smaller copy, for buoys near enough to be bigger than the patch of water they're compared with. */
export function small({ data, width: W, height: H }, k) {
  const w = Math.floor(W / k), h = Math.floor(H / k), out = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) { let s = 0; for (let j = 0; j < k; j += 2) for (let i = 0; i < k; i += 2) s += data[((y * k + j) * W + x * k + i) * 4 + c]; out[(y * w + x) * 4 + c] = s / sq((k + 1) >> 1); } return { data: out, width: w, height: h };
}
/** Shapes at full size, and again on a quarter-size copy for the near ones. */
export function every(img, o = {}) {
  const all = shapes(img, o), K = 4; if (img.width >= 480 && !o.free) for (const s of shapes(small(img, K), { horizon: o.horizon && (x => o.horizon(x * K) / K), rowsPerDegree: (o.rowsPerDegree ?? 0) / K, reach: img.width / K / 5 })) if (s.h * K >= 48) { const { x0, x1, y0, y1 } = s.box; all.push({ ...s, x: s.x * K, y: s.y * K, w: s.w * K, h: s.h * K, box: { x0: x0 * K, x1: x1 * K + K - 1, y0: y0 * K, y1: y1 * K + K - 1 } }); }
  return all;
}

/** How much of the smaller box lies in the other. */
const shared = (a, b) => Math.max(0, Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2)) * Math.max(0, Math.min(a.y, b.y) - Math.max(a.y - a.h, b.y - b.h)) / Math.min(a.w * a.h, b.w * b.h);

/** horizon: (x) => the row the horizon crosses at column x, when the phone's tilt is known. rowsPerDegree goes with it. Without it, the picture's own edges are used.
 *  sure: how buoy-like a shape must be. */
export function spot(img, { horizon = null, rowsPerDegree = 0, sure = SURE, most = 16, free = false } = {}) {
  const best = [], all = every(img, { horizon, rowsPerDegree, free }).map(s => ({ ...s, score: buoyness(patch(img, s.box), s.f) })).filter(s => s.score >= sure).sort((a, b) => b.score - a.score); for (const s of all) if (!best.some(b => shared(b, s) > 0.25)) best.push(s);      // one box per buoy, though one may stand partly behind another
  const bit = s => best.some(b => b.h * 0.33 > s.h && Math.abs(b.x - s.x) < b.w / 2 && Math.abs(b.y - b.h - s.y) < 0.2 * b.h);                                              // a mast or flag just above a buoy is part of it
  // The most sensitive outlines take in blur and wash, which would make a buoy look taller and nearer. Use the firmest one that still looks like the same buoy.
  const firm = s => all.filter(q => q.t > s.t && q.t <= 7 && q.score > 0.6 * s.score && q.w * q.h > 0.6 * s.w * s.h && shared(q, s) > 0.95).reduce((a, q) => q.t > a.t ? q : a, s);
  return best.filter(s => !bit(s)).map(s => ({ ...firm(s), score: s.score })).slice(0, most).sort((a, b) => a.x - b.x).map(({ x, y, w, h, box, score, f }) => ({ x, y, w, h, rgb: colour(img, box), score, fat: f[1] * w / h }));
}
/** The buoy nearest a tap, looked for harder than usual. Null when there's nothing there with a clear outline. */
export function snap(img, x, y, reach) {
  const x0 = Math.max(0, Math.round(x - reach * 3)), y0 = Math.max(0, Math.round(y - reach * 3)), width = Math.min(img.width, Math.round(x + reach * 3)) - x0, height = Math.min(img.height, Math.round(y + reach * 3)) - y0; if (width < 12 || height < 12) return null;
  const data = new Uint8ClampedArray(width * height * 4); for (let r = 0; r < height; r++) data.set(img.data.subarray(((y0 + r) * img.width + x0) * 4, ((y0 + r) * img.width + x0 + width) * 4), r * width * 4);
  const off = f => Math.hypot(f.x + x0 - x, f.y - f.h / 2 + y0 - y), f = shapes({ data, width, height }, { free: true, reach: reach * 1.5 }).filter(f => f.f[4] > Math.log(3.8) && f.h / f.w > 1 && off(f) <= reach + f.h / 2).sort((a, b) => (b.f[3] + 0.5 * b.f[2] - off(b) / reach) - (a.f[3] + 0.5 * a.f[2] - off(a) / reach))[0];
  return f ? { x: f.x + x0, y: f.y + y0, w: f.w, h: f.h, rgb: colour({ data, width, height }, f.box), score: 1, fat: f.f[1] * f.w / f.h } : null;
}

/** Keeps what shows in most frames of a short film. Wave glitter comes and goes; a buoy stays. The last frame is the one kept. */
export function steady(frames, share = 0.6) {
  const last = frames.at(-1); if (!last || frames.length < 2) return last ?? [];
  const tally = last.map(f => ({ n: 1, hs: [f.h] }));
  for (const g of frames.slice(0, -1)) {
    let best = [], bestD = 0;                         // the hand moves between frames: find the one shift that lines most of them up
    for (const a of last) for (const b of g) { const dx = b.x - a.x, dy = b.y - a.y, hit = []; let d = 0; last.forEach((f, i) => { const m = g.find(o => Math.hypot(o.x - f.x - dx, o.y - f.y - dy) < 3 + f.w / 2 && Math.abs(Math.log(o.h / f.h)) < 0.5); if (m) { hit.push([i, m]); d += Math.hypot(dx, dy); } }); if (hit.length > best.length || (hit.length === best.length && d < bestD)) { best = hit; bestD = d; } }
    for (const [i, m] of best) { tally[i].n++; tally[i].hs.push(m.h); }
  }
  return last.map((f, i) => ({ ...f, h: mid(tally[i].hs), seen: tally[i].n / frames.length })).filter(f => f.seen >= share);
}

/** Beach sprints mark the slalom with slim tubes and the turn with fat barrels. Given how fat each buoy is (leaning doesn't change it), says which are fat, or null when they don't fall into two clear groups: some clubs use one shape for all. */
export function shapesApart(fats) {
  return fats.some(f => f > FAT) && fats.some(f => f < SLIM) ? fats.map(f => f > FAT ? true : f < SLIM ? false : null) : null;
}
const SLIM = 0.36, FAT = 0.42;
/** A first guess from one picture: by shape if there are two, otherwise the furthest buoys, so the smallest, are the ones to turn round. The map settles it later. */
export function guess(finds) {
  const two = shapesApart(finds.map(f => f.h >= 12 ? f.fat : NaN)); if (two) return two.map(f => f === null ? null : f ? "turn" : "slalom");
  if (finds.length < 2) return finds.map(() => null); const least = Math.min(...finds.map(f => f.h)), most = Math.max(...finds.map(f => f.h));
  return finds.map(f => most / least < 1.25 ? null : f.h / least < 1.2 ? "turn" : "slalom");
}
