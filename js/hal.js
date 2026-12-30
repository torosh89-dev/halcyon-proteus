// Hal: what to say, when to say it, and how to answer.
// Ported from the Proteus unit: src/coaching/ (rules, cue_engine, knowledge, explainer)
// and src/coxswain/ (intents, motivation). Works entirely offline.

export const median = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };
export const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN;
const sd = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); };
const fin = a => a.filter(Number.isFinite);

export const fmtSplit = s => {
  if (!Number.isFinite(s) || s <= 0 || s > 599) return "-:--.-";
  const d = Math.round(s * 10); return `${Math.floor(d / 600)}:${(d % 600 / 10).toFixed(1).padStart(4, "0")}`;
};
export const fmtTime = t => {
  t = Math.max(0, Math.floor(t)); const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
};
const DIGIT = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
export const saySplit = s => {
  if (!Number.isFinite(s) || s <= 0 || s > 599) return "no split";
  const r = Math.round(s), m = Math.floor(r / 60), x = r % 60;
  return x === 0 ? `${DIGIT[m]} flat` : x < 10 ? `${DIGIT[m]} oh ${DIGIT[x]}` : `${DIGIT[m]} ${x}`;
};
export const sayTime = t => {
  t = Math.round(t); const m = Math.floor(t / 60), s = t % 60, mm = `${m} minute${m === 1 ? "" : "s"}`;
  return m && s ? `${mm} ${s}` : m ? mm : `${s} seconds`;
};
const cap = s => s[0].toUpperCase() + s.slice(1);

// ---------------------------------------------------------------- knowledge

