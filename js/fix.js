// Works out where buoys are from pictures taken at different spots along a beach. No DOM, so tests can drive it.
// Angles are degrees clockwise from north, distances metres. A view is one picture:
//   {lat, lon, acc, heading, sd, from, sights: [{az, h, rgb}], marks: [{id, az}]}
// az: degrees right of the picture's middle. h: apparent height in degrees, if its outline was found. from: which compass gave the heading. sd: how far off that may be.
import { project, unproject } from "./course.js";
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
const TALL = Math.log(1.6);                           // a typical buoy stands about this high; it is only a starting guess

/** Best fit to everything at once: spots, compass errors, lens, buoy heights and buoy places. ids[i][j]: which buoy sight j of view i is. */
export function solve(views, ids, known = [], start = null) {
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
  const res = p => {
    const r = []; r.push(p[at.lens] / 0.05, (p[at.tall] - TALL) / 0.4);
    views.forEach((v, i) => { const s = Math.max(2.2, v.acc * 0.6), k = 3 * i; r.push((p[k] - spots[i][0]) / s, (p[k + 1] - spots[i][1]) / s, p[k + 2] / Math.max(3, v.sd * 0.6)); });
    froms.forEach((f, i) => r.push(p[at.turn + i] / Math.max(...views.filter(v => v.from === f).map(v => v.sd), 4)));
    land.forEach((l, i) => r.push((p[at.land + 2 * i] - l[0]) / 6, (p[at.land + 2 * i + 1] - l[1]) / 6)); for (let b = 0; b < nB; b++) r.push(p[at.buoy + 3 * b + 2] / 0.12);
    const see = (i, az, x, y, sd) => { const v = views[i], h = v.heading + p[3 * i + 2] + p[at.turn + froms.indexOf(v.from)] + az * (1 + p[at.lens]), e = wrap(bear(x - p[3 * i], y - p[3 * i + 1]) - h) / sd; return Math.abs(e) < 4 ? e : Math.sign(e) * Math.sqrt(8 * Math.abs(e) - 16); };       // one bad sight can't drag the rest far
    views.forEach((v, i) => {
      ids[i].forEach((b, j) => { if (b < 0) return; const s = v.sights[j], k = at.buoy + 3 * b, d = Math.max(3, Math.hypot(p[k] - p[3 * i], p[k + 1] - p[3 * i + 1])); r.push(see(i, s.az, p[k], p[k + 1], 0.25)); r.push(s.h ? (Math.log(s.h * rad) - (p[at.tall] + p[k + 2] - Math.log(d)) - p[at.lens]) / Math.hypot(0.12, 0.03 / s.h) : Math.log(d / 150) / 1.2); });
      (v.marks ?? []).forEach(m => { const l = known.findIndex(x => x.id === m.id); if (l >= 0) r.push(see(i, m.az, p[at.land + 2 * l], p[at.land + 2 * l + 1], 0.3)); });
    });
    return r;
  };
  let x = p, r = res(x), cost = r.reduce((a, v) => a + v * v, 0), lam = 1e-2, C = null;
  const jac = (x, r) => { const J = []; for (let j = 0; j < n; j++) { const e = 1e-4, y = [...x]; y[j] += e; const s = res(y); J.push(s.map((v, i) => (v - r[i]) / e)); } return J; }, normal = J => J.map((a, i) => J.map((b, j) => { let s = 0; if (j < i) return 0; for (let k = 0; k < a.length; k++) s += a[k] * b[k]; return s; })).map((row, i, A) => row.map((v, j) => j < i ? A[j][i] : v));
  for (let it = 0; it < 40; it++) {
    const J = jac(x, r), A = normal(J), g = J.map(a => a.reduce((s, v, i) => s + v * r[i], 0)); let better = false, gain = 0;
    for (let t = 0; t < 7 && !better; t++) { const I = invert(A.map((row, i) => row.map((v, j) => i === j ? v * (1 + lam) : v))); if (!I) { lam *= 10; continue; } const y = x.map((v, i) => v - I[i].reduce((s, a, j) => s + a * g[j], 0)), s = res(y), c = s.reduce((a, v) => a + v * v, 0); if (c < cost) { gain = cost - c; x = y; r = s; cost = c; lam = Math.max(lam / 8, 1e-9); better = true; } else lam *= 6; }
    if (!better || gain < 1e-3) break;
  }
  C = invert(normal(jac(x, r))); const spare = Math.max(1, r.length - n), loose = Math.max(1, cost / spare);
  const buoys = Array.from({ length: nB }, (_, b) => { const k = at.buoy + 3 * b, V = C ? [C[k][k], C[k + 1][k + 1], C[k][k + 1]].map(v => v * loose) : [1e4, 1e4, 0]; return { p: [x[k], x[k + 1]], V, acc: Math.sqrt(V[0] + V[1]), tall: Math.exp(x[at.tall] + x[k + 2]) }; });
  return { cost, spare, loose, buoys, spots: views.map((_, i) => [x[3 * i], x[3 * i + 1]]), headings: views.map((v, i) => v.heading + x[3 * i + 2] + x[at.turn + froms.indexOf(v.from)]), origin: { lat: views[0].lat, lon: views[0].lon } };
}

