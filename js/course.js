// Beach sprint: where the boat is on a marked course, which way to steer, and when to turn. No DOM, so tests can drive it.
// Angles are degrees clockwise. "Stroke side" is port and "bow side" is starboard, as crews call them.
const rad = Math.PI / 180, R = 6371008.8, wrap = a => ((a + 540) % 360 + 360) % 360 - 180;
export const project = o => { const k = Math.cos(o.lat * rad); return p => [(p.lon - o.lon) * rad * R * k, (p.lat - o.lat) * rad * R]; };       // metres east, north
export const unproject = (o, [x, y]) => ({ lat: o.lat + y / R / rad, lon: o.lon + x / (R * Math.cos(o.lat * rad)) / rad });
const gap = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]), bearing = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]) / rad;

// A buoy is {lat, lon, type?, side?, est?, acc?, seen?, n?}. type: "turn" (rowed round, then home) or "slalom" (passed on the way out). est: placed from the beach
// and not yet checked from the boat. acc: metres it may be out. seen: when it was last confirmed (ms). n: how many boat marks it averages.

/** Buoys in the order they're raced: the nearest to the start first, then the nearest to that one, slalom buoys before turning ones. The finish stands in for the start. */
export function inOrder(course, from = course.finish) {
  const all = [...course.buoys]; if (!all.length) return all; let at = from ?? all[0]; const q = project(at), out = [], split = all.some(b => b.type === "slalom");
  for (const left of split ? [all.filter(b => b.type !== "turn"), all.filter(b => b.type === "turn")] : [all])
  while (left.length) { const i = left.reduce((b, p, j) => gap(q(at), q(p)) < gap(q(at), q(left[b])) ? j : b, 0); at = left.splice(i, 1)[0]; out.push(at); }
  return out;
}

const day = t => new Date(t).toDateString();
/** Buoys swing, drift and get moved, so a position is only good enough to time a turn by on the day it was marked from the boat. */
export const isExact = (b, now = Date.now()) => !b.est && !!b.seen && day(b.seen) === day(now);
/** The course to race now: every buoy not marked from the boat today is an estimate. */
export const forToday = (course, now = Date.now()) => ({ ...course, buoys: course.buoys.map(b => isExact(b, now) ? b : { ...b, est: true, acc: Math.max(b.acc ?? 0, b.est ? 3 : 12) }) });
/** An estimate further off than markBuoy would settle by itself, but near enough that it may be the same buoy: worth asking. */
export function mightBe(course, p, now = Date.now()) {
  const q = project(p), all = course.buoys.map(b => ({ b, d: gap([0, 0], q(b)) })).sort((x, y) => x.d - y.d); if (!all.length || all.some(({ b, d }) => d <= grip(b, now))) return null; const { b, d } = all[0]; return !isExact(b, now) && d <= 90 ? { buoy: b, off: d } : null;
}
const grip = (b, now) => isExact(b, now) ? 8 : Math.min(40, Math.max(15, 2 * (b.acc ?? 12)));

/** Marks a buoy from the boat. Beside one placed from the beach, this confirms it; beside one already marked today, it averages the two. Otherwise it's a new buoy.
 *  as: the buoy it is known to be. Returns {course, buoy, was}: was is the buoy it replaced, if any. */
export function markBuoy(course, p, now = Date.now(), as = null) {
  const q = project(p), here = { lat: p.lat, lon: p.lon, acc: Math.max(3, Math.round(p.acc ?? 5)), seen: now }, near = course.buoys.map(b => ({ b, d: gap([0, 0], q(b)) })).filter(({ b, d }) => as ? b === as : d <= grip(b, now)).sort((x, y) => x.d - y.d)[0], was = near?.b;
  const { est, acc, seen, n, lat, lon, ...kept } = was ?? {}, k = was && isExact(was, now) ? Math.min(n ?? 1, 9) : 0, buoy = { ...kept, ...here, ...(k && { ...unproject(p, q(was).map(v => v * k / (k + 1))), acc: Math.max(2, Math.round(Math.min(acc ?? 5, here.acc))) }), n: k + 1 };
  return { course: { ...course, buoys: was ? course.buoys.map(b => b === was ? buoy : b) : [...course.buoys, buoy] }, buoy, was };
}
/** Puts buoys found from the beach on a course. One marked from the boat today stays where the boat put it, and takes only its type. */
export function addFound(course, found, now = Date.now()) {
  const left = course.buoys.filter(b => isExact(b, now)), buoys = found.map(f => { const q = project(f), i = left.findIndex(b => gap([0, 0], q(b)) <= Math.max(10, f.acc)); if (i >= 0) return { ...left.splice(i, 1)[0], type: f.type }; return { lat: f.lat, lon: f.lon, type: f.type, est: true, acc: Math.max(3, Math.round(f.acc)), seen: now }; });
  return { ...course, buoys };
}