const T = (key, title, why, fix, drill, words) => ({ key, title, why, fix, drill, words });
export const TOPICS = Object.fromEntries([
  T("early_body", "opening the body early", ["When the body swings before the legs are down, the leg drive stops reaching the handle.", "The load moves onto your lower back and the boat feels heavy in the middle of the drive."], "Keep your body angle fixed until the legs are nearly flat, then swing back.", "Build-up drill: ten strokes legs only, ten legs and body, then ten full strokes.", ["body", "back", "swing", "open", "opening", "sequence", "sequencing", "order"]),
  T("early_arms", "bending the arms early", ["Bent arms at the catch soak up the leg drive, so it bends your elbows instead of moving the boat.", "It also tires your forearms and biceps long before your legs."], "Hang off the handle with long, relaxed arms. Draw in only once the legs are down and the body has swung.", "Legs-only rowing with straight arms. Feel the handle connect to your feet.", ["arms", "arm", "elbows", "biceps", "forearms", "pull"]),
  T("rushing", "rushing the slide", ["Your body weight moving toward the stern carries the boat along on the recovery.", "Rushing in throws that weight at the footplate, so the boat checks hard at the catch and loses speed."], "Hands away quickly, then let the seat follow slowly, easing into the catch.", "Pause drill: pause for a second at hands away on every stroke, then on every other stroke.", ["rush", "rushing", "slide", "recovery", "ratio", "patience", "slow"]),
  T("rhythm", "an uneven rhythm", ["Every change of rate costs energy and unsettles the boat.", "A steady rhythm lets the boat run the same way every stroke."], "Count the strokes in your head and match your breathing to them.", "Rate ladder: two minutes each at 18, 20 and 22, holding each rate within one beat.", ["rhythm", "consistent", "consistency", "steady", "tempo"]),
  T("lean", "leaning to one side", ["Leaning rolls the boat, so one blade digs deep and the other skies.", "The boat then steers toward the low side and you lose run."], "Sit tall and central, with your weight even on both sit bones.", "Square-blade paddling at light pressure. It only feels stable when you're central.", ["lean", "leaning", "balance", "set", "roll", "tipping", "level", "posture"]),
  T("hands", "uneven hand height", ["When the hands rise and fall on the recovery, the blades rise and fall too.", "They clip the water or make the boat roll just before the catch."], "Keep the hands on one flat line from the finish all the way to the catch.", "Feet-out rowing at low rate, which rewards a clean, level recovery.", ["hands", "hand", "handle", "height", "clip", "clipping"]),
  T("short_catch", "a short catch", ["Every centimetre you lose at the catch is a centimetre the boat doesn't travel.", "Shorter strokes mean rating higher to hold the same speed."], "Come right up to full compression, shins vertical, and reach from the hips.", "Pause at three-quarter slide, then take the last quarter slowly into a full-length catch.", ["catch", "reach", "length", "compression", "short", "long"]),
  T("layback", "your finish position", ["Too much layback makes you slow out of the finish and tired in the lower back.", "Too little swing leaves length on the table."], "Finish at about eleven o'clock, core firm, shoulders just behind the hips.", "Finish drill: arms and body only, holding a strong eleven o'clock finish.", ["layback", "finish", "release", "lean back", "eleven"]),
  T("rate", "stroke rate", ["Rate sets how often you apply power, so it has to match what the piece needs.", "Going higher only helps if each stroke still moves the boat as far."], "Change rate with your hands away and slide speed, not by shortening the stroke.", "Rate pyramid: twenty strokes each at 20, 22, 24, 22, 20.", ["rate", "rating", "stroke rate", "spm", "faster", "higher"]),
  T("split", "boat speed", ["Split is rate times distance per stroke, so to go faster you need more of one without losing the other."], "Drive the legs harder at the same rate before you add rate.", "Power tens: ten strokes of extra leg drive, same rate, then ten easy.", ["split", "speed", "pace", "faster", "slow", "power"]),
  T("fade", "fading in a piece", ["When the split drifts but the rate holds, you're putting less into each stroke."], "Pick a rhythm you can hold to the end and drive the legs every stroke.", "Even-pace pieces: the second half within one second of the first.", ["fade", "fading", "tired", "dying", "pacing"]),
  T("check", "boat check at the catch", ["The boat checks because your weight stops at the catch just before the blade grips.", "The faster you arrive and the later the blade goes in, the bigger the check."], "Slow down over the last part of the slide and place the blade in with your hands before the legs push.", "Catch placement drill: at light pressure, drop the blade in at full reach, then push.", ["check", "checking", "jerk", "stops", "stopping", "decelerates", "bounce"]),
  T("catch", "the catch", ["The catch is where the blade takes hold. Any water missed there is length you never get back."], "Arrive with long arms, shins vertical, and let the blade drop in as the legs start.", "Catch placement drill at light pressure.", ["catch", "entry", "blade in", "grip"]),
  T("drive", "the drive", ["The legs are the biggest muscles you have, so the drive is legs first, then body, then arms."], "Push with the legs while the body and arms just connect them to the handle.", "Build-up drill: legs only, then legs and body, then full strokes.", ["drive", "push", "legs", "leg", "power", "pressure"]),
  T("breathing", "breathing", ["Holding your breath stiffens the stroke and tires you quicker."], "Breathe out on the drive and in on the recovery. At high rate, take two breaths a stroke.", "Low-rate paddling, focusing only on the breathing pattern.", ["breathe", "breathing", "breath", "puffed", "breathless"]),
  T("feathering", "feathering", ["Feathering turns the blade flat so it clears the water and catches less wind on the recovery."], "Roll the handle out with the fingers as the blade comes out, and square it early before the catch.", "Square-blade rowing, which also teaches clean hand heights.", ["feather", "feathering", "square", "squaring", "blade turn"]),
  T("distance_per_stroke", "distance per stroke", ["Distance per stroke is how far each stroke moves the boat. It comes from a long, connected stroke and letting the boat run between strokes.", "Rate only helps if distance per stroke holds as you build it."], "Take the full length at the catch, push the legs with the arms long, finish cleanly, then let the boat run under you on a slow slide.", "Ten strokes at 20 then ten at 24, aiming for the same split difference every time.", ["distance per stroke", "dps", "run", "glide", "per stroke"]),
].map(t => [t.key, t]));

