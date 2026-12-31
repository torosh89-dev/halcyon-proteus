// Race plans: turns what the rower says ("settle 200 metres in, then a wind into the finish") into calls Hal makes during the race. No DOM.
import { NUM, toNumber, saySplit, sayTime } from "./hal.js";

// at: which end the place is measured from ("start", "finish", or "part" for halfway and the like). unit: m, s (seconds) or st (strokes).
// auto: the rower didn't say where, so a short race brings it in: 200 m in is no use in a 250 m race.
const ACTS = {
  settle: { re: /\bsettl(e|ing)\b(?! down$)|\b(on ?to|find|into) (my |the |our )?(race )?(pace|rhythm)\b/, name: "Settle", one: true, auto: { at: "start", n: 200, part: 0.2 }, call: (i, s) => `Settle now. Onto race pace.${!i.rate && s.split ? ` Find ${saySplit(s.split)}.` : ""}${i.rate || s.rate ? ` Rate ${i.rate || s.rate}.` : ""}` },
  sprint: { re: /\bsprint(ing)?\b|\bempty the tank\b|\ball out\b|\beverything\b/, name: "Sprint", one: true, auto: { at: "finish", n: 150, part: 0.15 }, call: i => `Sprint now. Everything now!${i.rate ? ` Rate ${i.rate}.` : ""}` },
  wind: { re: /\bwind(ing)?\b(?! down)|\bbuild(ing)?\b|\blift(ing)?\b|\b(pick|speed|bring|take|put|push)(ing)? (it |the pace |the rate |my rate |the speed )?up\b|\brate up\b|\bincrease\b/, name: "Wind for the finish", one: true, auto: { at: "finish", n: 300, part: 0.3 }, call: i => `Wind it up. Pick up the pace to the finish.${i.rate ? ` Rate ${i.rate}.` : ""}` },
  push: { re: /\bpush(es|ing)?\b|\bpower (five|ten|fifteen|twenty|thirty|strokes|\d+)\b|\bbig (five|ten|twenty|\d+|strokes)\b|\bgo hard\b|\battack\b/, name: i => i.count ? `Push for ${i.count}` : "Push", call: i => i.count ? `Push for ${i.count}. Go!` : "Push now. Go!" },
  relax: { re: /\brelax\b|\bloose(n)?\b|\bstay calm\b/, name: "Relax", call: () => "Relax. Loose shoulders." },
  breathe: { re: /\bbreath(e|ing)?\b/, name: "Breathe", call: () => "Breathe." },
  rhythm: { re: /\brhythm\b/, name: "Rhythm", call: () => "Find the rhythm and hold it." },
  long: { re: /\blong(er)?\b|\blength\b/, name: "Length", call: () => "Length now. Long and strong." },
  legs: { re: /\blegs?\b/, name: "Legs", call: () => "Legs, legs, legs." },
  hold: { re: /\bhold\b/, name: "Hold it", call: () => "Hold it." },
  rate: { re: /^$/, name: i => `Rate ${i.rate}`, call: i => `Change of rate. Rate ${i.rate}.` },
  say: { re: /^$/, name: i => i.text, call: i => `${i.text}.` },
};
const nameOf = i => typeof ACTS[i.act].name === "function" ? ACTS[i.act].name(i) : ACTS[i.act].name;
const PUSHES = [5, 10, 15, 20, 25, 30, 40, 50], near = (o, n) => o.reduce((a, b) => Math.abs(b - n) < Math.abs(a - n) ? b : a);
const amount = i => i.unit === "s" ? sayTime(i.n) : i.unit === "st" ? `${i.n} strokes` : `${i.n} metres`;
const where = i => i.at === "part" ? { 0.25: "A quarter of the way.", 0.5: "Halfway.", 0.75: "Three quarters of the way." }[i.n] : i.at === "start" && !i.n ? "Off the start." : `${amount(i)} ${i.at === "start" ? "in" : "to go"}.`;
/** One line of the plan as Hal reads it, and as the screen shows it. */
export const said = i => `${nameOf(i)}. ${where(i)}`;
export const shown = i => ({ what: nameOf(i), where: where(i).replace(/\.$/, "") });
/** Every fixed phrase the plan can need, for the recordings. */
export const PLAN_LINES = [...Object.entries(ACTS).filter(([k]) => k !== "say" && k !== "rate").flatMap(([, a]) => [typeof a.name === "string" ? `${a.name}.` : `${a.name({})}.`, a.call({}, {})]), ...PUSHES.map(n => `Push for ${n}.`), "Change of rate.", "Halfway.", "A quarter of the way.", "Three quarters of the way.", "Off the start.", "in.",
  "Okay.", "Here's your race plan.", "No race plan yet.", "Race plan cleared.", "That's out of the plan.", "That isn't in the plan.", "When should I say it?", "How long is the race?", "Your race is", "That's longer than the race.", "Say start the race when you're ready.", "Yes?", "I didn't catch that.", "You're already racing."];

