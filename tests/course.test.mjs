import test from "node:test";
import assert from "node:assert/strict";
import { Navigator, Heading, demoCourse, inOrder, markBuoy, mightBe, isExact, forToday, addFound, project, unproject, steer } from "../js/course.js";
import { readPose, readStroke, upInView } from "../js/body.js";
import { Simulator } from "../js/signal.js";
import { Session } from "../js/session.js";
import { parse } from "../js/hal.js";

const NOW = Date.now(), at = { lat: 50.7, lon: -1.9 }, put = (x, y) => unproject(at, [x, y]), wrap = a => ((a + 540) % 360 + 360) % 360 - 180;
/** A boat at (x, y), pointing `h` degrees, going 4 m/s. */
function nav(x, y, h, course, cfg) {
  const n = new Navigator(course, cfg);
  for (let k = 5; k >= 0; k--) n.fix({ t: 10 - k, ...put(x - 4 * k * Math.sin(h * Math.PI / 180), y - 4 * k * Math.cos(h * Math.PI / 180)), speed: 4, acc: 4, heading: h });
  return n;
}
test("steering words and the arrow: rowers face backwards, coxes don't", () => {
  const c = { buoys: [put(0, 100)], finish: put(0, 0) };
  const n = nav(0, 0, -30, c); n.tick(10, 7);                       // pointing left of the buoy: come to starboard, bow side
  assert.ok(Math.abs(n.view.dist - 100) < 1); assert.ok(Math.abs(n.view.rel - 30) < 1);
  assert.match(n.view.advice, /bow side, your left/); assert.ok(Math.abs(n.view.arrow + 30) < 1);
  const m = nav(0, 0, 30, c); m.tick(10, 7);                        // pointing right of it: come to port, stroke side, the rower's right
  assert.match(m.view.advice, /stroke side, your right/); assert.ok(Math.abs(m.view.arrow - 30) < 1);
  const k = nav(0, 0, 30, c, { cox: true }); k.tick(10, 7);
  assert.match(k.view.advice, /stroke side, your left/); assert.ok(Math.abs(k.view.arrow + 30) < 1);
});
test("buoys are raced nearest first from the start", () => {
  const a = put(0, 80), b = put(0, 160), c = put(0, 250);
  assert.deepEqual(inOrder({ buoys: [c, a, b], finish: put(0, 0) }), [a, b, c]);
});
test("heading survives any phone mounting", () => {
  for (const mount of [[0, 0], [70, 0], [90, 0], [20, 80], [0, -89]]) {
    const h = new Heading();
    for (let t = 0; t < 5; t += 0.1) { h.turn(t, 40, ...mount); h.track(t, 100, 4); }
    h.turn(5.1, -20, ...mount);                                     // boat swings 60° clockwise
    assert.ok(Math.abs(wrap(h.at(5.1) - 160)) < 1, `${mount} gave ${h.at(5.1)}`);
  }
});
function race({ noise = 0, course, cfg = {} } = {}) {
  const sim = new Simulator({ seed: 11 }); Object.assign(sim, at, { head: 60 * Math.PI / 180 }); course ??= demoCourse(at);
  const lines = [], s = new Session(0, { sim: true, course, ...cfg }, l => lines.push({ ...l, d: s.nav.view?.dist })), flashes = [];
  let ex = 0, ey = 0; sim.steer = x => steer(s.nav, x); sim.onYaw = (t, a) => s.nav.yaw(t, a, 90, 0);
  for (let i = 0; i < 2600 && !s.nav.done; i++) {
    sim.run(0.1, () => ({ rate: 34, ratio: 1.3, speed: 4.2 }), (...a) => s.imu(...a), f => { ex = 0.9 * ex + sim.gauss(noise * 0.44); ey = 0.9 * ey + sim.gauss(noise * 0.44); const q = project(f)({ ...f }); s.fix({ ...f, ...unproject(f, [q[0] + ex, q[1] + ey]) }); });
    s.tick(sim.t); const f = s.nav.flash; if (f && flashes.at(-1)?.text !== f.text) flashes.push({ text: f.text, i: s.nav.i, true: Math.hypot(...project(s.nav.target)(sim)) });
  }
  return { s, lines, flashes };
}
for (const noise of [0, 3]) test(`a whole race, GPS off by ${noise} m`, () => {
  const { s, lines, flashes } = race({ noise }), said = lines.map(l => l.text);
  assert.ok(s.nav.done, "finished"); assert.equal(s.nav.runs.length, 1); assert.equal(s.nav.runs[0].legs.length, 3);
  assert.deepEqual(flashes.map(f => f.text), ["3", "2", "1", "PASS", "3", "2", "1", "PASS", "3", "2", "1", "TURN"]);          // two slalom buoys, then the one to turn round
  for (const f of flashes) if (f.text === "TURN") assert.ok(f.true < 5 + 2 * noise + 2, `turn called ${f.true.toFixed(1)} m out`);
  assert.equal(said.filter(x => x === "Turn. Turn. Turn.").length, 1); assert.ok(said.some(x => /Now for the finish/.test(x))); assert.ok(said.some(x => /^Finished/.test(x)));
});
test("the unit's course talk is saved with the row", () => { const { s } = race(); const r = s.record(); assert.equal(r.runs.length, 1); assert.equal(r.course.buoys.length, 3); });
test("marking and voice", () => {
  assert.deepEqual(parse("Hal, mark the buoy"), { name: "mark", what: "buoy" }); assert.deepEqual(parse("mark boy"), { name: "mark", what: "buoy" }); assert.deepEqual(parse("mark the finish line"), { name: "mark", what: "finish" });
  assert.equal(parse("go again").name, "again"); assert.equal(parse("easy there").name, "stop");
  const s = new Session(0, {}); s.tick(1); assert.equal(s.mark("buoy"), null);
  s.fix({ t: 1, ...at, speed: 0, acc: 4 }); s.mark("buoy"); assert.equal(s.cfg.course.buoys.length, 1);
});