// ---------------------------------------------------------------- which buoy is which, from one spot to the next

const LONE = 7;                                       // the price of calling a sight a new buoy, or losing an old one
const tint = ([r, g, b]) => { const m = Math.max(r, g, b, 1); return [(r - b) / m, (g - (r + b) / 2) / m]; };
const clash = (a, b) => a && b ? Math.min(5, sq(Math.hypot(...tint(a).map((v, i) => v - tint(b)[i])) / 0.3)) : 0;
/** The cheapest pairing of rows with columns, each used once. Returns [cost, column for each row or -1]. */
function pair(cost, cols) {
  let best = new Map([[0, [0, []]]]);
  for (const row of cost) { const next = new Map(), put = (m, c, a) => { if (!(next.get(m)?.[0] <= c)) next.set(m, [c, a]); }; for (const [m, [c, a]] of best) { put(m, c + LONE, [...a, -1]); for (let j = 0; j < cols; j++) if (!(m >> j & 1) && row[j] < 2 * LONE) put(m | 1 << j, c + row[j], [...a, j]); } best = next; }
  let out = [Infinity, []]; for (const [m, [c, a]] of best) { let free = 0; for (let j = 0; j < cols; j++) if (!(m >> j & 1)) free++; if (c + free * LONE < out[0]) out = [c + free * LONE, a]; } return out;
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
      for (const a of pairings(h, views, k, q)) { let n = nB; const mine = v => v < 0 ? n++ : v, ids = [...h.ids, a.map(mine)], fit = solve(views.slice(0, k + 1), ids, known); const lost = nB - a.filter(v => v >= 0).length, fresh = n - nB; next.push({ ids, fit, lone: (h.lone ?? 0) + (lost + fresh) * LONE }); } }
    next.sort((a, b) => a.fit.cost + a.lone - b.fit.cost - b.lone); beam = next.slice(0, 6);
  }
  const best = beam[0], { fit, ids } = best; if (!fit) return { ok: false, why: "No buoys to place.", buoys: [] };
  // Another pairing that fits nearly as well means the answer isn't settled: widen the circle to cover it.
  const near = beam.slice(1).filter(b => b.fit.cost + b.lone - fit.cost - best.lone < 6), out = [];
  fit.buoys.forEach((b, i) => {
    const seen = ids.flatMap((r, v) => r.flatMap((id, j) => id === i ? [[v, j]] : [])), apart = Math.max(0, ...seen.flatMap(([a]) => seen.map(([c]) => Math.hypot(fit.spots[a][0] - fit.spots[c][0], fit.spots[a][1] - fit.spots[c][1])))); if (seen.length < 2 || apart < 8) return;
    const swing = Math.max(0, ...near.map(h => Math.min(...h.fit.buoys.map(o => Math.hypot(o.p[0] - b.p[0], o.p[1] - b.p[1]))))); out.push({ ...unproject(fit.origin, b.p), p: b.p, acc: Math.hypot(b.acc, swing), seen: seen.length, rgb: views[seen[0][0]].sights[seen[0][1]].rgb, tall: b.tall });
  });
  if (!out.length) return { ok: false, why: "None of the buoys could be matched between spots. Move further along the beach and take another.", buoys: [] };
  return { ok: true, why: fit.loose > 3 ? "The pictures don't agree well. Take one more, or check the marks in each." : null, buoys: out, spots: fit.spots, origin: fit.origin, fit: fit.loose };
}