// ---------------------------------------------------------------- understanding

const UNIT = "(metres?|meters?|m|k|minutes?|mins?|seconds?|secs?|strokes?)", U1 = "(one|two|three|four|five|six|seven|eight|nine)", T1 = "(ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)";
/** Numbers as crews say them: "two fifty" is 250. */
function num(s) { s = s.trim().replace(/-/g, " ").replace(/^(?:a|and) (?=\d)|(?: and)+$/g, ""); const m = s.match(new RegExp(`^${U1} (${T1}(?: ${U1})?)$`)); return m ? toNumber(m[1]) * 100 + toNumber(m[2]) : toNumber(s); }
const measure = (s, u) => { const n = num(s); if (n === null) return null; u = u ?? ""; return u === "k" ? { n: n * 1000, unit: "m" } : /^min/.test(u) ? { n: n * 60, unit: "s" } : /^sec/.test(u) ? { n, unit: "s" } : /^str/.test(u) ? { n, unit: "st" } : u || n >= 50 ? { n, unit: "m" } : null; };
export function place(t) {
  let m;
  const get = (re, at) => { m = t.match(re); const v = m && measure(m[1], m[2]); return v && v.n > 0 ? { at, ...v } : null; };
  if (/\b(last|final) minute\b/.test(t)) return { at: "finish", n: 60, unit: "s" };
  if (/\bthree quarters?\b|\b(last|final) quarter\b/.test(t)) return { at: "part", n: 0.75 };
  const end = get(new RegExp(`\\b(?:last|final) ${NUM}${UNIT}?`), "finish") ?? get(new RegExp(`${NUM}${UNIT}? ?(?:to go|left|remaining|out\\b|(?:from|before|off|to) (?:the )?(?:finish|end|line))`), "finish"); if (end) return end;
  if (/\bhalf ?way\b|\bat half\b|\bthe half\b/.test(t)) return { at: "part", n: 0.5 };
  if (/\b(a|the|first|one) quarter\b/.test(t)) return { at: "part", n: 0.25 };
  const go = get(new RegExp(`${NUM}${UNIT}\\b`), "start") ?? get(new RegExp(`\\b(?:at|after|by|past|from|first|around|about) (?:the )?(?:first )?${NUM}`), "start") ?? get(new RegExp(`${NUM}(?:in|into|mark|gone|down)\\b()`), "start") ?? get(new RegExp(`\\b((?:${U1} |a |\\d)(?:hundred|thousand|\\d\\d+)(?:(?: and)? [a-z]+){0,2})$()`), "start"); if (go) return go;
  if (/\b(off|at|from|out of) the start\b|\bstraight away\b/.test(t)) return { at: "start", n: 0, unit: "m" };
  return /\b(finish|end|line)\b/.test(t) ? { at: "finish", n: 300, unit: "m", auto: 0.3 } : null;
}
const actIn = t => Object.keys(ACTS).find(k => ACTS[k].re.test(t));
export const tidy = t => t.toLowerCase().replace(/[’]/g, "'").replace(/(\d),(?=\d{3}\b)/g, "$1").trim().replace(/[?.!]+$/, "").replace(/(\d)\s*(m|k)\b/g, "$1 $2").replace(/\bin to\b/g, "into").replace(/\s+/g, " ");
/** One thing to do, and where. Returns {act, ...} with no "at" if the rower didn't say where. */
function clause(t) {
  let act = actIn(t), rate, count, rest = t; const r = t.match(/\b(?:rate|rating)(?: of| to| at)? (\d\d\b|(?:twenty|thirty|forty)(?:[ -](?:one|two|three|four|five|six|seven|eight|nine)\b(?! hundred| thousand))?|(?:four|fif|six|seven|eigh|nine)teen)/);
  if (r) { const n = toNumber(r[1]); if (n >= 14 && n <= 50) { rate = n; rest = t.replace(r[0], " "); act ??= "rate"; } }
  if (act === "push") {
    const c = rest.match(new RegExp(`\\b(?:for |a |big |power )*${NUM}strokes?\\b(?! (?:in|to go|left))`)) ?? rest.match(new RegExp(`\\b(?:power|big|push for|push) (?:a |of )?(five|ten|fifteen|twenty|thirty|\\d\\d?)\\b(?! ?(?:hundred|thousand|metre|meter|m\\b|k\\b|min|sec|to go|out))`));
    if (c && !/\b(after|at|first|last) $/.test(rest.slice(0, c.index))) { const n = toNumber(c[1]); if (n >= 3 && n <= 60) { count = near(PUSHES, n); rest = rest.replace(c[0], " push "); } }
  }
  const p = place(rest.replace(/\s+/g, " "));
  if (!act) { const c = t.match(/\b(?:remind me|tell me|say|call|shout)(?: to| that)? (.+)/); if (!c || !p) return null; const text = c[1].replace(new RegExp(`\\b(?:with|at|after|in the|for the|when|from)?\\s*(?:the )?(?:last |final |first )?${NUM}${UNIT}?\\s*(?:to go|left|in|mark|out)?$`), "").replace(/\b(?:at )?half ?way$/, "").trim(); if (!text || text.length > 60) return null; return { act: "say", text: text[0].toUpperCase() + text.slice(1), ...p }; }
  return { act, ...(rate && { rate }), ...(count && { count }), ...p };
}
const ASKED = /\b(want|wanna|won't|wont|remind|tell|call|plan|give me|need|let's|i'll|we'll|i'd|going to|add|put)\b/;
/** Everything the rower asked for in one breath, or null if it isn't about the race plan. */
export function planFrom(text) {
  const t = tidy(text).replace(/^(hey |ok |okay )?(hal|proteus)\b[, ]*/, ""); if (/^(how|why|what|when|where|who|which|am|is|are|do|does|did|restart|reset|stop)\b|\bwind down\b|\bpiece\b/.test(t) || new RegExp(`^(hold )?${NUM}${UNIT}( at| of)?( rate .*)?$`).test(t)) return null;      // "five minutes at rate 20" is a target for now
  const parts = [t]; const cut = /,? ?\b(?:and then|then|and also|also|and)\b |, ?/g; let m;
  while ((m = cut.exec(parts.at(-1)))) {
    const s = parts.at(-1), a = s.slice(0, m.index), b = s.slice(m.index + m[0].length); if (new RegExp(`^${NUM}`).test(`${b} `) || !actIn(a) && !/\brate\b/.test(a)) continue;
    const k = clause(b); if (k && (k.at || ACTS[k.act].auto)) { parts.splice(-1, 1, a, b); cut.lastIndex = 0; }
  }
  const out = parts.map(clause).filter(Boolean); if (!out.length) return null;
  for (let i = out.length - 2; i >= 0; i--) if (!out[i].at && !ACTS[out[i].act].auto && out[i + 1].at) Object.assign(out[i], { at: out[i + 1].at, n: out[i + 1].n, unit: out[i + 1].unit });
  if (!out.some(x => x.at) && !ASKED.test(t) && !/^(a |the |my )?(settle|wind|sprint)\b/.test(t)) return null;
  if (out[0].act === "rate" && !out[0].at) return null;                                        // "rate 24" sets the target now
  for (const o of out) { const d = ACTS[o.act].auto; if (!o.at && d) Object.assign(o, { at: d.at, n: d.n, unit: "m", auto: d.part }); }
  return out;
}
const RACE = new RegExp(`${NUM}(metres?|meters?|m|k)\\b(?: \\w+)? race\\b|\\brace (?:(?:is|will be|of|distance is|over|to) )?${NUM}(metres?|meters?|m|k)?`), order = (a, b) => rank(a) - rank(b), rank = i => i.at === "start" ? i.n * { m: 1, s: 4, st: 9 }[i.unit] : i.at === "part" ? 1e5 + i.n : 1e6 - i.n * { m: 1, s: 4, st: 9 }[i.unit];
const length = t => { const m = t.match(new RegExp(`${NUM}(metres?|meters?|m|k)?`)), v = m && measure(m[1], m[2] ?? "m"); return v && v.n >= 100 && v.n <= 42195 ? v.n : null; };

/** The plan and the talk about it. Changes this.items and this.race (metres), and says what to answer. */
export class RacePlan {
  constructor(items = [], race = 0) { this.items = items.map(x => ({ ...x })).filter(x => ACTS[x.act]); this.race = race; this.wait = null; this.key = null; this.done = new Set(); }
  get asking() { return !!this.wait; }
  read() { return this.items.length ? `Here's your race plan. ${this.items.map(said).join(" ")}` : "No race plan yet."; }
  add(list) {
    const total = this.race, bad = list.find(i => total && i.unit === "m" && !i.auto && i.at !== "part" && i.n >= total); if (bad) return "That's longer than the race.";
    for (const i of list) { this.items = this.items.filter(x => ACTS[i.act].one ? x.act !== i.act : !(x.at === i.at && x.n === i.n && x.unit === i.unit && x.act === i.act)); this.items.push(i); } this.items.sort(order); if (this.items.length > 20) this.items.length = 20;
    return `Okay. ${list.map(said).join(" ")}`;
  }
  remove(k) { this.items.splice(k, 1); }
  /** Returns {say, start?} or null if this wasn't about the plan. ready: true if a race or course is already set up. */
  hear(text, ready = false, racing = false) {
    let t = tidy(text); if (!ready) t = t.replace(/^stop (the )?race$|^start (the )?rate$/, "start the race");       // "stop" and "start" sound alike over the water, and there's nothing to stop yet
    const was = this.wait; this.wait = null;
    if (was && /^(no|cancel|never ?mind|forget it|nothing)\b/.test(t)) return { say: "Okay." };
    if (/\b(clear|cancel|delete|scrap|forget|wipe|remove)\b.*\bplan\b/.test(t)) { this.items = []; return { say: "Race plan cleared." }; }
    if (/\bplan\b/.test(t) && /\b(read|what'?s?|hear|go through|tell|remind me of|check|say)\b/.test(t) || t === "race plan" || t === "plan") return { say: this.read() };
    const cut = t.match(/^(?:take out|remove|cancel|delete|scrap|forget|no) (?:the |my |that )?(.+)/); if (cut && actIn(cut[1])) { const a = actIn(cut[1]), n = this.items.length; this.items = this.items.filter(x => x.act !== a); return { say: this.items.length < n ? "That's out of the plan." : "That isn't in the plan." }; }
    const start = /\b(start|begin|ready (?:for|to)|set up|line up)\b.*\brace\b/.test(t), r = /^(how|what|why|when|should|can|do|does)\b/.test(t) ? null : t.match(RACE), n = r ? length(`${r[1] ?? r[3]} ${r[2] ?? r[4] ?? "m"}`) : null;
    if (n) { this.race = n; if (!start) return { say: `Your race is ${n} metres.` }; }
    if (start && racing) return { say: "You're already racing." };
    if (start) { if (ready === "course" || this.race) return { start: true }; this.wait = { race: true, start: true }; return { say: "How long is the race?" }; }
    if (was?.race && !planFrom(text)) { const v = length(t); if (v) { this.race = v; return was.start ? { start: true } : { say: `Your race is ${v} metres.` }; } }
    if (was?.item) { const p = place(t) ?? (length(t) ? { at: "start", n: length(t), unit: "m" } : null); if (p && !actIn(t)) return { say: this.add([{ ...was.item, ...p }]) }; }
    const list = planFrom(text); if (!list) return null;
    const open = list.find(i => !i.at), good = list.filter(i => i.at), say = good.length ? this.add(good) : ""; if (open && racing) return { now: open, say }; if (open) { this.wait = { item: open }; return { say: `${say} When should I say it?`.trim() }; }
    if (!this.race && !ready && !say.startsWith("That")) { this.wait = { race: true }; return { say: `${say} How long is the race?` }; }
    return { say };
  }

  /** During a race. race: {key, total, gone: {m, s, st}, left: {m, s, st}, speed}, unknowns null. Returns a line to say, once each. */
  tick(race, busy, targets = {}, but = null) {
    if (!race) return null; const late = this.lateness(race);
    if (race.key !== this.key) { this.key = race.key; this.done = new Set(); for (const i of this.items) if (i.at !== "start" && late(i) > 0) this.done.add(i); }                                   // a race shorter than "500 to go" never had that moment
    for (const i of this.items) {
      if (this.done.has(i) || i === but) continue; const x = late(i); if (x === null || x < 0) continue; if (x > { s: 25, st: 12 }[i.unit] || (i.unit !== "s" && i.unit !== "st" && x > 100)) { this.done.add(i); continue; }
      if (busy) return null; return this.fire(i, targets);
    }
    return null;
  }
  /** Said mid-race with no place: call it straight away. */
  now(i, targets) { return { text: ACTS[i.act].call(i, targets), item: i }; }
  fire(i, targets) { this.done.add(i); return { text: ACTS[i.act].call(i, targets), item: i }; }
  /** The next call that's due within so many metres, seconds or strokes. */
  soon(race, ahead) { if (!race || race.key !== this.key) return null; const late = this.lateness(race); return this.items.find(i => { if (this.done.has(i)) return false; const x = late(i); return x !== null && x < 0 && x + ahead[i.unit ?? "m"] >= 0; }) ?? null; }
  /** How far past its moment each call is, in its own unit. */
  lateness(race) {
    const at = i => i.auto && race.total ? Math.min(i.n, Math.round(race.total * i.auto / 10) * 10) : i.n;
    return i => { const k = i.unit === "m" ? Math.min(race.speed || 0, 7) * 0.8 : 0; if (i.at === "part") return race.total ? race.gone.m - race.total * i.n : null; const v = race[i.at === "start" ? "gone" : "left"][i.unit]; return v == null ? null : i.at === "start" ? v + k - at(i) : at(i) - v + k; };
  }
  /** What comes next, for the screen. */
  next(race) { return race && race.key === this.key ? this.items.find(i => !this.done.has(i)) ?? null : null; }
}
