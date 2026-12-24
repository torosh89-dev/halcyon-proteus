// node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { Simulator, StrokeDetector, SplitTracker, haversine } from "../js/signal.js";
import { parse, fmtSplit, saySplit, answer } from "../js/hal.js";
import { Session } from "../js/session.js";
import { toTCX, fromProteusCSV } from "../js/store.js";

function detect(rate, { fs = 60, axis = 0, sign = 1, secs = 90 } = {}) {
  const sim = new Simulator({ fs, axis, sign }), d = new StrokeDetector(fs), ev = [];
  sim.newStroke(rate, 2);
  sim.run(secs, () => ({ rate, ratio: 2, speed: 4 }), (...s) => ev.push(...d.update(...s)), () => {});
  return { ev, sim };
}
for (const rate of [16, 22, 28, 36, 44]) for (const [axis, sign] of [[0, 1], [1, -1], [2, 1]])
  test(`rate ${rate}, axis ${axis}, sign ${sign}`, () => {
    const { ev, sim } = detect(rate, { axis, sign }), got = ev.slice(3).reduce((s, e) => s + e.rate, 0) / (ev.length - 3);
    assert.ok(Math.abs(got - rate) < 0.4, `got ${got}`);
    assert.ok(sim.n - ev.length <= 2, `${ev.length} of ${sim.n} strokes`);   // calibration must not lose strokes
  });
for (const fs of [30, 100]) test(`works at ${fs} Hz`, () => {
  const { ev } = detect(24, { fs }); assert.ok(Math.abs(ev.at(-1).rate - 24) < 1);
});
test("a still boat makes no strokes", () => {
  const sim = new Simulator(), d = new StrokeDetector(60); let n = 0;
  sim.run(120, () => ({ rate: 0 }), (...s) => { n += d.update(...s).length; }, () => {}); assert.equal(n, 0);
});

test("GPS: distance, split, glitches and gaps", () => {
  const g = new SplitTracker(); const lat = m => 51 + m / 111194.9;
  for (let t = 0; t <= 125; t++) g.update({ t, lat: lat(4 * t), lon: 0, speed: 4, acc: 5 });
  assert.ok(Math.abs(g.distance - 500) < 1); assert.ok(Math.abs(500 / g.speed - 125) < 0.01);
  assert.equal(g.update({ t: 126, lat: lat(504), lon: 0, speed: 40, acc: 5 }), false);
  assert.equal(g.update({ t: 127, lat: lat(508), lon: 0, speed: 4, acc: 80 }), false);
  g.update({ t: 156, lat: lat(624), lon: 0, speed: 4, acc: 5 });
  assert.ok(Math.abs(g.distance - 624) < 2, String(g.distance));
  assert.ok(Math.abs(haversine(51, 0, lat(100), 0) - 100) < 0.1);
});

test("formatting", () => {
  assert.equal(fmtSplit(125), "2:05.0"); assert.equal(fmtSplit(119.97), "2:00.0"); assert.equal(fmtSplit(NaN), "-:--.-");
  assert.equal(saySplit(125), "two oh five"); assert.equal(saySplit(118), "one 58"); assert.equal(saySplit(120), "two flat");
});
test("understands the rower", () => {
  const c = {
    "Hey Hal, what's my split?": { name: "q_split" }, "target split two oh five": { name: "set_split", n: 125 }, "split 1:58": { name: "set_split", n: 118 },
    "rate twenty four": { name: "set_rate", n: 24 }, "five hundred metre piece": { name: "piece", kind: "distance", amount: 500 }, "2k piece": { name: "piece", kind: "distance", amount: 2000 },
    "three minute piece": { name: "piece", kind: "time", amount: 180 }, "twenty strokes": { name: "piece", kind: "strokes", amount: 20 }, "why?": { name: "explain" },
    "talk less": { name: "less" }, "I'm dying": { name: "motivate" }, "how's my technique?": { name: "technique" }, "unmute": { name: "unmute" }, "focus on the catch": { name: "focus", area: "catch" },
  };
  for (const [q, want] of Object.entries(c)) assert.deepEqual(parse(q), want, q);
  assert.equal(parse("why does the boat check so much at the catch?").name, "question");
  assert.equal(parse("how do I get more distance per stroke?").name, "question");
  assert.match(answer("why does the boat check so much at the catch?")[0], /boat checks/);
  assert.equal(answer("what's the best rigging for a single scull?"), null);
});

