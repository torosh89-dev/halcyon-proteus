// One outing: fuses strokes, GPS, the workout and Hal. No DOM here, so tests can drive it.
import { StrokeDetector, SplitTracker, splitOf } from "./signal.js";
import * as H from "./hal.js"; import { Chat, follow } from "./chat.js";
import { Navigator } from "./course.js";
import { readStroke } from "./body.js";

export const amountText = (kind, n) => kind === "distance" ? `${n.toLocaleString("en-GB")} m` : kind === "time" ? (n % 60 ? H.fmtTime(n) : `${n / 60} min`) : `${n} strokes`;
const amountSaid = (kind, n) => kind === "distance" ? `${n} metre` : kind === "time" ? (n % 60 ? H.sayTime(n) : `${n / 60} minute`) : `${n} stroke`;

/** Runs a workout {kind, amount, reps, rest, rate, split, standing}: count-in, calls, rests, results. */
export class Pieces {
  constructor() { this.phase = "idle"; this.results = []; this.w = null; }
  get active() { return this.phase === "active"; }
  request(w) {
    this.w = { reps: 1, rest: 0, ...w }; this.i = 0; this.phase = "pending"; this.count = this.w.standing ? 1 : 3;
    const { reps, kind, amount, rate } = this.w;
    return `${reps > 1 ? `${reps} times ` : ""}${amountSaid(kind, amount)}${reps > 1 ? "" : " piece"}${rate ? ` at ${rate}` : ""}. ${this.w.standing ? "Starting on your first stroke." : "Starting in three strokes."}`;
  }
  begin(s) { this.phase = "active"; this.t0 = s.t; this.d0 = s.dist; this.n0 = s.n; this.said = new Set(); return "Go!"; }
  remaining(s) {
    if (this.phase === "rest") return this.restEnd - s.t;
    if (!this.active) return this.w?.amount ?? 0;
    return this.w.amount - { distance: s.dist - this.d0, time: s.t - this.t0, strokes: s.n - this.n0 }[this.w.kind];
  }
  onCatch(s) {
    if (this.phase !== "pending") return null;
    if (--this.count > 0) return this.count === 2 ? "Two." : "One.";
    return this.begin(s);
  }
  once(k, text) { if (this.said.has(k)) return null; this.said.add(k); return text; }
  /** Returns {call?, result?}. */
  tick(s) {
    const { kind, amount } = this.w ?? {};
    if (this.phase === "rest") {
      const r = this.remaining(s);
      if (r <= 0) { this.i++; return { call: this.begin(s) }; }
      for (const m of [30, 10, 3, 2, 1]) if (r <= m && this.w.rest > m && r > m - 1) return { call: this.once(`r${m}`, m > 9 ? `${m} seconds.` : `${m}.`) };
      return {};
    }
    if (!this.active) return {};
    const rem = this.remaining(s);
    if (rem <= 0) return { result: this.finish(s) };
    if (kind === "distance") {
      for (const m of [1500, 1000, 500, 250, 100]) if (rem <= m && m < amount && rem > m - 40) { const c = this.once(m, m === 100 ? "Last hundred. Everything now!" : `${m} to go.`); if (c) return { call: c }; }
      if (rem <= amount / 2 && amount >= 400 && ![1500, 1000, 500, 250, 100].includes(amount / 2)) return { call: this.once("half", "Halfway. Hold it.") };
    } else if (kind === "time") {
      for (const [m, c] of [[60, "One minute to go."], [30, "Thirty seconds."], [10, "Ten seconds. Go!"]]) if (rem <= m && m < amount && rem > m - 5) { const x = this.once(m, c); if (x) return { call: x }; }
      if (rem <= amount / 2 && amount >= 120) return { call: this.once("half", "Halfway. Hold it.") };
    } else {
      if (rem <= 10 && amount > 10) { const c = this.once("ten", "Last ten."); if (c) return { call: c }; }
      if (rem <= 3) return { call: this.once(`s${rem}`, `${rem}.`) };
    }
    return {};
  }
  finish(s, stopped = false) {
    const dist = s.dist - this.d0, time = s.t - this.t0;
    const r = { rep: this.i + 1, reps: this.w.reps, kind: this.w.kind, amount: this.w.amount, dist, time, from: this.t0, to: s.t, n0: this.n0, stopped, split: dist > 5 ? time / dist * 500 : NaN };
    this.results.push(r);
    if (!stopped && this.i + 1 < this.w.reps) { this.phase = "rest"; this.restEnd = s.t + this.w.rest; this.said = new Set(); }
    else this.phase = "idle";
    return r;
  }
  stop(s) { const r = this.active ? this.finish(s, true) : null; this.phase = "idle"; return r; }
}

