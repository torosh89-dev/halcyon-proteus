// Race plans, "Hey Hal" and race moods.
import test from "node:test"; import assert from "node:assert/strict"; import { existsSync, readFileSync } from "node:fs";
import { planFrom, RacePlan, said } from "../js/plan.js"; import { Listener, called, clean } from "../js/hear.js"; import { heat, inMood, moodFrom, count, warning, STYLES } from "../js/mood.js"; const MOODS = [0, 1, 2, 3, 4], COX = 4;
import { phrases, catalogue, raceCatalogue } from "../js/script.js"; import { Session } from "../js/session.js"; import { Simulator } from "../js/signal.js"; import { demoCourse, steer } from "../js/course.js";
const have = new Set([...catalogue(), ...raceCatalogue()]), ok = t => assert.deepEqual(phrases(t).filter(p => !have.has(p)), [], t), read = t => planFrom(t)?.map(i => said(i) + (i.rate ? ` @${i.rate}` : "")).join(" ") ?? null;

test("what the rower says becomes a plan", () => {
  for (const [t, want] of [
    ["I want to settle onto pace 200m in", "Settle. 200 metres in."], ["I wont to settle onto pace two hundred meters in", "Settle. 200 metres in."], ["I want a wind into the finish", "Wind for the finish. 300 metres to go."],
    ["Settle at two fifty and then wind from five hundred out, and sprint the last one fifty", "Settle. 250 metres in. Wind for the finish. 500 metres to go. Sprint. 150 metres to go."],
    ["settle to rate thirty two after two hundred and fifty metres", "Settle. 250 metres in. @32"], ["give me a push for ten strokes at the halfway mark", "Push for 10. Halfway."], ["power ten at a thousand", "Push for 10. 1000 metres in."],
    ["relax and breathe at a thousand", "Relax. 1000 metres in. Breathe. 1000 metres in."], ["tell me to relax with one minute to go", "Relax. 1 minute to go."], ["rate 34 with 400 to go", "Rate 34. 400 metres to go. @34"], ["remind me to smile at 600 metres", "Smile. 600 metres in."], ["let's build in the last quarter", "Wind for the finish. Three quarters of the way."],
  ]) assert.equal(read(t), want, t);
  for (const t of ["how do I relax my shoulders?", "why am I rushing", "rate 24", "five hundred metre piece", "ten strokes", "what's my split", "wind down", "focus on the catch", "how far to the finish", "restart the sprint", "mark the finish", "go again", "I'm tired", "talk less", "stop the piece", "motivate me"]) assert.equal(planFrom(t), null, t);
});
test("talking a plan through", () => {
  const p = new RacePlan(), h = t => p.hear(t)?.say;
  assert.equal(h("what's my race plan"), "No race plan yet."); assert.equal(h("I want a wind into the finish"), "Okay. Wind for the finish. 300 metres to go. How long is the race?"); assert.ok(p.asking); assert.equal(h("two thousand metres"), "Your race is 2000 metres.");
  assert.equal(h("I want a push"), "When should I say it?"); assert.equal(h("at five hundred"), "Okay. Push. 500 metres in."); assert.equal(h("settle at 2500 metres"), "That's longer than the race."); h("settle 200 metres in"); h("no, settle 250 metres in");
  assert.equal(h("read me my race plan"), "Here's your race plan. Settle. 250 metres in. Push. 500 metres in. Wind for the finish. 300 metres to go."); assert.equal(h("take out the wind"), "That's out of the plan."); assert.deepEqual(p.hear("start the race"), { start: true }); assert.equal(h("clear the race plan"), "Race plan cleared."); assert.equal(p.hear("what's my split"), null);
});
test("every plan can be spoken with recordings", () => {
  for (const a of ["settle", "sprint", "wind it up", "push", "push for ten strokes", "relax", "breathe", "find the rhythm", "stay long", "legs", "hold it", "rate 34"]) for (const w of ["200 metres in", "with 300 metres to go", "1250 metres in", "halfway", "in the last quarter", "after 2 minutes", "after 90 seconds", "with 30 seconds to go", "with one minute to go", "after 20 strokes", "off the start"]) { const p = new RacePlan(), t = `I want to ${a} ${w}`, r = p.hear(t); assert.ok(p.items.length, t); ok(r.say); ok(p.read());
    for (const m of MOODS) for (const k of [{}, { rate: 32, split: 105 }]) { const q = new RacePlan(p.items), z = { key: 1, speed: 4, total: 2000, gone: { m: 0, s: 0, st: 0 }, left: { m: 2000, s: 500, st: 220 } }; let line = q.tick(z, false, k); for (let i = 0; i < 2000 && !line; i++) { z.gone.m += 4; z.gone.s++; z.gone.st += 0.55; z.left.m -= 4; z.left.s--; z.left.st -= 0.55; line = q.tick(z, false, k); } assert.ok(line, t); for (let n = 0; n < 4; n++) ok(inMood(line.text, m, n)); if (warning(line.item)) ok(warning(line.item)); } }
});
const fakeListener = () => { const got = [], l = new Listener({ wake: () => got.push("wake"), ask: () => got.push("ask"), text: t => got.push(t), sleep: () => got.push("sleep"), words() {} }); return [l, got]; };
test("hey Hal", () => {
  for (const t of ["hey hal", "hey how", "hey how's", "[unk] hey hal"]) assert.equal(called(clean(t)), "", t); assert.equal(called("hey how what's my split"), "what's my split"); for (const [t, w] of [["hey how are want to settle", "are want to settle"], ["hey how my race is to thousand meters", "my race is two thousand meters"], ["hey how's start the race", "start the race"], ["hey how how far to go", "how far to go"], ["hey hal how are we doing", "how are we doing"]]) assert.equal(called(clean(t)), w, t);
  for (const [t, w] of [["settle onto pace to hundred meters in", "Settle. 200 metres in."], ["give me a push for ten strokes it five hundred", "Push for 10. 500 metres in."], ["give me a push for ten strokes five hundred", "Push for 10. 500 metres in."], ["wind with for hundred to go", "Wind for the finish. 400 metres to go."], ["push after to thousand meters", "Push. 2000 metres in."]]) assert.equal(read(clean(t)), w, t);
  assert.deepEqual(new RacePlan([], 2000).hear("stop the race"), { start: true }); assert.equal(new RacePlan([], 2000).hear("stop the race", true), null);
  for (const t of ["hey how are we", "hey how is it going", "hey how was that", "hey how are", "hey how are you doing", "hey [unk]", "how far to go", "hey how far is it", "they how"]) assert.equal(called(clean(t)), null, t);
  let [l, got] = fakeListener(); l.partial("settle at", 0); l.result("settle at two hundred", 1); assert.deepEqual(got, [], "ignores talk that isn't for him");
  l.partial("hey hal", 2); l.partial("hey hal read", 2.3); l.result("hey hal read race plan", 3); assert.deepEqual(got, ["wake", "read race plan"]); l.result("stop the piece", 4); assert.equal(got.length, 2, "asleep again");
  [l, got] = fakeListener(); l.partial("hey hal", 0); l.result("hey hal", 1); l.partial("i want", 8); l.result("i want a when into the finish", 12); l.tick(13); assert.deepEqual(got, ["wake", "ask", "i want a wind into the finish"]);
  [l, got] = fakeListener(); l.result("hey hal", 0); l.tick(5); l.tick(9); l.result("stop the piece", 10); assert.deepEqual(got, ["wake", "ask", "sleep"]);
});
test("changing the mood by voice", () => { for (const [t, now, want] of [["more emotion", 1, 2], ["more emotion", 4, 4], ["less emotion please", 3, 2], ["get fired up", 1, 3], ["calm down", 3, 1], ["back to normal", 3, 2], ["talk like a real cox", 2, 4], ["be more like a cox", 2, 4], ["be a robot", 4, 0], ["stay calm at five hundred", 2, null], ["what's my split", 2, null]]) assert.equal(moodFrom(t, now), want, t); assert.ok(heat(1) < 0 && heat(0, 1) === 0 && heat(2, 1) === 0 && heat(3, 1) > heat(3, 0) && heat(COX) > heat(3)); });

