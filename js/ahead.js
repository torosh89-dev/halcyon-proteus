// What's around the boat: turns the bow eye's noisy sightings into tracks, works out which ones the boat could hit, and words the warning.
// No DOM here, so tests can drive it. Boat axes in metres: x to bow side (starboard), y ahead of the bow ball.
//
// A sighting message, one per camera frame:
//   {v: 1, src: "bow", fov: 22, ok: true, why: null, c: [{b, r, s, k, p, l}]}
//   lidar (optional): true working, false stopped, null not fitted
//   level (optional): the same for the motion sensor. sea: the bow's usual swing in degrees, or null
//   b bearing in degrees (+ is bow side), r range in m, s how unsure r is in m, k kind, p confidence 0-1, l 1 if the lidar measured it, w (optional) half its width in m.
const rad = Math.PI / 180, clamp = (v, a, b) => Math.min(Math.max(v, a), b);

/** half: half its width in metres, when the eye doesn't say. still: it's fixed or drifts, so it closes at our own speed.
    warn, danger: seconds to reaching it, if not the usual. calm: you're meant to go through it, so it's called once and never an emergency. */
export const KINDS = {
  boat: { name: "Boat", half: 3, still: false }, log: { name: "Log", half: 1.5, still: true }, buoy: { name: "Buoy", half: 0.4, still: true },
  person: { name: "Swimmer", half: 0.6, still: true }, bird: { name: "Bird", half: 0.3, still: true, quiet: true }, object: { name: "Something", half: 0.8, still: true },
  debris: { name: "Debris", half: 0.4, still: true }, rock: { name: "Rocks", half: 1, still: true }, post: { name: "Post", half: 0.3, still: true }, pier: { name: "Pier", half: 2, still: true },
  weir: { name: "Weir", half: 8, still: true, warn: 30, danger: 14 }, bridge: { name: "Bridge", half: 6, still: true, calm: true }, hazard: { name: "Hazard", half: 0.8, still: true },
};
export const REACH = 3.6;                  // half the span of a single's oars, with a little to spare
const WARN = 12, DANGER = 6;               // seconds to reaching it

/** Position and velocity of one thing relative to the boat: a Kalman filter that knows range is vague and bearing is good. */
class Track {
  constructor(id, t, m, speed) {
    const still = KINDS[m.k].still, vv = still ? 0.25 : 9;
    Object.assign(this, { id, k: m.k, w: m.w, votes: { [m.k]: m.p }, t, seen: t, first: t, hits: 1, p: m.p, level: 0, levelT: t, X: [m.x, m.y, 0, -speed] });
    this.P = [[m.R[0], m.R[1], 0, 0], [m.R[1], m.R[2], 0, 0], [0, 0, still ? 0.1 : 2, 0], [0, 0, 0, vv]];
  }
  /** Half its width in metres: as seen, or the usual for its kind. */
  get half() { return this.w ?? KINDS[this.k].half; }
  get x() { return this.X[0]; } get y() { return this.X[1]; } get range() { return Math.hypot(this.x, this.y); } get bearing() { return Math.atan2(this.x, this.y) / rad; }
  get sd() { return Math.sqrt(Math.max(this.P[0][0], this.P[1][1])); }
  to(t, dv) {
    const h = Math.max(0, t - this.t), P = this.P, q = KINDS[this.k].still ? 0.03 : 0.3; this.t = t;
    const X = this.X; X[3] -= dv; X[0] += X[2] * h; X[1] += X[3] * h;                                             // when we speed up, everything closes faster
    for (let i = 0; i < 4; i++) { P[0][i] += h * P[2][i]; P[1][i] += h * P[3][i]; } for (let i = 0; i < 4; i++) { P[i][0] += h * P[i][2]; P[i][1] += h * P[i][3]; }
    P[0][0] += 0.05 * h; P[1][1] += 0.05 * h; P[2][2] += q * h; P[3][3] += q * h;
  }
  gap(m) {                                                                                                         // how many standard deviations away, squared
    const P = this.P, a = P[0][0] + m.R[0], b = P[0][1] + m.R[1], c = P[1][1] + m.R[2], d = a * c - b * b, u = m.x - this.x, v = m.y - this.y; this.S = [c / d, -b / d, a / d]; return (u * u * c - 2 * u * v * b + v * v * a) / d;
  }
  see(t, m) {
    this.gap(m); const P = this.P, S = this.S, u = m.x - this.x, v = m.y - this.y, K = P.map(r => [r[0] * S[0] + r[1] * S[1], r[0] * S[1] + r[1] * S[2]]), r0 = [...P[0]], r1 = [...P[1]];
    for (let i = 0; i < 4; i++) { this.X[i] += K[i][0] * u + K[i][1] * v; for (let j = 0; j < 4; j++) P[i][j] -= K[i][0] * r0[j] + K[i][1] * r1[j]; }
    this.seen = t; this.hits++; this.p = 0.8 * this.p + 0.2 * m.p; if (m.w !== undefined) this.w = this.w === undefined ? m.w : 0.7 * this.w + 0.3 * m.w; const o = this.votes; for (const k in o) o[k] *= 0.95; o[m.k] = (o[m.k] ?? 0) + m.p; this.k = Object.keys(o).reduce((a, b) => o[b] > o[a] ? b : a);
  }
}