/** cfg: {window, chat, callEvery, autoExplain, easyRate, rate, split, sim}. onTalk({el, kind, text}) fires for every line. */
export class Session {
  constructor(t0, cfg = {}, onTalk = () => {}) {
    this.cfg = { window: 3, chat: "normal", callEvery: 30, autoExplain: true, easyRate: 18, ...cfg };
    this.wall = Date.now(); this.t0 = t0; this.now = t0; this.pausedAt = null; this.pausedFor = 0;
    this.det = null; this.rateProbe = []; this.gps = new SplitTracker(this.cfg.window);
    this.strokes = []; this.talk = []; this.laps = []; this.notes = []; this.pieces = new Pieces();
    this.cues = new H.CueEngine(this.cfg.chat); this.findings = []; this.reviews = []; this.explained = {};
    this.rate = this.cfg.rate || null; this.split = this.cfg.split || null; this.focus = null;
    this.deep = []; this.speakingUntil = 0; this.later = []; this.onTalk = onTalk; this.listening = false; this.chat = new Chat(this, this.cfg.history, this.cfg.rnd);
    this.wave = []; this.curves = []; this.shown = 0; this.lastStrokeT = -1e9; this.lastCatchSeen = null; this.lastCall = 0;
    this.nav = this.cfg.course?.buoys?.length ? new Navigator(this.cfg.course, { turnAt: this.cfg.turnAt, cox: this.cfg.cox }) : null; this.frames = [];
  }
  /** Has Hal got more to say in a moment? The microphone stays off until he's finished. */
  get more() { return this.deep.length > 0 || this.later.length > 0; }
  get paused() { return this.pausedAt !== null; }
  get elapsed() { return (this.pausedAt ?? this.now) - this.t0 - this.pausedFor; }
  get distance() { return this.shown; }
  get speed() { return this.now - (this.gps.last?.t ?? -1e9) < 5 ? this.gps.speed : NaN; }
  get last() { return this.strokes.at(-1); }
  get liveRate() { return this.now - this.lastStrokeT < 6 ? this.last.rate : NaN; }
  get resting() { return !this.pieces.active && (this.now - this.lastStrokeT > 5 || this.last.rate < this.cfg.easyRate); }
  get state() { return { t: this.elapsed, dist: this.shown, n: this.strokes.length }; }
  pause() { if (!this.paused) this.pausedAt = this.now; }
  resume() { if (this.paused) { this.pausedFor += this.now - this.pausedAt; this.pausedAt = null; } }

  imu(t, x, y, z) {
    if (!this.det) {                                  // measure the phone's real sample rate first
      this.rateProbe.push(t); if (this.rateProbe.length < 40) return;
      const p = this.rateProbe, fs = (p.length - 1) / (p.at(-1) - p[0]);
      this.det = new StrokeDetector(Math.min(Math.max(Number.isFinite(fs) ? fs : 60, 20), 250)); this.detSince = t;
    }
    const events = this.det.update(t, x, y, z);
    if (this.det.calibrated) { this.wave.push([t, this.det.x]); if (this.wave.length > 1200) this.wave.splice(0, 400); }
    if (this.paused) { this.lastCatchSeen = this.det.lastCatch; return; }
    if (this.det.lastCatch !== this.lastCatchSeen) {
      this.lastCatchSeen = this.det.lastCatch;
      if (t - this.lastCatchSeen < 2) this.say(this.pieces.onCatch({ ...this.state, n: this.strokes.length + events.length }), "call");
    }
    for (const e of events) this.stroke(e);
    // Moving but no catches found: the axis was probably picked while the phone was being handled.
    if (this.gps.speed > 1.8 && t - Math.max(this.det.lastCatch ?? 0, this.detSince) > 18) { this.det = new StrokeDetector(this.det.fs); this.detSince = t; this.wave = []; }
  }
  fix(f) { this.gps.update(f, !this.paused); this.nav?.fix(f); }
  /** What the camera saw in one frame: a reading from body.js, or null if the rower wasn't clear. */
  pose(t, reading) { this.frames.push(reading ? { t, ...reading } : { t, none: true }); if (this.frames.length > 200) this.frames.splice(0, 60); }
  mark(what) {
    const f = this.gps.last, c = this.cfg.course ??= { buoys: [], finish: null }; if (!f || this.now - f.t > 6) { this.say("GPS is weak. Trust your eyes.", "answer"); return null; }
    const p = { lat: f.lat, lon: f.lon }; if (what === "finish") c.finish = p; else c.buoys.push(p); this.say(what === "finish" ? "Finish marked." : "Buoy marked.", "answer"); return c;
  }
  /** One length of the course is done: call it, and be ready to go again. */
  ran(r) { this.say(`Finished. ${H.sayTime(Math.floor(r.time))}.`, "call"); this.nav.runs.at(-1).rate = H.mean(this.strokes.filter(x => x.t >= this.now - r.time).map(x => x.rate)); }

