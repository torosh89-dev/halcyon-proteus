// The crews either side: turns the side cameras' sightings into "half a length ahead of you, pulling away", and decides when Hal says so.
// No DOM here, so tests can drive it. Metres along the course: + is ahead of us. "bow" side is starboard, "stroke" side is port.
//
// A sighting message, one per camera frame (see sidecrews/sidecrews.py):
//   {v: 1, side: "bow" | "stroke", ok: true, why: null, c: [{a, b, ca, cb, p}]}
//   a, b: the boat's stern-most and bow-most ends, in degrees ahead of straight out to the side
//   ca, cb: 1 if that end is cut off by the edge of the picture. p: confidence 0-1
import { MODEL } from "./sides-model.js";
import { ERRORS } from "./sides-errors.js";
const rad = Math.PI / 180, tan = d => Math.tan(d * rad), clamp = (v, a, b) => Math.min(Math.max(v, a), b), mid = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

export const LEVEL = 1;                    // within this many metres counts as level
export const HOLD = 0.1;                   // m/s: slower than this is holding, about 2.5 seconds a 500
const AIM = 1.5;                           // degrees the camera or the boat may be pointing off, even after setting up
const KEEP = 24;                           // seconds of gaps remembered

/** Least-squares slope of [t, gap] points, with how unsure it is. */
function slope(p) {
  const n = p.length; let st = 0, sg = 0; for (const [t, g] of p) { st += t; sg += g; } const mt = st / n, mg = sg / n; let a = 0, b = 0; for (const [t, g] of p) { a += (t - mt) ** 2; b += (t - mt) * (g - mg); }
  if (n < 4 || a < 1e-6) return null; const v = b / a; let e = 0; for (const [t, g] of p) e += (g - mg - v * (t - mt)) ** 2; return { v, se: Math.sqrt(e / (n - 2) / a), at: mg + v * (p.at(-1)[0] - mt), sd: Math.sqrt(e / (n - 2)) };
}
/** What the trend model looks at: how the gap has moved over the last 4, 8 and 16 seconds, and how rough the sightings are. Null until there's enough. */
export function features(gaps, now) {
  const w = [4, 8, 16].map(s => slope(gaps.filter(p => p[0] > now - s))), span = gaps.length ? now - gaps[0][0] : 0; if (!w[1] || span < 6) return null; const [a, b, c] = [w[0] ?? w[1], w[1], w[2]];
  return [a.v, b.v, c.v, clamp(a.v / (a.se + .02), -20, 20) / 10, clamp(b.v / (b.se + .02), -30, 30) / 10, clamp(c.v / (c.se + .02), -40, 40) / 10, b.sd, Math.abs(b.at) / 10, Math.min(span, 16) / 16, gaps.filter(p => p[0] > now - 8).length / 32];
}
/** Chances of [falling back, holding, gaining]. */
export function trend(x, m = MODEL) {
  const h = m.w1.map((r, i) => Math.tanh(r.reduce((s, w, j) => s + w * (x[j] - m.mean[j]) / m.sd[j], m.b1[i]))), o = m.w2.map((r, i) => (r.reduce((s, w, j) => s + w * h[j], m.b2[i])) / (m.soft ?? 1)), top = Math.max(...o), e = o.map(v => Math.exp(v - top)), z = e.reduce((a, b) => a + b); return e.map(v => v / z);
}

