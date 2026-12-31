// Works out where buoys are from pictures taken at different spots along a beach. No DOM, so tests can drive it.
// Angles are degrees clockwise from north, distances metres. A view is one picture:
//   {lat, lon, acc, heading, sd, from, sights: [{az, h, rgb}], marks: [{id, az}]}
// az: degrees right of the picture's middle. h: apparent height in degrees, if its outline was found. from: which compass gave the heading. sd: how far off that may be.
import { project, unproject } from "./course.js";
import { shapesApart } from "./spot.js";

const middle = a => a.length ? [...a].sort((p, q) => p - q)[a.length >> 1] : NaN;
const rad = Math.PI / 180, wrap = a => ((a + 540) % 360 + 360) % 360 - 180, sq = x => x * x;
const bear = (x, y) => Math.atan2(x, y) / rad;

// ---------------------------------------------------------------- where the camera points

/** Turns a picture's pixels into directions, from the phone's rotation. o: how far the screen is turned (0, 90, 180, 270). f: focal length in pixels. */
export function aim({ alpha, beta, gamma, turn = 0 }, o, f) {
  const [a, b, g, s] = [alpha, beta, gamma, o].map(v => v * rad), ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cg = Math.cos(g), sg = Math.sin(g);
  const M = [[ca * cg - sa * sb * sg, -sa * cb, ca * sg + sa * sb * cg], [sa * cg + ca * sb * sg, ca * cb, sa * sg - ca * sb * cg], [-cb * sg, sb, cb * cg]];
  const look = (u, v) => { const d = [(u * Math.cos(s) - v * Math.sin(s)) / f, (-u * Math.sin(s) - v * Math.cos(s)) / f, -1], w = M.map(r => r[0] * d[0] + r[1] * d[1] + r[2] * d[2]); return { az: bear(w[0], w[1]), up: Math.asin(w[2] / Math.hypot(...w)) / rad }; };
  const c = look(0, 0);
  // u, v: pixels right of and below the middle of the picture
  return { heading: wrap(c.az + turn), up: c.up, look: (u, v) => { const l = look(u, v); return { az: wrap(l.az - c.az), up: l.up }; }, horizon: u => { let v = 0; for (let i = 0; i < 6; i++) v += Math.tan(look(u, v).up * rad) * f; return v; } };
}

/** Measures the lens as the phone is panned: how far still buoys slide across the picture for each degree turned. */
export class Lens {
  constructor() { this.got = []; this.last = null; this.base = null; }
  /** finds: from spot(), in a picture `width` across and `long` along its longer side. heading: the phone's, in degrees. Only near-still frames count, as picture and compass arrive at different times. */
  see(finds, heading, width, long) {
    const still = this.last !== null && Math.abs(wrap(heading - this.last)) < 0.5; this.last = heading; if (!still || !finds.length) return; const now = { xs: finds.map(f => (f.x - width / 2) / long), heading }, b = this.base; if (!b || b.xs.length < now.xs.length) { this.base = now; return; }
    const d = wrap(heading - b.heading) * rad; if (Math.abs(d) > 0.6) { this.base = now; return; } if (Math.abs(d) < 0.07) return;
    let best = null; for (let f = 0.4; f <= 1.5; f *= 1.015) { let hit = 0, miss = 0; for (const x of now.xs) { const was = Math.tan(Math.atan(x / f) + d) * f, e = Math.min(...b.xs.map(v => Math.abs(v - was))); if (e < 0.012) { hit++; miss += e; } } if (hit && (!best || hit > best.hit || (hit === best.hit && miss < best.miss))) best = { f, hit, miss }; }
    if (best && best.hit >= Math.max(2, now.xs.length - 1)) { this.got.push(best.f); if (this.got.length > 25) this.got.shift(); }
  }
  /** Focal length over the picture's longer side, once enough pans agree. Null until then. */
  get value() { if (this.got.length < 5) return null; const s = [...this.got].sort((a, b) => a - b), m = s[s.length >> 1]; return s.filter(v => Math.abs(v / m - 1) < 0.05).length >= 0.6 * s.length ? m : null; }
}

// ---------------------------------------------------------------- the solver

