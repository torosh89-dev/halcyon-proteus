// Hal's recording script: turns any line he says into recorded phrases, one number each, and lists every phrase to record.
// The screen always shows the exact line; the voice may round (1,287 metres is spoken as 1,290).
import { TOPICS, PRAISE, DRIVE, saySplit } from "./hal.js";
import { PLAN_LINES } from "./plan.js"; import { MOOD_LINES } from "./mood.js"; import { DEBRIEF_LINES } from "./debrief.js";

const S = "((?:one|two|three|four|five) (?:flat|oh [a-z]+|\\d\\d))", D = "([\\d,]+)", T = "(?:(\\d+) minutes?)? ?(?:(\\d+)(?: seconds)?)?", N = "(\\d+)", X = "([\\d.]+)";
const mins = n => `${n} minute${n === 1 ? "" : "s"}`, half = x => (Math.round(x * 2) / 2).toFixed(1).replace(".0", ""), secs = t => { const [m, s] = t.split(":"); return saySplit(m * 60 + +s); };
function dist(text, end = ".") {
  const n = Math.round(+String(text).replace(/,/g, "") / 10) * 10, k = Math.floor(n / 1000), r = n % 1000;
  if (!n) return [`0 metres${end}`];
  return !r ? [`${k} thousand metres${end}`] : !k ? [`${r} metres${end}`] : [`${k} thousand`, `${r < 100 ? "and " : ""}${r} metres${end}`];
}
function time(m, s, end = ".") {
  m = +m || 0; s = +s || 0;
  if (!m) return [`${s} second${s === 1 ? "" : "s"}${end}`];
  return s && m < 20 ? [`${mins(m)},`, `${s}${end}`] : [`${mins(m)}${end}`];
}
const RULES = [
  [`rate ${N} early on, ${N} by the end\\.`, (a, b) => [`rate ${a} early on,`, `${b} by the end.`]],
  [`${S}, rate ${N}\\.`, (s, n) => [`${s},`, `rate ${n}.`]],
  [`${S}, ${N} off target\\.`, (s, n) => [`${s},`, `${n} off target.`]],
  [`you're on ${S}, right on target\\.`, s => [`you're on ${s},`, "right on target."]],
  [`average ${S}(?:, rate ${N})?\\.`, (s, n) => [`average ${s},`, ...(n ? [`rate ${n}.`] : [])]],
  [`even pacing: both halves at about ${S}\\.`, s => ["even pacing.", `both halves at about ${s}.`]],
  [`split ([\\d:.]+) against a target of ([\\d:.]+)\\.`, (a, b) => [`${secs(a)}.`, `need ${secs(b)}.`]],
  [`${D} metres in ${T}\\.`, (d, m, s) => [...dist(d, ","), ...time(m, s)]],
  [`${D} metres in\\.`, d => [...dist(d, ","), "in."]],
  [`your race is ${D} metres\\.`, d => ["your race is", ...dist(d)]],
  [`(\\d+) strokes (in|to go)\\.`, (n, w) => [`${n} strokes,`, `${w}.`]],
  [`(?=.*(?:minute|second))${T} (in|to go)\\.`, (m, s, w) => [...time(m, s, ","), `${w}.`]],
  [`${D} metres to the (buoy|finish)\\.`, (d, w) => [...dist(d, ","), `to the ${w}.`]],
  [`${D} metres to go\\.`, d => [...dist(d, ","), "to go."]],
  [`${D} metres(?: done)?\\.`, d => dist(d)],
  [`${N} seconds left\\.`, n => n < 60 ? [`${+n} seconds`, "left."] : [...time(Math.floor(n / 60), n % 60, ","), "left."]],
  [`(?:${N} times )?${D} (metre|stroke)(?: piece)?(?: at ${N})?\\.`, (r, d, u, n) => [...(r ? [`${r} times,`] : []), ...(u === "metre" ? dist(d, ",") : [`${d} strokes,`]), ...(n ? [`at ${n}.`] : [])]],
  [`(?:${N} times )?(?:(\\d+) minutes?)? ?(?:(\\d+)(?: seconds)?)?(?: piece)?(?: at ${N})?\\.`, (r, m, s, n) => [...(r ? [`${r} times,`] : []), ...time(m, s, r || n ? "," : "."), ...(n ? [`at ${n}.`] : [])]],
  [`rate ${X} against a target of ${N}\\.`, (a, b) => [`rate ${Math.round(a)}.`, `the target is ${b}.`]],
  [`split slipped ${X} seconds over 20 strokes\\.`, x => [`your split slipped by about ${Math.round(x)} seconds.`]],
  [`your recovery is ${X} times your drive at rate ${N}\\.`, x => [`your recovery is ${x} times your drive.`]],
  [`you're at rate ${N}, moving ${X} metres a stroke\\.`, (n, x) => [`you're at rate ${n},`, `moving about ${half(x)} metres a stroke.`]],
  [`the rate held at ${N}, but each stroke went ${X} metres less far\\.`, (n, x) => [`the rate held at ${n},`, `but each stroke went ${x} metres less far.`]],
  ["as you tired you rushed the slide more: .*", () => ["as you tired you rushed the slide more."]],
].map(([re, f]) => [new RegExp(`^${re}$`), f]);

