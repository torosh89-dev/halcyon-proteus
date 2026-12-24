// Every line Hal can speak on the water must be made of recorded phrases.
import test from "node:test"; import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { phrases, catalogue, reading } from "../js/script.js"; import * as H from "../js/hal.js"; import { Session, Pieces } from "../js/session.js"; import { Simulator } from "../js/signal.js";
const have = new Set(catalogue()), missing = t => phrases(t).filter(p => !have.has(p)), ok = t => assert.deepEqual(missing(t), [], t);
test("phrasing", () => {
  assert.deepEqual(phrases("Two oh five, rate 24."), ["two oh five,", "rate 24."]);
  assert.deepEqual(phrases("Piece done. 503 metres in 2 minutes 9. Average two oh eight, rate 23."), ["piece done.", "500 metres,", "2 minutes,", "9.", "average two oh eight,", "rate 23."]);
  assert.deepEqual(phrases("1,287 metres."), ["1 thousand", "290 metres."]); assert.equal(reading("two 58, "), "Two fifty-eight, "); assert.equal(reading("aim for about 2.1."), "Aim for about two point one.");
});
test("numbers across the whole range", () => {
  for (let s = 80; s <= 300; s++) for (const r of [10, 24, 60]) ok(`${H.saySplit(s)}, rate ${r}.`);
  for (let d = 0; d < 42000; d += 37) { ok(`${d.toLocaleString("en-GB")} metres.`); ok(`${d} metres to go. This is where it counts.`); }
  for (let t = 1; t < 10800; t += 7) ok(`500 metres in ${H.sayTime(t)}.`); for (let t = 1; t < 3600; t += 7) ok(`${t} seconds left. Empty the tank!`);
});
test("every workout announcement", () => {
  for (const standing of [true, false]) for (const reps of [1, 2, 20]) for (const rate of [0, 24]) for (const [kind, a] of [["distance", [100, 750, 2000, 21097]], ["time", [20, 60, 90, 240, 3600]], ["strokes", [5, 20, 100]]]) for (const amount of a) ok(new Pieces().request({ kind, amount, reps, rate, standing }));
});
test("cues and explanations from the coaching rules", () => {
  for (const rate of [16, 20, 28, 40]) for (const ratio of [0.6, 1.1, 1.6, 2.4]) for (const wob of [0, 3]) for (const fade of [0, 6]) for (const inPiece of [true, false]) {
    const strokes = Array.from({ length: 20 }, (_, i) => ({ rate: rate + (i % 2 ? wob : -wob), ratio: ratio - i * 0.01, split: 120 + i / 20 * fade, dps: 10 - i * 0.05 }));
    const f = H.evaluate({ strokes, rate: 24, split: 112, inPiece }); for (const x of f) { x.cues.forEach(ok); H.explain(x, true).forEach(ok); }
    H.report(strokes, f).forEach(ok); H.pieceReview(strokes).forEach(ok); for (const q of ["rate", "boat check", "rushing", "breathing"]) (H.answer(q, strokes, f) ?? []).forEach(ok);
    for (const remaining of [null, { kind: "distance", rem: 340 }, { kind: "time", rem: 95 }, { kind: "strokes", rem: 7 }]) for (const split of [0, 119, 121, 122]) ok(H.motivate({ strokes, remaining, split, dist: 1234 }));
  }
});
test("whole outings, with questions", () => {
  const ask = ["what's my split?", "what's my rate?", "how far have I gone?", "how long have I been going?", "status", "how's my technique?", "why?", "give me a drill", "how was that piece?", "motivate me", "rate 26", "split 1:58", "talk more", "focus on the catch", "repeat", "why does the boat check?", "best rigging?", "unmute", "stop the piece"];
  for (const w of [{ kind: "distance", amount: 500, reps: 3, rest: 60 }, { kind: "time", amount: 240, reps: 2, rest: 90, rate: 26, split: 118 }, { kind: "strokes", amount: 20, reps: 3, rest: 30, standing: true }, null]) {
    const sim = new Simulator(), s = new Session(0, { chat: "chatty" }); s.now = 0; if (w) s.startWorkout(w); let k = 0;
    for (let i = 0; i < 9000; i++) { sim.run(0.1, t => s.pieces.phase === "rest" ? { rate: 0 } : { rate: t % 200 < 100 ? 20 : 27, ratio: t % 160 < 80 ? 1.2 : 2.2, speed: 4 + Math.sin(t / 60) * 0.4 }, (...a) => s.imu(...a), f => s.fix(f)); s.tick(sim.t); if (i % 400 === 399) s.hear(ask[k++ % ask.length]); if (i % 3000 === 2999) s.lap(); }
    const lines = s.talk.filter(x => x.kind !== "you").map(x => x.text); assert.ok(lines.length > 30); lines.forEach(ok);
  }
});
test("the recordings match the script", { skip: !existsSync(new URL("../voice/hal.json", import.meta.url)) && "not recorded yet" }, () => {
  const idx = JSON.parse(readFileSync(new URL("../voice/hal.json", import.meta.url))), bin = readFileSync(new URL("../voice/hal.bin", import.meta.url)); assert.equal(bin.length, idx.size);
  assert.deepEqual([...have].filter(p => !idx.clips[p]), [], "phrases without a recording");
  for (const [p, [at, n]] of Object.entries(idx.clips)) assert.ok(n > 700 && at + n <= bin.length && bin[at] === 0xff && (bin[at + 1] & 0xe0) === 0xe0, `bad clip: ${p}`);
});
