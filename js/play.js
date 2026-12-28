// Tap a figure and it comes to life. Each one is a single ink outline, so the outline itself is bent, frame by frame, and always ends exactly where it began.
import { morph } from "./art.js";

const ss = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, { sin, cos, PI, abs } = Math;
const turn = (x, y, cx, cy, a) => { const c = cos(a), s = sin(a); return [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]; };
/** 0 at both ends, 1 in the middle stretch: every movement grows from stillness and settles back into it. */
const swell = (p, a = 0.15, b = 0.7) => ss(0, a, p) * (1 - ss(b, 1, p));

// The snake's spine, tail to head, as [x, y, direction x, direction y] about every 2 units. Bending this and hanging the outline off it keeps the body the same width.
const SPINE = (() => {
  const K = [[2, 160], [20, 150], [40, 147], [60, 149], [80, 154], [100, 158.5], [118, 158], [131, 152], [138, 141], [138, 129], [131, 116], [121, 103], [114, 89], [112, 75], [114, 60], [121, 45], [133, 32], [148, 26], [165, 27], [182, 27.5], [200, 28]], o = [];
  for (let i = 0; i + 1 < K.length; i++) { const [a, b, c, d] = [K[i - 1] ?? K[i], K[i], K[i + 1], K[i + 2] ?? K[i + 1]], n = Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / 2); for (let j = 0; j < n; j++) { const t = j / n; o.push([0, 1].map(q => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3))); } }
  o.push(K.at(-1)); return o.map((v, i) => { const a = o[Math.max(0, i - 1)], b = o[Math.min(o.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [...v, (b[0] - a[0]) / l, (b[1] - a[1]) / l]; });
})(), FOOT = SPINE.findIndex(v => v[0] > 112), near = new Map();             // FOOT: the part resting on the ground, which stays put
function onSpine(x, y) {
  const key = x * 1000 + y; let r = near.get(key); if (r) return r; let i = 0, best = 1e9; SPINE.forEach((v, j) => { const d = Math.hypot(x - v[0], y - v[1]); if (d < best) { best = d; i = j; } });
  const [sx, sy, tx, ty] = SPINE[i]; r = [i, (x - sx) * tx + (y - sy) * ty, (y - sy) * tx - (x - sx) * ty]; near.set(key, r); return r;
}
let bent = {};
/** The spine at one moment: each piece turned a little, then joined end to end so its length never changes. */
function bend(p, k) {
  if (bent.p === p && bent.k === k) return bent; const n = SPINE.length, e = swell(p, 0.3, 0.6) * k, a = SPINE.map((_, i) => e * 0.2 * sin(2 * PI * (1.6 * p - 1.1 * i / n)) * (1 - 0.45 * ss(0.7, 1, i / n))), x = [], y = []; x[FOOT] = SPINE[FOOT][0]; y[FOOT] = SPINE[FOOT][1];
  const go = (i, j) => { const m = (a[i] + a[j]) / 2, dx = SPINE[j][0] - SPINE[i][0], dy = SPINE[j][1] - SPINE[i][1]; x[j] = x[i] + dx * cos(m) - dy * sin(m); y[j] = y[i] + dx * sin(m) + dy * cos(m); };
  for (let i = FOOT; i + 1 < n; i++) go(i, i + 1); for (let i = FOOT; i > 0; i--) go(i, i - 1); return bent = { p, k, a, x, y };
}