/** Solves A x = b in place, and returns the inverse too: it says how sure each answer is. */
function invert(A) {
  const n = A.length, M = A.map((r, i) => [...r, ...r.map((_, j) => +(i === j))]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; if (Math.abs(M[p][c]) < 1e-14) return null; [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c]; for (let j = c; j < 2 * n; j++) M[c][j] /= d; for (let r = 0; r < n; r++) if (r !== c && M[r][c]) { const k = M[r][c]; for (let j = c; j < 2 * n; j++) M[r][j] -= k * M[c][j]; }
  }
  return M.map(r => r.slice(n));
}
/** One step towards the answer: solves (A + lam diag A) x = g by Cholesky. */
function settle(A, g, lam) {
  const n = g.length, L = Array.from({ length: n }, () => new Float64Array(n)), x = new Float64Array(n);
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) { let s = A[i][j] * (i === j ? 1 + lam : 1); for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]; if (i === j) { if (!(s > 1e-14)) return null; L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j]; }
  for (let i = 0; i < n; i++) { let s = g[i]; for (let k = 0; k < i; k++) s -= L[i][k] * x[k]; x[i] = s / L[i][i]; } for (let i = n - 1; i >= 0; i--) { let s = x[i]; for (let k = i + 1; k < n; k++) s -= L[k][i] * x[k]; x[i] = s / L[i][i]; } return x;
}
const LENS = 0.07, TALL = Math.log(1.6);                           // a typical buoy stands about this high; it is only a starting guess