const sentences = t => t.toLowerCase().replace(/[‘’]/g, "'").replace(/([.!?])\s+/g, "$1\n").split("\n").map(x => x.trim()).filter(Boolean);
export const phrases = text => sentences(text).flatMap(s => {
  if (/^\d+\.$/.test(s)) return [s];
  for (const [re, f] of RULES) { const m = s.match(re); if (m) return f(...m.slice(1)); }
  return [s];
});

const FIXED = [
  "Rate up.", "Longer, slower slide.", "Squeeze the legs.", "Split's drifting.", "More power through the legs. Hold the rate.", "Don't let it fade. Hold the split.", "Stay with it. Legs, legs, legs.", "Same power, every stroke.",
  "Slow the slide. Let the boat run.", "Patience on the recovery.", "Hands away, then roll up slowly.", "Steady rhythm.", "Same stroke every stroke.", "Find the rhythm and hold it.",
  "Two.", "One.", "Go!", "1500 to go.", "1000 to go.", "500 to go.", "250 to go.", "100 to go.", "Last hundred. Everything now!", "Halfway. Hold it.", "One minute to go.", "Thirty seconds.", "Ten seconds. Go!", "Last ten.",
  "Starting on your first stroke.", "Starting in three strokes.", "Piece done.", "Piece stopped.", "to go.", "left.", "right on target.", "Hold it.", "Find it in the legs.", "Every stroke's money in the bank.", "This is where it counts.", "Empty the tank!", "Give me everything!",
  "Your rhythm is very steady.", "You're patient on the slide, and the boat is running.", "Well paced.", "That's power dropping, not rhythm.", "even pacing.", "as you tired you rushed the slide more.",
  "The main thing to work on is rushing the slide.", "The main thing to work on is an uneven rhythm.", "Nothing stands out as a fault right now. Keep doing exactly that.", "Give me ten strokes and I'll tell you.",
  "No GPS split yet.", "No strokes yet.", "Nothing to explain right now. Your stroke looks good.", "Paddle at light pressure and focus on a long, relaxed stroke.", "No finished piece to review yet.", "Easy there. Nice work.", "Okay, fewer cues.", "Okay, more coaching.", "I'm back.", "I haven't said anything yet.",
  "I don't know that one yet. I've saved it to your session notes.", "I don't know that one.", "Try the catch, the slide, rate, breathing or boat check.",
  "I can see you.", "I can't see you.", "Check the camera.", "Go when you're ready.", "Three.", "Turn.", "to the buoy.", "to the finish.", "Straight at it.", "Next buoy.", "Now for the finish.", "Finished.", "Buoy marked.", "Finish marked.", "Course ready.", "No course marked yet.", "GPS is weak.", "Trust your eyes.", "It's behind you.",
  ...["stroke", "bow"].flatMap(s => [`Keep going, a touch to ${s} side.`, `Keep going, turn more to ${s} side.`, `Turn back to ${s} side.`, `The next turn is to ${s} side.`]),
  "Legs first.", "Hold the body.", "Push the legs, keep the angle.", "Body stays forward till the legs are down.", "Longer at the catch.", "Come right up the slide.", "Shins vertical, then drive.", "Long arms off the catch.", "Hang off straight arms.", "Arms wait for the legs.",
  "Sit tall.", "Centre over the keel.", "Stay central, both hips even.", "Level in the boat.", "Less layback.", "Stop at eleven o'clock.", "Firm core at the finish.", "Swing back to the finish.", "Use the body.", "Finish the swing.",
  "Your legs-then-body sequence is good.", "Your arms are waiting for the legs nicely.", "You finish sitting upright.", "Aim for 15 to 25.", "Aim for at least 30.", "Aim for about 60.",
  ...["early_body", "early_arms", "lean", "short_catch", "layback"].map(k => `The main thing to work on is ${TOPICS[k].title}.`),
  ...["catch", "drive", "finish", "rhythm", "posture"].map(a => `Okay, we'll work on your ${a}.`),
];
const span = (a, b, f, step = 1) => { const o = []; for (let i = 0; a + i * step <= b + 1e-9; i++) o.push(f(a + i * step)); return o; }, dec = (a, b, f) => span(a * 10, b * 10, i => f((i / 10).toFixed(1)));
/** Every phrase Hal can need, most used first. */
export function catalogue() {
  const all = [
    ...[...FIXED, ...PRAISE, ...DRIVE, ...Object.values(TOPICS).flatMap(t => [...t.why, `The fix: ${t.fix}`, t.drill])].flatMap(phrases),
    ...span(1, 59, n => `${n}.`), ...span(1, 59, n => `${n},`), ...span(10, 60, n => `rate ${n}.`), ...span(12, 50, n => `target rate ${n}.`), ...span(12, 50, n => `at ${n}.`), ...span(12, 50, n => `the target is ${n}.`),
    ...["find", "bring it down to", "settle to", "sharper hands,"].flatMap(c => span(12, 50, n => `${c} ${n}.`)), ...span(10, 60, n => `you're at rate ${n},`), ...span(10, 60, n => `the rate held at ${n},`),
    ...span(80, 300, s => `${saySplit(s)},`), ...span(80, 300, s => `${saySplit(s)}.`), ...["need", "find", "target split"].flatMap(c => span(80, 200, s => `${c} ${saySplit(s)}.`)),
    ...span(80, 200, s => `you're on ${saySplit(s)},`), ...span(80, 270, s => `average ${saySplit(s)},`), ...span(80, 240, s => `both halves at about ${saySplit(s)}.`), ...span(0, 4, n => `${n} off target.`),
    ...[",", "."].flatMap(e => [`0 metres${e}`, ...span(10, 990, n => `${n} metres${e}`, 10), ...span(10, 90, n => `and ${n} metres${e}`, 10), ...span(1, 42, n => `${n} thousand metres${e}`)]), ...span(1, 42, n => `${n} thousand`),
    ...span(0, 59, n => `${n} second${n === 1 ? "" : "s"}.`), ...span(1, 59, n => `${n} second${n === 1 ? "" : "s"},`), ...span(1, 59, n => `${n} seconds`), ...span(1, 180, n => `${mins(n)}.`), ...span(1, 60, n => `${mins(n)},`),
    ...span(0, 100, n => `your body starts opening at ${n} percent of the drive.`, 5).slice(0, 6), ...span(0, 100, n => `your arms bend at ${n} percent of the drive.`, 5), ...span(0, 100, n => `your legs finish at ${n} percent.`, 5), ...span(5, 45, n => `you lean ${n} degrees to one side on average.`), ...span(3, 60, n => `you finish ${n} degrees past vertical.`), ...span(85, 180, n => `your knees only close to ${n} degrees at the catch.`, 5),
    ...span(2, 20, n => `${n} times,`), ...span(1, 100, n => `${n} strokes,`), ...span(1, 100, n => `${n} strokes left.`), ...span(1, 30, n => `lap ${n}.`), ...span(2, 15, n => `your split slipped by about ${n} seconds.`),
    ...dec(0.3, 2, x => `your recovery is ${x} times your drive.`), ...dec(1, 2.2, x => `aim for about ${x}.`), ...dec(0.3, 6, x => `right now your recovery is ${x} times as long as your drive.`), ...dec(1.2, 6, x => `your rate varies by ${x} beats over 8 strokes.`),
    ...span(4, 16, x => `moving about ${half(x)} metres a stroke.`, 0.5), ...dec(0.1, 6, x => `but each stroke went ${x} metres less far.`),
    ...span(1, 20, n => `you faded by ${n} second${n > 1 ? "s" : ""} a five hundred in the second half.`), ...span(1, 20, n => `negative split: the second half was ${n} second${n > 1 ? "s" : ""} a five hundred quicker.`),
  ];
  return [...new Set(all)];
}