test("untyped buoys are still called as turns", () => {
  const c = demoCourse(at); for (const b of c.buoys) delete b.type; const { flashes } = race({ course: c }); assert.equal(flashes.filter(f => f.text === "TURN").length, 3);
});
test("slalom buoys come before the turn, wherever the start is", () => {
  const a = { ...put(0, 85), type: "slalom" }, b = { ...put(0, 170), type: "slalom" }, c = { ...put(0, 250), type: "turn" };
  assert.deepEqual(inOrder({ buoys: [c, b, a], finish: put(0, 0) }), [a, b, c]); assert.deepEqual(inOrder({ buoys: [a, c, b], finish: put(0, 260) }), [b, a, c]);
});
test("buoys placed from the beach are steered to, but never timed", () => {
  const c = demoCourse(at), q = project(at); c.buoys = c.buoys.map((b, i) => { const [x, y] = q(b); return { ...b, ...put(x + [9, -10, 8][i], y + [-8, 9, 10][i]), est: true, acc: 14 }; });
  const { s, lines, flashes } = race({ course: c }), said = lines.map(l => l.text); assert.ok(s.nav.done, "finished"); assert.equal(flashes.length, 0); assert.ok(!said.some(x => /^Turn\. |^(One|Two|Three)\.$/.test(x))); assert.equal(said.filter(x => /metres to the buoy\. Trust your eyes\./.test(x)).length, 3);
});
test("marking from the boat confirms a beach buoy, then averages", () => {
  const e = { ...put(0, 250), type: "turn", side: "stroke", est: true, acc: 12, seen: 1 }, far = { ...put(0, 85), type: "slalom", est: true, acc: 9, seen: 1 }, c = { id: "x", name: "Boscombe", buoys: [far, e], finish: null };
  const a = markBuoy(c, { ...put(6, 240), acc: 4 }, NOW); assert.equal(a.was, e); assert.equal(a.course.buoys.length, 2); assert.equal(a.buoy.type, "turn"); assert.equal(a.buoy.side, "stroke"); assert.equal(a.buoy.est, undefined); assert.equal(a.buoy.seen, NOW); assert.equal(a.course.name, "Boscombe"); assert.equal(c.buoys[1], e, "the old course is left alone, so Undo works");
  const b = markBuoy(a.course, { ...put(2, 240), acc: 4 }, NOW), p = project(at)(b.buoy); assert.ok(Math.abs(p[0] - 4) < 0.1 && Math.abs(p[1] - 240) < 0.1, `${p}`); assert.equal(markBuoy(b.course, { ...put(60, 170), acc: 4 }).course.buoys.length, 3);
  const again = addFound(b.course, [{ ...put(9, 246), acc: 11, type: "turn" }, { ...put(0, 90), acc: 8, type: "slalom" }], NOW); assert.ok(!again.buoys[0].est); assert.ok(again.buoys[1].est); assert.equal(again.buoys.length, 2);
  const s = new Session(0, { course: structuredClone(c) }), held = s.nav.marks.find(m => m.type === "turn"); s.tick(1); s.fix({ t: 1, ...put(4, 246), speed: 0, acc: 4 }); s.mark("buoy"); assert.equal(s.cfg.course.buoys.length, 2); assert.ok(!held.est, "steering uses it straight away");
});