const seen = {};
for (const t of Object.values(TOPICS)) for (const w of t.words) seen[w] = (seen[w] || 0) + 1;
export function matchTopic(q) {
  q = ` ${q.toLowerCase().replace(/[^a-z ]/g, " ")} `;
  let best = null, top = 0;
  for (const t of Object.values(TOPICS)) {
    const s = t.words.reduce((n, w) => n + (q.includes(` ${w} `) ? w.split(" ").length / seen[w] : 0), 0);
    if (s > top) { top = s; best = t; }
  }
  return best;
}

// ---------------------------------------------------------------- rules → findings
// ctx: {strokes, rate, split, inPiece, focus}. Technique rules only run on strokes the unit's camera analysed.

const techMed = (s, k) => { const v = fin(s.map(x => x.tech?.[k])); return v.length >= 3 ? median(v) : null; };
const pct = v => `${Math.round(v * 20) * 5} percent`;
const RULES = [
  c => { const s = last(c, 4); if (!c.rate || !s) return; const r = median(s.map(x => x.rate)), off = r - c.rate, t = Math.round(c.rate);
    if (Math.abs(off) <= 1) return;
    return F("rate", "rate", c.inPiece ? 70 : 55, off < 0 ? [`Rate up. Find ${t}.`, `Sharper hands, ${t}.`] : [`Bring it down to ${t}.`, `Longer, slower slide. ${t}.`, `Settle to ${t}.`], `Rate ${r.toFixed(1)} against a target of ${t}.`); },
  c => { const s = last(c, 6); if (!c.split || !s) return; const v = fin(s.map(x => x.split)); if (v.length < 4) return; const m = median(v);
    if (m - c.split <= 2) return;
    return F("split", "split", c.inPiece ? 65 : 45, [`${cap(saySplit(m))}. Need ${saySplit(c.split)}. Squeeze the legs.`, `Split's drifting. Find ${saySplit(c.split)}.`, "More power through the legs. Hold the rate."], `Split ${fmtSplit(m)} against a target of ${fmtSplit(c.split)}.`); },
  c => { const s = c.inPiece && last(c, 20); if (!s) return; const a = fin(s.slice(0, 6).map(x => x.split)), b = fin(s.slice(-6).map(x => x.split));
    if (a.length < 4 || b.length < 4 || median(b) - median(a) < 2.5) return;
    return F("fade", "split", 62, ["Don't let it fade. Hold the split.", "Stay with it. Legs, legs, legs.", "Same power, every stroke."], `Split slipped ${(median(b) - median(a)).toFixed(1)} seconds over 20 strokes.`); },
  c => { const s = last(c, 5), v = s && techMed(s, "body"); if (v == null || v === false || v >= 0.25) return;
    return F("early_body", "drive", 60, ["Legs first. Hold the body.", "Push the legs, keep the angle.", "Body stays forward till the legs are down."], `Your body starts opening at ${pct(v)} of the drive. Aim for at least 30.`); },
  c => { const s = last(c, 5), v = s && techMed(s, "knee"); if (!(v > 85)) return;
    return F("short_catch", "catch", 48, ["Longer at the catch.", "Come right up the slide.", "Shins vertical, then drive."], `Your knees only close to ${Math.round(v / 5) * 5} degrees at the catch. Aim for about 60.`); },
  c => { const s = last(c, 5); if (!s) return; const a = techMed(s, "arms"), l = techMed(s, "legs"); if (a == null || l == null || a >= l - 0.2) return;
    return F("early_arms", "drive", 58, ["Long arms off the catch.", "Hang off straight arms.", "Arms wait for the legs."], `Your arms bend at ${pct(a)} of the drive. Your legs finish at ${pct(l)}.`); },
  c => { const s = last(c, 5); if (!s) return; const r = median(s.map(x => x.rate)), q = median(fin(s.map(x => x.ratio))), want = Math.max(1, 2.2 - 0.05 * Math.max(r - 18, 0));
    if (!(q < want - 0.35)) return;
    return F("rushing", "rhythm", 50, ["Slow the slide. Let the boat run.", "Patience on the recovery.", "Hands away, then roll up slowly."], `Your recovery is ${q.toFixed(1)} times your drive at rate ${Math.round(r)}. Aim for about ${want.toFixed(1)}.`); },
  c => { const s = last(c, 6), v = s && techMed(s, "lean"); if (!(v >= 5)) return;
    return F("lean", "posture", 40, ["Sit tall. Centre over the keel.", "Stay central, both hips even.", "Level in the boat."], `You lean ${Math.round(v)} degrees to one side on average.`); },
  c => { const s = last(c, 6), v = s && techMed(s, "torso"); if (v == null || v === false || (v >= -30 && v <= -8)) return;
    return F("layback", "finish", 40, v < -30 ? ["Less layback. Stop at eleven o'clock.", "Firm core at the finish."] : ["Swing back to the finish.", "Use the body. Finish the swing."], `${v > -3 ? "You finish sitting upright." : `You finish ${Math.round(-v)} degrees past vertical.`} Aim for 15 to 25.`); },
  c => { const s = last(c, 8); if (!s) return; const v = sd(s.map(x => x.rate)); if (v < 1.2) return;
    return F("rhythm", "rhythm", 35, ["Steady rhythm.", "Same stroke every stroke.", "Find the rhythm and hold it."], `Your rate varies by ${v.toFixed(1)} beats over 8 strokes.`); },
];
const last = (c, n) => c.strokes.length >= n ? c.strokes.slice(-n) : null;
const F = (key, area, priority, cues, detail) => ({ key, area, priority, cues, detail });
export function evaluate(ctx) {
  const out = RULES.map(r => r(ctx)).filter(Boolean);
  for (const f of out) if (f.area === ctx.focus) f.priority += 25;
  return out.sort((a, b) => b.priority - a.priority);
}

