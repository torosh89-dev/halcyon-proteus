// Teaches Hal to tell gaining from falling back, then scores it on races it has never seen.
// Usage:  node tools/train-sides.mjs [folder of recordings] [--check] [--races 600]
//   --check: score the model already in js/sides-model.js and change nothing.
// A recording is what sidecrews.py --video writes: name.jsonl, one sighting message a line with its time in t.
// Beside it, if you have one, name.csv: "side,t,gap" lines giving the true gap in metres (from two GPS units, or read off a drone film).
// With no .csv the true gap is worked out by hindsight, smoothing over what came before AND after. Hal only ever gets what came before.
import { readdirSync, readFileSync, existsSync, writeFileSync } from "node:fs"; import { join } from "node:path";
import { Crews, Race, features, trend, HOLD } from "../js/sides.js"; import { MODEL } from "../js/sides-model.js";
const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : +args[i + 1]; }, folder = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--races"), races = opt("races", 600);
const label = v => v > HOLD ? 2 : v < -HOLD ? 0 : 1;

/** Plays one race through the same code Hal uses. Rows: {x, v, gap, est, said}. */
function sim(seed, o) {
  const r = new Race(seed, o), c = new Crews(), rows = [], calls = [];
  for (let i = 1; i <= 1200; i++) { for (const m of r.run(.1)) c.hear(r.t, m); const say = c.tick(r.t); if (say?.side) calls.push({ ...say, ...r.truth(say.side) }); if (i > 100 && i % 10 === 0) for (const k of c.both) if (k.x) { const q = r.truth(k.side); rows.push({ x: k.x, v: q.v, gap: q.gap, est: k.gap, where: k.where, certain: k.certain, move: k.move }); } }
  return { rows, calls };
}
function recording(f) {
  const msgs = readFileSync(f, "utf8").trim().split("\n").map(l => JSON.parse(l)), csv = f.replace(/\.jsonl$/, ".csv"), marks = existsSync(csv) ? readFileSync(csv, "utf8").trim().split(/\r?\n/).map(l => l.split(",")).filter(l => Number.isFinite(+l[1])).map(([s, t, g]) => ({ s: s.trim(), t: +t, g: +g })) : null, c = new Crews(), rows = [], calls = [], all = { bow: [], stroke: [] }, raw = [];
  let i = 0; for (let t = msgs[0].t; t <= msgs.at(-1).t; t += .1) { for (; i < msgs.length && msgs[i].t <= t; i++) { const m = msgs[i], n = c[m.side]?.gaps.at(-1); c.hear(t, m); const g = c[m.side]?.gaps.at(-1); if (g && g !== n) all[m.side].push(g); } const say = c.tick(t); if (say?.side) calls.push({ ...say, t }); if (Math.round(t * 10) % 10 === 0) for (const k of c.both) if (k.x) raw.push({ side: k.side, t, x: k.x, est: k.gap, where: k.where, certain: k.certain, move: k.move }); }
  const at = (side, t) => { if (marks) { const p = marks.filter(m => m.s === side), j = p.findIndex(m => m.t >= t); return j < 1 ? null : p[j - 1].g + (p[j].g - p[j - 1].g) * (t - p[j - 1].t) / (p[j].t - p[j - 1].t); } let w = 0, s = 0, lo = 0, hi = 0; for (const [u, g] of all[side]) { const d = u - t; if (Math.abs(d) > 6) continue; const k = Math.exp(-d * d / 8); w += k; s += k * g; d < 0 ? lo++ : hi++; } return lo > 5 && hi > 5 ? s / w : null; };
  const truth = (side, t) => { const a = at(side, t - 5), b = at(side, t); return a == null || b == null ? null : { v: (b - a) / 5, gap: b }; };
  for (const r of raw) { const q = truth(r.side, r.t); if (q) rows.push({ ...r, ...q }); } return { rows, calls: calls.flatMap(k => { const q = truth(k.side, k.t); return q ? [{ ...k, ...q }] : []; }) };
}