// Each move takes a point of the outline, how far through it is (0 to 1) and its strength, and says where the point goes.
const MOVES = {
  bird: [1700, (x, y, p, k) => {                                          // three wingbeats, then a dive
    const w = ss(12, 60, abs(x - 100)) * (1 - ss(95, 120, y)), side = x < 100 ? -1 : 1, beat = sin(p * PI * 6 / 0.75) * swell(p, 0.08, 0.6) * (p < 0.75 ? 1 : 0), dive = sin(PI * ss(0.62, 1, p));
    [x, y] = turn(x, y, 100 + side * 18, 84, side * k * (0.42 * beat * w - 0.5 * dive * w)); return [x, y + k * (7 * beat + 20 * dive)];
  }],
  snake: [2400, (x, y, p, k) => {                                         // one slow curve travels from tail to head, then the jaws open and the tongue flicks
    const snap = sin(PI * ss(0.5, 0.88, p)) * k, head = ss(150, 185, x) * (1 - ss(48, 70, y)), up = 1 - ss(7, 16, y), low = ss(33, 43, y), [i, along, off] = onSpine(x, y);
    const b = bend(p, k), j = Math.min(SPINE.length - 1, Math.max(0, i + Math.sign(along))), a = b.a[i] + (b.a[j] - b.a[i]) * Math.min(1, abs(along) / 2), c = cos(a), s = sin(a); if (head) { const q = turn(x, y, 165, 29, head * snap * 0.26 * (low - up)); q[0] += 5 * snap * ss(174, 192, x) * (1 - up) * (1 - low) * sin(p * PI * 6) ** 2; const [ax, ay] = SPINE[i]; return [b.x[i] + (q[0] - ax) * c - (q[1] - ay) * s, b.y[i] + (q[0] - ax) * s + (q[1] - ay) * c]; }
    const [, , tx, ty] = SPINE[i], ux = tx * along - ty * off, uy = ty * along + tx * off; return [b.x[i] + ux * c - uy * s, b.y[i] + ux * s + uy * c];
  }],
  lion: [1500, (x, y, p, k) => {                                          // crouch, leap with the legs flung out, land; the tail swishes throughout
    const air = sin(PI * ss(0.22, 0.72, p)), crouch = sin(PI * ss(0, 0.26, p)) + 0.7 * sin(PI * ss(0.68, 0.95, p)), leg = ss(88, 112, y);
    if (x < 44 && y < 100) [x, y] = turn(x, y, 42, 72, k * 0.55 * sin(p * PI * 6) * swell(p, 0.1, 0.75) * (1 - ss(30, 44, x)));
    else if (leg) [x, y] = turn(x, y, x < 66 ? 56 : x < 110 ? 78 : 142, 88, k * air * leg * (x < 110 ? 0.6 : -0.65));
    const head = ss(105, 150, x) * (1 - ss(60, 95, y)); [x, y] = turn(x, y, 130, 75, -k * head * (0.2 * air - 0.1 * crouch));
    y += k * crouch * 9 * (1 - ss(85, 126, y)); [x, y] = turn(x, y, 100, 80, -k * 0.16 * sin(2 * PI * ss(0.2, 0.75, p))); return [x, y - k * 34 * air];
  }],
  seal: [1700, (x, y, p, k) => {                                          // head up to bark, flipper clapping, tail slapping
    const e = swell(p, 0.15, 0.75) * k, beat = sin(p * PI * 8), fl = ss(158, 172, x) * ss(84, 98, y), tl = 1 - ss(20, 75, x), up = ss(110, 165, x) * (1 - ss(70, 105, y));
    [x, y] = turn(x, y, 160, 92, e * fl * 0.5 * beat); [x, y] = turn(x, y, 60, 85, e * tl * (0.28 + 0.24 * beat)); [x, y] = turn(x, y, 140, 80, -e * up * (0.2 + 0.09 * beat)); return [x, y - e * 3 * abs(beat)];
  }],
  proteus: [1500, (x, y, p, k) => {                                       // a wave of the arm and a sweep of the tail
    const e = swell(p, 0.15, 0.7) * k, t = p * PI * 6, arm = (1 - ss(48, 74, x)) * (1 - ss(92, 100, y)), tail = (1 - ss(30, 95, x)) * ss(96, 102, y);
    [x, y] = turn(x, y, 66, 86, e * arm * (0.2 + 0.4 * sin(t))); [x, y] = turn(x, y, 85, 175, e * tail * 0.2 * sin(t * 0.67)); return [x + e * 4 * sin(t * 0.67) * (1 - ss(60, 180, y)), y];
  }],
};
const calm = matchMedia("(prefers-reduced-motion: reduce)"), busy = new WeakSet();

function act(svg, name, k) {
  const path = svg.querySelector("path"), d = path.getAttribute("d"), parts = d.match(/[MCLZ]|-?[\d.]+/g), [ms, f] = MOVES[name], t0 = performance.now();
  return new Promise(done => {
    const end = () => { if (path.isConnected) path.setAttribute("d", d); done(); };
    const step = now => {
      if (!path.isConnected) return done(); const p = Math.max(0, (now - t0) / ms); if (p >= 1) return end(); let o = "";
      for (let i = 0; i < parts.length; i++) { const c = parts[i]; if (c >= "A") o += c; else { const [x, y] = f(+c, +parts[++i], p, k); o += `${x.toFixed(1)} ${y.toFixed(1)} `; } }
      path.setAttribute("d", o); requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}
/** Play a figure's movement once. With Reduce Motion on, it's a small movement on the spot. */
export async function play(svg) {
  const name = svg.dataset.fig; if (busy.has(svg) || !MOVES[name] || svg.querySelector("filter")) return; busy.add(svg);
  try {
    if (name === "proteus" && !calm.matches) {                             // the shape-shifter runs through the others and comes back
      let was = name; for (const n of ["lion", "snake", "seal", name]) { svg.dataset.fig = n; await morph(svg, was, 480); if (!svg.isConnected) return; was = n; if (n !== name) await new Promise(r => setTimeout(r, 170)); }
    }
    await act(svg, name, calm.matches ? 0.35 : 1);
  } finally { svg.dataset.fig = name; busy.delete(svg); }
}
document.addEventListener("click", e => { const s = e.target.closest?.(".fig"); if (s) play(s); });
