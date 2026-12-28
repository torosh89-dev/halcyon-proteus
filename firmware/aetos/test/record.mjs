// Runs whole outings through the phone app's own code and writes down every input and output, for parity.cpp to replay.
import { writeFileSync } from "node:fs";
import { Session } from "../../../js/session.js";
import { Simulator } from "../../../js/signal.js";
import { demoCourse, steer, project, unproject } from "../../../js/course.js";
import { phrases, catalogue } from "../../../js/script.js";
import * as H from "../../../js/hal.js";

const out = [], n = x => x === undefined || x === null || Number.isNaN(x) ? "nan" : String(x), w = (...a) => out.push(a.join(" "));
const ASK = { "what's my split?": 0, "what's my rate?": 1, "how far have I gone?": 2, "how long have I been going?": 3, status: 4, "how's my technique?": 5, "why?": 6, "give me a drill": 7, "how was that piece?": 8, "motivate me": 9, "stop the piece": 10, "talk less": 11, "talk more": 12, "how far to the buoy?": 13, "go again": 16, repeat: 17 };
const KIND = { distance: 1, time: 2, strokes: 3 }, SIDE = { stroke: 1, bow: 2 };
let lines = 0, strokes = 0;

function outing({ name, cfg = {}, work, steps, plan, at, head, noise = 0, asks = [], every = 400, pauses = [], laps = 0, seed = 7 }) {
  const c = { window: 3, chat: "normal", callEvery: 30, autoExplain: true, rate: 0, split: 0, turnAt: 5, cox: false, ...cfg };
  w("N", name.replaceAll(" ", "-"), c.window, { quiet: 0, normal: 1, chatty: 2 }[c.chat], c.callEvery, +c.autoExplain, c.rate, c.split, c.turnAt, +c.cox);
  if (c.course) { for (const b of c.course.buoys) w("B", b.lat, b.lon, SIDE[b.side] ?? 0); if (c.course.finish) w("E", c.course.finish.lat, c.course.finish.lon); }
  w("G");
  const sim = new Simulator({ seed }), s = new Session(0, c, l => { if (l.kind !== "you") { w("L", l.kind, l.text); lines++; } }); if (at) Object.assign(sim, at, { head: head * Math.PI / 180 });
  if (work) { w("W", KIND[work.kind], work.amount, work.reps ?? 1, work.rest ?? 0, work.rate ?? 0, work.split ?? 0, +!!work.standing); s.startWorkout(work); }
  const st = s.stroke.bind(s); s.stroke = e => { st(e); const r = s.last; w("S", r.n, ...["t", "el", "rate", "split", "dist", "dps", "drive", "rec", "ratio", "peak", "check"].map(k => n(r[k]))); strokes++; };
  let ex = 0, ey = 0, k = 0;
  if (c.course) { sim.steer = x => steer(s.nav, x); sim.onYaw = (t, a) => { s.nav.yaw(t, a, 90, 0); w("Y", t, s.nav.head.yaw); }; }
  for (let i = 0; i < steps; i++) {
    sim.run(0.1, t => plan(t, s), (t, ...a) => { w("I", t, ...a); s.imu(t, ...a); }, f => {
      if (noise) { ex = 0.9 * ex + sim.gauss(noise * 0.44); ey = 0.9 * ey + sim.gauss(noise * 0.44); const q = project(f)({ ...f }); f = { ...f, ...unproject(f, [q[0] + ex, q[1] + ey]) }; }
      w("F", f.t, f.lat, f.lon, n(f.speed), f.acc, n(f.heading), 0); s.fix(f);
    });
    w("T", sim.t); s.tick(sim.t); if (s.nav) { const v = s.nav.view; w("V", n(v?.dist), n(v?.arrow), s.nav.i, +s.nav.done, s.nav.flash?.text ?? "-"); }
    if (asks.length && i % every === every - 1) { const q = asks[k++ % asks.length]; w("A", ASK[q]); s.hear(q); if (s.nav && q === "go again") k = 0; }
    if (laps && i % laps === laps - 1) { w("P", "lap"); s.lap(); }
    for (const [a, b] of pauses) { if (i === a) { w("P", "pause"); s.pause(); } if (i === b) { w("P", "resume"); s.resume(); } }
  }
  w("X", n(s.distance), n(s.elapsed)); for (const r of s.nav?.runs ?? []) w("R", r.time, n(r.rate), ...r.legs);
  const d = H.debrief(s.strokes); for (const g of d.good) w("D", g); for (const x of d.work) w("D", `${x.title}|${x.evidence}|${x.fix}|${x.drill ?? ""}`); w("Z");
}
const mixed = (t, s) => s.pieces.phase === "rest" ? { rate: 0 } : { rate: t % 200 < 100 ? 20 : 27, ratio: t % 160 < 80 ? 1.2 : 2.2, speed: 4 + Math.sin(t / 60) * 0.4 };
const asks = Object.keys(ASK), at = { lat: 51.4693, lon: -0.2168 };
outing({ name: "steady outing with pauses", steps: 7000, plan: t => t % 300 > 270 ? { rate: 0 } : { rate: 20, ratio: 2, speed: 3.9 }, pauses: [[2000, 2300], [5000, 5100]], laps: 2500 });
outing({ name: "rushed and chatty", cfg: { chat: "chatty", rate: 24, split: 118 }, steps: 7000, plan: mixed, asks, every: 300 });
outing({ name: "three 500s", cfg: { chat: "chatty" }, work: { kind: "distance", amount: 500, reps: 3, rest: 60 }, steps: 7000, plan: mixed, asks });
outing({ name: "timed pieces", work: { kind: "time", amount: 240, reps: 2, rest: 90, rate: 26, split: 118 }, steps: 8000, plan: mixed, seed: 3 });
outing({ name: "racing starts", cfg: { chat: "quiet" }, work: { kind: "strokes", amount: 20, reps: 3, rest: 30, standing: true }, steps: 3000, plan: mixed, seed: 4 });
outing({ name: "beach race", cfg: { course: demoCourse(at) }, at, head: 60, steps: 2600, seed: 11, plan: () => ({ rate: 34, ratio: 1.3, speed: 4.2 }), asks: ["how far to the buoy?"], every: 170 });
outing({ name: "beach race with a poor GPS and a cox", cfg: { course: demoCourse(at), cox: true, turnAt: 8 }, at, head: 60, noise: 3, steps: 2600, seed: 12, plan: () => ({ rate: 32, ratio: 1.4, speed: 4 }) });
for (const h of [0, 95, 200, 290]) outing({ name: `course heading ${h}`, cfg: { course: demoCourse(at, h) }, at, head: h, noise: 1.5, steps: 2000, seed: 20 + h, plan: () => ({ rate: 30, ratio: 1.5, speed: 3.8 }) });

// Every line in the app's script, broken into the recorded phrases, plus the clips that exist.
const seen = new Set(out.filter(x => x[0] === "L").map(x => x.split(" ").slice(2).join(" ")));
for (const t of [...seen, ...Object.values(H.TOPICS).flatMap(t => [...t.why, `The fix: ${t.fix}`, t.drill].filter(Boolean)), "4 times 500 metre at 28. Starting in three strokes.", "20 stroke piece. Starting on your first stroke.", "1 minute piece at 30. Starting in three strokes.", "95 seconds left. Empty the tank!", "3 times 1 minute 30. Starting in three strokes.", "12,340 metres done. Every stroke's money in the bank.", "Rate 23.5 against a target of 26."]) { w("Q", t); w("K", phrases(t).join("|")); }
writeFileSync(process.argv[2], out.join("\n") + "\n"); console.log(`Recorded ${strokes} strokes and ${lines} lines from the app`);
