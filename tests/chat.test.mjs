// Conversation: follow-ups, memory, varied wording, and the microphone staying off while Hal talks.
import test from "node:test"; import assert from "node:assert/strict";
import { phrases, catalogue } from "../js/script.js"; import { Session } from "../js/session.js"; import { Simulator } from "../js/signal.js"; import { Ear } from "../js/ear.js"; import { follow } from "../js/chat.js"; import { parse, tidy, TOPICS } from "../js/hal.js";
const have = new Set(catalogue()), DAY = 864e5, WD = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const row = (ago, o = {}) => ({ id: String(ago), date: Date.now() - ago * DAY, source: "phone", dist: 5230, time: 1380, avgSplit: 132, avgRate: 20.2, best: 121, debrief: { good: [], work: [{ title: "Rushing the slide" }] }, ...o });
const rows = [row(1), row(3, { dist: 8000, avgSplit: 128, best: 118, debrief: { good: [], work: [] } }), row(5, { dist: 2000, source: "sim", best: 90 }), row(20, { dist: 12040, avgSplit: 140 })];
function rowed(cfg = {}, secs = 240, w = null) {
  const sim = new Simulator(), s = new Session(0, { history: rows, rnd: () => 0, ...cfg }); s.now = 0; if (w) s.startWorkout(w);
  for (let i = 0; i < secs * 10; i++) { sim.run(0.1, t => s.pieces.phase === "rest" ? { rate: 0 } : ({ rate: 22, ratio: 1.8, speed: 4 + (s.pieces.i ? 0.3 : 0) }), (...a) => s.imu(...a), f => s.fix(f)); s.tick(sim.t); } s.sim = sim; return s;
}
const said = (s, q, spoken) => { const n = s.talk.length; s.hear(q, spoken); const a = s.talk.slice(n).filter(x => x.kind !== "you").map(x => x.text).concat(s.deep); for (const l of a) for (const p of phrases(l)) assert.ok(have.has(p), `no recording for "${p}"`); return a.join(" "); };