/** Seconds until the thing is nearest, and how near that is, if nobody changes course. */
export function closest(tr) {
  const [x, y, u, v] = tr.X, s2 = u * u + v * v; if (s2 < 0.09) return { t: Infinity, d: Math.hypot(x, y) };
  const t = -(x * u + y * v) / s2; return t <= 0 ? { t: Infinity, d: Math.hypot(x, y) } : { t, d: Math.hypot(x + u * t, y + v * t) };
}

const ROUGH = 4.5;   // degrees of pitch (rms). Beyond this it hasn't even been simulated
const ROWING = 4;   // m/s, assumed while there is no GPS. Assuming 0 would hide that things are getting closer
export class Lookout {
  constructor() { this.tracks = []; this.n = 0; this.speed = ROWING; this.fixT = null; this.noGps = false; this.msg = null; this.msgT = -1e9; this.now = 0; this.told = new Map(); this.wasLive = false; this.lostT = -1e9; }
  /** off: never heard from. lost: it stopped. blind: it's running but can't see. live: working. */
  get state() { return !this.msg ? "off" : this.now - this.msgT > 2 ? "lost" : this.msg.ok ? "live" : "blind"; }
  get shown() { return this.tracks.filter(t => t.sure); }
  /** The most pressing thing. Birds are drawn but never chosen, or one could hide the boat behind it. A bridge gives way to anything else for the same reason. */
  get worst() { const calm = t => KINDS[t.k].calm ? 1 : 0; return this.shown.filter(t => t.level && !KINDS[t.k].quiet).sort((a, b) => b.level - a.level || calm(a) - calm(b) || a.eta - b.eta)[0] ?? null; }

  hear(t, msg) {
    if (msg?.v !== 1 || !Array.isArray(msg.c)) return false; this.move(t); this.msg = msg; this.msgT = t; if (!msg.ok) return true;
    const all = msg.c.filter(c => [c.b, c.r, c.s].every(Number.isFinite) && c.r > 0.3 && c.r < 250 && c.s > 0).slice(0, 40).map(c => {
      const a = c.b * rad, sr = Math.max(c.s, 0.2), sb = Math.max(c.r * 0.8 * rad, 0.15), sin = Math.sin(a), cos = Math.cos(a);
      return { k: KINDS[c.k] ? c.k : "object", p: clamp(+c.p || 0.5, 0, 1), w: Number.isFinite(c.w) && c.w > 0 ? Math.min(c.w, 40) : undefined, x: c.r * sin, y: c.r * cos, R: [sr * sr * sin * sin + sb * sb * cos * cos, (sr * sr - sb * sb) * sin * cos, sr * sr * cos * cos + sb * sb * sin * sin] };
    });
    const pairs = this.tracks.flatMap(tr => all.map(m => ({ tr, m, g: tr.gap(m) }))).filter(p => p.g < 11).sort((a, b) => a.g - b.g), used = new Set();
    for (const { tr, m } of pairs) if (!used.has(tr) && !used.has(m)) { used.add(tr); used.add(m); tr.see(t, m); if (tr.hits >= 4) tr.sure = true; }
    for (const m of all) if (!used.has(m)) this.tracks.push(new Track(++this.n, t, m, this.speed));
    return true;
  }
  move(t, speed = this.speed) {
    if (!Number.isFinite(speed)) speed = this.speed; const dv = speed - this.speed; this.speed = speed; this.now = t; for (const tr of this.tracks) tr.to(t, dv);
    const fov = this.msg?.fov ?? 22;
    this.tracks = this.tracks.filter(tr => { const age = t - tr.seen, inView = tr.y > 3 && Math.abs(tr.bearing) < fov - 3; return !tr.sure ? age < 0.8 : tr.y > -25 && age < (inView ? 2.5 : 20); });
  }
  /** Call ~10 times a second. Returns a line to say, or null. */
  tick(t, speed) {
    this.t0 ??= t; if (Number.isFinite(speed)) { this.fixT = t; this.noGps = false; } else if (t - (this.fixT ?? this.t0) > 5) { if (!this.noGps) { this.noGps = true; this.toldGps = false; } speed = Math.max(this.speed, ROWING); }
    this.move(t, speed); const st = this.state;
    if (st === "off") { if (t - this.t0 > 10 && !this.toldOff) { this.toldOff = true; return { text: "I can't find the bow eye. Look round.", level: 1 }; } return null; }
    if (st === "live" && this.msg.lidar === false && !this.lidarOut) { this.lidarOut = true; return { text: "The lidar has stopped. Look round.", level: 1 }; } if (this.msg.lidar) this.lidarOut = false;
    if (st === "live" && this.msg.level === false && !this.levelOut) { this.levelOut = true; return { text: "The bow eye's motion sensor has stopped. Look round.", level: 1 }; } if (this.msg.level) this.levelOut = false;
    this.rough = st === "live" && this.msg.sea > (this.rough ? ROUGH - 1 : ROUGH); if (this.rough && t - (this.roughT ?? -1e9) > 300) { this.roughT = t; return { text: "It's too rough for the bow eye. Look round.", level: 1 }; }
    if (st === "live") { this.wasLive = true; this.quietT = null; } else if (this.wasLive) { this.quietT ??= t; if (t - this.quietT > 1 && t - this.lostT > 60) { this.lostT = t; this.wasLive = false; return { text: st === "blind" ? "The bow eye can't see. Look round." : "I've lost the bow eye. Look round.", level: 2 }; } }
    for (const tr of this.shown) {
      const c = closest(tr), k = KINDS[tr.k], hit = c.d < REACH + tr.half + Math.min(tr.sd, 2) * 0.5; tr.eta = c.t; tr.miss = c.d;
      const lv = !hit || c.t > (k.warn ?? WARN) ? 0 : c.t > (k.danger ?? DANGER) || k.calm ? 1 : 2; if (lv >= tr.level) { tr.level = lv; tr.levelT = t; } else if (t - tr.levelT > 1.2) { tr.level = lv; tr.levelT = t; }
    }
    const w = this.worst; if (!w) { if (st === "live" && this.noGps && !this.toldGps) { this.toldGps = true; return { text: "No GPS, so warnings may be early or late. Look round.", level: 1 }; } return null; } const was = this.told.get(w.id);
    if (was && w.level <= was.level && !(w.level === 2 && t - was.t > 4)) return null;
    this.told.set(w.id, { level: w.level, t }); if (this.told.size > 60) this.told.delete(this.told.keys().next().value); return { text: words(w), level: w.level, id: w.id };
  }
}