// ---------------------------------------------------------------- cue timing: persistence, spacing, one thing at a time, praise

export const CHAT = { quiet: [40, 12], normal: [18, 6], chatty: [9, 3] };
export const PRAISE = ["Better. That's it.", "Good, that's the one.", "Yes, much better.", "That's it, hold that.", "There it is.", "Lovely. Keep that.", "I felt that one. More of those."];
export class CueEngine {
  constructor(level = "normal") { this.level = level; this.state = {}; this.lastT = -1e9; this.lastN = -1e3; this.on = null; this.pi = 0; }
  gap(t, n, k = 1) { const [s, m] = CHAT[this.level]; return t - this.lastT >= s * k && n - this.lastN >= m * k; }
  emit(t, n, text, kind, key) { this.lastT = t; this.lastN = n; return { text, kind, key }; }
  note(t, n) { const [s, m] = CHAT[this.level]; this.lastT = Math.max(this.lastT, t - s / 2); this.lastN = Math.max(this.lastN, n - (m >> 1)); }
  onStroke(t, n, findings) {
    const active = new Set(findings.map(f => f.key));
    for (const f of findings) this.state[f.key] ??= { streak: 0, gone: 0, spoke: -1e9, times: 0, praised: true };
    for (const [k, s] of Object.entries(this.state)) active.has(k) ? (s.streak++, s.gone = 0) : (s.streak = 0, s.gone++);
    for (const [k, s] of Object.entries(this.state)) if (!s.praised && s.gone >= 5) {
      s.praised = true; s.times = 0; if (this.on === k) this.on = null;
      if (this.gap(t, n, 0.5)) return this.emit(t, n, PRAISE[this.pi++ % PRAISE.length], "praise", k);
    }
    if (!this.gap(t, n)) return null;
    const cand = findings.filter(f => this.state[f.key].streak >= 3 && t - this.state[f.key].spoke >= 45);
    if (!cand.length) return null;
    const cur = cand.find(f => f.key === this.on), f = cur && cand[0].priority - cur.priority < 20 ? cur : cand[0], s = this.state[f.key];
    s.spoke = t; s.praised = f.area === "rate" || f.area === "split"; this.on = f.key;
    return this.emit(t, n, f.cues[s.times++ % f.cues.length], "cue", f.key);
  }
}

