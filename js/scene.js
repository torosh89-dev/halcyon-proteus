// The view from behind the boat: a small 3D drawing on a canvas, in the app's own ink. Tap it to look down from above.
import { KINDS, REACH } from "./ahead.js";
const rad = Math.PI / 180, mix = (a, b, f) => a + (b - a) * f;
const VIEWS = { behind: { at: [0, -17.5, 7.6], aim: [0, 7, 0] }, above: { at: [0, 6, 62], aim: [0, 14, 0] } };

/** A closed shape from cross-sections along the boat: [[y, half width, bottom, top], ...]. */
const loft = secs => { const o = []; for (let i = 1; i < secs.length; i++) { const [a, w, l, h] = secs[i - 1], [b, x, m, k] = secs[i]; o.push([[-w, a, h], [w, a, h], [x, b, k], [-x, b, k]], [[w, a, h], [w * .55, a, l], [x * .55, b, m], [x, b, k]], [[-w, a, h], [-w * .55, a, l], [-x * .55, b, m], [-x, b, k]]); } return o; };
const box = (x0, y0, z0, x1, y1, z1) => [[[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]]];
const HULL = loft([[0, .03, .05, .24], [-1.2, .15, 0, .28], [-2.8, .27, 0, .3], [-5.2, .27, 0, .3], [-6.9, .14, 0, .27], [-8.1, .03, .05, .22]]);
const round = (n, r, f) => Array.from({ length: n }, (_, i) => f(r * Math.cos(i / n * 2 * Math.PI), r * Math.sin(i / n * 2 * Math.PI)));
const drum = (r, len, z) => { const a = round(9, r, (u, v) => [-len, u, z + v]), b = a.map(([, y, h]) => [len, y, h]); return [...a.map((p, i) => [p, a[(i + 1) % 9], b[(i + 1) % 9], b[i]]), a, b]; };
const cone = (r, h) => { const a = round(8, r, (u, v) => [u, v, 0]); return a.map((p, i) => [p, a[(i + 1) % 8], [0, 0, h]]); };
/** One oar's blade angle through the stroke: 0 square off, + towards the bow. */
export const sweep = (p, drive) => { const f = p < drive ? p / drive : 1 - (p - drive) / (1 - drive), e = f * f * (3 - 2 * f); return mix(58, -36, e); };
function shell(angle, dip) {
  const f = [...HULL]; for (const s of [-1, 1]) {
    const a = angle * rad, g = [s * .8, -4.2], c = Math.cos(a), n = Math.sin(a), at = (d, w, z) => [g[0] + s * d * c - s * w * n * s, g[1] + d * n + w * c, z];
    f.push([[s * .25, -3.7, .3], [s * .25, -4.8, .3], [s * .8, -4.2, .42]], [at(-.75, .035, .62), at(-.75, -.035, .62), at(1.6, -.035, dip + .2), at(1.6, .035, dip + .2)], [at(1.55, .14, dip + .2), at(1.55, -.14, dip + .2), at(2.05, -.14, dip), at(2.05, .14, dip)]);
  }
  const lean = angle / 58 * -.3; return f.concat(box(-.2, -4.35 + lean, .35, .2, -4.05 + lean * 1.4, 1), box(-.11, -4.32 + lean * 1.6, 1.02, .11, -4.08 + lean * 1.6, 1.3));
}
const SHAPES = { boat: () => shell(0, .15).map(f => f.map(([x, y, z]) => [x, y + 4, z])), log: () => drum(.22, 1.5, .06), buoy: () => cone(.45, 1.1), person: () => [...box(-.14, -.14, 0, .14, .14, .32), ...box(-.35, -.1, -.05, .35, .1, .08)], bird: () => cone(.2, .4), object: () => box(-.5, -.5, 0, .5, .5, .6),
  debris: () => [...box(-.4, -.2, 0, .1, .2, .22), ...box(.2, .1, 0, .5, .4, .15)], rock: () => [...cone(.8, .7), ...cone(.45, .4).map(f => f.map(([x, y, z]) => [x + .9, y - .3, z]))], post: () => box(-.12, -.12, 0, .12, .12, 1.5),
  pier: w => [...box(-w, -.8, .45, w, .8, .6), ...[-.9, 0, .9].flatMap(s => box(s * w - .1, -.7, 0, s * w + .1, -.5, .45))], weir: w => [...box(-w, -.3, 0, w, .3, .15), ...box(-w, -.9, 0, w, -.5, .05)],
  bridge: w => [...box(-w, -1, 2.6, w, 1, 3), ...[-1, 0, 1].flatMap(s => box(s * w * .92 - .3, -.8, 0, s * w * .92 + .3, .8, 2.6))], hazard: () => box(-.5, -.5, 0, .5, .5, .6) };