// ---------------------------------------------------------------- turning buoys and slalom buoys

/** Sorts buoys into lanes and says which are turned round and which are slalomed past. Beach sprints put the turning buoy last, furthest out,
 *  with the slalom buoys between it and the beach (85, 170 and 250 m). Colour backs that up, or casts doubt, when one group has its own. */
export function sortCourse(buoys, spots) {
  if (!buoys.length) return []; const m = a => a.reduce((x, y) => x + y, 0) / a.length, cx = m(spots.map(s => s[0])), cy = m(spots.map(s => s[1])), bx = m(buoys.map(b => b.p[0])), by = m(buoys.map(b => b.p[1]));
  // Out to sea is square to the line of the spots, on the buoys' side.
  let sxx = 0, syy = 0, sxy = 0; for (const s of spots) { sxx += sq(s[0] - cx); syy += sq(s[1] - cy); sxy += (s[0] - cx) * (s[1] - cy); } const t = Math.atan2(2 * sxy, sxx - syy) / 2; let ox = -Math.sin(t), oy = Math.cos(t); if (sxx + syy < 100) { const d = Math.hypot(bx - cx, by - cy) || 1; ox = (bx - cx) / d; oy = (by - cy) / d; } if ((bx - cx) * ox + (by - cy) * oy < 0) { ox = -ox; oy = -oy; }
  const all = buoys.map((b, i) => ({ i, out: (b.p[0] - cx) * ox + (b.p[1] - cy) * oy, side: (b.p[0] - cx) * oy - (b.p[1] - cy) * ox })), far = Math.max(...all.map(a => a.out));
  const turns = all.filter(a => far - a.out <= Math.min(0.2 * far, 40)).sort((a, b) => a.side - b.side), rest = all.filter(a => !turns.includes(a));
  // Lanes needn't run square to the beach, so let them lean, and keep the lean that lines the buoys up best.
  let lean = 0, least = Infinity; for (let k = -0.6; k <= 0.6; k += 0.02) { const c = rest.reduce((s, a) => s + Math.min(...turns.map(u => Math.abs(a.side + k * (u.out - a.out) - u.side))), 0) + 8 * Math.abs(k); if (c < least) { least = c; lean = k; } }
  const lane = a => turns.reduce((b, u, i) => { const d = Math.abs(a.side + lean * (u.out - a.out) - u.side); return d < b[0] ? [d, i] : b; }, [Infinity, 0])[1];
  const hue = g => g.map(a => buoys[a.i].rgb).filter(Boolean).map(tint), spread = (g, h) => Math.max(0, ...g.flatMap(a => h.map(b => Math.hypot(a[0] - b[0], a[1] - b[1])))), T = hue(turns), S = hue(rest), own = T.length && S.length && Math.min(...T.flatMap(a => S.map(b => Math.hypot(a[0] - b[0], a[1] - b[1])))) > 0.45;
  return all.map(a => { const turn = turns.includes(a), gapTo = turn ? Math.min(Infinity, ...rest.map(r => a.out - r.out)) : far - a.out, tidy = !own || (spread(T, T) < 0.3 && spread(S, S) < 0.3); return { type: turn ? "turn" : "slalom", lane: turn ? turns.indexOf(a) : lane(a), out: a.out, sure: gapTo > 2 * buoys[a.i].acc && tidy && all.length > 1 }; });
}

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