function fit(rows, H = 16, turns = 30) {
  const D = rows[0].x.length, n = rows.length, mean = Array(D).fill(0), sd = Array(D).fill(0); let s = 7; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296, g = v => v * Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(6.2832 * rnd());
  for (const r of rows) r.x.forEach((v, j) => mean[j] += v / n); for (const r of rows) r.x.forEach((v, j) => sd[j] += (v - mean[j]) ** 2 / n); sd.forEach((v, j) => sd[j] = Math.sqrt(v) + 1e-6);
  const P = new Float64Array(H * (D + 1) + 3 * (H + 1)).map(() => g(.3)), M = new Float64Array(P.length), V = new Float64Array(P.length), G = new Float64Array(P.length), o2 = H * (D + 1), X = rows.map(r => r.x.map((v, j) => (v - mean[j]) / sd[j])), Y = rows.map(r => label(r.v)), ix = X.map((_, i) => i), B = 64; let step = 0; const total = turns * Math.floor(n / B);
  for (let e = 0; e < turns; e++) { for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [ix[i], ix[j]] = [ix[j], ix[i]]; }
    for (let b = 0; b + B <= n; b += B) { G.fill(0);
      for (let q = b; q < b + B; q++) { const x = X[ix[q]], h = [], o = [0, 0, 0]; for (let i = 0; i < H; i++) { let a = P[i * (D + 1) + D]; for (let j = 0; j < D; j++) a += P[i * (D + 1) + j] * x[j]; h[i] = Math.tanh(a); } for (let k = 0; k < 3; k++) { o[k] = P[o2 + k * (H + 1) + H]; for (let i = 0; i < H; i++) o[k] += P[o2 + k * (H + 1) + i] * h[i]; }
        const top = Math.max(...o), z = o.reduce((a, v) => a + Math.exp(v - top), 0), d = o.map((v, k) => Math.exp(v - top) / z - (k === Y[ix[q]])); for (let i = 0; i < H; i++) { let u = 0; for (let k = 0; k < 3; k++) { u += d[k] * P[o2 + k * (H + 1) + i]; G[o2 + k * (H + 1) + i] += d[k] * h[i]; } u *= 1 - h[i] ** 2; for (let j = 0; j < D; j++) G[i * (D + 1) + j] += u * x[j]; G[i * (D + 1) + D] += u; } for (let k = 0; k < 3; k++) G[o2 + k * (H + 1) + H] += d[k]; }
      step++; const lr = .004 * (.02 + .98 * (1 + Math.cos(Math.PI * step / total)) / 2); for (let i = 0; i < P.length; i++) { const gi = G[i] / B; M[i] = .9 * M[i] + .1 * gi; V[i] = .999 * V[i] + .001 * gi * gi; P[i] -= lr * M[i] / (1 - .9 ** step) / (Math.sqrt(V[i] / (1 - .999 ** step)) + 1e-8); } } }
  const cut = (at, r, c) => Array.from({ length: r }, (_, i) => Array.from(P.slice(at + i * (c + 1), at + i * (c + 1) + c), v => +v.toFixed(4))), bias = (at, r, c) => Array.from({ length: r }, (_, i) => +P[at + i * (c + 1) + c].toFixed(4));
  return { mean: mean.map(v => +v.toFixed(5)), sd: sd.map(v => +v.toFixed(5)), w1: cut(0, H, D), b1: bias(0, H, D), w2: cut(o2, 3, H), b2: bias(o2, 3, H), soft: 1, cut: .5 };
}
const pct = (a, f) => a.length ? `${(100 * a.filter(f).length / a.length).toFixed(1)}% of ${a.length}` : "none";
/** Is what Hal claims true? Ahead, behind, gaining and falling back must simply be so. Level: within a quarter length. Holding: slower than 0.2 m/s. */
const placed = r => r.where === "ahead" ? r.gap > 0 : r.where === "behind" ? r.gap < 0 : Math.abs(r.gap) < 2.05, moving = r => r.move === "gain" ? r.v > 0 : r.move === "back" ? r.v < 0 : Math.abs(r.v) < .2;
function score(name, sets) {
  const rows = sets.flatMap(s => s.rows), calls = sets.flatMap(s => s.calls), clear = rows.filter(r => Math.abs(r.gap) > 1), moved = rows.filter(r => Math.abs(r.v) > .15), up = r => { const o = trend(r.x); return o[2] > o[0]; };
  console.log(`\n${name}\n  always made to choose, crew 1 m or more ahead or behind:    right ${pct(clear, r => r.est > 0 === r.gap > 0)} seconds\n  always made to choose, moving 0.15 m/s or more:             right ${pct(moved, r => up(r) === r.v > 0)} seconds\n  same, by simply looking at the last 8 seconds:              right ${pct(moved, r => r.x[1] > 0 === r.v > 0)} seconds\n  position, when sure enough to show:                         right ${pct(rows.filter(r => r.certain), placed)} seconds (sure ${pct(rows, r => r.certain)})\n  gaining, holding or falling back, when sure enough to show:  right ${pct(rows.filter(r => r.move), moving)} seconds (sure ${pct(rows, r => r.move)})\n  WHAT HAL SAYS OUT LOUD, place and trend both right:         ${pct(calls, r => placed(r) && moving(r))} calls, ${(calls.length / sets.length / 2).toFixed(1)} a minute`);
}
const many = (from, n, o) => Array.from({ length: n }, (_, i) => sim(from + i, o)), files = folder ? readdirSync(folder).filter(f => f.endsWith(".jsonl")).sort().map(f => join(folder, f)) : [], held = files.filter((_, i) => i % 4 === 3), t0 = Date.now();
if (!args.includes("--check")) {
  const own = files.filter(f => !held.includes(f)).flatMap(f => recording(f).rows), made = many(1, races).flatMap(s => s.rows), rows = [...made, ...Array(own.length ? Math.max(1, Math.round(made.length / own.length)) : 0).fill(own).flat()];
  const m = fit(rows), val = [...many(100001, 150).flatMap(s => s.rows)].map(r => ({ ...r, o: trend(r.x, m) }));
  // The surer it must be, the less it says. Take the lowest bar that is right 98% of the time on races kept out of the training.
  m.cut = .95; for (let c = .5; c < .96; c += .01) { const s = val.map(r => ({ ...r, i: r.o.findIndex(v => v >= c) })).filter(r => r.i >= 0).map(r => ({ v: r.v, move: ["back", "hold", "gain"][r.i] })); if (s.filter(moving).length / s.length >= .98) { m.cut = +c.toFixed(2); break; } }
  Object.assign(MODEL, m); writeFileSync(new URL("../js/sides-model.js", import.meta.url), `// Made by tools/train-sides.mjs from ${races} simulated races${own.length ? ` and ${files.length - held.length} real recordings` : ". NOT yet trained on real footage"}.\nexport const MODEL = ${JSON.stringify(m)};\n`);
  console.log(`learned from ${rows.length} moments in ${((Date.now() - t0) / 1000).toFixed(0)} s; speaks when ${m.cut * 100}% sure`);
}
score("Simulated races it has never seen", many(200001, 300)); score("The same with every error half as big again", many(300001, 150, { hard: 1.5 }));
if (held.length) score(`Real recordings it has never seen (${held.length})`, held.map(recording)); else if (files.length) console.log("\nToo few recordings to keep any back for scoring: every fourth one is. Add more."); else console.log("\nNo real recordings yet, so accuracy on the water is unknown.");