export class Scene {
  constructor(canvas) { this.c = canvas; this.g = canvas.getContext("2d"); this.view = "behind"; this.f = 0; this.run = 0; this.last = 0; canvas.addEventListener("click", () => this.flip()); }
  flip() { this.view = this.view === "behind" ? "above" : "behind"; }
  /** s: {tracks, state, dist, phase, drive, rate, mirror}. mirror: the rower faces backwards, so the view works like a mirror and things appear on the side where they'd turn to look. */
  draw(s) {
    const c = this.c, q = Math.min(devicePixelRatio || 1, 2), W = c.clientWidth, H = c.clientHeight; if (!W || !H) return; if (c.width !== Math.round(W * q) || c.height !== Math.round(H * q)) { c.width = Math.round(W * q); c.height = Math.round(H * q); }
    const g = this.g, css = getComputedStyle(c), ink = css.getPropertyValue("--ink").trim(), paper = css.getPropertyValue("--paper").trim(), red = css.getPropertyValue("--hazard").trim(), now = performance.now(), dt = Math.min((now - this.last) / 1000, .2); this.last = now;
    this.f += ((this.view === "above" ? 1 : 0) - this.f) * (matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : 1 - Math.exp(-dt * 7));
    const A = VIEWS.behind, B = VIEWS.above, at = A.at.map((v, i) => mix(v, B.at[i], this.f)), aim = A.aim.map((v, i) => mix(v, B.aim[i], this.f)), m = s.mirror ? -1 : 1;
    const d = aim.map((v, i) => v - at[i]), n = Math.hypot(...d), fy = d[1] / n, fz = d[2] / n, zoom = Math.min(H * 1.15, W * 1.35);
    const cam = ([x, y, z]) => { const Y = y - at[1], Z = z - at[2]; return [x, Y * -fz + Z * fy, Y * fy + Z * fz]; };                              // right, up, away
    const px = ([x, u, w]) => [W / 2 + m * x / w * zoom, H * .5 - u / w * zoom], P = p => { const k = cam(p); return k[2] < .5 ? null : px(k); };
    const path = pts => { const o = pts.map(P); if (o.some(p => !p)) return false; g.beginPath(); o.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); return true; };
    g.setTransform(q, 0, 0, q, 0, 0); g.clearRect(0, 0, W, H); g.lineJoin = g.lineCap = "round";
    // water: ripples that slide past at the boat's own speed
    g.strokeStyle = ink; const step = 5, off = s.dist % step; for (let y = -12; y < 78; y += step) { const Y = y - off, fade = Math.max(0, Math.min(1, (72 - Y) / 45)); g.globalAlpha = .17 * fade; g.lineWidth = 1.5; for (let x = -34; x < 34; x += 8.5) { const k = ((Math.round((y + s.dist - off) / step) * 37 % 11) + 11) % 11 / 11 * 8.5; if (path([[x + k, Y, 0], [x + k + 2.6, Y + .25, 0], [x + k + 5, Y, 0]])) g.stroke(); } }
    const live = s.state === "live", hot = s.tracks.some(t => t.level === 2);
    g.globalAlpha = hot ? .2 : .075; g.fillStyle = hot ? red : ink; if (path([[-REACH, 0, 0], [REACH, 0, 0], [REACH, 60, 0], [-REACH, 60, 0]])) g.fill();                    // the water we're about to cross
    g.font = `600 14px ${css.fontFamily}`; g.textAlign = "center"; for (const r of [10, 20, 40]) { const a = Array.from({ length: 25 }, (_, i) => (i / 24 * 120 - 60) * rad); g.globalAlpha = .35; g.strokeStyle = ink; g.lineWidth = 1.5; g.setLineDash([2, 7]); if (path(a.map(b => [r * Math.sin(b), r * Math.cos(b), 0]))) g.stroke(); g.setLineDash([]); const p = P([r * Math.sin(-34 * rad), r * Math.cos(34 * rad), 0]); if (p && p[0] > 16 && p[0] < W - 16) { g.globalAlpha = .75; g.fillStyle = ink; g.fillText(`${r} m`, p[0], p[1] - 5); } }
    const solids = [], add = (faces, x, y, col, alpha, lift = 0) => { for (const f of faces) { const v = f.map(p => cam([p[0] + x, p[1] + y, p[2] + lift])); if (v.some(p => p[2] < .5)) continue; const [a, b, e] = f, u = b.map((t, i) => t - a[i]), w = e.map((t, i) => t - a[i]), nz = Math.abs(u[0] * w[1] - u[1] * w[0]), l = Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], nz) || 1; solids.push({ v, z: v.reduce((t, p) => t + p[2], 0) / v.length, lit: nz / l, col, alpha }); } };
    for (const t of s.tracks) {
      const seen = s.now - t.seen < 1, col = t.level === 2 ? red : ink, al = !live ? .25 : seen ? 1 : .4, e = Math.min(t.sd, 9);
      g.globalAlpha = al * (t.level ? .32 : .13); g.fillStyle = t.level ? red : ink; const b = Math.atan2(t.x, t.y), w = .7 + Math.min(t.half, 10) * .6; if (path(round(20, 1, (u, v) => { const X = u * w, Y = v * (w + e * .7); return [t.x + X * Math.cos(b) + Y * Math.sin(b), t.y - X * Math.sin(b) + Y * Math.cos(b), 0]; }))) g.fill();       // where it could be: longer when range is a guess
      add(SHAPES[t.k](Math.min(Math.max(t.half, 1), 10)), t.x, t.y, col, al);
    }
    add(shell(sweep(s.phase, s.drive), s.phase < s.drive ? 0 : .3), 0, 0, ink, 1);
    solids.sort((a, b) => b.z - a.z); for (const o of solids) { const p = o.v.map(px); g.beginPath(); p.forEach((k, i) => i ? g.lineTo(...k) : g.moveTo(...k)); g.closePath(); g.globalAlpha = o.alpha; g.fillStyle = paper; g.fill(); g.globalAlpha = o.alpha * (.95 - .5 * o.lit); g.fillStyle = g.strokeStyle = o.col; g.fill(); g.globalAlpha = o.alpha; g.lineWidth = 1; g.stroke(); }
    g.font = `700 17px ${css.fontFamily}`; const put = []; for (const t of [...s.tracks].sort((a, b) => b.level - a.level || a.range - b.range).slice(0, 4)) { if (t.y < -3) continue; const p = P([t.x, t.y, 1.9]); if (!p) continue; const tx = `${KINDS[t.k].name} ${Math.round(t.range)} m`, w = g.measureText(tx).width / 2 + 9, x = Math.min(Math.max(p[0], w + 4), W - w - 4); let y = Math.max(p[1] - 10, 22); for (const o of put) if (Math.abs(o[0] - x) < o[2] + w && Math.abs(o[1] - y) < 28) y = o[1] - 29; put.push([x, y, w]); g.globalAlpha = live ? 1 : .5; g.fillStyle = t.level ? red : ink; g.beginPath(); g.roundRect(x - w, y - 18, w * 2, 26, 13); g.fill(); g.fillStyle = t.level ? css.getPropertyValue("--onhazard").trim() : paper; g.fillText(tx, x, y); }
    g.globalAlpha = 1;
  }
}