/** Works out the boat's heading from the phone's own turning sense, lined up with the GPS track whenever the boat runs straight. */
export class Heading {
  constructor() { this.off = null; this.yaw = null; this.hist = []; this.cog = null; }
  /** m: the phone's rotation as [alpha, beta, gamma] in degrees. Uses whichever phone edge lies flattest, so any mounting works. */
  turn(t, a, b, g) {
    a *= rad; b *= rad; g *= rad; const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cg = Math.cos(g), sg = Math.sin(g);
    const ax = [[ca * cg - sa * sb * sg, sa * cg + ca * sb * sg], [-sa * cb, ca * cb], [ca * sg + sa * sb * cg, sa * sg - ca * sb * cg]], len = ax.map(v => Math.hypot(...v));
    if (this.axis === undefined || len[this.axis] < 0.4) { this.axis = len.indexOf(Math.max(...len)); this.off = null; this.hist = []; }
    const v = ax[this.axis]; this.setYaw(t, -Math.atan2(v[1], v[0]) / rad);
  }
  setYaw(t, y) { this.yaw = y; this.yawT = t; const h = this.hist; if (!h.length || t - h.at(-1)[0] > 0.2) h.push([t, y]); while (t - h[0][0] > 2.5) h.shift(); }
  track(t, cog, speed) {
    this.cog = cog; if (this.yaw === null || t - this.yawT > 1 || speed < 1.2) return;
    const spread = Math.max(...this.hist.map(h => Math.abs(wrap(h[1] - this.yaw))));
    if (this.off === null) this.off = wrap(cog - this.yaw); else if (spread < 9) this.off = wrap(this.off + 0.3 * wrap(cog - this.yaw - this.off));
  }
  at(t) { return this.off !== null && t - this.yawT < 1 ? wrap(this.yaw + this.off) : this.cog; }
}

const MARKS = [300, 200, 150, 100, 70, 50];
export class Navigator {
  /** course: {buoys: [{lat, lon, side?}], finish: {lat, lon} | null}. side is "stroke", "bow" or unset. cfg: {turnAt (m), cox}. */
  constructor(course, cfg = {}) { this.course = course; this.cfg = { turnAt: cfg.turnAt || 5, cox: !!cfg.cox }; this.head = new Heading(); this.fixes = []; this.runs = []; this.reset(); }
  reset() { this.i = 0; this.legs = null; this.t0 = null; this.done = false; this.flash = null; this.count = 4; this.turned = null; this.min = Infinity; this.said = new Set(); this.lastSay = -1e9; this.offSince = null; this.lost = false; }
  get marks() { return this.legs ?? [...inOrder(this.course), ...(this.course.finish ? [this.course.finish] : [])]; }
  get target() { return this.done ? null : this.marks[this.i] ?? null; }
  get isFinish() { return !!this.target && this.target === this.course.finish; }
  get name() { return !this.target ? "Finished" : this.isFinish ? "Finish" : `Buoy ${this.i + 1}`; }
  get rough() { return !!this.target?.est; }          // placed from the beach only: fine for steering towards, not for timing a turn
  /** Metres still to row, along the course. */
  get left() { const m = this.marks.slice(this.i).map(this.q); return this.view?.p ? m.reduce((d, p, i) => d + gap(i ? m[i - 1] : this.view.p, p), 0) : 0; }
  yaw(t, a, b, g) { this.head.turn(t, a, b, g); }

  fix(f) {
    if (f.acc > 30) return; this.q ??= project(this.marks[0] ?? f); const p = this.q(f), prev = this.fixes.at(-1); if (prev && f.t <= prev.t) return;
    let speed = f.speed, cog = null; const back = this.fixes.find(x => f.t - x.t < 4 && gap(x.p, p) > 3);
    if (speed == null || !(speed >= 0)) speed = prev ? gap(prev.p, p) / (f.t - prev.t) : 0;
    if (Number.isFinite(f.heading) && speed > 0.8) cog = f.heading; else if (back) cog = bearing(back.p, p);
    if (cog !== null) this.head.track(f.t, wrap(cog), speed);
    this.fixes.push({ t: f.t, p, speed, acc: f.acc, lag: Math.min(Math.max(f.lag || 0, 0), 2) }); if (this.fixes.length > 8) this.fixes.shift(); this.acc = f.acc;
  }
  /** The boat now: the last fix carried forward along the heading. */
  where(t) {
    const f = this.fixes.at(-1); if (!f || t - f.t > 6) return null; const h = this.head.at(t), d = h === null || f.speed < 0.5 ? 0 : f.speed * Math.min(t - f.t + f.lag, 2);
    return { p: [f.p[0] + d * Math.sin((h ?? 0) * rad), f.p[1] + d * Math.cos((h ?? 0) * rad)], heading: h, speed: f.speed };
  }
  /** Which way the boat turns at the target: given by the rower, or read from the course when it's clear. */
  get side() {
    const b = this.target, n = this.marks[this.i + 1]; if (!b || this.isFinish) return null; if (b.side) return b.side; if (!n || !this.from) return null;
    const d = wrap(bearing(this.q(b), this.q(n)) - bearing(this.from, this.q(b))); return Math.abs(d) < 10 || Math.abs(d) > 150 ? null : d > 0 ? "bow" : "stroke";
  }
  /** "stroke" or "bow" as the rower's own left or right: rowers sit facing the stern, coxes face forward. */
  hand(side) { return (side === "stroke") !== !!this.cfg.cox ? "right" : "left"; }