test("remembers past rows and follows on", () => {
  const s = rowed();
  assert.equal(said(s, "How was my last row?"), "Last time out. 5,230 metres. Average two 12, rate 20.");
  assert.equal(said(s, "and the rate?"), "Rate 20.");
  assert.equal(said(s, "And the one before?"), "The one before that. 8,000 metres. Average two 8, rate 20.".replace("two 8", "two oh eight"));
  assert.match(said(s, "and the one before that?"), /12,040 metres/); assert.equal(said(s, "the one before"), "That's as far back as I can go.");
  assert.match(said(s, "what's my best 500?"), /^Your best five hundred\. One 58\.$/); assert.match(said(s, "how far have I rowed this week?"), /^In the last seven days\. 1[34],\d+ metres\.$/);
  assert.match(said(s, "Am I faster than last time?"), /^That's \d+ seconds? a five hundred quicker than last time\.$/);
  const d = WD[new Date(rows[1].date).getDay()]; assert.match(said(s, `how did ${d} go?`), /8,000 metres/); assert.match(said(s, `how does this compare with ${d}?`), new RegExp(`(than|as) ${d}`, "i"));
  assert.match(said(s, "what was I working on last time?"), /rushing the slide.*drill/); assert.equal(said(s, "yes please"), TOPICS.rushing.drill); assert.match(said(s, "why?"), /body weight/); assert.match(said(s, "how do I fix that?"), /^The fix: Hands away/);
});
test("no history, no invented answers", () => {
  const s = rowed({ history: [] }); assert.match(said(s, "how was my last row"), /don't have an earlier row/); assert.match(said(s, "what's my best split"), /full five hundred/); assert.match(said(s, "how did that compare with last time"), /don't have an earlier row/); assert.equal(s.chat.greet(), null);
});
test("compares pieces, and repeats one", () => {
  const s = rowed({}, 330, { kind: "distance", amount: 300, reps: 2, rest: 40 }); assert.equal(s.pieces.results.length, 2);
  assert.match(said(s, "was that better than the one before?"), /quicker than the one before/); assert.match(said(s, "and the one before"), /^The one before that\. Average/); said(s, "same again"); assert.equal(s.pieces.phase, "pending"); assert.equal(s.pieces.w.amount, 300);
});
test("different words each time, but short in a piece", () => {
  const s = rowed({ rnd: Math.random }), a = new Set(Array.from({ length: 12 }, () => said(s, "what's my rate?"))); assert.ok(a.size >= 3); let prev; for (let i = 0; i < 30; i++) { const x = said(s, "thanks Hal"); assert.notEqual(x, prev); prev = x; }
  const p = rowed({ rnd: Math.random }, 60, { kind: "distance", amount: 2000 }); assert.ok(p.pieces.active); for (let i = 0; i < 8; i++) assert.match(said(p, "rate?"), /^Rate \d+\.$/);
});
test("a garbled line is asked about once, then saved", () => { const s = rowed(); assert.match(said(s, "wibble frond", true), /missed that/); assert.equal(s.notes.length, 0); assert.match(said(s, "wibble frond", true), /don't know|new one/); assert.deepEqual(s.notes, ["wibble frond"]); });
test("ordinary commands still win", () => {
  for (const [q, n] of [["rate 24", "set_rate"], ["split 1:58", "set_split"], ["give me 500 metres go", "piece"], ["what's my split", "q_split"], ["stop the piece", "stop"], ["best rigging?", "question"], ["how do I get faster than this", "question"], ["mark the buoy", "mark"], ["motivate me", "motivate"], ["go on", "explain"], ["how was that piece?", "review"], ["how can I row better", "question"]]) { assert.equal(follow(tidy(q), null), null, q); assert.equal(parse(q).name, n, q); }
  assert.equal(tidy("Hey Hal, what's my split?"), "what's my split"); assert.equal(tidy("Hey Hal."), "");
});
test("Hal waits while the rower is talking, except for piece calls", () => {
  const s = rowed({ chat: "chatty" }, 30); s.listening = true; const n = s.talk.length; for (let i = 0; i < 900; i++) { s.sim.run(0.1, () => ({ rate: 27, ratio: 1, speed: 4 }), (...a) => s.imu(...a), f => s.fix(f)); s.tick(s.sim.t); } assert.equal(s.talk.length, n);
  s.startWorkout({ kind: "distance", amount: 100 }); for (let i = 0; i < 500; i++) { s.sim.run(0.1, () => ({ rate: 27, ratio: 1, speed: 4 }), (...a) => s.imu(...a), f => s.fix(f)); s.tick(s.sim.t); } assert.ok(s.talk.some(x => /Piece done/.test(x.text)));
});

function rig(o = {}) { const w = { t: 0, mic: false, talk: 0, log: [] }; w.ear = new Ear({ now: () => w.t, start: () => { w.mic = true; w.log.push("on"); }, stop: () => { w.mic = false; w.log.push("off"); }, talking: () => w.t < w.talk, ...o }); w.run = s => { for (let i = 0; i < s * 10; i++) { w.t += 0.1; w.ear.tick(); assert.ok(!(w.mic && w.t < w.talk), "microphone on while Hal talks"); } }; w.speak = s => { w.ear.shut(); assert.equal(w.mic, false); w.talk = w.t + s; }; return w; }
test("the microphone is never on while Hal talks", () => {
  const w = rig(); w.ear.open(); assert.equal(w.mic, true); assert.equal(w.ear.heard("what's my split"), "what's my split"); assert.equal(w.mic, false);
  w.speak(2); assert.equal(w.ear.heard("two oh five rate twenty"), null, "his own words are ignored"); w.run(2.2); assert.equal(w.mic, false, "waits a moment after he stops"); w.run(0.5); assert.equal(w.mic, true, "then listens for a follow-up"); w.run(8); assert.equal(w.mic, false); assert.equal(w.ear.state, "off");
});
test("a call while the rower is speaking closes the microphone, then reopens it", () => { const w = rig(); w.ear.open(); w.run(1); w.speak(1.5); w.run(1.5); assert.equal(w.mic, false); w.run(0.6); assert.equal(w.mic, true); });
test("waits for a longer answer to finish", () => { let more = true; const w = rig({ waiting: () => more }); w.ear.open(); assert.equal(w.mic, false); more = false; w.run(0.5); assert.equal(w.mic, true); });
test("no follow-ups if switched off, no endless retries, and a blocked microphone gives up", () => {
  const a = rig({ follow: () => false }); a.ear.open(); a.ear.heard("rate"); a.run(3); assert.equal(a.mic, false);
  const b = rig(); b.ear.open(); for (let i = 0; i < 6; i++) { b.mic = false; b.ear.dropped(); b.run(0.5); } assert.ok(b.log.filter(x => x === "on").length <= 3); const c = rig({ start: () => false }); c.ear.open(); assert.equal(c.ear.state, "blocked");
});
test("near misses of his name and of rowing words", async () => {
  const { mend } = await import("../js/hal.js"), n = t => { const x = tidy(mend(t)); return (follow(x, null) ?? parse(mend(t))).name; };
  for (const [t, w] of [["Hey how, what's my split?", "q_split"], ["Hey how was my last row?", "row"], ["Hey, how was my last room?", "row"], ["K-How rate 24", "set_rate"], ["Hey hell, late 24.", "set_rate"], ["Hey howl give me a drink", "drill"], ["Hey how far have I gone?", "q_dist"], ["Hey Hal how far have I gone", "q_dist"], ["they are rowing well", "question"], ["how am I doing?", "summary"]]) assert.equal(n(t), w, t);
  assert.equal(mend("wait two minutes"), "wait two minutes"); assert.equal(mend("what's my rate"), "what's my rate");
});
test("the microphone waits for a line held back until the next stroke", () => { const s = rowed({}, 60); s.say("Want a drill for it?", "explain", 0.8); assert.equal(s.more, true); s.tick(s.now + 1); assert.equal(s.more, false); });
