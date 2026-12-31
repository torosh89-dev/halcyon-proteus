// The bow eye: tracks, warnings, and what it does when it can't see.
import test from "node:test"; import assert from "node:assert/strict";
import { Lookout, River, REACH, words } from "../js/ahead.js"; import { Session } from "../js/session.js"; import { Simulator } from "../js/signal.js"; import { canLink, eyeURL } from "../js/link.js";
const rad = Math.PI / 180;
/** Row at `speed` past one thing at (x, y) moving (u, v) over the ground; returns what was said, with seconds left to reaching it. */
function pass({ k = "log", x, y, u = 0, v = 0, speed = 4, far = 40, lidar = false, seed = 3, noise = 1, w }) {
  const L = new Lookout(), r = new River(seed), said = []; let t = 0, near = 99;
  while (y > -5 && t < 60) {
    t += 0.1; x += u * 0.1; y += (v - speed) * 0.1; const d = Math.hypot(x, y), b = Math.atan2(x, y) / rad; near = Math.min(near, d); const s = lidar && Math.abs(b) < 1.5 ? 0.3 : 0.15 * d + 0.5;
    L.move(t, speed); L.hear(t, { v: 1, fov: 22, ok: true, c: d < far && Math.abs(b) < 22 && r.rnd() > 0.25 ? [{ b: b + r.gauss(0.4 * noise), r: Math.max(1, d + r.gauss(s * 0.7 * noise)), s, k, p: 0.7, w }] : [] });
    const l = L.tick(t, speed); if (l) said.push({ ...l, t, left: y / (speed - v) });
  }
  return { said, L, near };
}
test("a log dead ahead is called in time, then again as an emergency", () => {
  for (let seed = 1; seed <= 40; seed++) { const { said } = pass({ x: 0.5, y: 60, seed }); assert.ok(said.length >= 2, `seed ${seed}`); assert.ok(said[0].left > 5, `seed ${seed}: ${said[0].left}`); assert.ok(said.some(s => s.level === 2 && s.left > 3), `seed ${seed}`); }
});
test("an oncoming boat is called earlier in metres, because it closes twice as fast", () => {
  for (let seed = 1; seed <= 40; seed++) { const { said } = pass({ k: "boat", x: 0.5, y: 100, v: -4, far: 70, seed }); assert.ok(said[0]?.left > 5, `seed ${seed}: ${said[0]?.left}`); assert.match(said[0].text, /Boat ahead/); }
});
test("things well off to the side are shown but not called", () => {
  let calls = 0; for (let seed = 1; seed <= 40; seed++) calls += pass({ x: 11, y: 60, seed }).said.length > 0; assert.ok(calls <= 2, `${calls} false calls in 40`);
});
test("a boat crossing into our path is called", () => { let n = 0; for (let seed = 1; seed <= 40; seed++) n += pass({ k: "boat", x: 12, y: 45, u: -1.2, far: 60, seed }).said.length > 0; assert.ok(n >= 38, `${n} of 40`); });
test("one-off false sightings never speak", () => {
  const L = new Lookout(), r = new River(9); for (let i = 1; i < 3000; i++) { const t = i / 10; L.hear(t, { v: 1, fov: 22, ok: true, c: r.rnd() < 0.15 ? [{ b: r.rnd() * 40 - 20, r: 5 + r.rnd() * 50, s: 3, k: "object", p: 0.5 }] : [] }); assert.equal(L.tick(t, 4), null); }
});
test("sitting still beside something says nothing", () => {
  const L = new Lookout(); for (let i = 1; i < 300; i++) { const t = i / 10; L.hear(t, { v: 1, fov: 22, ok: true, c: [{ b: 0, r: 8, s: 0.5, k: "buoy", p: 0.8 }] }); assert.equal(L.tick(t, 0), null); }
});
test("sides are the boat's: bow side is starboard", () => {
  const t = b => words({ k: "log", level: 1, bearing: b, range: 22 }); assert.equal(t(10), "Log ahead, 20 metres, bow side. Look round."); assert.equal(t(-10), "Log ahead, 20 metres, stroke side. Look round."); assert.equal(t(1), "Log ahead, 20 metres. Look round.");
});
test("it says so when the eye goes quiet or blind, and never looks live", () => {
  for (const blind of [false, true]) {
    const L = new Lookout(), said = []; assert.equal(L.state, "off");
    for (let i = 1; i < 200; i++) { const t = i / 10; if (t < 5) L.hear(t, { v: 1, ok: true, c: [] }); else if (blind) L.hear(t, { v: 1, ok: false, why: "dark", c: [] }); const w = L.tick(t, 4); if (w) said.push(w.text); }
    assert.equal(L.state, blind ? "blind" : "lost"); assert.deepEqual(said, [blind ? "The bow eye can't see. Look round." : "I've lost the bow eye. Look round."]);
  }
});
test("rubbish on the radio is ignored", () => {
  const L = new Lookout(); for (const m of [null, 5, {}, { v: 2, c: [] }, { v: 1 }]) assert.equal(L.hear(1, m), false);
  L.hear(1, { v: 1, ok: true, c: [{ b: "x", r: 5, s: 1 }, { b: 0, r: -4, s: 1 }, { b: 0, r: 9, s: 0 }, { b: 0, r: 1e9, s: 1 }] }); assert.equal(L.tracks.length, 0);
});
test("a whole simulated row: every hazard in the path is called, over any coaching", () => {
  const sim = new Simulator(), s = new Session(0, { chat: "chatty", eye: true }), r = new River(); let bad = 0;
  for (let i = 0; i < 6000; i++) { sim.run(0.1, () => ({ rate: 22, ratio: 1.2, speed: 4 }), (...a) => s.imu(...a), f => s.fix(f)); const m = r.run(0.1, sim.v); if (m) s.ahead(sim.t, m); s.tick(sim.t); for (const o of r.things) if (o.y > 0 && o.y < 12 && Math.abs(o.x) < REACH && !s.look.worst && s.look.shown.length === 0) bad++; }
  const lines = s.talk.map(x => x.text); assert.ok(lines.filter(x => /ahead/.test(x)).length >= 10); assert.equal(bad, 0); assert.ok(lines.some(x => /rate \d+\./.test(x)), "still coaches in between");
});
test("only the unit can reach the eye, not an https page", () => {
  assert.equal(canLink({ protocol: "https:" }), false); assert.equal(canLink({ protocol: "http:" }), true);
  assert.equal(eyeURL(""), "ws://boweye.local:8765"); assert.equal(eyeURL("10.0.0.9:9000"), "ws://10.0.0.9:9000"); assert.equal(eyeURL("ws://x.local/a"), "ws://x.local:8765");
});
test("a bird never hides a boat or swimmer behind it", () => {
  for (const [k, v, y0] of [["boat", -4, 70], ["person", 0, 40]]) for (let seed = 1; seed <= 20; seed++) {
    const L = new Lookout(), r = new River(seed); let y = y0, t = 0, first = null;
    while (y > 0) { t += 0.1; y += (v - 4) * 0.1; L.hear(t, { v: 1, fov: 22, ok: true, c: [{ b: r.gauss(0.4), r: y + r.gauss(0.08 * y), s: 0.15 * y + 0.5, k, p: 0.7 }, { b: 3 + r.gauss(0.4), r: Math.max(2, Math.min(y - 2, 12) + r.gauss(0.5)), s: 2, k: "bird", p: 0.7 }].filter(c => c.r > 1) }); const w = L.tick(t, 4); if (w) { assert.doesNotMatch(w.text, /Bird/); if (/Boat|Swimmer/.test(w.text)) first ??= y / (4 - v); } }
    assert.ok(first > 5, `${k} seed ${seed}: ${first}`);
  }
});
test("a pod that never answers, or a dead lidar, is spoken once", () => {
  const L = new Lookout(), a = []; for (let i = 0; i < 600; i++) { const w = L.tick(i / 10, 4); if (w) a.push(w.text); } assert.deepEqual(a, ["I can't find the bow eye. Look round."]);
  const M = new Lookout(), b = []; for (let i = 0; i < 600; i++) { M.hear(i / 10, { v: 1, ok: true, c: [], lidar: i < 100 }); const w = M.tick(i / 10, 4); if (w) b.push(w.text); } assert.deepEqual(b, ["The lidar has stopped. Look round."]);
  const N = new Lookout(); for (let i = 0; i < 100; i++) { N.hear(i / 10, { v: 1, ok: true, c: [], lidar: null }); assert.equal(N.tick(i / 10, 4), null); }
});
test("hazards are marked so the app can beep", () => {
  const sim = new Simulator(), s = new Session(0, { eye: true }), r = new River(), kinds = new Set(); for (let i = 0; i < 900; i++) { sim.run(0.1, () => ({ rate: 22, ratio: 2, speed: 4 }), (...a) => s.imu(...a), f => s.fix(f)); const m = r.run(0.1, sim.v); if (m) s.ahead(sim.t, m); s.tick(sim.t); } s.talk.forEach(l => kinds.add(l.kind)); assert.ok(kinds.has("warn") && kinds.has("alarm"));
});
test("with no GPS it assumes a rowing speed, says so once, and still warns in time", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const L = new Lookout(), r = new River(seed), said = []; let first = null, y = 90, t = 0;
    while (y > 0) { t += 0.1; y -= 0.4; L.hear(t, { v: 1, fov: 22, ok: true, c: y < 35 ? [{ b: r.gauss(0.4), r: Math.max(1, y + r.gauss(0.08 * y)), s: 0.15 * y + 0.5, k: "boat", p: 0.7 }] : [] }); const w = L.tick(t, NaN); if (w) { said.push(w.text); if (/Boat/.test(w.text)) first ??= y / 4; } }
    assert.equal(said.filter(x => /GPS/.test(x)).length, 1); assert.ok(first > 6, `seed ${seed}: ${first}`);
  }
  const L = new Lookout(); for (let i = 0; i < 200; i++) { L.hear(i / 10, { v: 1, ok: true, c: [] }); assert.equal(L.tick(i / 10, 0), null); } assert.equal(L.speed, 0);
});
test("rough water and a dead motion sensor are spoken, calm water isn't", () => {
  const run = f => { const L = new Lookout(), a = []; for (let i = 0; i < 600; i++) { L.hear(i / 10, { v: 1, ok: true, c: [], ...f(i) }); const w = L.tick(i / 10, 4); if (w) a.push(w.text); } return a; };
  assert.deepEqual(run(() => ({ level: true, sea: 3 })), []); assert.deepEqual(run(() => ({ level: null, sea: null })), []);
  assert.deepEqual(run(() => ({ level: true, sea: 5 })), ["It's too rough for the bow eye. Look round."]); assert.deepEqual(run(i => ({ level: i < 99, sea: null })), ["The bow eye's motion sensor has stopped. Look round."]);
});
test("fixed dangers in the path are named and called in time", () => {
  for (const [k, name] of [["rock", "Rocks"], ["post", "Post"], ["pier", "Pier"], ["debris", "Debris"], ["hazard", "Hazard"]]) for (let seed = 1; seed <= 20; seed++) {
    const { said } = pass({ k, x: 0.5, y: 60, seed }); assert.ok(said[0]?.left > 5, `${k} seed ${seed}: ${said[0]?.left}`); assert.ok(said[0].text.startsWith(`${name} ahead`), said[0].text); assert.ok(said.some(s => s.level === 2), `${k} seed ${seed}`);
  }
});
test("a weir is called much earlier than anything else", () => {
  for (let seed = 1; seed <= 20; seed++) { const { said } = pass({ k: "weir", x: 3, y: 160, far: 110, w: 15, seed }); assert.ok(said[0]?.left > 18, `seed ${seed}: ${said[0]?.left}`); assert.match(said[0].text, /^Weir ahead/); assert.ok(said.some(s => s.level === 2 && s.left > 9), `seed ${seed}`); }
});
test("a bridge is called but is never an emergency", () => {
  for (let seed = 1; seed <= 20; seed++) { const { said } = pass({ k: "bridge", x: 0, y: 120, far: 80, w: 20, seed }); assert.ok(said.length >= 1, `seed ${seed}`); assert.ok(said.every(s => s.level === 1), `seed ${seed}`); assert.match(said[0].text, /^Bridge ahead/); }
});
test("a boat under a bridge is still called, and called first", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const L = new Lookout(), r = new River(seed); let t = 0, y = 80, first = null;
    while (y > 0) { t += 0.1; y -= 0.8; const c = [["bridge", y + 4, 20], ["boat", y, undefined]].filter(([, d]) => d < 70).map(([k, d, w]) => ({ b: r.gauss(0.4), r: d + r.gauss(0.08 * d), s: 0.15 * d + 0.5, k, p: 0.7, w })); L.hear(t, { v: 1, fov: 22, ok: true, c: r.rnd() > 0.25 ? c : [] }); const l = L.tick(t, 4); if (l && /Boat/.test(l.text)) first ??= y / 8; }
    assert.ok(first > 3.5, `seed ${seed}: ${first}`);
  }
});
test("a pier along the bank is quiet, one that reaches into the path isn't", () => {
  let quiet = 0, calls = 0; for (let seed = 1; seed <= 40; seed++) { quiet += !pass({ k: "pier", x: 11, y: 60, w: 2, seed }).said.length; calls += pass({ k: "pier", x: 9, y: 60, w: 8, seed }).said.length > 0; }
  assert.ok(quiet >= 36, `${quiet} of 40 quiet`); assert.ok(calls >= 38, `${calls} of 40 called`);
});