  stroke(e) {
    const v = this.gps.speedAt(e.t), rec = { n: this.strokes.length + 1, t: e.t, el: e.t - this.t0 - this.pausedFor, rate: e.rate, ratio: e.ratio, drive: e.drive, rec: e.recovery, peak: e.peak, check: e.check, split: splitOf(v), dps: v * e.period, dist: this.shown }, tech = this.frames.length ? readStroke(this.frames, e) : null;
    if (tech) rec.tech = tech;
    this.strokes.push(rec); this.lastStrokeT = e.t;
    const w = this.wave.filter(p => p[0] >= e.start - 0.15 && p[0] <= e.t);
    if (w.length > 20) { this.curves.push(Array.from({ length: 64 }, (_, i) => w[Math.min(w.length - 1, Math.round(i / 63 * (w.length - 1)))][1])); if (this.curves.length > 10) this.curves.shift(); }
    this.findings = H.evaluate({ strokes: this.strokes.slice(-20), rate: this.rate, split: this.split, inPiece: this.pieces.active, focus: this.focus });
    const busy = this.now < this.speakingUntil; if (this.listening) return;      // the rower may be talking: coaching waits, course and piece calls don't
    if (this.deep.length && !this.resting) { if (rec.n % 2 === 0 && !busy && !this.pieces.active) this.say(this.deep.shift(), "explain", e.drive); return; }
    if (busy || this.pieces.phase === "pending" || (this.nav && !this.nav.done && (this.nav.count < 4 || this.nav.view?.dist < 60))) return;      // near a buoy, only the course talks
    const cue = this.cues.onStroke(e.t, rec.n, this.findings);
    if (cue) { if (cue.kind === "cue" && H.TOPICS[cue.key]) this.chat.about({ kind: "topic", topic: cue.key }); return this.say(cue.text, cue.kind, e.drive); }
    if (this.cfg.callEvery && !this.nav && !this.pieces.active && rec.n - this.lastCall >= this.cfg.callEvery && Number.isFinite(rec.split)) { this.lastCall = rec.n; this.say(this.numbers(), "call", e.drive); }
  }
  numbers() { const r = this.strokes.slice(-6); return `${H.saySplit(H.median(r.map(x => x.split).filter(Number.isFinite)))}, rate ${Math.round(H.median(r.map(x => x.rate)))}.`; }

  /** Call ~10× a second. */
  tick(t) {
    this.now = t;
    if (this.paused) return;
    this.shown = Math.max(this.shown, this.gps.distanceAt(t));
    if (this.nav) { const d = this.strokes.slice(-4).map(x => x.dps).filter(Number.isFinite), n = this.nav.tick(t, d.length ? H.median(d) : 0); if (n.say) this.say(n.say, "call"); if (n.ran) this.ran(n.ran); }
    const { call, result } = this.pieces.tick(this.state);
    if (call) this.say(call, "call");
    if (result) this.pieceDone(result);
    this.later = this.later.filter(l => { if (l.at > t) return true; this.emit(l.text, l.kind); return false; });
    if (this.resting && !this.pieces.active && t >= this.speakingUntil + 0.4) {
      if (this.deep.length) this.emit(this.deep.shift(), "explain");
      else if (this.cfg.autoExplain && !this.listening && this.strokes.length > 20 && this.pieces.phase === "idle") {
        const f = this.findings.find(x => this.cues.state[x.key]?.times >= 2 && x.area !== "rate" && x.area !== "split");
        if (f && t - (this.explained[f.key] ?? -1e9) > 300) { this.explained[f.key] = t; this.deep = H.explain(f, true); }
      }
    }
  }
  pieceDone(r) {
    const s = this.strokes.slice(r.n0); r.rate = H.mean(s.map(x => x.rate)); r.strokes = s.length; r.review = H.pieceReview(s); this.reviews.push(r.review);
    this.say(`${r.stopped ? "Piece stopped." : "Piece done."} ${Math.round(r.dist)} metres in ${H.sayTime(r.time)}. Average ${H.saySplit(r.split)}${s.length ? `, rate ${Math.round(r.rate)}` : ""}.`, "call");
    this.deep = [...r.review]; if (!r.stopped) this.chat.about({ kind: "piece", back: 0 });
  }
  lap() {
    const p = this.laps.at(-1) ?? { el: 0, dist: 0 }, l = { el: this.elapsed, dist: this.shown }; l.time = l.el - p.el; l.len = l.dist - p.dist; l.split = l.len > 5 ? l.time / l.len * 500 : NaN;
    this.laps.push(l); this.say(`Lap ${this.laps.length}. ${H.sayTime(l.time)}.`, "call"); return l;
  }