/** The race plan and race moods. Kept in their own file, voice/race.bin, so adding them didn't mean downloading everything again. */
export const raceCatalogue = () => { const old = new Set(catalogue()); return [...new Set([...[...PLAN_LINES, ...Object.values(MOOD_LINES).flat(), ...DEBRIEF_LINES].flatMap(phrases), ...span(16, 46, n => `rate ${n} early on,`), ...span(16, 46, n => `${n} by the end.`)])].filter(p => !old.has(p)); };
const only = (a, b) => { const o = new Set([...b, ...PLAN_LINES].flatMap(phrases)); return new Set(a.flatMap(phrases).filter(p => !o.has(p))); }; let feel;

const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" "), TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const words = n => n < 20 ? ONES[n] : n < 100 ? TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : "") : n < 1000 ? `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` and ${words(n % 100)}` : ""}` : n % 1000 ? `${ONES[Math.floor(n / 1000)]} thousand ${words(n % 1000)}` : `${words(n / 1000)} thousand`;
// Phrases the voice blurs when read as written: a lone "four" comes out as "sore".
const CLEARER = { "4.": "And four.", "4,": "And four.", "4!": "And four.", "6!": "Six,", "hold the split.": "Hold the split" };
/** How fast to read it: calm lines slower, fired-up ones quicker. */
export const pace = p => { if (/^(4[.,!]|6!|length now[.!]|power 5!|catch!|up, up, up!)$/.test(p)) return 0.85; if (/^(length!|dig in!)$/.test(p)) return 1; if (/debrief\b|^you asked me to/.test(p)) return 0.95;        // short words that aren't clear any faster
   feel ??= { calm: only(MOOD_LINES.calm, MOOD_LINES.plain), fired: only([...MOOD_LINES.fired, ...MOOD_LINES.cox], [...MOOD_LINES.plain, ...MOOD_LINES.calm]) }; return clip0.has(p) ? 1 : feel.fired.has(p) ? 1.12 : feel.calm.has(p) ? 0.92 : 1; };
const clip0 = new Set(catalogue());
/** What the voice model is asked to read. */
export const reading = p => { if (CLEARER[p]) return CLEARER[p]; const t = p.replace(/^(start the )?wind\b/, "$1wined").replace(/^1500 to go/, "fifteen hundred to go").replace(/(\d+)\.(\d)/g, (_, a, b) => `${words(+a)} point ${ONES[b]}`).replace(/\d+/g, n => words(+n)).replace(/\bgps\b/g, "G P S").replace(/\bi\b/g, "I"); return t[0].toUpperCase() + t.slice(1); };
