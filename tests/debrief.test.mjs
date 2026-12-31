import test from "node:test";
import assert from "node:assert/strict";
import { Debrief, Reminders, brief, command, isComment, tidyNotes, understand } from "../js/debrief.js";
import { DEBRIEF_VOCAB, VOCAB, clean } from "../js/hear.js";
import { Session } from "../js/session.js";
import { Simulator } from "../js/signal.js";

const T = { m: 2000, s: 480, st: 240 }, bad = t => understand(t, T).bad.map(x => x.key + (x.when ? `@${x.when}` : "")).join(" "), N = (key, x) => ({ key, times: 1, good: 0, first: 1, last: 1, ...x });

test("understands what a rower says went wrong, and when", () => {
  for (const [t, want] of [
    ["I struggled to get the rate up or stay on the legs as the race progressed", "rate@late legs@late"], ["I couldn't stay on the legs in the second half", "legs@late"],
    ["the rate was good but I lost the legs after 1000 metres", "legs@late"], ["went out too hard and died", "out fade"], ["the rate was good but I lost the legs after halfway", "legs@late"], ["I rushed the slide and got short when I got tired", "slide@late length@late"],
    ["I was catching crabs", "hands"], ["lost focus in the middle", "focus@mid"], ["rating too high at the start", "high@start"], ["my arms were bending before the legs finished", "arms"],
    ["I wasn't pushing with my legs enough", "legs"], ["washing out at the finish", "finish"], ["balance was better but still rushing", "slide"], ["I was rubbish off the line", "start"], ["the headwind was strong", ""],
    ["it felt really good", ""], ["I didn't struggle with the rate today", ""], ["nothing", ""],
  ]) assert.equal(bad(t), want, t);
  assert.deepEqual(understand("rate was better").good, ["rate"]); assert.equal(understand("legs died with 500 to go", T).bad[0].from, 0.75); assert.ok(understand("my back hurts").pain);
});

test("tells a comment from a question, a plan or an order", () => {
  for (const t of ["I lost the legs after halfway", "I struggled to get the rate up"]) assert.ok(isComment(t), t);
  for (const t of ["what's my rate", "settle 200 metres in", "remind me to keep long at halfway", "how was the rate", "rate 24", "wind with 300 metres to go", "give me a drill", "tell me to push at 1000"]) assert.ok(!isComment(t), t);
  assert.deepEqual(command("hey Hal, debrief"), { start: true }); assert.deepEqual(command("forget the legs"), { forget: "legs" }); assert.deepEqual(command("what are we working on"), { read: true }); assert.equal(command("push for ten"), null);
});