// ---------------------------------------------------------------- explanations and reviews

export function explain(f, resting) {
  const t = TOPICS[f.key], out = [f.detail];
  if (t) { out.push(...t.why, `The fix: ${t.fix}`); if (resting && t.drill) out.push(t.drill); }
  return out;
}
export function positives(strokes) {
  const out = [], body = techMed(strokes, "body"), arms = techMed(strokes, "arms"), legs = techMed(strokes, "legs"), r = strokes.map(s => s.rate);
  if (body != null && body >= 0.3) out.push("Your legs-then-body sequence is good.");
  if (arms != null && legs != null && arms >= legs - 0.2) out.push("Your arms are waiting for the legs nicely.");
  if (r.length >= 10 && sd(r) < 0.6) out.push("Your rhythm is very steady.");
  const q = median(fin(strokes.map(s => s.ratio)));
  if (r.length >= 10 && q >= Math.max(1, 2.2 - 0.05 * Math.max(median(r) - 18, 0))) out.push("You're patient on the slide, and the boat is running.");
  return out.slice(0, 2);
}
export function pieceReview(s) {
  if (s.length < 8) return [];
  const h = s.length >> 1, a = s.slice(0, h), b = s.slice(h), sa = fin(a.map(x => x.split)), sb = fin(b.map(x => x.split)), out = [];
  if (sa.length && sb.length) {
    const d = median(sb) - median(sa), da = median(fin(a.map(x => x.dps))), db = median(fin(b.map(x => x.dps))), ra = median(a.map(x => x.rate)), rb = median(b.map(x => x.rate));
    const secs = `${Math.max(1, Math.round(Math.abs(d)))} second${Math.round(Math.abs(d)) > 1 ? "s" : ""}`;
    out.push(Math.abs(d) < 1 ? `Even pacing: both halves at about ${saySplit(median([...sa, ...sb]))}.` : d > 0 ? `You faded by ${secs} a five hundred in the second half.` : `Negative split: the second half was ${secs} a five hundred quicker. Well paced.`);
    if (d > 1 && rb >= ra - 0.5 && da - db >= 0.2) out.push(`The rate held at ${Math.round(rb)}, but each stroke went ${(da - db).toFixed(1)} metres less far. That's power dropping, not rhythm.`);
  }
  const qa = median(fin(a.map(x => x.ratio))), qb = median(fin(b.map(x => x.ratio)));
  if (qa - qb > 0.08 * qa && qa - qb > 0.1) out.push(`As you tired you rushed the slide more: ${qa.toFixed(1)} to 1 in the first half, ${qb.toFixed(1)} to 1 in the second.`);
  return out;
}
export function report(strokes, findings) {
  const f = findings.find(x => x.area !== "rate" && x.area !== "split"), out = positives(strokes.slice(-20));
  if (f) out.push(`The main thing to work on is ${TOPICS[f.key].title}.`, f.detail, TOPICS[f.key].why[0], `The fix: ${TOPICS[f.key].fix}`);
  else if (strokes.length >= 10) out.push("Nothing stands out as a fault right now. Keep doing exactly that.");
  else out.push("Give me ten strokes and I'll tell you.");
  return out;
}
export function answer(q, strokes = [], findings = [], resting = true) {
  const t = matchTopic(q); if (!t) return null;
  const f = findings.find(x => x.key === t.key); if (f) return explain(f, resting);
  const r = strokes.slice(-10), out = [];
  if (r.length && (t.key === "check" || t.key === "rushing")) out.push(`Right now your recovery is ${median(fin(r.map(x => x.ratio))).toFixed(1)} times as long as your drive.`);
  const d = median(fin(r.map(x => x.dps)));
  if (r.length && Number.isFinite(d) && ["split", "distance_per_stroke", "rate"].includes(t.key)) out.push(`You're at rate ${Math.round(median(r.map(x => x.rate)))}, moving ${d.toFixed(1)} metres a stroke.`);
  out.push(...t.why, `The fix: ${t.fix}`); if (resting && t.drill) out.push(t.drill);
  return out;
}