/** One neighbouring crew. */
class Crew {
  constructor(side, o) { Object.assign(this, { side, length: o.length, lane: o.lane, gaps: [], far: [], seen: -1e9, okT: -1e9, move: null, where: null }); }
  get away() { return this.far.length > 5 ? mid(this.far) : this.lane; }
  hear(t, msg) {
    if (!msg.ok) return; this.okT = t; const L = this.length, away = this.away; let best = null;
    for (const c of msg.c) {
      if (![c.a, c.b].every(Number.isFinite) || c.b <= c.a || Math.abs(c.a) > 80 || Math.abs(c.b) > 80 || (c.ca && c.cb)) continue;
      const ta = tan(c.a), tb = tan(c.b), whole = !c.ca && !c.cb, d = whole ? L / (tb - ta) : away; if (d < this.lane * 0.45 || d > this.lane * 1.6) continue;                       // two lanes over, or the bank
      const g = whole ? away * (ta + tb) / 2 : c.ca ? away * tb - L / 2 : away * ta + L / 2, last = this.gaps.at(-1), jump = last && t - last[0] < 3 ? Math.abs(g - this.gap) : 0, cost = Math.abs(d / away - 1) * 4 + jump + (1 - c.p); if (!best || cost < best.cost) best = { g, d, whole, cost, jump };
    }
    if (!best) return; if (best.jump > 3 && (this.odd = (this.odd ?? 0) + 1) < 6) return; if (best.jump > 3) this.gaps = [];                                                        // one wild box is ignored; six running mean it really has moved
    this.odd = 0; if (best.whole) { this.far.push(best.d); if (this.far.length > 120) this.far.shift(); } this.gaps.push([t, best.g]); this.seen = t; while (this.gaps[0][0] < t - KEEP) this.gaps.shift();
  }
  /** Works out where they are and which way they're going. */
  tick(t) {
    const p = this.gaps.filter(q => q[0] > t - 4), s = slope(p); if (!s || t - this.seen > 3) { this.gap = p.length ? mid(p.map(q => q[1])) : this.gap; this.sure = false; this.move = null; this.odds = null; if (t - this.seen > 6) this.gap = NaN; return; }
    this.gap = mid(p.slice(-14).map(q => q[1])); const n = Math.max(2, p.length / 3); this.sd = Math.hypot(s.sd / Math.sqrt(n), this.away * (1 + (this.gap / this.away) ** 2) * AIM * rad, 0.05 * Math.abs(this.gap)); this.sure = p.length >= 6;
    const g = this.gap, was = this.where, slack = was ? 0.3 : 0; this.where = !this.sure ? null : g > LEVEL + (was === "ahead" ? -slack : slack) ? "ahead" : g < -LEVEL - (was === "behind" ? -slack : slack) ? "behind" : "level";
    const x = features(this.gaps, t); this.x = x; this.odds = x && trend(x); const o = this.odds, i = o ? o.indexOf(Math.max(...o)) : -1; this.move = o && o[i] >= MODEL.cut ? ["back", "hold", "gain"][i] : null;
  }
  /** Sure enough to say out loud. Ahead or behind needs the gap to be twice as big as it is unsure. */
  get certain() { return this.sure && (this.where === "level" ? this.sd < 1 : Math.abs(this.gap) > 1.7 * this.sd); }
}

const AMOUNTS = [[0.375, "a quarter length"], [0.625, "half a length"], [0.875, "three quarters of a length"], [1.25, "one length"], [1.75, "a length and a half"], [2.5, "two lengths"], [Infinity, "more than two lengths"]];
export const amount = (gap, length) => AMOUNTS.find(a => Math.abs(gap) / length < a[0])[1];
const TAILS = { ahead: { gain: "pulling away", hold: "holding", back: "you're closing on them" }, level: { gain: "moving ahead", hold: "holding", back: "slipping back" }, behind: { gain: "gaining on you", hold: "holding", back: "dropping back" } };
export const tail = c => c.where && c.move ? TAILS[c.where][c.move] : "";
export function words(c) {
  const at = c.where === "level" ? "level with you" : `${amount(c.gap, c.length)} ${c.where === "ahead" ? "ahead of you" : "behind you"}`, m = tail(c); return `${c.side === "bow" ? "Bow" : "Stroke"} side crew, ${at}${m ? `, ${m}` : ""}.`;
}
/** What to do about it. Steadying, never panicky: a crew that chases loses its rhythm. */
export const advice = c => ({ gain: c.where === "ahead" ? "Find the rhythm and hold it." : "Stay with it. Legs, legs, legs.", back: "Same power, every stroke." })[c.move] ?? "";