  /** Call ~10 times a second. dps: metres a stroke. Returns {say?, ran?} and updates .view and .flash. */
  tick(t, dps) {
    const w = this.where(t), out = {}; if (this.flash?.until <= t) this.flash = null;
    if (!w) { this.view = null; if (!this.lost && this.fixes.length) { this.lost = true; out.say = "GPS is weak. Trust your eyes."; } return out; } this.lost = false;
    if (!this.legs) { this.legs = [...inOrder(this.course, unproject(this.marks[0], w.p)), ...(this.course.finish ? [this.course.finish] : [])]; this.from = w.p; }
    if (this.done || !this.legs.length) { this.view = { dist: null, all: [] }; return out; }
    if (this.t0 === null) { if (w.speed > 1.5) { this.t0 = t; this.from = w.p; } else this.from = w.p; }
    const b = this.q(this.target), dist = gap(w.p, b), rel = w.heading === null ? null : wrap(bearing(w.p, b) - w.heading); this.min = Math.min(this.min, dist);
    this.view = { dist, rel, off: rel === null ? null : Math.abs(rel) > 90 ? null : dist * Math.sin(rel * rad), arrow: rel === null ? null : this.cfg.cox ? rel : -rel, all: this.legs.map((m, i) => ({ i, finish: m === this.course.finish, done: i < this.i, dist: gap(w.p, this.q(m)) })), p: w.p, heading: w.heading, time: this.t0 === null ? 0 : t - this.t0, advice: this.advice(rel) };
    if (this.t0 === null) return out;
    if (this.isFinish) {
      const leg = bearing(this.from, b) * rad, along = (w.p[0] - b[0]) * Math.sin(leg) + (w.p[1] - b[1]) * Math.cos(leg);
      if (dist < 40 && along >= 0) { this.done = true; const run = { time: t - this.t0, legs: this.splits ?? [] }; this.runs.push(run); this.splits = []; out.ran = run; return out; }
    } else {
      // Three strokes out, count each one down; then the turn.
      const est = this.rough, slack = est ? this.target.acc ?? 15 : 0, step = Math.min(Math.max(dps || 7, 4), 12);
      // Both the buoy's place and the boat's are a few metres out, so passing beside the mark counts as reaching it, and the call comes a touch early rather than never.
      const early = Math.min(4, 0.5 * Math.hypot(this.target.acc ?? 0, this.acc ?? 0)), side = rel === null ? 0 : dist * Math.abs(Math.sin(rel * rad)), level = rel !== null && this.count < 2 && side < 8 + early && Math.abs(rel) < 110, reach = this.cfg.turnAt + early, r = level && dist * Math.cos(rel * rad) <= reach ? 0 : dist - reach, facing = rel === null || Math.abs(rel) < 60 || (level && dist < 20);
      if (est) { if (dist <= 40 + slack && !this.said.has("eyes")) { for (const m of [...MARKS, "eyes"]) this.said.add(m); this.lastSay = t; out.say = `${this.metres(dist)} Trust your eyes.`; return out; } }
      else if (this.turned === null && facing && r <= 3 * step && (r <= 0 ? 0 : Math.ceil(r / step)) < this.count) {
        const n = Math.max(r <= 0 ? 0 : Math.ceil(r / step), this.count === 2 ? 1 : 0);                  // a GPS jump never swallows the last count
        if (n < this.count) { this.count = n; this.lastSay = t;
          if (n) { this.flash = { kind: "count", text: String(n), until: t + 6 }; out.say = ["", "One.", "Two.", "Three."][n]; }
          else if (this.target.type === "slalom") { this.turned = { t, h: w.heading }; this.flash = { kind: "pass", text: "PASS", side: this.side, until: t + 1.6 }; }
          else { this.turned = { t, h: w.heading }; this.flash = { kind: "turn", text: "TURN", side: this.side, until: t + 2.4 }; out.say = "Turn. Turn. Turn."; } return out; }
      }
      else if (this.turned === null && this.target.type !== "slalom" && this.min < 25 && dist < 30 && w.heading !== null && Math.abs(rel) > 80 && Math.abs(wrap(w.heading - bearing(this.from, b))) < 60) {        // going past it without a call: better late than silent
        this.count = 0; this.lastSay = t; this.turned = { t, h: w.heading }; this.flash = { kind: "turn", text: "TURN", side: this.side, until: t + 2.4 }; out.say = "Turn. Turn. Turn."; return out;
      }
      const swung = est ? w.heading !== null && Math.abs(wrap(w.heading - bearing(this.from, b))) > 100 : this.turned?.h != null && w.heading !== null && Math.abs(wrap(w.heading - this.turned.h)) > 70, next = this.legs[this.i + 1];
      const missed = next && this.min < 40 && dist > this.min + 8 && gap(w.p, this.q(next)) < dist;
      if ((this.min <= 15 + slack && dist > this.min + 4 + slack / 3) || (swung && this.min < 15 + 2 * slack) || missed) {
        (this.splits ??= []).push(t - this.t0); this.i++; this.from = b; this.min = Infinity; this.count = 4; this.turned = null; this.flash = null; this.said = new Set(); this.offSince = null;
        if (!this.target) { this.done = true; const run = { time: t - this.t0, legs: this.splits }; this.runs.push(run); this.splits = []; out.ran = run; return out; }
        const d = gap(w.p, this.q(this.target)); for (const m of MARKS) if (m > d - 15) this.said.add(m);
        out.say = `${this.isFinish ? "Now for the finish" : "Next buoy"}. ${this.metres(d)}`; this.lastSay = t; return out;
      }
      if (this.count < 4) return out;
    }
    // On the way: the distance at each mark, and a steer whenever the boat has pointed off it for a while.
    const mark = MARKS.find(m => dist <= m && dist > m - 8 && !this.said.has(m)), bad = rel !== null && Math.abs(rel) > 12;
    this.offSince = bad ? this.offSince ?? t : null;
    if (mark && t - this.lastSay > 3) { this.said.add(mark); this.lastSay = t; out.say = `${this.metres(mark)} ${this.spoken(rel)}`.trim(); if (mark === 50 && this.side) out.say += ` The next turn is to ${this.side} side.`; }
    else if (bad && t - this.offSince > 2.5 && t - this.lastSay > 7) { this.lastSay = t; out.say = this.spoken(rel); }
    return out;
  }
  metres(d) { return `${Math.max(10, Math.round(d / 10) * 10)} metres to the ${this.isFinish ? "finish" : "buoy"}.`; }
  spoken(rel) {
    if (rel === null) return ""; const s = rel > 0 ? "bow" : "stroke", a = Math.abs(rel);
    return a <= 7 ? "Straight at it." : a <= 20 ? `Keep going, a touch to ${s} side.` : a <= 100 ? `Keep going, turn more to ${s} side.` : `It's behind you. Turn back to ${s} side.`;
  }
  advice(rel) {
    if (rel === null) return "Row a few strokes to find your heading"; const s = rel > 0 ? "bow" : "stroke", a = Math.abs(rel), h = `${s} side, your ${this.hand(s)}`;
    return a <= 7 ? "Straight at it" : a <= 20 ? `A touch to ${h}` : a <= 100 ? `Turn more to ${h}` : `Behind you. Turn back to ${h}`;
  }
}

/** A practice course and a simulated crew that steers it, a little off line on purpose. */
export function demoCourse(at, head = 60) {
  const p = (d, side = 0) => unproject(at, [d * Math.sin(head * rad) + side * Math.cos(head * rad), d * Math.cos(head * rad) - side * Math.sin(head * rad)]);
  return { buoys: [{ ...p(85, 6), type: "slalom" }, { ...p(170, -6), type: "slalom" }, { ...p(250, 0), type: "turn", side: "stroke" }], finish: p(-2) };
}
/** Desired heading (radians) for the simulator. */
export function steer(nav, sim) {
  const m = nav.target; if (!m || !nav.q) return null; const q = nav.q, me = q(sim), b = q(m), out = (nav.i % 2 ? 1 : -1) * 0.35 * Math.max(0, 1 - Math.abs(gap(me, b) - 55) / 25);
  if (nav.turned && !nav.isFinish && m.type !== "slalom") return sim.head + (nav.side === "bow" ? 1 : -1) * 0.9; return bearing(me, b) * rad + out;
}