test("a buoy is only exact on the day it was marked from the boat", () => {
  const DAY = 864e5, today = { ...put(0, 85), seen: NOW }, old = { ...put(0, 170), seen: NOW - 3 * DAY, acc: 4 }, tapped = put(0, 250), c = { buoys: [today, old, tapped], finish: null }, t = forToday(c, NOW);
  assert.deepEqual(c.buoys.map(b => isExact(b, NOW)), [true, false, false]); assert.deepEqual(t.buoys.map(b => !!b.est), [false, true, true]); assert.equal(t.buoys[0], today); assert.ok(t.buoys[1].acc >= 12); assert.ok(!old.est, "the saved course is left alone");
  const m = markBuoy(c, { ...put(8, 170), acc: 4 }, NOW); assert.equal(m.was, old); assert.ok(Math.abs(project(at)(m.buoy)[0] - 8) < 0.1, "an old mark is replaced, not averaged"); assert.equal(markBuoy(c, { ...put(9, 246), acc: 4 }, NOW).was, tapped, "a tap on the map counts too");
});
test("a mark some way from a rough buoy asks which it is", () => {
  const e = { ...put(0, 170), est: true, acc: 10 }, c = { buoys: [e, { ...put(0, 85), seen: NOW }], finish: null }; assert.equal(mightBe(c, put(45, 170), NOW).buoy, e); assert.equal(mightBe(c, put(12, 170), NOW), null); assert.equal(mightBe(c, put(200, 170), NOW), null); assert.equal(mightBe(c, put(3, 85), NOW), null);
  const m = markBuoy(c, { ...put(45, 170), acc: 4 }, NOW, e); assert.equal(m.course.buoys.length, 2); assert.equal(m.was, e);
});
for (const off of [5, 8, 10]) test(`the turn is still called with the buoy ${off} m from where it's marked`, () => {
  for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3, c = { buoys: [{ ...put(off * Math.sin(a), 150 + off * Math.cos(a)), type: "turn", acc: 4 }], finish: put(0, 0) }, n = new Navigator(c, { turnAt: 5 }); let said = 0; for (let t = 0, y = 60; y < 156 && !said; t += 0.25, y += 1) { if (Math.round(t * 4) % 4 === 0) n.fix({ t, ...put(0, y), speed: 4, head: 0, acc: 4 }); if (n.tick(t, 8, 4).say?.startsWith("Turn") || n.flash?.text === "TURN") said = y; } assert.ok(said > 115, `angle ${k * 60}: ${said}`); }
});