/** Best fit to everything at once: spots, compass errors, lens, buoy heights and buoy places. ids[i][j]: which buoy sight j of view i is. */
export function solve(views, ids, known = [], start = null, quick = 0) {
  const q = project(views[0]), spots = views.map(q), nB = 1 + Math.max(-1, ...ids.flat()), froms = [...new Set(views.map(v => v.from))], nV = views.length, land = known.map(k => q(k));
  const at = { spot: 0, turn: 3 * nV, lens: 3 * nV + froms.length, tall: 3 * nV + froms.length + 1, buoy: 3 * nV + froms.length + 2, land: 3 * nV + froms.length + 2 + 3 * nB }, n = at.land + 2 * land.length, p = new Array(n).fill(0);
  p[at.tall] = TALL; views.forEach((v, i) => { p[3 * i] = spots[i][0]; p[3 * i + 1] = spots[i][1]; }); land.forEach((l, i) => { p[at.land + 2 * i] = l[0]; p[at.land + 2 * i + 1] = l[1]; });
  for (let b = 0; b < nB; b++) {
    const k = at.buoy + 3 * b; if (start?.[b]) { p[k] = start[b][0]; p[k + 1] = start[b][1]; continue; }
    // Start from the average of where its rays cross, or from its height when there's only one.
    const rays = []; ids.forEach((r, i) => r.forEach((id, j) => { if (id === b) rays.push([spots[i], (views[i].heading + views[i].sights[j].az) * rad, views[i].sights[j].h]); })); const hits = [];
    for (let i = 0; i < rays.length; i++) for (let j = i + 1; j < rays.length; j++) { const [a, t] = rays[i], [c, u] = rays[j], r = reach(a, t, [c, u]), D = r?.[0]; if (D > 15 && D < 700) hits.push([a[0] + D * Math.sin(t), a[1] + D * Math.cos(t)]); }
    const [a, t, h] = rays[0], d = h ? 1.6 / Math.tan(h * rad) : 150, m = hits.length ? [0, 1].map(i => hits.map(x => x[i]).sort((x, y) => x - y)[hits.length >> 1]) : [a[0] + d * Math.sin(t), a[1] + d * Math.cos(t)]; p[k] = m[0]; p[k + 1] = m[1];
  }
  /** Adds up every misfit. Each term touches only a few unknowns, so its slope goes straight into A and g when they're given. */
  const total = (p, A, g, blame) => {
    let sum = 0; const add = (v, ...d) => { sum += v * v; if (A) for (const [i, a] of d) { g[i] += a * v; for (const [j, c] of d) A[i][j] += a * c; } return v * v; };
    add(p[at.lens] / LENS, [at.lens, 1 / LENS]); add((p[at.tall] - TALL) / 0.4, [at.tall, 2.5]);
    views.forEach((v, i) => { const s = 1 / Math.max(2.2, v.acc * 0.6), t = 1 / Math.max(3, v.sd * 0.6), k = 3 * i, c = add((p[k] - spots[i][0]) * s, [k, s]) + add((p[k + 1] - spots[i][1]) * s, [k + 1, s]) + add(p[k + 2] * t, [k + 2, t]); if (blame) blame[i] += c; });
    froms.forEach((f, i) => { const s = 1 / Math.max(...views.filter(v => v.from === f).map(v => v.sd), 4); add(p[at.turn + i] * s, [at.turn + i, s]); });
    land.forEach((l, i) => { const k = at.land + 2 * i; add((p[k] - l[0]) / 6, [k, 1 / 6]); add((p[k + 1] - l[1]) / 6, [k + 1, 1 / 6]); }); for (let b = 0; b < nB; b++) add(p[at.buoy + 3 * b + 2] / 0.2, [at.buoy + 3 * b + 2, 5]);
    const see = (i, az, k, sd) => {
      const v = views[i], f = at.turn + froms.indexOf(v.from), dx = p[k] - p[3 * i], dy = p[k + 1] - p[3 * i + 1], d2 = Math.max(1, dx * dx + dy * dy); let e = wrap(bear(dx, dy) - v.heading - p[3 * i + 2] - p[f] - az * (1 + p[at.lens])) / sd, m = 1 / sd;
      if (Math.abs(e) >= 4) { const r = Math.sqrt(8 * Math.abs(e) - 16); m *= 4 / r; e = Math.sign(e) * r; }        // one bad sight can't drag the rest far
      const X = m * dy / d2 / rad, Y = -m * dx / d2 / rad; return add(e, [k, X], [k + 1, Y], [3 * i, -X], [3 * i + 1, -Y], [3 * i + 2, -m], [f, -m], [at.lens, -m * az]);
    };
    views.forEach((v, i) => {
      ids[i].forEach((b, j) => {
        if (b < 0) return; const s = v.sights[j], k = at.buoy + 3 * b, dx = p[k] - p[3 * i], dy = p[k + 1] - p[3 * i + 1], d = Math.max(3, Math.hypot(dx, dy)); let c = see(i, s.az, k, 0.25); const w = s.h ? 1 / Math.hypot(0.12, 0.03 / s.h) : 1 / 1.2, X = w * dx / d / d, Y = w * dy / d / d, where = [[k, X], [k + 1, Y], [3 * i, -X], [3 * i + 1, -Y]];
        c += s.h ? add((Math.log(s.h * rad) - (p[at.tall] + p[k + 2] - Math.log(d)) - p[at.lens]) * w, ...where, [at.tall, -w], [k + 2, -w], [at.lens, -w]) : add(Math.log(d / 150) * w, ...where); if (blame) blame[i] += c;
      });
      (v.marks ?? []).forEach(m => { const l = known.findIndex(x => x.id === m.id); if (l >= 0) { const c = see(i, m.az, at.land + 2 * l, 0.3); if (blame) blame[i] += c; } });
    });
    return sum;
  };
  const slopes = x => { const A = Array.from({ length: n }, () => new Float64Array(n)), g = new Float64Array(n); total(x, A, g); return { A, g }; };
  let x = p, cost = total(x), lam = 1e-2, C = null;
  for (let it = 0; it < 40; it++) {
    const { A, g } = slopes(x); let better = false, gain = 0;
    for (let t = 0; t < 7 && !better; t++) { const step = settle(A, g, lam); if (!step) { lam *= 10; continue; } const y = x.map((v, i) => v - step[i]), c = total(y); if (c < cost) { gain = cost - c; x = y; cost = c; lam = Math.max(lam / 8, 1e-9); better = true; } else lam *= 6; }
    if (!better || gain < (quick ? 0.05 : 1e-3)) break;
  }
  if (quick === 2) return { cost };
  C = invert(slopes(x).A.map(r => [...r])); const terms = 2 + 3 * nV + froms.length + 2 * land.length + nB + ids.flat().filter(b => b >= 0).length * 2 + views.reduce((a, v) => a + (v.marks?.length ?? 0), 0), spare = Math.max(1, terms - n), blame = views.map(() => 0); total(x, null, null, blame); const loose = Math.max(1, cost / spare);
  const buoys = Array.from({ length: nB }, (_, b) => { const k = at.buoy + 3 * b, V = C ? [C[k][k], C[k + 1][k + 1], C[k][k + 1]].map(v => v * loose) : [1e4, 1e4, 0]; return { p: [x[k], x[k + 1]], V, acc: Math.sqrt(V[0] + V[1]), tall: Math.exp(x[at.tall] + x[k + 2]) }; });
  return { cost, spare, loose, fit: cost / spare, blame, lens: x[at.lens], buoys, spots: views.map((_, i) => [x[3 * i], x[3 * i + 1]]), headings: views.map((v, i) => v.heading + x[3 * i + 2] + x[at.turn + froms.indexOf(v.from)]), origin: { lat: views[0].lat, lon: views[0].lon } };
}