  say(text, kind, delay = 0) { if (!text) return; if (delay > 0) this.later.push({ at: this.now + delay, text, kind }); else this.emit(text, kind); }
  emit(text, kind) {
    const line = { el: this.elapsed, t: this.now, kind, text }; this.talk.push(line);
    if (kind !== "you") { this.speakingUntil = this.now + 0.5 + text.split(/\s+/).length * 0.36; if (kind === "call" || kind === "answer") this.cues.note(this.now, this.strokes.length); }
    this.onTalk(line);
  }
  startWorkout(w) { if (w.rate) this.rate = w.rate; if (w.split) this.split = w.split; this.deep = []; const text = this.pieces.request(w); this.say(text, "answer"); }

  /** Something the rower said or tapped. Returns settings the app should apply, if any. */
  hear(text, spoken = false) {
    if (spoken) text = H.mend(text);
    this.emit(text, "you"); this.deep = [];
    const chat = this.chat, f1 = follow(H.tidy(text), chat.ctx), plain = f1 ? null : H.parse(text), re = chat.reply(f1 ?? plain);
    if (f1 || re) chat.missed = false;
    if (re?.piece) { this.startWorkout(re.piece); return {}; }
    if (re?.say) { this.say(re.say, "answer"); return {}; }
    if (re?.deep) { this.deep = re.deep.slice(1); this.say(re.deep[0], "explain"); return {}; }
    const it = plain ?? (re?.again ? { name: re.again } : f1), r = this.strokes.slice(-6), say = x => this.say(x, "answer"), deep = x => { this.deep = x.slice(1); this.say(x[0], "explain"); };
    const f = this.findings.find(x => x.key === chat.ctx?.topic) ?? this.findings.find(x => x.key === this.cues.on) ?? this.findings[0];
    switch (it.name) {
      case "q_split": { const v = r.map(x => x.split).filter(Number.isFinite); const s = v.length ? H.median(v) : splitOf(this.speed); say(Number.isFinite(s) ? chat.split(s) : "No GPS split yet."); break; }
      case "q_rate": say(r.length ? chat.rate(Math.round(H.median(r.map(x => x.rate)))) : "No strokes yet."); break;
      case "q_dist": say(chat.dist(this.shown)); break;
      case "q_time": say(chat.time(this.elapsed)); break;
      case "summary": say(r.length ? `${Math.round(this.shown).toLocaleString("en-GB")} metres in ${H.sayTime(this.elapsed)}. ${this.numbers()}` : "No strokes yet."); break;
      case "technique": { const k = this.findings.find(x => x.area !== "rate" && x.area !== "split")?.key, a = H.report(this.strokes, this.findings); deep(k ? chat.offer(a, k) : a); break; }
      case "explain": f ? deep(H.TOPICS[f.key] ? chat.offer(H.explain(f, this.resting), f.key) : H.explain(f, this.resting)) : say("Nothing to explain right now. Your stroke looks good."); break;
      case "drill": say(H.TOPICS[f?.key]?.drill || "Paddle at light pressure and focus on a long, relaxed stroke."); break;
      case "review": this.reviews.at(-1)?.length ? deep(this.reviews.at(-1)) : say("No finished piece to review yet."); break;
      case "motivate": this.say(H.motivate({ strokes: this.strokes, remaining: this.pieces.active ? { kind: this.pieces.w.kind, rem: this.pieces.remaining(this.state) } : null, split: this.split, dist: this.shown }), "call"); break;
      case "set_rate": this.rate = it.n; say(chat.target("rate", it.n)); break;
      case "set_split": this.split = it.n; say(chat.target("split", it.n)); break;
      case "piece": this.startWorkout({ kind: it.kind, amount: it.amount }); break;
      case "stop": { const p = this.pieces.stop(this.state); p ? this.pieceDone(p) : say("Easy there. Nice work."); break; }
      case "focus": this.focus = it.area; say(`Okay, we'll work on your ${it.area}.`); break;
      case "less": this.cues.level = "quiet"; say("Okay, fewer cues."); break;
      case "more": this.cues.level = "chatty"; say("Okay, more coaching."); break;
      case "q_mark": { const n = this.nav; say(!n ? "No course marked yet." : !n.view?.dist ? "GPS is weak. Trust your eyes." : `${n.metres(n.view.dist)} ${n.spoken(n.view.rel)}`.trim()); break; }
      case "mark": return { course: this.mark(it.what) };
      case "again": if (this.nav) { this.nav.reset(); say("Course ready. Go when you're ready."); } else say("No course marked yet."); break;
      case "mute": return { mute: true };
      case "unmute": say("I'm back."); return { mute: false };
      case "repeat": { const l = this.talk.filter(x => x.kind !== "you").at(-1); say(l?.text ?? "I haven't said anything yet."); break; }
      default: {
        const a = H.answer(it.q, this.strokes, this.findings, this.resting); if (a) { chat.missed = false; deep(chat.offer(a, H.matchTopic(it.q).key)); break; }
        if (spoken && !chat.missed) { chat.missed = true; say(chat.pick("missed")); break; }      // wind and water garble words, so ask once before giving up
        chat.missed = false; this.notes.push(it.q); say(chat.pick("unknown"));
      }
    }
    return {};
  }