// ---- camera: a stick figure rowing, seen from any angle
function figure(u, { early = 0, lean = 0, view = 0, vis = 1 } = {}) {
  const ease = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); }, legs = ease(u / 0.6), body = ease((u - 0.4 + early) / 0.45), arms = ease((u - 0.65) / 0.35);
  const knee = (60 + 115 * legs) / 57.2958, tors = (25 - 45 * body) / 57.2958, elbow = (175 - 100 * arms) / 57.2958, L = 0.45, reach = Math.sqrt(2 * L * L * (1 - Math.cos(knee)));
  const hip = [0, 0, 0], ank = [reach, 0, 0], kn = [reach / 2, Math.sqrt(Math.max(0, L * L - reach * reach / 4)), 0], sh = [0.5 * Math.sin(tors), 0.5 * Math.cos(tors), 0], ll = lean / 57.2958;
  const a = 0.28, el = [sh[0] + a, sh[1] - 0.05, 0], ang = Math.atan2(sh[1] - el[1], sh[0] - el[0]) + elbow, wr = [el[0] + a * Math.cos(ang), el[1] + a * Math.sin(ang), 0];
  const pts = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0 })), v = view / 57.2958;
  for (const [i, p, w] of [[11, sh, .18], [12, sh, -.18], [13, el, .2], [14, el, -.2], [15, wr, .1], [16, wr, -.1], [23, hip, .12], [24, hip, -.12], [25, kn, .12], [26, kn, -.12], [27, ank, .1], [28, ank, -.1]]) {
    const z0 = w + p[1] * Math.tan(ll), [x, y, z] = [p[0], p[1], z0]; pts[i] = { x: x * Math.cos(v) + z * Math.sin(v), y: -y, z: -x * Math.sin(v) + z * Math.cos(v), visibility: vis };
  }
  return pts;
}
const stroke = o => { const f = []; for (let t = 0; t <= 0.9; t += 1 / 15) f.push({ t, ...readPose(figure(t / 0.9, o)) }); return readStroke(f, { start: 0, drive: 0.9 }); };
test("reads the stroke from the camera at any angle", () => {
  const side = stroke({}), front = stroke({ view: 80 });
  assert.equal(side.lean, null); assert.equal(front.torso, null); side.lean = 0; front.torso = -20;       // each angle only from where it can be seen
  for (const r of [side, front]) { assert.ok(r.body > 0.4 && r.body < 0.65, `body ${r.body}`); assert.ok(r.arms > 0.65 && r.arms < 0.9, `arms ${r.arms}`); assert.ok(r.legs > 0.4 && r.legs < 0.65, `legs ${r.legs}`); assert.ok(Math.abs(r.torso + 20) < 4, `torso ${r.torso}`); assert.ok(r.lean < 2); }
  assert.ok(stroke({ early: 0.35 }).body < 0.25); assert.ok(Math.abs(stroke({ lean: 9, view: 90 }).lean - 9) < 2);
});
test("won't guess when the rower isn't clear", () => {
  assert.equal(readPose(figure(0.5, { vis: 0.2 })), null);
  assert.equal(readStroke([{ t: 0.1, none: true }, { t: 0.2, none: true }, { t: 0.3, ...readPose(figure(0.3)) }], { start: 0, drive: 0.9 }), null);
});
test("facing the rower with the feet hidden, only leaning is judged", () => {
  const f = []; for (let t = 0; t <= 0.9; t += 1 / 13) { const p = figure(t / 0.9, { view: 90, lean: 8 }); for (const i of [25, 26, 27, 28]) p[i].visibility = 0.2; f.push({ t, ...readPose(p) }); }
  const r = readStroke(f, { start: 0, drive: 0.9 }); assert.ok(Math.abs(r.lean - 8) < 1.5, `lean ${r.lean}`); assert.equal(r.legs, null); assert.equal(r.body, null);
  const side = figure(0.5); for (const i of [25, 26, 27, 28]) side[i].visibility = 0.2; assert.equal(readPose(side), null);
});
test("up follows the phone", () => {
  assert.deepEqual(upInView([0, 9.8, 0], true).map(x => Math.round(x) || 0), [0, -10, 0]); assert.deepEqual(upInView([0, -9.8, 0], true).map(x => Math.round(x) || 0), [0, -10, 0]);
  assert.ok(upInView([9.8, 0, 0], true, 90)[1] < -9 && Math.abs(upInView([9.8, 0, 0], true, 90)[0]) < 0.1);
});
test("camera faults reach Hal's cues", () => {
  const sim = new Simulator(), said = [], s = new Session(0, { sim: true }, l => said.push(l.text)); let nf = 0;
  for (let i = 0; i < 1200; i++) {
    sim.run(0.1, () => ({ rate: 22, ratio: 2.1, speed: 4 }), (...a) => { s.imu(...a); if (a[0] >= nf) { nf = a[0] + 1 / 12; s.pose(a[0], readPose(figure(sim.phase / sim.drive, { early: 0.38 }))); } }, f => s.fix(f)); s.tick(sim.t);
  }
  const n = s.strokes.filter(x => x.tech).length; assert.ok(n > s.strokes.length * 0.7, `${n} of ${s.strokes.length}`);
  assert.ok(said.some(x => /Legs first|keep the angle|legs are down/.test(x)), said.join(" | "));
});