// ---------------------------------------------------------------- which buoy is which, from one spot to the next

const ODD = 0.75;                                      // misfit per spare measurement above which something is wrong: good sets stay below it
const LONE = 7;                                       // the price of calling a sight a new buoy, or losing an old one
const tint = ([r, g, b]) => { const m = Math.max(r, g, b, 1); return [(r - b) / m, (g - (r + b) / 2) / m]; };
const clash = (a, b) => a && b ? Math.min(5, sq(Math.hypot(...tint(a).map((v, i) => v - tint(b)[i])) / 0.3)) : 0;
/** The cheapest pairing of rows with columns, each used once, where either may stay single at a price. Returns [cost, column for each row or -1]. */
function pair(cost, cols) {
  const rows = cost.length, n = rows + cols, at = (i, j) => i < rows ? j < cols ? Math.min(cost[i][j], 1e6) : LONE : j < cols ? LONE : 0, u = new Float64Array(n + 1), v = new Float64Array(n + 1), p = new Int32Array(n + 1), way = new Int32Array(n + 1);
  for (let i = 1; i <= n; i++) {
    p[0] = i; let j0 = 0; const low = new Float64Array(n + 1).fill(Infinity), used = new Uint8Array(n + 1);
    do { used[j0] = 1; const i0 = p[j0]; let d = Infinity, j1 = 0; for (let j = 1; j <= n; j++) if (!used[j]) { const c = at(i0 - 1, j - 1) - u[i0] - v[j]; if (c < low[j]) { low[j] = c; way[j] = j0; } if (low[j] < d) { d = low[j]; j1 = j; } } for (let j = 0; j <= n; j++) if (used[j]) { u[p[j]] += d; v[j] -= d; } else low[j] -= d; j0 = j1; } while (p[j0]);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const a = new Array(rows).fill(-1); let sum = 0; for (let j = 1; j <= n; j++) { sum += at(p[j] - 1, j - 1); if (p[j] <= rows && j <= cols) a[p[j] - 1] = j - 1; } return [sum, a];
}
const reach = (o, t, b) => { const det = Math.sin(t) * Math.cos(b[1]) - Math.cos(t) * Math.sin(b[1]); if (Math.abs(det) < 0.01) return null; const dx = b[0][0] - o[0], dy = b[0][1] - o[1]; return [(dx * Math.cos(b[1]) - dy * Math.sin(b[1])) / det, (dx * Math.cos(t) - dy * Math.sin(t)) / det]; };

/** Likely ways to pair the sights in `view` with the buoys known so far, best first. */
function pairings(hyp, views, k, q) {
  const v = views[k], o = q(v), found = new Map(), add = (c, a) => { const key = a.join(); if (!(found.get(key) <= c)) found.set(key, c); };
  const nB = hyp.fit ? hyp.fit.buoys.length : views[0].sights.length, shade = b => { for (let i = k - 1; i >= 0; i--) { const j = hyp.ids[i].indexOf(b); if (j >= 0) return views[i].sights[j].rgb; } };
  const col = v.sights.map(s => Array.from({ length: nB }, (_, b) => clash(s.rgb, shade(b)))), sd = Math.max(5, v.sd);
  for (let e = -2.4 * sd; e <= 2.4 * sd; e += 1.5) {
    if (k > 1) {
      const f = hyp.fit, cost = v.sights.map((s, j) => f.buoys.map((b, i) => { const dx = b.p[0] - o[0], dy = b.p[1] - o[1], d = Math.hypot(dx, dy), off = wrap(bear(dx, dy) - v.heading - e - s.az), across = Math.sqrt(Math.max(0, b.V[0] * dy * dy + b.V[1] * dx * dx - 2 * b.V[2] * dx * dy)) / d; return sq(off / Math.min(12, Math.hypot(1.2, (across + 2) / d / rad))) + (s.h ? sq(Math.log(s.h * rad * d / b.tall) / 0.3) : 0) + col[j][i]; }));
      const [c, a] = pair(cost, nB); add(c + sq(e / sd), a); continue;
    }
    const v0 = views[0]; for (const turn of [-2, -1, 0, 1, 2].map(x => x * v0.sd * 0.8)) for (const H of [1, 1.3, 1.7, 2.2, 2.9]) {      // two pictures: rays must cross at ranges that match how tall each buoy looks
      const cost = v.sights.map((s, j) => v0.sights.map((z, i) => { const r = reach(o, (v.heading + turn + e + s.az) * rad, [[0, 0], (v0.heading + turn + z.az) * rad]); if (!r || r[0] < 10 || r[1] < 10 || r[0] > 700 || r[1] > 700) return 99; return (s.h ? sq(Math.log(s.h * rad * r[0] / H) / 0.2) : 0) + (z.h ? sq(Math.log(z.h * rad * r[1] / H) / 0.2) : 0) + col[j][i]; }));
      const [c, a] = pair(cost, nB); add(c + sq(e / sd) + sq(turn / v0.sd) + sq((Math.log(H) - TALL) / 0.4), a);
    }
  }
  return [...found].sort((a, b) => a[1] - b[1]).slice(0, 8).map(([k]) => k.split(",").map(Number));
}

/** Everything together. Returns {ok, why, buoys: [{lat, lon, acc, seen, rgb, tall}], spots, line}. known: landmarks [{id, lat, lon}]. */
export function locate(views, known = []) {
  views = views.filter(v => v.sights.length); if (views.length < 2) return { ok: false, why: "Take pictures from at least two spots.", buoys: [] };
  views = [...views].sort((a, b) => b.sights.length - a.sights.length); const q = project(views[0]); let beam = [{ ids: [views[0].sights.map((_, j) => j)], fit: null }];
  for (let k = 1; k < views.length; k++) {
    const next = []; for (const h of beam) { const nB = h.fit ? h.fit.buoys.length : views[0].sights.length;
      for (const a of pairings(h, views, k, q)) { let n = nB; const mine = v => v < 0 ? n++ : v, ids = [...h.ids, a.map(mine)], fit = solve(views.slice(0, k + 1), ids, known, null, 1); const lost = nB - a.filter(v => v >= 0).length, fresh = n - nB; next.push({ ids, fit, lone: (h.lone ?? 0) + (lost + fresh) * LONE }); } }
    next.sort((a, b) => a.fit.cost + a.lone - b.fit.cost - b.lone); beam = next.slice(0, 6);
  }
  const best = beam[0], { ids } = best; if (best.fit) best.fit = solve(views, ids, known); const { fit } = best; if (!fit) return { ok: false, why: "No buoys to place.", buoys: [] };
  // Another pairing that fits nearly as well means the answer isn't settled: widen the circle to cover it.
  const near = beam.slice(1).filter(b => b.fit.cost + b.lone - fit.cost - best.lone < 6), out = [];
  fit.buoys.forEach((b, i) => {
    const seen = ids.flatMap((r, v) => r.flatMap((id, j) => id === i ? [[v, j]] : [])), apart = Math.max(0, ...seen.flatMap(([a]) => seen.map(([c]) => Math.hypot(fit.spots[a][0] - fit.spots[c][0], fit.spots[a][1] - fit.spots[c][1])))); if (seen.length < 2 || apart < 8) return;
    const swing = Math.max(0, ...near.map(h => Math.min(...h.fit.buoys.map(o => Math.hypot(o.p[0] - b.p[0], o.p[1] - b.p[1]))))); out.push({ ...unproject(fit.origin, b.p), p: b.p, acc: Math.hypot(b.acc, swing), seen: seen.length, rgb: views[seen[0][0]].sights[seen[0][1]].rgb, tall: b.tall, fat: middle(seen.map(([v, j]) => views[v].sights[j].fat).filter(f => f > 0)) });
  });
  if (!out.length) return { ok: false, why: "None of the buoys could be matched between spots. Move further along the beach and take another.", buoys: [] };
  const single = best.lone / LONE, worst = fit.blame.indexOf(Math.max(...fit.blame)), others = fit.blame.reduce((a, v) => a + v, 0) - fit.blame[worst];
  const odd = fit.blame[worst] / Math.max(1, others / (views.length - 1));
  return { ok: true, why: complaint(fit, single, views[worst], odd), suspect: fit.fit > ODD && odd > 2 ? views[worst] : null, check: { loose: fit.loose, fit: fit.fit, odd, lens: fit.lens, single }, buoys: out, spots: fit.spots, origin: fit.origin };
}
/** Says so, and which picture to blame, when the pictures don't tell one story. */
function complaint(fit, single, view, blame) {
  const which = view.n ? `Picture ${view.n}` : "One picture"; if (fit.fit > ODD) return `The pictures don't agree well.${blame > 2 ? ` ${which} looks wrong: take that spot again.` : " Take one more spot."}`;
  if (Math.abs(fit.lens) > 0.11) return "The camera's zoom looks different from what I expected. Use the main lens at 1×, and add a spot."; return null;
}

// ---------------------------------------------------------------- turning buoys and slalom buoys

/** Sorts buoys into lanes and says which are turned round and which are slalomed past. A lane is a line of buoys running out to sea, and its turning buoy
 *  is the last (beach sprints lay them at 85, 170 and 250 m). Lanes run side by side, so whatever fits none of them is a stray: often a moored boat.
 *  Shape settles it when a lane has one fat buoy among slim ones. Colour backs the answer up, or casts doubt. Returns [{type, lane, out, sure, stray}], lanes counted from the left looking out to sea. */
export function sortCourse(buoys, spots) {
  if (!buoys.length) return []; const m = a => a.reduce((x, y) => x + y, 0) / a.length, cx = m(spots.map(s => s[0])), cy = m(spots.map(s => s[1])), bx = m(buoys.map(b => b.p[0])), by = m(buoys.map(b => b.p[1]));
  // Out to sea is square to the line of the spots, on the buoys' side.
  let sxx = 0, syy = 0, sxy = 0; for (const s of spots) { sxx += sq(s[0] - cx); syy += sq(s[1] - cy); sxy += (s[0] - cx) * (s[1] - cy); } const t = Math.atan2(2 * sxy, sxx - syy) / 2; let ox = -Math.sin(t), oy = Math.cos(t); if (sxx + syy < 100) { const d = Math.hypot(bx - cx, by - cy) || 1; ox = (bx - cx) / d; oy = (by - cy) / d; } if ((bx - cx) * ox + (by - cy) * oy < 0) { ox = -ox; oy = -oy; }
  const all = buoys.map((b, i) => ({ i, out: (b.p[0] - cx) * ox + (b.p[1] - cy) * oy, side: (b.p[0] - cx) * oy - (b.p[1] - cy) * ox }));
  // Lanes needn't run square to the beach. Try the line through each pair, and keep the lean that puts the most buoys in the neatest, fewest lanes.
  const leans = [0]; for (const a of all) for (const b of all) if (b.out - a.out > 25) { const k = (b.side - a.side) / (b.out - a.out); if (Math.abs(k) < 0.75) leans.push(k); }
  let best = null; for (const k of leans) {
    const row = all.map(a => ({ a, s: a.side - k * a.out })).sort((p, q) => p.s - q.s), lanes = []; for (const r of row) { const l = lanes.at(-1); if (l && r.s - l[0].s < LANE) l.push(r); else lanes.push([r]); }
    const full = lanes.filter(l => l.length > 1), untidy = full.reduce((c, l) => { const mid = m(l.map(r => r.s)), o = l.map(r => r.a.out).sort((p, q) => p - q); return c + l.reduce((d, r) => d + Math.abs(r.s - mid), 0) + o.slice(1).reduce((d, v, i) => d + (v - o[i] < 15 ? 30 : 0), 0); }, 0), score = full.reduce((c, l) => c + l.length, 0) - 0.9 * full.length - untidy / 12 - 0.6 * Math.abs(k);
    if (!best || score > best.score) best = { score, lanes: full };
  }
  const lanes = best.lanes.length ? best.lanes.map(l => l.map(r => r.a)) : [all], home = a => lanes.findIndex(l => l.includes(a)), two = shapesApart(buoys.map(b => b.fat ?? NaN)), fat = l => { const f = two ? l.filter(a => two[a.i]) : []; return f.length === 1 && l.every(a => a === f[0] || two[a.i] === false) ? f[0] : null; }, last = l => l.reduce((x, y) => y.out > x.out ? y : x), ends = lanes.map(l => fat(l) ?? last(l)), plain = lanes.map((l, i) => two && fat(l) === ends[i] && last(l) === ends[i]), far = Math.max(...ends.map(a => a.out));
  const strays = all.filter(a => home(a) < 0), rest = all.filter(a => home(a) >= 0 && !ends.includes(a)), hue = g => g.map(a => buoys[a.i].rgb).filter(Boolean).map(tint), apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), T = hue(ends), S = hue(rest), own = T.length && S.length && Math.min(...T.flatMap(a => S.map(b => apart(a, b)))) > 0.45, spread = g => Math.max(0, ...g.flatMap(a => g.map(b => apart(a, b)))), tidy = !own || (spread(T) < 0.3 && spread(S) < 0.3);
  return all.map(a => {
    const h = home(a); if (h < 0) return { type: "slalom", lane: ends.reduce((b, e, i) => { const d = Math.abs(e.side - a.side); return d < b[0] ? [d, i] : b; }, [Infinity, 0])[1], out: a.out, sure: false, stray: true };
    const turn = ends[h] === a, gap = turn ? Math.min(Infinity, ...lanes[h].filter(b => b !== a).map(b => a.out - b.out)) : ends[h].out - a.out, short = ends[h].out < 0.85 * far;      // a lane that stops short may have a turning buoy nobody saw
    return { type: turn ? "turn" : "slalom", lane: h, out: a.out, sure: (!two || plain[h]) && (tidy || plain[h]) && !short && lanes[h].length > 1 && !(strays.length && lanes[h].length < 3) && gap > Math.max(40, 1.2 * Math.hypot(buoys[a.i].acc, buoys[ends[h].i].acc) * (turn ? 0.7 : 0.5)), stray: false };
  });
}
const LANE = 9;                                       // buoys within this many metres of one line, side to side, share a lane