  /** Plain JSON for storage. */
  record() {
    const s = this.strokes, r2 = (o, k) => { for (const x of k) o[x] = Number.isFinite(o[x]) ? +o[x].toFixed(3) : null; return o; };
    const active = this.pieces.active ? [...this.pieces.results] : this.pieces.results;
    return summarise({
      id: String(this.wall), date: this.wall, source: this.cfg.sim ? "sim" : "phone", time: this.elapsed, dist: this.shown,
      strokes: s.map(x => r2({ ...x }, ["t", "el", "rate", "ratio", "drive", "rec", "peak", "check", "split", "dps", "dist"])),
      track: this.gps.track.map(p => [+(p[0] - this.t0).toFixed(1), ...p.slice(1)]),
      pieces: active.map(p => r2({ ...p }, ["dist", "time", "split", "rate", "from", "to"])),
      laps: this.laps.map(l => r2({ ...l }, ["el", "dist", "time", "len", "split"])),
      talk: this.talk.map(({ el, t, kind, text }) => ({ el: +el.toFixed(1), kind, text, ...(this.film && { at: +(t - this.film).toFixed(1) }) })), film: !!this.film, notes: this.notes, runs: this.nav?.runs.map(r => ({ time: +r.time.toFixed(1), rate: Number.isFinite(r.rate) ? +r.rate.toFixed(1) : null, legs: r.legs.map(x => +x.toFixed(1)) })) ?? [], course: this.nav ? this.cfg.course : null, targets: { rate: this.rate, split: this.split },
      curve: this.curves.length ? this.curves[0].map((_, i) => +H.mean(this.curves.map(c => c[i])).toFixed(2)) : null,
    });
  }
}

/** Adds averages, 500 m splits and the debrief to a stored session. */
export function summarise(o) {
  const s = o.strokes, rates = s.map(x => x.rate).filter(Number.isFinite), num = k => s.map(x => x[k]).filter(Number.isFinite);
  o.avgRate = H.mean(rates) || null; o.avgRatio = H.mean(num("ratio")) || null; o.avgDps = H.mean(num("dps")) || null;
  o.avgSplit = o.dist > 20 ? o.time / o.dist * 500 : null;
  const pts = o.track?.length > 1 ? null : s.map(x => [x.el, x.dist]);
  // Distance against elapsed time: strokes carry pause-corrected time, so use them.
  const line = [[0, 0], ...(pts ?? s.map(x => [x.el, x.dist])), [o.time, o.dist]];
  const at = d => { for (let i = 1; i < line.length; i++) if (line[i][1] >= d) { const [t0, d0] = line[i - 1], [t1, d1] = line[i]; return d1 > d0 ? t0 + (t1 - t0) * (d - d0) / (d1 - d0) : t1; } return o.time; };
  o.splits = [];
  for (let d = 0; d < o.dist - 20; d += 500) {
    const end = Math.min(d + 500, o.dist), a = at(d), b = at(end), r = s.filter(x => x.el >= a && x.el < b).map(x => x.rate).filter(Number.isFinite);
    o.splits.push({ len: end - d, time: b - a, split: (b - a) / (end - d) * 500, rate: H.mean(r) || null });
  }
  const full = o.splits.filter(x => x.len >= 499); o.best = full.length ? Math.min(...full.map(x => x.split)) : null;
  o.debrief = H.debrief(s);
  return o;
}
