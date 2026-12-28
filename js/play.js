// Tap a figure and it comes to life. Each one is a single ink outline, so the outline itself is bent, frame by frame, and always ends exactly where it began.
import { morph } from "./art.js";

const ss = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, { sin, cos, PI, abs } = Math;
const turn = (x, y, cx, cy, a) => { const c = cos(a), s = sin(a); return [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]; };
/** 0 at both ends, 1 in the middle stretch: every movement grows from stillness and settles back into it. */
const swell = (p, a = 0.15, b = 0.7) => ss(0, a, p) * (1 - ss(b, 1, p));

// Each move takes a point of the outline, how far through it is (0 to 1) and its strength, and says where the point goes.
const MOVES = {
  bird: [1700, (x, y, p, k) => {                                          // three wingbeats, then a dive
    const w = ss(12, 60, abs(x - 100)) * (1 - ss(95, 120, y)), side = x < 100 ? -1 : 1, beat = sin(p * PI * 6 / 0.75) * swell(p, 0.08, 0.6) * (p < 0.75 ? 1 : 0), dive = sin(PI * ss(0.62, 1, p));
    [x, y] = turn(x, y, 100 + side * 18, 84, side * k * (0.42 * beat * w - 0.5 * dive * w)); return [x, y + k * (7 * beat + 20 * dive)];
  }],
  snake: [1900, (x, y, p, k) => {                                         // a wave runs from tail to jaws, then a snap and a flick of the tongue
    const e = swell(p, 0.2, 0.65) * k, t = p * PI * 6, head = ss(150, 185, x) * (1 - ss(48, 70, y)), snap = sin(PI * ss(0.55, 0.85, p)) * k;
    const up = 1 - ss(14, 24, y), low = ss(31, 42, y); x += 9 * snap * ss(174, 192, x) * (1 - up) * (1 - low) * abs(sin(p * PI * 10));
    [x, y] = turn(x, y, 165, 29, head * snap * 0.36 * (low - up));
    const tail = 1 - ss(95, 135, x); return [x + e * 8 * sin(t + y * 0.045) * (1 - tail) , y + e * (9 * tail * sin(t + x * 0.06) + 3 * (1 - tail) * sin(t))];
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