/** Written debrief for a finished session: what went well, and up to two priorities. */
export function debrief(strokes) {
  const tally = {};
  for (let i = 8; i <= strokes.length; i += 4) for (const f of evaluate({ strokes: strokes.slice(Math.max(0, i - 20), i) })) { (tally[f.key] ??= { n: 0, f }).n++; tally[f.key].f = f; }
  const windows = Math.max(1, Math.floor((strokes.length - 4) / 4));
  const work = Object.values(tally).filter(x => x.n / windows > 0.2).sort((a, b) => b.n * b.f.priority - a.n * a.f.priority).slice(0, 2)
    .map(({ n, f }) => ({ title: cap(TOPICS[f.key].title), share: n / windows, evidence: f.detail, why: TOPICS[f.key].why.join(" "), fix: TOPICS[f.key].fix, drill: TOPICS[f.key].drill }));
  return { good: strokes.length >= 20 ? positives(strokes) : [], work };
}

// ---------------------------------------------------------------- motivation

export const DRIVE = ["Sit up, breathe out, and drive. Next ten are yours.", "Tired is where the work happens. Long and strong.", "Find the rhythm and let the boat run. You've got this.", "Ten strokes, all legs. Go!", "Strong catch, clean finish. Stroke by stroke.", "Relax the shoulders, keep the power on. Stay with it.", "This is the bit that makes you faster. Keep pushing.", "One stroke at a time. This one's the one that matters.", "Breathe, then squeeze. You have more than you think.", "Stay long. Let them see you row well when it hurts."];
let di = 0;
export function motivate({ strokes, remaining, split, dist }) {
  const facts = [], now = median(fin(strokes.slice(-8).map(x => x.split)));
  if (remaining) facts.push({ distance: `${Math.round(remaining.rem)} metres to go. This is where it counts.`, time: `${Math.round(remaining.rem)} seconds left. Empty the tank!`, strokes: `${Math.round(remaining.rem)} strokes left. Give me everything!` }[remaining.kind]);
  else if (split && now - split <= 0.5) facts.push(`You're on ${saySplit(now)}, right on target. Hold it.`);
  else if (split && now - split <= 4) facts.push(`${cap(saySplit(now))}, ${Math.round(now - split)} off target. Find it in the legs.`);
  else if (dist >= 500) facts.push(`${Math.round(dist).toLocaleString("en-GB")} metres done. Every stroke's money in the bank.`);
  return [...facts, DRIVE[di++ % DRIVE.length]].join(" ");
}

// ---------------------------------------------------------------- understanding the rower

