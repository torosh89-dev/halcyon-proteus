// Finds beach sprint buoys in a picture: tall, strongly coloured shapes standing on the water. Plain pixel work, no DOM, so tests can drive it.
// A picture is {data (RGBA), width, height}. A find is {x, y, w, h, rgb, score}: x is its middle, y its waterline, all in pixels.
const LEAST = 5;                                      // shorter than this many pixels, a buoy can't be told from glitter

/** How far each pixel's colour is from the water either side of it. White foam and glare differ from blue water but have no colour of their own,
 *  so a pixel scores the lesser of the two, unless `pale` asks for anything that stands out. skip: patches to leave out of the water's average. */
function contrast({ data, width: W }, top, end, pale, skip) {
  const out = new Float32Array(W * (end - top)), a = new Float32Array(W), b = new Float32Array(W), sa = new Float64Array(W + 1), sb = new Float64Array(W + 1), sn = new Float64Array(W + 1), R = Math.max(24, Math.round(W / 14));
  for (let y = top; y < end; y++) {
    const o = (y - top) * W;
    for (let x = 0, i = y * W * 4; x < W; x++, i += 4) { const r = data[i], g = data[i + 1], u = data[i + 2], k = skip?.[o + x] ? 0 : 1; a[x] = r - u; b[x] = g - (r + u) / 2; sa[x + 1] = sa[x] + a[x] * k; sb[x + 1] = sb[x] + b[x] * k; sn[x + 1] = sn[x] + k; }
    for (let x = 0; x < W; x++) { const l = Math.max(0, x - R), r = Math.min(W, x + R), n = sn[r] - sn[l] || 1, d = Math.hypot(a[x] - (sa[r] - sa[l]) / n, b[x] - (sb[r] - sb[l]) / n); out[o + x] = pale ? d : Math.min(d, Math.hypot(a[x], b[x])); }
  }
  return out;
}
const mid = a => { const s = [...a].sort((p, q) => p - q); return s[s.length >> 1]; };

/** Joined-up patches above the threshold, bridging small gaps so a stripe or a logo doesn't cut a buoy in two. */
function patches(c, W, H, limit) {
  const seen = new Uint8Array(W * H), out = [], stack = [];
  for (let s = 0; s < c.length; s++) {
    if (seen[s] || c[s] < limit) continue; seen[s] = 1; stack.push(s); let x0 = W, x1 = 0, y0 = H, y1 = 0, n = 0, sum = 0;
    while (stack.length) {
      const p = stack.pop(), x = p % W, y = (p - x) / W; n++; sum += c[p]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -1; dx <= 1; dx++) { const u = x + dx, v = y + dy; if (u < 0 || u >= W || v < 0 || v >= H) continue; const q = v * W + u; if (!seen[q] && c[q] >= limit) { seen[q] = 1; stack.push(q); } }
    }
    out.push({ x0, x1, y0, y1, n, mean: sum / n });
  }
  return out;
}
function colour({ data, width: W }, p) {
  const q = Math.floor((p.x1 - p.x0) / 4), rgb = [0, 0, 0]; let n = 0;
  for (let y = p.y0; y <= p.y1; y++) for (let x = p.x0 + q; x <= p.x1 - q; x++, n++) for (let k = 0; k < 3; k++) rgb[k] += data[(y * W + x) * 4 + k];
  return rgb.map(v => Math.round(v / n));
}

/** horizon: (x) => the row the horizon crosses at column x, when the phone's tilt is known. rowsPerDegree goes with it. */
export function spot(img, { horizon = null, rowsPerDegree = 0, sure = 34, most = 12, pale = false } = {}) {
  const { width: W, height: H } = img; let top = 0, end = H;
  if (horizon) { const a = horizon(0), b = horizon(W); top = Math.max(0, Math.floor(Math.min(a, b) - 8 * rowsPerDegree)); end = Math.min(H, Math.ceil(Math.max(a, b) + 14 * rowsPerDegree)); if (end - top < 12) return []; }
  const level = c => { const some = []; for (let i = 0; i < c.length; i += 97) some.push(c[i]); return Math.max(sure, 5 * mid(some)); };
  let c = contrast(img, top, end, pale), limit = level(c); c = contrast(img, top, end, pale, c.map(v => +(v >= limit))); limit = level(c); const out = [];     // twice: a bright buoy would otherwise tint the water beside it
  for (const p of patches(c, W, end - top, limit)) {
    p.y0 += top; p.y1 += top; const w = p.x1 - p.x0 + 1, h = p.y1 - p.y0 + 1, x = (p.x0 + p.x1 + 1) / 2, y = p.y1 + 1;
    if (h < LEAST || h > H * 0.4 || h / w < 1.05 || h / w > 7 || p.n / (w * h) < 0.4) continue;                 // boats and people in the shallows are wide or ragged; buoys stand up
    if (p.x0 < 2 || p.x1 > W - 3 || p.y0 < 2 || p.y1 > H - 3) continue;                                         // cut off by the edge
    if (horizon && (y < horizon(x) - 0.7 * rowsPerDegree || y > horizon(x) + 12 * rowsPerDegree)) continue;    // not standing on the sea
    out.push({ x, y, w, h, rgb: colour(img, p), score: p.mean * Math.sqrt(h) });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, most).sort((a, b) => a.x - b.x);
}
/** The buoy nearest a tap, looked for harder than usual. Null when there's nothing there with a clear outline. */
export function snap(img, x, y, reach) {
  const x0 = Math.max(0, Math.round(x - reach * 3)), y0 = Math.max(0, Math.round(y - reach * 3)), width = Math.min(img.width, Math.round(x + reach * 3)) - x0, height = Math.min(img.height, Math.round(y + reach * 3)) - y0; if (width < 12 || height < 12) return null;
  const data = new Uint8ClampedArray(width * height * 4); for (let r = 0; r < height; r++) data.set(img.data.subarray(((y0 + r) * img.width + x0) * 4, ((y0 + r) * img.width + x0 + width) * 4), r * width * 4);
  const off = f => Math.hypot(f.x + x0 - x, f.y - f.h / 2 + y0 - y), f = spot({ data, width, height }, { sure: 20, pale: true }).sort((a, b) => off(a) - off(b))[0]; return f && off(f) <= reach + f.h / 2 ? { ...f, x: f.x + x0, y: f.y + y0 } : null;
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

/** A first guess from one picture: the furthest buoys, so the smallest, are the ones to turn round. The map settles it later. */
export function guess(finds) {
  if (finds.length < 2) return finds.map(() => null); const least = Math.min(...finds.map(f => f.h)), most = Math.max(...finds.map(f => f.h));
  return finds.map(f => most / least < 1.25 ? null : f.h / least < 1.2 ? "turn" : "slalom");
}