// ---------------------------------------------------------------- what a photo remembers about itself

/** Place, direction and lens from a JPEG, for photos taken in the phone's own camera. Fields it lacks are left out. */
export function readExif(buf) {
  const d = new DataView(buf), out = {}; if (d.byteLength < 4 || d.getUint16(0) !== 0xffd8) return out;
  try {
    for (let i = 2; i + 4 < d.byteLength;) {
      const tag = d.getUint16(i), len = d.getUint16(i + 2); if (tag === 0xffda || tag >> 8 !== 0xff) break; if (tag !== 0xffe1 || d.getUint32(i + 4) !== 0x45786966) { i += 2 + len; continue; }
      const z = i + 10, le = d.getUint16(z) === 0x4949, u16 = p => d.getUint16(z + p, le), u32 = p => d.getUint32(z + p, le);
      const dir = p => { const o = {}; for (let n = u16(p), k = 0; k < n; k++) { const e = p + 2 + 12 * k; o[u16(e)] = { type: u16(e + 2), n: u32(e + 4), e: e + 8 }; } return o; }, num = t => t && (t.type === 3 ? u16(t.e) : u32(t.e)), rat = (t, k = 0) => t && u32(u32(t.e) + 8 * k) / u32(u32(t.e) + 8 * k + 4), chr = t => t && String.fromCharCode(d.getUint8(z + t.e));
      const a = dir(u32(4)), x = a[0x8769] ? dir(num(a[0x8769])) : {}, g = a[0x8825] ? dir(num(a[0x8825])) : {}; if (x[0xa405]) out.f35 = num(x[0xa405]) || undefined;
      const deg = t => rat(t) + rat(t, 1) / 60 + rat(t, 2) / 3600; if (g[2] && g[4]) { const lat = deg(g[2]) * (chr(g[1]) === "S" ? -1 : 1), lon = deg(g[4]) * (chr(g[3]) === "W" ? -1 : 1); if (Number.isFinite(lat) && Number.isFinite(lon) && (lat || lon)) Object.assign(out, { lat, lon }); }
      if (g[17] && Number.isFinite(rat(g[17]))) out.heading = rat(g[17]); if (g[31] && Number.isFinite(rat(g[31]))) out.acc = rat(g[31]); break;
    }
  } catch { /* cut short: keep what was read */ }
  return out;
}