const U = { zero: 0, oh: 0, o: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, a: 1, an: 1, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60 };
export function toNumber(text) {
  text = text.toLowerCase().replace(/-/g, " ").replace(/,/g, "").trim();
  let m = text.match(/^(\d+(?:\.\d+)?)\s*(k)?$/); if (m) return +m[1] * (m[2] ? 1000 : 1);
  let total = 0, cur = 0, any = false;
  for (const w of text.split(/\s+/)) {
    if (w === "and") continue;
    if (w in U) cur += U[w]; else if (w === "hundred") cur = Math.max(cur, 1) * 100;
    else if (w === "thousand" || w === "k") { total += Math.max(cur, 1) * 1000; cur = 0; } else if (/^\d+$/.test(w)) cur += +w; else return null;
    any = true;
  }
  return any ? total + cur : null;
}
export function parseSplit(t) {
  t = t.toLowerCase().trim(); const m = t.match(/^(\d):(\d\d(?:\.\d)?)$/); if (m) return m[1] * 60 + +m[2];
  const p = t.replace(/minutes?/g, " ").trim().split(/\s+/); if (p.length < 2) return null;
  const a = toNumber(p[0]), b = p[1] === "flat" ? 0 : toNumber(p.slice(1).join(" "));
  return a != null && b != null && a >= 1 && a <= 4 && b < 60 ? a * 60 + b : null;
}
const NUM = `((?:(?:\\d[\\d,.]*|\\b(?:${Object.keys(U).join("|")}|hundred|thousand|and)\\b)[\\s-]*)+)`;
const FOCUS = { catch: "catch", reach: "catch", drive: "drive", legs: "drive", sequence: "drive", finish: "finish", layback: "finish", rhythm: "rhythm", ratio: "rhythm", slide: "rhythm", recovery: "rhythm", posture: "posture", balance: "posture" };
const PATTERNS = [
  [/\b(restart|reset|go again on) (the )?(course|race|sprint)\b|\bgo again\b/, "again"],
  [/^(why|tell me more|more|explain( that| it)?|go on|what do you mean|how come)$|\b(tell me more|explain (that|it|why))\b/, "explain"],
  [/\bdrills?\b/, "drill"],
  [/\bhow (was|did) (that|the|my) piece\b|\bpiece review\b|\breview (that|the) piece\b/, "review"],
  [/\bhow (am i|do i) look(ing)?\b|\bhow am i rowing\b|\bhow('?s| is) my (technique|stroke|rowing)\b|\bany (feedback|notes)\b|\bwhat should i (fix|work on)\b/, "technique"],
  [/\bmotivat|\bencourag|\bpump me up\b|\bkeep me going\b|\bi'?m (so |really )?(tired|dying|struggling|knackered|cooked|exhausted|hurting)\b|\bthis (hurts|is hard)\b|\bi can'?t (do|hold|keep)\b/, "motivate"],
  [/\b(stop|cancel|end|finish) (the |this )?(piece|workout|interval)\b|\beasy( there)?$|\bwind down\b/, "stop"],
  [/\b(what'?s|what is|tell me) (my |the )?split\b|^split$|\bmy split$/, "q_split"],
  [/\b(what'?s|what is|tell me) (my |the )?(stroke )?rat(e|ing)\b|^rate$/, "q_rate"],
  [/\bhow far\b.*\b(buoy|boy|finish|turn)\b|\bwhere'?s? (is )?(the |my )?(next )?(buoy|boy|finish)\b/, "q_mark"],
  [/\bhow far\b|\b(what'?s|what is|tell me) (my |the )?distance\b(?! per)|^distance$/, "q_dist"],
  [/\bhow long (have|has)\b|\bwhat'?s (my|the) time\b|^time$|\belapsed\b/, "q_time"],
  [/\bhow am i doing\b|\bhow'?s it going\b|\bstatus\b|\bupdate me\b/, "summary"],
  [/\b(talk|speak) less\b|\bless talking\b|\bquieter\b/, "less"], [/\b(talk|speak) more\b|\bmore (cues|feedback|coaching)\b/, "more"],
  [/\bunmute\b|\byou can talk\b/, "unmute"], [/\bmute\b|\bbe quiet\b|\bsilence\b|\bshut up\b/, "mute"],
  [/\brepeat\b|\bsay (that|it) again\b|\bpardon\b/, "repeat"],
];
/** Lower case, no end punctuation, and without "Hey Hal", which often gets written as "hey how" or "hey hell". */
const NAME = /^(?:(?:hey|hay|he|pay|say|day|they|okay|ok|k|a)[ ,.!-]+(hal+|halle?|haul|how|howl|howell|how'll|hell|held|hel|health|help|halp|hill|hull|hound|hail|pal|al)|hayhal|heyhal|k-?h(?:al+|ole|ow|ound)|hal|proteus)\b[ ,.!?-]*/;
const PLAIN = t => t.toLowerCase().replace(/[’]/g, "'").trim().replace(/[?.!,]+$/, "");
export const tidy = text => {
  const t = PLAIN(text), m = t.match(NAME); if (!m) return t; const rest = t.slice(m[0].length);
  return m[1] === "how" && /^(was|far|long|did|does|do|is|are|many|fast)\b/.test(rest) && !/[,.!?]/.test(m[0]) ? `how ${rest}` : rest;      // "hey how was my last row" lost the name, not the question
};
/** Speech only: words that wind and water turn into something else, when only one of them makes sense in a boat. */
export const mend = text => text.replace(/\blast (run|room|road|rope|roll|roe|breath)\b/gi, "last row").replace(/\b(a|another|the) (drink|trip|trill|grill|dril|drills)\b/gi, "$1 drill").replace(/\b(late|raid|wait|ray|raped|ranked|great|eight|right) (?=(?:to )?(?:[1-4]\d|twenty|thirty|eighteen|sixteen)\b)/gi, "rate ").replace(/\b(rate(?: to)? \d\d)(?:s|th)\b/gi, "$1").replace(/\bmotivate (meat|meet|need)\b/gi, "motivate me").replace(/\bmy (smit|spit|sleep|slit|split|splits)\b/gi, "my split");
/** Is this something Hal knows how to do or talk about? */
export const known = text => { const p = parse(text); return p.name !== "question" || !!matchTopic(p.q); };
export function parse(text) {
  const t = tidy(text);
  let m = t.match(new RegExp(`\\b(?:rate|rating)(?: of| to| at)? ${NUM}`));
  if (m) { const n = toNumber(m[1]); if (n >= 12 && n <= 50) return { name: "set_rate", n }; }
  m = t.match(/\b(?:split|pace)(?: of| to)? ([\w: .]+)$/);
  if (m) { const n = parseSplit(m[1]); if (n) return { name: "set_split", n }; }
  m = t.match(new RegExp(`${NUM}(metres|meters|metre|meter|m|k)\\b`));
  if (m && (/piece|go|start|row/.test(t) || m[2] === "k")) { const n = toNumber(m[1]) * (m[2] === "k" ? 1000 : 1); if (n >= 50) return { name: "piece", kind: "distance", amount: n }; }
  m = t.match(new RegExp(`${NUM}(minutes?|mins?|seconds?|secs?)\\b`));
  if (m && /piece|go|start|\bon\b/.test(t)) { const n = toNumber(m[1]) * (m[2].startsWith("min") ? 60 : 1); if (n >= 10) return { name: "piece", kind: "time", amount: n }; }
  m = t.match(new RegExp(`${NUM}strokes?\\b`));
  if (m && !/per|a stroke/.test(t)) { const n = toNumber(m[1]); if (n >= 5) return { name: "piece", kind: "strokes", amount: n }; }
  m = t.match(/\b(?:focus on|work on|help (?:me )?with) (?:the |my )?(\w+)/);
  if (m && FOCUS[m[1]]) return { name: "focus", area: FOCUS[m[1]] };
  if (/\b(mark|drop|save|set)\b.*\b(buoys?|boys?|turn(ing)? (mark|point))\b/.test(t)) return { name: "mark", what: "buoy" };       // phones often hear "buoy" as "boy"
  if (/\b(mark|drop|save|set)\b.*\bfinish\b/.test(t)) return { name: "mark", what: "finish" };
  for (const [re, name] of PATTERNS) if (re.test(t)) return { name };
  return { name: "question", q: text.trim() };
}
