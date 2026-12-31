// The side crews: who's ahead, who's gaining, and what Hal says about it.
import test from "node:test"; import assert from "node:assert/strict";
import { Crews, Race, words } from "../js/sides.js"; import { Session } from "../js/session.js"; import { Simulator } from "../js/signal.js"; import { phrases, catalogue } from "../js/script.js"; import { parse } from "../js/hal.js";
const deg = 180 / Math.PI;
/** A crew at gap(t) metres, seen cleanly in a lane `lane` metres away. */
function row(gap, { side = "bow", secs = 40, lane = 12.5, length = 8.2, cfg = {}, drop = () => false, extra = [] } = {}) {
  const c = new Crews({ length, lane: 12.5, ...cfg }), said = [];
  for (let i = 1; i <= secs * 10; i++) { const t = i / 10; if (i % 5 === 0 && !drop(t)) { const [a, b] = [-1, 1].map(s => Math.atan((gap(t) + s * length / 2) / lane) * deg); c.hear(t, { v: 1, side, ok: true, why: null, c: [{ a: Math.max(a, -59), b: Math.min(b, 59), ca: +(a < -59), cb: +(b > 59), p: .8 }, ...extra] }); } const w = c.tick(t); if (w) said.push({ ...w, t }); }
  return { c, said, crew: c[side] };
}
test("ahead, level and behind are told apart, and measured", () => {
  for (const g of [-12, -6, -3, 0, 3, 6, 12]) { const { crew } = row(() => g); assert.equal(crew.where, g > 1 ? "ahead" : g < -1 ? "behind" : "level", `${g} m`); assert.ok(Math.abs(crew.gap - g) < 0.5, `${g} read as ${crew.gap}`); }
});
test("the lane doesn't have to be exactly as wide as it was told", () => { for (const lane of [10.5, 15]) assert.ok(Math.abs(row(() => 5, { lane }).crew.gap - 5) < 0.6); });
test("gaining and dropping back, ahead of us and behind us", () => {
  const say = (y, v) => row(t => y + v * t).said.at(-1).text;
  assert.match(say(-14, .25), /behind you, gaining on you\./); assert.match(say(3, .25), /ahead of you, pulling away\./); assert.match(say(14, -.25), /ahead of you, you're closing on them\./); assert.match(say(-3, -.25), /behind you, dropping back\./); assert.match(say(4, 0), /holding\./);
});
test("a crew half out of the picture is still placed", () => { const { crew } = row(() => 18.5); assert.equal(crew.where, "ahead"); assert.ok(Math.abs(crew.gap - 18.5) < 2.5, `${crew.gap}`); });
test("a crew two lanes over is ignored", () => { const far = [{ a: -30, b: -21, ca: 0, cb: 0, p: .9 }]; assert.ok(Math.abs(row(() => 4, { extra: far }).crew.gap - 4) < .5); });
test("when the camera stops, Hal says so once and stops placing crews", () => {
  const { said, crew } = row(() => 4, { secs: 60, drop: t => t > 25 }); assert.equal(said.filter(s => /can't see/.test(s.text)).length, 1); assert.ok(!crew.certain); assert.ok(!said.some(s => s.t > 26 && s.side));
});
test("bad messages are ignored", () => { const c = new Crews(); for (const m of [null, {}, { v: 2, side: "bow", c: [] }, { v: 1, side: "top", c: [] }, { v: 1, side: "bow", ok: true, c: "x" }]) assert.equal(c.hear(1, m), false); c.hear(1, { v: 1, side: "bow", ok: true, c: [{ a: null, b: 3 }, { a: 5, b: 1 }, { a: 80, b: 95 }] }); assert.equal(c.bow.gaps.length, 0); });
test("at least 95% of what Hal says in unseen simulated races is true", () => {
  let n = 0, right = 0; for (let seed = 900001; seed <= 900120; seed++) { const r = new Race(seed), c = new Crews(); for (let i = 0; i < 1200; i++) { for (const m of r.run(.1)) c.hear(r.t, m); const w = c.tick(r.t); if (!w?.side) continue; const q = r.truth(w.side); n++; right += (w.where === "ahead" ? q.gap > 0 : w.where === "behind" ? q.gap < 0 : Math.abs(q.gap) < 2.05) && (w.move === "gain" ? q.v > 0 : w.move === "back" ? q.v < 0 : Math.abs(q.v) < .2); } }
  assert.ok(n > 300, `only ${n} calls`); assert.ok(right / n >= .95, `${(100 * right / n).toFixed(1)}% of ${n}`);
});
test("every line has recorded phrases", () => {
  const have = new Set(catalogue()), c = new Crews(); for (const side of ["bow", "stroke"]) for (const where of ["ahead", "level", "behind"]) for (const move of ["gain", "hold", "back", null]) for (let gap = .5; gap < 30; gap += .7) { const t = words(Object.assign(c[side], { where, move, gap })); assert.deepEqual(phrases(t).filter(p => !have.has(p)), [], t); }
});
test("in a whole outing, and when asked", () => {
  const sim = new Simulator(), s = new Session(0, { sides: true }), race = new Race(4); s.now = 0;
  for (let i = 0; i < 1800; i++) { sim.run(.1, () => ({ rate: 30, ratio: 1.6, speed: 4.4 }), (...a) => s.imu(...a), f => s.fix(f)); for (const m of race.run(.1)) s.beside(sim.t, m); s.tick(sim.t); }
  assert.ok(s.talk.some(l => /side crew,/.test(l.text))); s.hear("Where are the other crews?"); assert.match(s.talk.at(-1).text, /side crew|can't see/); const off = new Session(0, {}); off.hear("am I winning"); assert.equal(off.talk.at(-1).text, "The side cameras are off.");
  for (const q of ["how am I doing", "how far is the buoy", "how is the boat running"]) assert.notEqual(parse(q).name, "q_crews");
});
