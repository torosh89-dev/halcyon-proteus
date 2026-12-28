// Sensors → strokes, speed and distance.
// Ported from the Proteus unit: src/sensors/stroke_detector.py, gps.py and imu.py.
// Filter constants are expressed as times, so they hold at a phone's ~60 Hz as well as 208 Hz.

class Biquad {
  constructor(kind, fc, fs, q = Math.SQRT1_2) {
    const w = 2 * Math.PI * fc / fs, al = Math.sin(w) / (2 * q), c = Math.cos(w), a0 = 1 + al;
    const s = kind === "low" ? 1 - c : 1 + c;
    this.b0 = s / 2 / a0; this.b1 = (kind === "low" ? s : -s) / a0; this.b2 = this.b0;
    this.a1 = -2 * c / a0; this.a2 = (1 - al) / a0; this.z1 = this.z2 = 0;
  }
  run(x) {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y + this.z2;
    this.z2 = this.b2 * x - this.a2 * y;
    return y;
  }
}

const MAX_RATE = 60, MIN_RATE = 10, THRESH_K = 1.2, SMOOTH = 0.5;
const MOVING_RMS = 0.25;   // m/s²: below this the boat is still, so don't calibrate on noise
const MIN_CHECK = 0.5;     // m/s²: shallowest dip that can be a catch
const CALIBRATE_S = 6;     // seconds of rowing used to find the fore-aft axis and its sign

export class StrokeDetector {
  constructor(fs = 60) {
    this.fs = fs;
    this.hp = [0, 1, 2].map(() => new Biquad("high", 0.05, fs));
    this.lp = [0, 1, 2].map(() => new Biquad("low", Math.min(8, fs / 5), fs));
    this.bias = null; this.n = 0; this.axis = null; this.sign = 0; this.buf = [];
    this.power = [0, 0, 0]; this.rms = 0; this.x = 0;
    this.count = 0; this.rate = NaN; this.lastCatch = null;
    this.resetStroke(); this.prevDecel = 0; this.typical = 0; this.lastPeriod = 0; this.cand = null;
  }
  resetStroke() { this.driveEnd = null; this.peak = 0; this.positive = false; }
  get calibrated() { return this.axis !== null; }

  /** Feed one sample. Returns stroke events (usually none; several when calibration completes). */
  update(t, ax, ay, az) {
    const raw = [ax, ay, az];
    if (!this.bias) this.bias = raw;
    const f = raw.map((v, i) => this.lp[i].run(this.hp[i].run(v - this.bias[i])));
    if (++this.n < this.fs) return [];               // filter start-up transient
    if (this.axis === null) return this.calibrate(t, f);
    return this.step(t, f[this.axis] * this.sign);
  }

  calibrate(t, f) {
    this.power = this.power.map((p, i) => p + (f[i] ** 2 - p) / (1.5 * this.fs));
    if (Math.max(...this.power) < MOVING_RMS ** 2) { this.buf.length = 0; return []; }
    this.buf.push([t, f]);
    if (t - this.buf[0][0] < CALIBRATE_S) return [];
    const energy = [0, 1, 2].map(i => this.buf.reduce((s, [, v]) => s + v[i] ** 2, 0));
    this.axis = energy.indexOf(Math.max(...energy));
    const xs = this.buf.map(([, v]) => v[this.axis]);
    // The catch check is the sharpest peak in the stroke; choose the sign that makes it negative.
    this.sign = Math.max(...xs) > -Math.min(...xs) ? -1 : 1;
    this.rms = Math.sqrt(energy[this.axis] / xs.length);
    const out = this.buf.flatMap(([bt, v]) => this.step(bt, v[this.axis] * this.sign));
    this.buf = [];
    return out;                                      // strokes taken while calibrating still count
  }