const SETTLE = 2, APART = 15, AGAIN = 60;   // seconds: hold a change before saying it, between any two lines, before repeating old news
export class Crews {
  /** length: our boat's, and so theirs in the same event. lane: from the middle of ours to the middle of theirs. */
  constructor({ length = 8.2, lane = 12.5 } = {}) { this.bow = new Crew("bow", { length, lane }); this.stroke = new Crew("stroke", { length, lane }); this.said = {}; this.saidT = -1e9; this.msgT = -1e9; this.now = 0; }
  get both() { return [this.stroke, this.bow]; }                      // left to right across the picture when looking ahead
  /** off: never heard from. lost: it stopped. blind: it's running but can't see. live: working. */
  get state() { return this.msgT < 0 ? "off" : this.now - this.msgT > 3 ? "lost" : this.both.some(c => this.now - c.okT < 3) ? "live" : "blind"; }
  hear(t, msg) { if (msg?.v !== 1 || !Array.isArray(msg.c) || !["bow", "stroke"].includes(msg.side)) return false; this.now = t; this.msgT = t; this[msg.side].hear(t, msg); return true; }
  /** Call ~10 times a second. free: false while Hal is busy. Returns a line to say, or null. */
  tick(t, free = true) {
    this.now = t; for (const c of this.both) c.tick(t); const st = this.state; if (st === "live") { this.was = true; this.quiet = null; } else if (this.was) { this.quiet ??= t; if (t - this.quiet > 5) { this.was = false; return { text: "I can't see the side crews.", side: null }; } return null; }
    let pick = null;
    for (const c of this.both) {
      const key = c.certain && c.move ? `${c.where} ${c.move}` : null; if (key !== c.key) { c.key = key; c.keyT = t; } if (!key || t - c.keyT < SETTLE) continue;
      const old = this.said[c.side], news = !old || old.where !== c.where || old.move !== c.move, moved = old && Math.abs(old.gap - c.gap) > c.length / 2; if (!news && !(moved && t - old.t > AGAIN / 2)) continue;
      const rank = (c.move === "gain" ? 4 : c.move === "back" ? 2 : 0) + (old && old.where !== c.where ? 3 : 0) - Math.abs(c.gap) / 10; if (c.move === "hold" && old && !moved && old.where === c.where && t - old.t < AGAIN) continue; if (!pick || rank > pick.rank) pick = { c, rank };
    }
    if (!pick || !free || t - this.saidT < APART) return null; const c = pick.c, tip = advice(c), again = this.tipT && t - this.tipT < 45; this.said[c.side] = { where: c.where, move: c.move, gap: c.gap, t }; this.saidT = t; if (tip && !again) this.tipT = t;
    return { text: words(c) + (tip && !again ? ` ${tip}` : ""), side: c.side, where: c.where, move: c.move };
  }
  /** Answer to "where are the other crews?" */
  report() { const c = this.both.filter(x => x.certain); return c.length ? c.map(words).join(" ") : this.state === "live" ? "I can't see a crew beside us." : "I can't see the side crews."; }
}

// ---------------------------------------------------------------- a made-up race, for the simulated row, training and tests