test("a debrief remembers, asks when, and follows up next time", () => {
  const d = new Debrief({ race: true, total: T, now: 100 }); assert.match(d.ask(), /How did that feel/);
  assert.match(d.hear("I struggled to stay on the legs").say, /Staying on the legs.*When did it start to go/); assert.match(d.hear("in the last 500").say, /Later on. Anything else/);
  assert.match(d.hear("no that's it").say, /That's useful/); assert.equal(d.open, false); assert.equal(d.notes[0].key, "legs"); assert.equal(d.notes[0].from, 0.75); assert.deepEqual(d.told, ["I struggled to stay on the legs, in the last 500"]);
  const e = new Debrief({ notes: d.notes, now: 200 }); assert.match(e.ask(), /Staying on the legs. Any better/); e.hear("much better"); assert.equal(e.notes[0].good, 1);
  const f = new Debrief({ notes: e.notes, now: 300 }); assert.match(f.hear("the legs were much better").say, /two in a row/); assert.equal(f.notes.length, 0);
  const g = new Debrief({ notes: d.notes, now: 100 }); g.hear("I lost the legs"); assert.equal(g.notes[0].times, 1, "the same row counts once");
  const k = new Debrief({}); k.hear("I lost the legs"); assert.match(k.hear("later on").say, /Later on/); assert.equal(k.notes[0].when, "late"); assert.equal(command("what did you say"), null);
  const h = new Debrief({}); assert.match(h.hear("my back hurts").say, /checked/); assert.equal(h.notes.length, 0); assert.equal(h.hear("what's my split"), null);
  const o = new Debrief({}); o.hear("I need to keep my head up"); assert.equal(o.notes[0].key, "own"); assert.equal(new Debrief({}).hear("I need to keep my head up", false).say.startsWith("Tell me"), true, "misheard words aren't kept");
  assert.deepEqual(tidyNotes([{ key: "nonsense" }, null, { key: "own" }, { key: "legs" }]).map(n => n.key), ["legs"]); assert.deepEqual(tidyNotes("broken"), []);
});

/** A whole piece rowed by the simulator. body(done) gives what the camera sees: the share of the drive when the back opens. */
function race(cfg, { how = () => ({ rate: 30, ratio: 1.6, speed: 4.4 }), body = null, w = { kind: "distance", amount: 1000, standing: true }, secs = 260 } = {}) {
  const sim = new Simulator({ seed: 7 }), said = [], s = new Session(0, cfg, l => l.kind !== "you" && said.push({ ...l, done: s.race?.done ?? null })); let nf = 0; s.now = 0; if (w) s.startWorkout(w); s.opening();
  for (let i = 0; i < secs * 10; i++) {
    const h = i > 200 && w && s.pieces.phase === "idle" ? { rate: 0 } : how(sim.t, s.race?.done ?? 0);
    sim.run(0.1, () => h, (...a) => { s.imu(...a); if (!body || a[0] < nf) return; nf = a[0] + 1 / 15; const b = body(s.race?.done ?? 0), u = Math.min(1, sim.phase / sim.drive), back = sim.phase > sim.drive ? 1 - (sim.phase - sim.drive) / (sim.period - sim.drive) : 1, go = (p, q) => sim.phase > sim.drive ? back : Math.min(1, Math.max(0, (u - p) / (q - p))); s.pose(a[0], { face: 0.2, knee: 60 + 110 * go(0, 0.7), elbow: 170 - 95 * go(0.7, 1), torso: 25 - 45 * go(b, 0.95), lean: 1 }); }, f => s.fix(f)); s.tick(sim.t);
  }
  return { s, said, cues: said.filter(l => l.kind === "cue") };
}

test("in a race the camera seeing the legs go sets off the reminder, and only then", () => {
  const notes = [N("legs", { when: "late" })], late = race({ raceDay: true, notes }, { body: d => d < 0.6 ? 0.45 : 0.15 }), fine = race({ raceDay: true, notes }, { body: () => 0.45 });
  const c = late.cues.find(l => /Legs, legs, legs/.test(l.text)); assert.ok(c && c.done > 0.6 && c.done < 0.75, `reminded at ${c?.done}`); assert.match(c.text, /opening early/); assert.ok(!fine.cues.some(l => /Legs/.test(l.text)), "no reminder when the form holds");
  assert.ok(late.said.some(l => l.text === "Remember what you told me.") && late.said.some(l => /Staying on the legs. Later on/.test(l.text)));
});

test("with no camera he reminds the rower where they said it goes, and hears the rate drop for himself", () => {
  const blind = race({ raceDay: true, notes: [N("arms", { when: "late" })] }), c = blind.cues.filter(l => /Long arms/.test(l.text)); assert.ok(c.length >= 1 && c.length <= 2 && c[0].done > 0.5 && c[0].done < 0.7);
  const drop = race({ raceDay: true, notes: [N("rate", { when: "late" })] }, { how: (t, d) => ({ rate: d < 0.5 ? 32 : 28, ratio: 1.6, speed: 4.4 }) }), r = drop.cues.find(l => /Rate up/.test(l.text)); assert.ok(r && r.done > 0.5, "the falling rate is caught");
  assert.equal(race({ raceDay: true }).cues.filter(l => /debrief|last time/i.test(l.text)).length, 0);
});

test("training starts with a drill, and asking for one works through the notes", () => {
  const { s, said } = race({ notes: [N("legs", { when: "late" }), N("slide")] }, { w: null, secs: 60 }); assert.match(said[0].text, /From your debrief/); assert.match(said[1].text, /Legs only/);
  s.hear("give me a drill"); assert.match(s.talk.at(-1).text, /Slowing the slide/); assert.ok(brief([N("rate")], true)[0].startsWith("Remember")); assert.deepEqual(brief([], true), []);
});

test("a debrief on the water, and never in the middle of a race", () => {
  const { s, said } = race({ raceDay: true, ear: true, debrief: true }); assert.ok(said.some(l => /say debrief/.test(l.text)));
  assert.ok(s.hear("debrief", true).asking); const r = s.hear("i struggled to get the rate up or stay on the legs as the race progressed", true); assert.deepEqual(r.notes.map(n => n.key).sort(), ["legs", "rate"]);
  assert.equal(s.hear("that's it", true).asking, false); assert.equal(s.record().felt.length, 1); assert.deepEqual(s.hear("forget the legs").notes.map(n => n.key), ["rate"]); s.hear("what are we working on"); assert.match(s.talk.at(-1).text, /Getting the rate up/);
  const m = race({ raceDay: true }, { secs: 60 }).s; assert.ok(m.race); m.hear("debrief", true); assert.match(m.talk.at(-1).text, /after the race/); assert.equal(m.debrief, null);
  const p = new Session(0, { plan: [], race: 2000 }, () => {}); p.now = 0; assert.ok(p.hear("settle 200 metres in").plan.length, "plans still work"); assert.ok(p.hear("forget the settle").plan.length === 0);
});

test("he can hear the words a debrief needs, without them getting in the way of a row", () => {
  for (const w of "struggled couldn't lost rushed tired faded legs rate slide short catch debrief better".split(" ")) assert.ok(DEBRIEF_VOCAB.includes(w), w);
  assert.equal(bad(clean("the rate was good but i last the legs after halfway")), "legs@late"); assert.equal(bad(clean("i rushed the slide in got short when got tired")), "slide@late length@late");
  assert.ok(!VOCAB.includes("rushed") && VOCAB.includes("debrief") && new Set(DEBRIEF_VOCAB).size === DEBRIEF_VOCAB.length);
});