  step(t, x) {
    this.x = x;
    this.rms = Math.sqrt(this.rms ** 2 + (x * x - this.rms ** 2) / (2.4 * this.fs));
    let th = Math.min(-THRESH_K * this.rms, -MIN_CHECK);
    if (this.typical) th = Math.min(th, -0.45 * this.typical);
    let gap = 60 / MAX_RATE;
    if (this.lastPeriod) gap = Math.max(gap, Math.min(0.45 * this.lastPeriod, 1.2));
    if (this.lastCatch !== null) {
      if (t - this.lastCatch > 2 * 60 / MIN_RATE) this.typical = 0;   // long stop: allow a light restart
      this.peak = Math.max(this.peak, x);
      if (x > 0.3 * this.rms) this.positive = true;
      else if (this.positive && this.driveEnd === null && x < 0) this.driveEnd = t;
    }
    if (x < th && !(this.lastCatch !== null && t - this.lastCatch < gap)) {
      if (!this.cand || x < this.cand[1]) this.cand = [t, x];
      return [];
    }
    if (this.cand && x > th / 2) {
      const [tc, depth] = this.cand;
      this.cand = null;
      const e = this.onCatch(tc, -depth);
      return e ? [e] : [];
    }
    return [];
  }

  onCatch(tc, decel) {
    const prev = this.lastCatch, driveEnd = this.driveEnd, peak = this.peak;
    this.lastCatch = tc; this.resetStroke();
    this.typical = this.typical ? 0.7 * this.typical + 0.3 * decel : decel;
    const check = this.prevDecel; this.prevDecel = decel;
    if (prev === null) return null;
    const period = tc - prev;
    if (period > 60 / MIN_RATE) { this.rate = NaN; this.lastPeriod = 0; return null; }
    this.lastPeriod = period;
    const r = 60 / period;
    this.rate = Number.isNaN(this.rate) ? r : SMOOTH * r + (1 - SMOOTH) * this.rate;
    const drive = Math.min(Math.max(driveEnd !== null ? driveEnd - prev : period / 3, 0.25), period * 0.8);
    this.count++;
    return { t: tc, start: prev, period, rate: this.rate, drive, recovery: period - drive, ratio: (period - drive) / drive, peak, check };
  }
}

// ---------------------------------------------------------------- GPS