/** How far out the boat finder puts each end, as a share of the boat's length, and how often it finds the boat. From score_detector.py on real photos. */
export class Race {
  constructor(seed = 1, o = {}) {
    this.s = (seed * 2654435761) >>> 0; for (let i = 0; i < 5; i++) this.rnd(); const r = (a, b) => a + (b - a) * this.rnd();
    Object.assign(this, { t: 0, length: 8.2, lane: o.lane ?? 12.5, fps: o.fps ?? 4, found: ERRORS.found, hard: o.hard ?? 1, us: { rate: r(26, 38), amp: r(.1, .25), ph: r(0, 6) }, yaw: 0, aim: this.gauss(1) * (o.hard ?? 1), acc: 0, turn: 0 });
    this.them = ["bow", "stroke"].map(side => ({ side, y: this.gauss(5), v: 0, v0: this.gauss(.12), surge: 0, until: 0, x: this.lane + this.gauss(.8), rate: r(26, 38), amp: r(.1, .25), ph: r(0, 6), bias: [this.end() * .5, this.end() * .5], e: [0, 0], hidden: 0, truth: [] }));
  }
  rnd() { this.s = (this.s * 1664525 + 1013904223) >>> 0; return this.s / 4294967296; }
  gauss(sd) { return sd * Math.sqrt(-2 * Math.log(this.rnd() + 1e-12)) * Math.cos(2 * Math.PI * this.rnd()); }
  end() { return ERRORS.ends[Math.floor(this.rnd() * ERRORS.ends.length)] * this.hard; }
  sway(b) { return b.amp * Math.sin(b.rate / 60 * 2 * Math.PI * this.t + b.ph); }                                                                                                                                       // hulls surge and check every stroke
  /** Moves the race on. Returns any sighting messages. */
  run(dt) {
    this.t += dt; this.yaw += -this.yaw * dt / 12 + this.gauss(.8 * this.hard * Math.sqrt(2 * dt / 12)); const out = [];
    for (const c of this.them) {
      if (this.t > c.until) { c.surge = this.rnd() < .5 ? this.gauss(.35) : 0; c.until = this.t + 8 + 22 * this.rnd(); }
      const pull = Math.abs(c.y) > 9 ? -.04 * (c.y - 9 * Math.sign(c.y)) : 0; c.v += (c.v0 + c.surge + pull - c.v) * dt / 3; c.y += c.v * dt; c.x += this.gauss(.05 * Math.sqrt(dt)); c.truth.push([this.t, c.y]); if (c.truth.length > 400) c.truth.shift();
    }
    if ((this.acc += dt) < 1 / this.fps / 2 - 1e-9) return out; this.acc = 0; const c = this.them[this.turn ^= 1], h = 2 / this.fps * .5, k = Math.exp(-h * 2 / 1.2);                                                          // the two cameras take turns
    if (c.hidden > 0) c.hidden -= h * 2; else if (this.rnd() < .03 * this.hard) c.hidden = .4 + 1.6 * this.rnd();                                                                                                                      // spray, an oar, a rigger
    c.e = c.e.map(e => this.rnd() < k ? e : this.end()); const m = { v: 1, side: c.side, ok: true, why: null, c: [] };
    if (c.hidden <= 0 && this.rnd() < this.found) {
      const y = c.y + this.sway(c) - this.sway(this.us), tilt = (this.aim + this.yaw + .5 * Math.sin(this.us.rate / 60 * Math.PI * this.t)) * (c.side === "bow" ? -1 : 1), L = this.length;
      const [a, b] = [-1, 1].map((s, i) => Math.atan((y + s * L / 2) / c.x) / rad + tilt), w = b - a, ends = [a + w * (c.bias[0] + c.e[0] * .8), b + w * (c.bias[1] + c.e[1] * .8)], lim = 59, ca = ends[0] < -lim, cb = ends[1] > lim;
      if (ends[1] > ends[0] + 4 && ends[1] > -lim + 5 && ends[0] < lim - 5) m.c.push({ a: +Math.max(ends[0], -lim).toFixed(1), b: +Math.min(ends[1], lim).toFixed(1), ca: +ca, cb: +cb, p: .7 });
    }
    out.push(m); return out;
  }
  /** The true gap now, and how fast it has really been changing over the last 5 seconds. */
  truth(side) { const c = this.them.find(x => x.side === side), p = c.truth.at(-51) ?? c.truth[0]; return { gap: c.y, v: this.t > p[0] ? (c.y - p[1]) / (this.t - p[0]) : 0 }; }
}