function outing(workout, secs, plan, cfg = {}) {
  const sim = new Simulator(), s = new Session(0, { sim: true, ...cfg });
  s.now = 0; if (workout) s.startWorkout(workout);
  for (let t = 0; t < secs; t += 0.1) { sim.run(0.1, () => plan(s), (...a) => s.imu(...a), f => s.fix(f)); s.tick(sim.t); }
  return s;
}
test("intervals: count-in, calls, rests, results", () => {
  const s = outing({ kind: "distance", amount: 500, reps: 3, rest: 60 }, 640, x => x.pieces.phase === "rest" ? { rate: 0 } : { rate: 26, ratio: 1.9, speed: 4.2 });
  const said = s.talk.map(x => x.text);
  for (const x of ["Two.", "One.", "Go!", "250 to go.", "Last hundred. Everything now!", "10 seconds."]) assert.ok(said.includes(x), x);
  assert.equal(s.pieces.results.length, 3);
  for (const r of s.pieces.results) { assert.ok(Math.abs(r.dist - 500) < 3); assert.ok(r.rate > 24 && r.rate < 28, String(r.rate)); }
  const r = s.record(); assert.ok(Math.abs(r.splits.reduce((a, x) => a + x.time, 0) - r.time) < 1); assert.equal(JSON.stringify(r).includes("NaN"), false);
});
test("standing start begins on the first stroke", () => {
  const s = outing({ kind: "time", amount: 60, standing: true }, 90, () => ({ rate: 30, ratio: 1.6, speed: 4.5 }));
  assert.equal(s.pieces.results.length, 1); assert.ok(Math.abs(s.pieces.results[0].time - 60) < 0.3); assert.ok(!s.talk.some(x => x.text === "Two."));
});
test("a rushed slide gets coached, a good one doesn't", () => {
  const bad = outing(null, 120, () => ({ rate: 20, ratio: 1.0, speed: 3.8 })), good = outing(null, 120, () => ({ rate: 20, ratio: 2.4, speed: 3.8 }));
  assert.ok(bad.talk.some(x => /slide|recovery|Hands away/.test(x.text))); assert.ok(!good.talk.some(x => x.kind === "cue"), JSON.stringify(good.talk));
  assert.equal(bad.record().debrief.work[0].title, "Rushing the slide");
});
test("pause stops the clock and the metres", () => {
  const sim = new Simulator(), s = new Session(0); const go = n => { for (let i = 0; i < n * 10; i++) { sim.run(0.1, () => ({ rate: 22, ratio: 2, speed: 4 }), (...a) => s.imu(...a), f => s.fix(f)); s.tick(sim.t); } };
  go(60); s.pause(); const d = s.distance, e = s.elapsed, n = s.strokes.length; go(30); assert.equal(s.distance, d); assert.equal(s.elapsed, e); assert.equal(s.strokes.length, n);
  s.resume(); go(30); assert.ok(Math.abs(s.elapsed - 90) < 0.5); assert.ok(s.distance > d + 100 && s.distance < d + 135, `${s.distance - d}`);
});
test("pausing holds the piece clock", () => {
  const sim = new Simulator(), s = new Session(0); s.startWorkout({ kind: "time", amount: 60, standing: true });
  const go = n => { for (let i = 0; i < n * 10; i++) { sim.run(0.1, () => ({ rate: 24, ratio: 2, speed: 4 }), (...a) => s.imu(...a), f => s.fix(f)); s.tick(sim.t); } };
  go(30); const left = s.pieces.remaining(s.state); s.pause(); go(60); assert.equal(s.pieces.remaining(s.state), left); s.resume(); go(80); assert.equal(s.pieces.results.length, 1); assert.ok(Math.abs(s.pieces.results[0].time - 60) < 0.3);
});
test("TCX export is well formed", () => {
  const x = toTCX(outing(null, 60, () => ({ rate: 22, ratio: 2, speed: 4 })).record());
  assert.match(x, /<TrainingCenterDatabase/); assert.ok((x.match(/<Trackpoint>/g) || []).length > 50); assert.match(x, /<Cadence>2[123]<\/Cadence>/); assert.ok(!/NaN|undefined|null/.test(x));
});
const csv = "../../../../Halcyon-Proteus/data/sessions/sim_20261220_171754/strokes.csv", file = new URL(csv, import.meta.url);
test("imports a real strokes.csv from the unit", { skip: !existsSync(file) }, () => {
  const r = fromProteusCSV(readFileSync(file, "utf8"), 1);
  assert.equal(r.strokes.length, 96); assert.ok(Math.abs(r.dist - 1160) < 3); assert.equal(r.debrief.work[0].title, "Bending the arms early");
});