export const sideOf = tr => Math.abs(tr.bearing) < 4 ? "" : tr.bearing > 0 ? "bow" : "stroke";
/** Says where it is and to look. Never says which way to steer: only the rower can see whether that way is clear. */
export function words(tr) {
  const n = KINDS[tr.k].name, s = sideOf(tr); if (tr.level === 2) return `Hold it up! ${n} ahead.`;
  return `${n} ahead, ${Math.max(5, Math.round(tr.range / 5) * 5)} metres${s ? `, ${s} side` : ""}. Look round.`;
}

// ---------------------------------------------------------------- a made-up river for the simulated row

/** Things to meet, seen through the same narrow, noisy eye as the real one. */
export class River {
  constructor(seed = 5) { this.s = seed; this.t = 0; this.things = []; this.next = 14; this.i = 0; this.acc = 0; }
  rnd() { this.s = (this.s * 1664525 + 1013904223) >>> 0; return this.s / 4294967296; }
  gauss(sd) { return sd * Math.sqrt(-2 * Math.log(this.rnd() + 1e-12)) * Math.cos(2 * Math.PI * this.rnd()); }
  add(k, x, y, u = 0, v = 0) { this.things.push({ k, x, y, u, v }); }
  /** Moves the river past the boat. Returns a sighting message about eight times a second, else null. */
  run(dt, speed) {
    this.t += dt; const S = [["log", 0.6, 48], ["boat", -7.5, 85, 0, -4], ["buoy", 6, 45], ["boat", 1, 90, 0, -4.2], ["log", -9, 42], ["person", 2, 40], ["boat", 14, 48, -1.1, 1.5], ["rock", 1.5, 45], ["post", -2, 45], ["pier", 11, 55], ["bridge", 0, 90], ["debris", -1, 40]];
    if (speed > 1.5 && this.t > this.next) { const [k, x, y, u, v] = S[this.i++ % S.length]; this.add(k, x, y, u, v); this.next = this.t + 22; }
    for (const o of this.things) { o.x += (o.u ?? 0) * dt; o.y += ((o.v ?? 0) - speed) * dt; if (k0(o) && o.k !== "bridge" && o.y < 13 && Math.abs(o.x) < 7) o.x += (o.x < 0 ? -1 : 1) * 1.6 * dt; }          // the simulated crew steers round it, late
    this.things = this.things.filter(o => o.y > -40);
    if ((this.acc += dt) < 0.12) return null; this.acc = 0; const c = [];
    for (const o of this.things) {
      const r = Math.hypot(o.x, o.y), b = Math.atan2(o.x, o.y) / rad, far = { boat: 70, log: 40, buoy: 35, person: 35, pier: 50, bridge: 80 }[o.k] ?? 35; if (Math.abs(b) > 22 || r > far || this.rnd() < 0.25) continue;
      const beam = Math.abs(b) < 1.5, s = beam ? 0.3 : 0.15 * r + 0.5; c.push({ b: +(b + this.gauss(0.4)).toFixed(2), r: +Math.max(1, r + this.gauss(s * 0.7)).toFixed(2), s: +s.toFixed(2), k: o.k, p: 0.7, l: beam ? 1 : 0 });
    }
    return { v: 1, src: "sim", fov: 22, ok: true, why: null, c };
  }
}
const k0 = o => o.y > -9;