const R = 6371008.8, rad = Math.PI / 180;
export function haversine(a, b, c, d) {
  const s = Math.sin((c - a) * rad / 2) ** 2 + Math.cos(a * rad) * Math.cos(c * rad) * Math.sin((d - b) * rad / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
export const MIN_SPEED = 0.5;
export const splitOf = v => v >= MIN_SPEED ? 500 / v : NaN;

export class SplitTracker {
  constructor(window = 3) { this.window = window; this.buf = []; this.last = null; this.distance = 0; this.speed = 0; this.track = []; }

  /** fix: {t, lat, lon, speed (m/s or null), acc (m)}. `count` false while paused: position only. */
  update(fix, count = true) {
    if (fix.acc > 30) return false;                  // too vague to measure a split from
    const last = this.last, dt = last ? fix.t - last.t : 0;
    if (last && dt <= 0) return false;
    const geo = last ? haversine(last.lat, last.lon, fix.lat, fix.lon) : 0;
    let v = fix.speed;                               // Doppler speed: much steadier than positions
    if (v == null || v < 0 || Number.isNaN(v)) v = last && dt < 10 ? geo / dt : 0;
    if (v > 9) return false;                         // faster than any crew: a glitch
    if (last && count) {
      if (dt <= 5) {
        const step = 0.5 * (v + last.v) * dt;
        if (v >= MIN_SPEED && geo < 3 * step + 2 + fix.acc) this.distance += step;
      } else if (dt < 180 && geo / dt < 7 && geo > fix.acc) this.distance += geo;  // signal gap, e.g. a bridge
    }
    this.last = { ...fix, v };
    this.buf.push([fix.t, v]);
    while (fix.t - this.buf[0][0] > this.window) this.buf.shift();
    this.speed = this.buf.reduce((s, b) => s + b[1], 0) / this.buf.length;
    if (count) this.track.push([+fix.t.toFixed(2), +fix.lat.toFixed(6), +fix.lon.toFixed(6), +this.speed.toFixed(3), +this.distance.toFixed(1)]);
    return true;
  }
  /** Distance carried forward between fixes so the display runs smoothly. */
  distanceAt(t) {
    if (!this.last) return this.distance;
    return this.distance + (this.speed >= MIN_SPEED ? this.speed * Math.min(Math.max(t - this.last.t, 0), 1.2) : 0);
  }
  speedAt(t) {
    for (let i = this.track.length - 1; i >= 0 && i > this.track.length - 40; i--) if (this.track[i][0] <= t) return this.track[i][3];
    return this.speed;
  }
}

// ---------------------------------------------------------------- simulated outing (same signal model as the unit's --sim)

export function boatSurge(p, period, drive) {
  let a = -5.5 * Math.exp(-(((p - 0.06) / 0.06) ** 2));
  if (p > 0.08 && p < drive) a += 3.2 * Math.sin(Math.PI * (p - 0.08) / (drive - 0.08));
  if (p >= drive) { const r = (p - drive) / Math.max(period - drive, 1e-3); a += 0.8 * Math.sin(Math.PI * Math.min(r * 2, 1)) - r; }
  return a;
}

export class Simulator {
  constructor({ fs = 60, seed = 7, noise = 0.35, axis = 1, sign = -1 } = {}) {
    Object.assign(this, { fs, noise, axis, sign, s: seed, t: 0, phase: 0, v: 0, lat: 51.4693, lon: -0.2168, head: 4.9, nextFix: 0, n: 0, goal: 0 });
    this.newStroke(20, 2.2);
  }
  rnd() { this.s = (this.s * 1664525 + 1013904223) >>> 0; return this.s / 4294967296; }
  gauss(sd) { return sd * Math.sqrt(-2 * Math.log(this.rnd() + 1e-12)) * Math.cos(2 * Math.PI * this.rnd()); }
  newStroke(rate, ratio) {
    this.rate = rate + this.gauss(0.3); this.period = 60 / this.rate; this.drive = this.period / (1 + ratio);
    let m = 0; for (let i = 0; i < 200; i++) m += boatSurge(this.period * i / 200, this.period, this.drive);
    this.mean = m / 200;
  }
  move(dt, turn) { this.head += turn; const d = this.v * dt; this.lat += d * Math.cos(this.head) / R / rad; this.lon += d * Math.sin(this.head) / (R * Math.cos(this.lat * rad)) / rad; }
  /** Advance by dt. Set .steer(sim) → heading in radians to follow a course; .onYaw(t, alpha) then acts as the compass. plan() → {rate, ratio, speed}, or rate 0 to rest. */
  run(dt, plan, onImu, onFix) {
    for (this.goal += dt; this.t < this.goal;) {
      const p = plan(this.t), h = 1 / this.fs;
      let a = 0;
      if (p.rate) {
        a = boatSurge(this.phase, this.period, this.drive) - this.mean;
        this.phase += h;
        if (this.phase >= this.period) { this.phase = 0; this.newStroke(p.rate, p.ratio); this.n++; }
      } else this.phase = 0;
      this.v += ((p.rate ? p.speed : 0) - this.v) * h / (p.rate ? 5 : 9);
      const k = [this.gauss(this.noise), this.gauss(this.noise), this.gauss(this.noise)];
      k[this.axis] += this.sign * a;
      this.t += h;
      if (this.steer) { const want = this.steer(this), e = want === null ? 0 : Math.atan2(Math.sin(want - this.head), Math.cos(want - this.head)); this.move(h, Math.max(-0.45 * h, Math.min(0.45 * h, e))); this.onYaw?.(this.t, -this.head / rad); }
      onImu(this.t, ...k);
      if (this.t >= this.nextFix) {
        this.nextFix += 1;
        if (!this.steer) this.move(1, 0.004 * Math.sin(this.t / 95) + 0.0016);      // a gently bending river
        onFix({ t: this.t, lat: this.lat, lon: this.lon, speed: Math.max(0, this.v + this.gauss(0.03)), acc: 4, ...(this.steer && { heading: ((this.head / rad) % 360 + 360) % 360 }) });
      }
    }
  }
}