function row(cfg, w, secs, course) {
  const sim = new Simulator({ seed: 7 }), at = []; if (course) { cfg.course = demoCourse(sim); sim.head = Math.PI / 3; }
  const s = new Session(0, cfg, l => { if (l.kind !== "you") at.push({ ...l, race: s.race }); }); s.now = 0; if (course) { sim.steer = x => steer(s.nav, x); sim.onYaw = (t, a) => s.nav.yaw(t, a, 90, 0); } if (w) s.startWorkout(w);
  for (let i = 0; i < secs * 10; i++) { sim.run(0.1, () => s.pieces.phase === "rest" || s.nav?.done ? { rate: 0 } : { rate: 30, ratio: 1.6, speed: 4.4 }, (...a) => s.imu(...a), f => s.fix(f)); s.tick(sim.t); } return { s, at };
}
test("calls come at the right place in a race, once each, in every mood", () => {
  for (const mood of MOODS) {
    const p = new RacePlan(); for (const t of ["settle 200 metres in", "push for ten strokes halfway", "wind with 300 metres to go", "sprint in the last 100"]) p.hear(t); const { at } = row({ mood, plan: p.items }, { kind: "distance", amount: 1000 }, 270);
    const find = re => at.filter(l => re.test(l.text)), gone = l => l.race.gone.m; at.forEach(l => ok(l.text));
    const a = find(/^Settle(?! in)/), b = find(/^(500 to go\. )?(Push for|Power) 10/), c = find(/^(Wind it up|Start the wind)/), d = find(/^Sprint/); for (const x of [a, b, c, d]) assert.equal(x.length, 1, `${mood}: ${x.map(y => y.text)}`);
    assert.ok(Math.abs(gone(a[0]) - 200) < 15, `settle at ${gone(a[0])}`); assert.ok(Math.abs(gone(b[0]) - 500) < 25, `push at ${gone(b[0])}`); assert.ok(Math.abs(gone(c[0]) - 700) < 15, `wind at ${gone(c[0])}`); assert.ok(Math.abs(gone(d[0]) - 900) < 25, `sprint at ${gone(d[0])}`);
    const shouts = find(/^(Come on|Keep driving|Don't let up|Stay on it|This is your race|Dig in|Big legs|Together|Catch! And send|On the legs|Let it run|Up, up, up|Take it home|Sit up! Send it|Squeeze it through|Quick hands, slow slide|Hang on it|Long and loose|Everything you've got|Big legs! Send it|Don't give it away|Empty the tank)!$/).length; assert.equal(shouts > 3, mood > 2, `${STYLES[mood]}: ${shouts} shouts`); assert.equal(at.some(l => l.heat), [1, 3, 4].includes(mood));
    const before = (x, re) => at[at.indexOf(x) - 2].text.match(re); if (mood === COX) { assert.ok(before(a[0], /^In two, we settle!/)); assert.ok(before(b[0], /^In two, power ten!/)); assert.equal(at[at.indexOf(c[0]) - 1].text, "1!"); const k = at.indexOf(b[0]), said = at.slice(k + 1, k + 14).map(l => l.text).filter(t => /^\d+!$/.test(t)); assert.ok(said.length >= 9 && said.at(-1) === "10!", said.join(" ")); }
  }
});
test("the plan starts again for each piece, and shrinks for a short race", () => {
  const p = new RacePlan(); p.hear("settle onto pace, I want to"); p.hear("I want a wind into the finish"); const { at } = row({ plan: p.items }, { kind: "distance", amount: 250, reps: 2, rest: 20 }, 190);
  const s = at.filter(l => /^Settle now/.test(l.text)), w = at.filter(l => /^Wind it up/.test(l.text)); assert.equal(s.length, 2); assert.equal(w.length, 2); assert.ok(Math.abs(s[0].race.gone.m - 50) < 15); assert.ok(Math.abs(w[0].race.left.m - 80) < 20, `wind with ${w[0].race.left.m} left`);
});
test("a beach sprint: the plan never talks over a turn", () => { for (const mood of [2, 3, COX]) {
  const p = new RacePlan(); for (const t of ["settle 30 metres in", "I want a wind into the finish"]) p.hear(t); const { s, at } = row({ mood, plan: p.items }, null, 200, true); assert.ok(s.nav.done); at.forEach(l => ok(l.text));
  const turns = at.filter(l => l.text === "Turn. Turn. Turn."); assert.equal(turns.length, 1, "two slalom buoys, one turn"); const counts = at.filter(l => /^(Three|Two|One)\.$/.test(l.text)); assert.equal(counts.length, 9); const mine = at.filter(l => /^(Settle[ !]|Wind it)/.test(l.text)); assert.equal(mine.length, 2, mine.map(x => x.text).join()); for (const m of mine) for (const t of [...turns, ...counts]) assert.ok(Math.abs(m.t - t.t) > 1.5);
  const w = mine.find(l => /^Wind/.test(l.text)); assert.ok(w.race.left.m < 160 && w.race.left.m > 60, `wind with ${w.race.left.m} left of ${w.race.total}`);
} });
test("a cox's count", () => { assert.equal(count(3, 10), "3!"); assert.equal(count(3, 30), null); assert.equal(count(21, 30), "1!"); assert.equal(count(30, 30), "10!"); });
test("said to Hal during a session", () => {
  const s = new Session(0, {}); s.now = 1; let r = s.hear("I want to settle 200 metres in"); assert.equal(r.plan.length, 1); r = s.hear("start the race"); assert.ok(r.asking); r = s.hear("two thousand metres"); assert.equal(s.pieces.phase, "pending"); assert.equal(s.pieces.w.amount, 2000); assert.equal(s.hear("get fired up").mood, 3); s.talk.filter(l => l.kind !== "you").forEach(l => ok(l.text)); s.hear("what's my split"); assert.equal(s.talk.at(-1).text, "No GPS split yet.");
});
test("the race recordings match the script", { skip: !existsSync(new URL("../voice/race.json", import.meta.url)) && "not recorded yet" }, () => {
  const idx = JSON.parse(readFileSync(new URL("../voice/race.json", import.meta.url))), bin = readFileSync(new URL("../voice/race.bin", import.meta.url)); assert.equal(bin.length, idx.size); assert.deepEqual(raceCatalogue().filter(p => !idx.clips[p]), [], "phrases without a recording"); for (const [p, [at, n]] of Object.entries(idx.clips)) assert.ok(n > 700 && at + n <= bin.length && bin[at] === 0xff, `bad clip: ${p}`);
});
test("ordinary talk isn't taken for a plan, and numbers aren't one out", () => {
  const says = (q, f = () => {}) => { const s = new Session(0, {}); s.now = 1; f(s); s.hear(q); return s; };
  for (const q of ["settle down", "are you a robot", "how should I race a 2k", "hold two minutes"]) { const s = says(q); assert.equal(s.plan.items.length, 0, q); assert.equal(s.mood, 2, q); assert.equal(s.plan.race, 0, q); }
  assert.equal(says("five minutes at rate 20").rate, 20); for (const [q, n] of [["a 2k piece", 2000], ["a 500 metre piece", 500], ["do a 1k", 1000], ["a thousand metre piece", 1000], ["a two thousand metre piece", 2000]]) assert.equal(says(q).pieces.w.amount, n, q);
  assert.ok(new RacePlan().hear("settle 200 metres in").say.endsWith("How long is the race?"));
});
test("asked for mid-race with no place, a push comes straight away, and the race can't be restarted by mistake", () => {
  const { s, at } = row({ mood: COX }, { kind: "distance", amount: 1000 }, 120), d = s.pieces.d0; s.hear("give me a power ten", true); assert.equal(at.at(-1).text, "Power 10! Go!"); assert.equal(s.plan.items.length, 0); s.hear("start the race", true); assert.equal(at.at(-1).text, "You're already racing."); assert.ok(s.pieces.active); assert.equal(s.pieces.d0, d);
});
