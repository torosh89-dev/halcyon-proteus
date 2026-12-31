// The talk after a row, and what Hal does with it: he remembers what the rower struggled with, reminds them in the next race
// when it starts to happen again, and gives drills for it in training. No DOM.
import { TOPICS, evaluate, median, saySplit } from "./hal.js";
import { place, tidy } from "./plan.js";

const D = k => TOPICS[k].drill;
// name: what we're working on. cue: what to do about it, said first. find: Hal's own fault with the same meaning.
// when: false if asking where in the race it happens makes no sense. from: how far in to remind when he can't see it for himself.
const I = {
  rate: { name: "Getting the rate up", cue: "Rate up.", find: "rate", re: /\b(stroke )?rat(e|es|ing)\b|\bspm\b/, drills: ["Rate ladder. Ten strokes each at 24, 28 and 32, then ten easy. Keep the length as the rate climbs.", "Short bursts. Ten strokes four beats up, then twenty steady. Five times through."] },
  high: { name: "Holding the rate down", cue: "Bring the rate down.", find: "rate", re: /\bover ?-?rat(ed|ing)\b|\brat(e|ing) (was |got |went |is |goes |felt |crept |creeps )?(\w+ )?(too high|up too|too quick|too fast)|\bspinning\b|\btoo high a rate\b/, drills: ["Slow slide. Twenty strokes at 20, counting one on the drive and two, three on the way back up.", TOPICS.rhythm.drill] },
  legs: { name: "Staying on the legs", cue: "Legs, legs, legs.", find: "early_body", re: /\blegs?\b|\bquads?\b|\bfoot ?(plate|stretcher)\b/, drills: ["Legs only. Ten strokes with straight arms and a still body, then ten full strokes that feel the same.", "Low rate, full power. Ten strokes at 18 pressing hard off your feet, then ten light. Four times through."] },
  body: { name: "Holding the body forward", cue: "Legs first. Hold the body.", find: "early_body", re: /\b(open(ing|ed)?|swing(ing)?|swung)( up| the body| my body| my back)?( too)? (early|soon)\b|\b(body|back) (swing|early|too early|first|too soon)\b|\bshooting (the|my) slide\b|\blift(ing|ed)? (with )?(my |the )?(back|shoulders)\b/, drills: [D("early_body"), "Pause at three-quarter slide with the body already set. Hold that angle, then push with the legs alone."] },
  arms: { name: "Keeping the arms long", cue: "Long arms off the catch.", find: "early_arms", re: /\b(arms?|elbows?|biceps?)\b|\b(grab|snatch)(bing|bed|ing|ed)?\b/, drills: [D("early_arms"), "Hang off the handle. Ten strokes with loose fingers and long arms, and only draw once the legs are down."] },
  slide: { name: "Slowing the slide", cue: "Slow the slide. Let the boat run.", find: "rushing", re: /\brush(ed|es|ing)?\b|\bslides?\b(?! length)|\brecover(y|ies)\b|\bratio\b/, drills: [D("rushing"), "Slow slide. Twenty strokes at 20, counting one on the drive and two, three on the way back up."] },
  length: { name: "Keeping it long", cue: "Length now. Long and strong.", find: "short_catch", re: /\bshorten(ed|ing|s)?\b|\b(got|get|gets|getting|went|going|go|rowing|rowed|row|too|so|really|bit|was|were|felt|feel|little|catch|catches|strokes?) short(er)?\b|\bshort(er)? (strokes?|catch|catches|at the|on the slide|up)\b|\blength\b|\b(row|stay|staying|be|keep|keeping|hold|holding|rowing) (it |the stroke |my stroke )?long(er)?\b|\breach(ing)?\b|\b(full|half) (slide|compression)\b/, drills: [D("short_catch"), "Slide ladder. Ten strokes each at quarter, half and three-quarter slide, then ten at full length."] },
  catch: { name: "Clean catches", cue: "Clean catch. Blade in, then push.", find: null, re: /\bcatch(es|ing)?\b(?! (a |any )?crabs?)|\bblades? in\b|\b(miss(ed|ing)?|slip(ped|ping|s)?) (some |the |my |a lot of )?water\b|\bcheck(ing|ed)?\b/, drills: [D("check"), "Blade taps. Sit at full reach and drop the blades in and out ten times, then row ten with the same quick hands."] },
  finish: { name: "A strong finish to the stroke", cue: "Finish the swing.", find: "layback", re: /\bfinishes\b|\b(my|sloppy|messy|weak|rushed|clean|untidy) finish\b|\bwash(ing|ed)? out\b|\blay(ing)? ?back\b|\bleaning back\b|\b(blade|blades) out\b|\bextractions?\b|\brelease\b/, drills: [D("layback"), "Pause at the finish. Legs down, body back, hold for a second, then send the hands away."] },
  balance: { name: "Sitting the boat level", cue: "Sit tall. Centre over the keel.", find: "lean", re: /\bbalanc(e|ed|ing)\b|\bunbalanced\b|\blean(ing|ed)?\b(?! back)|\broll(ing|ed|y)\b|\bwobbl\w*\b|\b(down|over) (on|to) (the )?(bow|stroke)( side)?\b|\btipp(y|ing|ed)\b|\b(un)?stable\b|\bstability\b/, drills: [D("lean"), "Pause at hands away. Let the boat run level for a second before you move, for twenty strokes."] },
  hands: { name: "Level hands", cue: "Level hands, all the way up.", find: null, re: /\bhands?\b|\bcrabs?\b|\bfeather(ing|ed)?\b|\bclip(ped|ping|s)?\b|\bblades? (high|height|work)\b/, drills: [D("hands"), D("feathering")] },
  rhythm: { name: "Holding the rhythm", cue: "Find the rhythm and hold it.", find: "rhythm", re: /\brhythm\b|\bmessy\b|\bscrapp?y\b|\bragged\b|\ball over the place\b|\bcadence\b/, drills: [D("rhythm"), "Twenty the same. Hold one rate within a beat for twenty strokes, rest for ten, and go again."] },
  out: { name: "Not going out too hard", cue: "Settle. Save some for later.", find: null, when: false, from: 0.07, re: /\b(went|go|going|gone|set|flew|was|were|start(ed|ing)?|came) (out |off |away )?(way |far |a bit |much )?(too )(hard|fast|quick|quickly)\b|\btoo (hard|fast|quick|quickly) (off|out|at|from|in) the (start|beginning|first)\b/, drills: ["Practise the settle. Ten hard strokes from still, then drop to race pace and hold it for a minute.", D("fade")] },
  fade: { name: "Holding the split to the end", cue: "Don't let it fade. Hold the split.", find: "fade", when: false, from: 0.55, re: /\bfad(e|ed|es|ing)\b|\b(died|dying|blew up|blow up|blown up|hit the wall|ran out|run out|nothing left|no energy|gassed|cooked|fell apart|falling apart|dropped off|slow(ed|ing) down|tailed off|tired|exhausted|heavy|steam)\b|\b(split|speed|pace)\b/, drills: [D("fade"), "Negative splits. Row each piece in two halves and make the second a touch quicker."] },
  sprint: { name: "Lifting for the finish", cue: "Get ready to lift.", find: null, when: false, from: 0.7, re: /\bsprint(ing|ed|s)?\b|\bkick\b|\bwind(ing)? (it )?up\b|\b(my|the) wind (was|came|felt|didn't|wasn't|never)\b|\b(lift|lifting) (it |the pace |the speed )?(for|at|into|in|to)?\b|\bleft (it |too )?(too )?(late|much)\b/, drills: ["Finish on a lift. End every piece with twenty strokes at two beats up.", "Short bursts. Ten strokes four beats up, then twenty steady. Five times through."] },
  start: { name: "A better start", cue: "Smooth first strokes, then build.", find: null, when: false, from: 0, re: /\bstarts?\b|\bfirst (few |five |ten |three )?strokes?\b|\boff the (line|blocks)\b/, drills: ["Starts. Half slide, half, three-quarter, then full, building the pressure. Five of them, with a full rest between.", "First three strokes. From still, smooth before strong. Five times, then add two strokes."] },
  breathe: { name: "Breathing", cue: "Breathe. Out on the drive.", find: null, re: /\bbreath(e|s|ing|less|ed)?\b|\bpuffed\b|\bwinded\b/, drills: [D("breathing"), "Breathe out on every drive for twenty strokes, then take two breaths a stroke for twenty."] },
  tense: { name: "Staying loose", cue: "Relax. Loose shoulders.", find: null, re: /\btens(e|ed|ion|ing)\b|\btight(en(ed|ing)?)?\b|\bgripp?(ing|ed)?\b|\bforearms?\b|\bshoulders?\b|\bstiff\b|\brelax(ed)?\b/, drills: ["Shake it out. Ten hard strokes, then ten with the loosest grip you can keep. Five times through.", D("feathering")] },
  focus: { name: "Staying switched on", cue: "Stay in it. One stroke at a time.", find: null, re: /\b(focus(ed|sing)?|concentrat\w*|switched off|lost my head|nerves|nervous|panick?(ed)?|distracted|mental(ly)?|gave up|wanted to stop)\b/, drills: ["Row it in tens. Give each ten strokes one thing to think about, then change it. Three minutes at a time.", "Quiet minutes. One minute counting every stroke out loud, one minute in silence. Four times through."] },
  steer: { name: "Steering straight", cue: "Check your line.", find: null, re: /\bsteer(ing|ed|s)?\b|\boff (course|line)\b|\bzig ?-?zag\w*\b|\b(my|the|bad|straight) (line|course)\b/, drills: ["Pick a point on the bank behind the boat. Row for two minutes keeping the stern lined up with it.", "One-side tens. Ten strokes a little harder on one side, then the other, to feel how far she turns."] },
};
const OWN = { name: "In your words", cue: "Remember this one.", from: 0.3, drills: [] }, issue = n => I[n.key] ?? OWN;
export const WHENS = { start: "Off the start", mid: "In the middle", late: "Later on", any: "All the way through" };
const FROM = { start: 0.03, mid: 0.38, late: 0.58, any: 0.3 }, share = n => n.from ?? issue(n).from ?? FROM[n.when] ?? FROM.any;
export const nameOf = n => n.key === "own" ? n.text : issue(n).name;
export const whenOf = n => n.when && issue(n).when !== false ? WHENS[n.when] : "";
export const drillsOf = n => issue(n).drills;
const said = n => `${nameOf(n)}.${whenOf(n) ? ` ${whenOf(n)}.` : ""}`;
/** The notes kept on the phone, with anything damaged or unknown left out. */
export const tidyNotes = a => (Array.isArray(a) ? a : []).filter(n => n && (I[n.key] || n.key === "own" && typeof n.text === "string" && n.text)).map(n => ({ times: 1, good: 0, ...n })).slice(0, 10);
const order = (a, b) => (a.good - b.good) || b.last - a.last || b.times - a.times;

// ---------------------------------------------------------------- understanding

const WHEN = [
  ["any", /\b(all the way( through)?|the whole (way|time|race|session|piece|thing|row)|throughout|the entire \w+|constantly|always|every stroke|(from )?start to finish|the lot)\b/],
  ["late", /\b(as|when|once|after|because) (the |my )?(race|piece|session|row|distance|it|things|we|i|fatigue|legs)( \w+)? (progressed|progresses|went on|goes on|wore on|got (longer|harder|tougher|tired)|tired|gets? (tired|harder|tough)|was tired|set in|kicked in)\b|\b(in|by|at|towards?|through|for|over|near|into)? ?the (very )?(end|closing \w+|later (part|bit|half|stages?|stretch)|second half|back half|back end|home straight|run home|run in|last (quarter|part|bit|third|stretch|few \w+|minute|k|thousand|half)|final (quarter|part|bit|third|stretch|few \w+|minute|k|thousand|half))( (of|part)( the| it)?( \w+)?)?\b|\b(towards|near|at|by|before|in) the (finish|sprint)( line)?\b|\b(after|from|past|beyond) (the )?half ?way( (point|mark))?( on(wards)?)?\b|\blater( on)?\b|\blate (on|in( the \w+)?)\b|\b(second|last|back) half\b|\b(last|third|final|fourth) (quarter|thousand)\b|\bthe (longer|further) (it|i|we) went( on)?\b|\bas i tired\b/],
  ["mid", /\b(in |through |over |around |about )?(the )?(middle|mid-?race)( (part|bit|section|thousand|quarters?|third|stretch))?( of (the|it)( \w+)?)?\b|\b(at |around |about |after |from |past )?(the )?half ?way( (point|mark))?\b|\bthird (500|five hundred)\b/],
  ["start", /\b(at|off|from|in|out of|right from|straight from) the (very )?(start|beginning|line|blocks|gun|off)( of (the|it)( \w+)?)?\b|\bearly on\b|\bearly in the \w+\b|\b(in |for |over )?the first (half|quarter|bit|part|third|minute|few hundred|five hundred|500|250|thousand|few strokes|1000)( metres| meters)?( of (the|it)( \w+)?)?\b/],
];
/** Where in the row something happened: {when, from?} or null, and the text without those words. */
function whenIn(t, total = {}) {
  for (const [when, re] of WHEN) { const m = t.match(re); if (m && (when !== "late" || !/\b(last|final) (\d|one|two|three|five|seven)/.test(t))) return { when, rest: t.replace(m[0], " ") }; }
  if (!/\d|\bhundred\b|\bthousand\b|\bminutes?\b|\bstrokes\b|\bquarter\b/.test(t) || /\brate \d+$/.test(t)) return null; const p = place(t); if (!p) return null;
  const all = { m: total.m, s: total.s, st: total.st }[p.unit], f = p.at === "part" ? p.n : !(all > 0) ? null : p.at === "start" ? p.n / all : 1 - p.n / all;
  if (f !== null && !(f >= 0 && f < 1)) return { when: "any", rest: t }; if (f === null) return { when: p.at === "start" ? "mid" : "late", rest: t }; return { when: f < 0.15 ? "start" : f < 0.5 ? "mid" : "late", from: +f.toFixed(2), rest: t };
}
const NT = "(?:n't|n’t|not|never|no|without|less|hardly|stopped|cannot)", TROUBLE = "(?:struggl\\w*|problems?|issues?|trouble|rush\\w*|fad(?:e|ed|ing)|shorten\\w*|tired|bother\\w*|crabs?|tense|wobbl\\w*|die|open\\w*|grab\\w*|snatch\\w*)";
const FINE = new RegExp(`${NT}\\b(?: \\w+){0,4}? ${TROUBLE}\\b`), HARD = /\b(struggl\w+|couldn't|could not|can't|cannot|unable|fail(ed|ing)?|hard to|harder to|difficult|tough|needs? to|need|should|must|have to|had to|got to|work(ing)? on|could've|could have|could be|wish|remind|watch|help|improve|want to|wanted to|trouble|problems?|issues?|wrong)\b/;
const NOTGOOD = /(\bnot|n't|\bnever|\bwithout)( \w+){0,2} (good|great|strong|right|clean|smooth|happy|well|better|long|level|quick|loose|relaxed|steady|there|get|got|feel|hold|keep|stay|find|lift|come|respond|work|settle|have)\b|(\bnot|n't)( \w+){0,6} enough\b/, BAD = /\b(too|bad(ly)?|poor(ly)?|weak|worse|worst|awful|terrible|messy|sloppy|scrappy|ragged|heavy|tense|tight|stiff|rubbish|shocking|wobbly|unstable|unbalanced|uneven|missing|missed|off|all over the place)\b/, WEATHER = /\b(head|tail|cross)-?wind\b|\bwind (was|is|got|picked|blew|blowing) (\w+ )?(strong|up|bad|awful|horrible|gusty)\b|\b(choppy|gusty|waves|swell|wash from)\b/;
const GOOD = /\b(better|good|great|strong(er)?|solid|improv(ed|ing)|easier|nice(ly)?|smooth(er)?|fixed|sorted|nailed|spot on|happy|pleased|well|perfect|brilliant|comfortable|held|cleaner|loved|excellent|fine|clicked|worked)\b/, SOFT = /\b(lost|los(e|ing)|drop(s|ped|ping)?|slip(s|ped|ping)?|died|dying|fad\w+|slow(ed|er)?|rush\w*|short\w*|early|late|tired|kept|keep|fell|falling|came off|coming off|went|going|blew|ran out|nothing|crab\w*|wash\w*|lean\w*|roll\w*|wobbl\w*|grab\w*|snatch\w*|open(ed|ing)|bent|bending|breathless|puffed|switched off|gave up|panick\w*|nervous|nerves|gripp\w*|clip\w*|check(ed|ing)|over ?-?rat\w+|spinning|zig\w*|shooting|stopped)\b|n't\b|\bnot\b|\bnever\b|\bno\b/;
const PAIN = /\b(injur\w*|twinge|numb(ness)?|dizzy|faint(ed)?|chest pains?|(sharp|shooting|bad|lower back|back|knee|wrist|rib|shoulder|neck|hip) pains?)\b|\b(back|wrists?|knees?|ribs?|neck|hips?|chest|shoulders?) (\w+ ){0,3}?(hurts?|hurting|sore|aches?|aching|achy|painful|went|gone)\b|\bhurt (my|the) (back|wrists?|knees?|ribs?|neck|hips?|shoulders?)\b|\bpain in\b/;
const feel = c => { const hard = HARD.test(c), fine = FINE.test(c); return fine && !/couldn't|can't|could not/.test(c) ? 1 : hard ? -1 : NOTGOOD.test(c) || BAD.test(c) ? -1 : GOOD.test(c) ? 1 : SOFT.test(c) ? -1 : 0; };
function topics(c) {
  const hit = Object.keys(I).filter(k => I[k].re.test(c)), has = k => hit.includes(k), drop = new Set();
  if (has("high")) drop.add("rate").add("out"); if (has("body") || has("arms")) drop.add("legs"); if (has("body")) drop.add("tense"); if (has("length")) { drop.add("catch"); drop.add("slide"); } if (has("slide") && !has("length")) drop.add("rhythm");
  if (has("out")) drop.add("start").add("fade"); if (has("rate") && !/\bsprint/.test(c)) drop.add("sprint"); if (has("finish")) drop.add("sprint").add("hands"); if (has("tense") || has("breathe")) drop.add("arms"); if (has("rate") && /\bhands?\b/.test(c)) drop.add("hands"); if (has("focus")) drop.add("start"); if (/\ball over the place\b/.test(c) && hit.length > 1) drop.add("rhythm"); if (/\bcrabs?\b/.test(c)) drop.add("catch");
  if (hit.some(k => !["fade", "start"].includes(k) && !drop.has(k))) drop.add("fade").add("start"); if (has("fade") && !drop.has("fade")) drop.add("start"); return hit.filter(k => !drop.has(k));
}
/** What the rower said about their rowing. total: {m, s, st} of the row, so "after 1000 metres" can be placed.
 *  Returns {bad: [{key, when?, from?}], good: [key], fine, pain, vague: [key]}; vague is a topic with no opinion. */
export function understand(text, total) {
  const t = ` ${tidy(text)} `.replace(/\bdidnt\b/g, "didn't").replace(/\bcouldnt\b/g, "couldn't").replace(/\bwasnt\b/g, "wasn't").replace(/\bcant\b/g, "can't").replace(/\bdont\b/g, "don't"), out = { bad: [], good: [], vague: [], fine: false, pain: PAIN.test(t) };
  if (/\bchest pains?\b|\bdizzy\b/.test(t)) return out; const said = [];
  for (const line of t.split(/[.;!?]+ |, but | but | although | though | however /)) {
    let mood = 0, ahead = null, bare = null; const mine = [];
    for (const raw of line.split(/, | and then | and | then | because | so that | or /)) {
      const w = whenIn(raw, total), c = ` ${(w?.rest ?? raw).trim()} `; if (!c.trim() && !w || WEATHER.test(raw)) continue; const f = feel(c) || (/\bas i tired|got tired|when i tired\b/.test(raw) ? -1 : 0); if (f) mood = f;
      const keys = topics(c); if (!keys.length && w && mine.length) { for (const x of mine) x.w ??= w; continue; } if (!keys.length && w) { ahead = w; if (f < 0) bare = w.when; }
      mine.push(...keys.map(key => ({ key, mood: f || mood, w: w && !(key === "finish" && /\bthe finish\b/.test(raw)) ? w : ahead, weary: key === "fade" && /\btired\b/.test(c) }))); if (f > 0 && !keys.length) out.fine = true;
    }
    for (let i = mine.length - 2; i >= 0; i--) mine[i].w ??= mine[i + 1].w; if (!mine.length && bare && bare !== "mid" && bare !== "any") mine.push({ key: bare === "start" ? "start" : "fade", mood: -1 }); said.push(...mine);                   // "...the rate up or stay on the legs as the race progressed" is about both
  }
  for (const { key, mood, w, weary } of said) {
    if (weary && said.some(x => x.key !== "fade" && x.mood < 0)) continue;                  // "I got tired and rushed" is about rushing
    if (mood > 0) { if (!out.good.includes(key)) out.good.push(key); continue; }
    const to = mood < 0 ? out.bad : out.vague; if (!to.some(x => x.key === key)) to.push({ key, ...(w && I[key].when !== false && { when: w.when, ...(w.from !== undefined && { from: w.from }) }) });
  }
  out.good = out.good.filter(k => !out.bad.some(x => x.key === k)); return out;
}
const ASKING = /^(what|how|why|when|where|which|who|can|could you|do|does|is|are|am|give|start|stop|show|tell|read|mark|mute|unmute|rate \d|again|repeat)\b/;
/** True for "I lost the legs after halfway": looking back on the rowing, not asking or planning. */
export function isComment(text) {
  const t = tidy(text).replace(/^(hey |ok |okay )?(hal|proteus)\b[, ]*/, ""); if (ASKING.test(t) || !/\b(struggl\w+|couldn't|could not|lost|kept|felt|died|faded|rushed|came off|dropped|went|got|was|were|wasn't|didn't|fell|missed|shortened|blew|opened|leant|leaned|caught|had)\b/.test(t)) return false;
  const u = understand(t); return u.bad.length > 0;
}
/** "What are we working on?", "forget the legs", "debrief". Returns {read}, {forget: key}, {start} or null. */
export function command(text) {
  const t = tidy(text).replace(/^(hey |ok |okay )?(hal|proteus)\b[, ]*/, ""); let m;
  if (/\bwhat (are|were) we working on\b|\bwhat (do you remember|did i (tell you|say))( \w+)*$|\bread (me )?(back )?(my|the) (notes|debrief)\b|\bwhat am i working on\b/.test(t)) return { read: true };
  if (/\bde-? ?brief(ing)?\b/.test(t)) return { start: true };
  if ((m = t.match(/^(?:you can )?(?:forget|stop reminding me|don't remind me|drop|remove|take out)(?: about| to| of)? (.+)/))) return { forget: topics(` ${m[1]} `)[0] ?? null };
  return null;
}

// ---------------------------------------------------------------- what the numbers say

const fin = a => a.filter(Number.isFinite), med = (s, f, n = 3) => { const v = fin(s.map(f)); return v.length >= n ? median(v) : null; }, rateOf = x => x.rate, tech = k => x => x.tech?.[k] ?? NaN;
const LOOK = { legs: "body", body: "body", arms: "arms", length: "knee", finish: "torso", balance: "lean" };
/** What this row's numbers show about something the rower raised: a line for Hal to say, or null. */
export function evidence(key, strokes) {
  const s = strokes, n = s.length; if (n < 24) return null; const a = s.slice(Math.floor(n * 0.12), Math.floor(n * 0.5)), b = s.slice(Math.floor(n * 0.75)), r0 = med(a, rateOf), r1 = med(b, rateOf);
  const found = f => { const w = []; for (let i = 8; i <= n; i += 4) { const x = evaluate({ strokes: s.slice(Math.max(0, i - 20), i) }).find(y => y.key === f); if (x) w.push(x); } return w.length / Math.floor((n - 4) / 4) > 0.15 ? w[w.length >> 1].detail : null; };
  if (key === "rate" && r0 - r1 >= 1.5) return `I saw it too. Rate ${Math.round(r0)} early on, ${Math.round(r1)} by the end.`;
  if (key === "high" && r1 - r0 >= 2) return `I saw it too. Rate ${Math.round(r0)} early on, ${Math.round(r1)} by the end.`;
  if (key === "slide") { const q0 = med(a, x => x.ratio), q1 = med(b, x => x.ratio); if (q0 && q1 && q0 - q1 > 0.12 * q0 && r1 < r0 + 2) return "I saw it too. As you tired you rushed the slide more."; }
  if (key === "fade" || key === "legs") { const p0 = med(a, x => x.split), p1 = med(b, x => x.split), d0 = med(a, x => x.dps), d1 = med(b, x => x.dps); if (key === "fade" && p1 - p0 >= 1.5) return `I saw it too. You faded by ${Math.min(20, Math.round(p1 - p0))} seconds a five hundred in the second half.`; if (key === "legs" && !med(s, tech("body")) && d0 - d1 >= 0.3 && Math.abs(r0 - r1) < 1.5) return `The rate held at ${Math.round(r1)}, but each stroke went ${(d0 - d1).toFixed(1)} metres less far.`; }
  if (LOOK[key] && med(s, tech(LOOK[key])) === null) return key === "legs" ? null : "I can't see that without the camera.";
  const d = I[key]?.find && key !== "rate" && key !== "high" && key !== "fade" ? found(I[key].find) : null; return d ? `I saw it too. ${d}` : null;
}
/** The strokes that matter most: the longest finished piece, or the whole row. */
export function mainPart(strokes, pieces = []) { const p = [...pieces].filter(x => x.strokes >= 24).sort((a, b) => b.dist - a.dist)[0]; return p ? strokes.slice(p.n0, p.n0 + p.strokes) : strokes; }

// ---------------------------------------------------------------- the conversation

const FEEL = "How did that feel? Tell me what to work on.", MORE = "Anything else?", WHENQ = "When did it start to go?", HELP = "Tell me what to work on, such as the legs, the slide or the rate.", CHECK = "Pain isn't one for a drill. Stop rowing on it and get it checked.", BYE = "That's useful. I'll remind you next time, and I've got drills for you.", NONE = "Okay. Nice work today.";
const YES = /^(yes|yeah|yep|yup|a bit|a little|much|definitely|it was|loads|way|slightly)\b/, NO = /^(no|nope|nah|not really|same|worse|still|not much|not yet)\b/, END = /^(no|nope|nah|nothing|that's (it|all|everything)|that is (it|all)|done|finished|i'm done|all done|never ?mind|cancel|stop|that'll do|skip|not today|bye|thanks|thank you)\b/;
export class Debrief {
  /** strokes and pieces: the row just done. now: when it was, so talking about one row twice counts once. race: was it one. total: {m, s, st}. free: the words can be trusted, so keep what isn't recognised as the rower's own note. */
  constructor({ notes = [], strokes = [], pieces = [], race = false, total = {}, now = Date.now() } = {}) { this.notes = tidyNotes(notes).sort(order); this.part = mainPart(strokes, pieces); this.race = race; this.total = total; this.now = now; this.step = "feel"; this.added = []; this.told = []; this.wait = null; this.old = this.notes.find(n => n.last < now) ?? null; }
  get open() { return this.step !== "done"; }
  /** What he asks first. */
  ask() { return this.old && this.old.key !== "own" ? `How did that feel? Last time we talked about this. ${nameOf(this.old)}. Any better?` : FEEL; }
  add(x) {
    const had = this.notes.find(n => n.key === x.key && (x.key !== "own" || n.text === x.text)), n = had ?? { key: x.key, times: 0, good: 0, first: this.now, last: 0, ...(x.text && { text: x.text }) }; if (n.last < this.now) { n.times++; n.last = this.now; } n.good = 0; n.race = this.race;
    if (x.when) { n.when = x.when; delete n.from; if (x.from !== undefined) n.from = x.from; } if (!had) this.notes.push(n); if (!this.added.includes(n)) this.added.push(n); this.notes.sort(order); this.notes.length = Math.min(this.notes.length, 10); return n;
  }
  /** The rower says it went better: once, and he only speaks up if he sees it. Twice, and it's done with. */
  better(key) { const n = this.notes.find(x => x.key === key && x.last < this.now); if (!n || n.cheer === this.now) return null; n.good++; n.cheer = this.now; if (n.good < 2) return "Good. That's moving the right way."; this.notes = this.notes.filter(x => x !== n); return "Good. That's two in a row, so I'll stop reminding you."; }
  close(say) { this.step = "done"; this.wait = null; return { say }; }
  /** Returns {say} or null if this wasn't an answer, such as a question for Hal. */
  hear(text, free = true) {
    const t = tidy(text).replace(/^(hey |ok |okay )?(hal|proteus)\b[, ]*/, ""); if (!t || !this.open || ASKING.test(t) && !/^stop( it)?$/.test(t)) return null;
    const u = understand(t, this.total), any = u.bad.length || u.good.length || u.vague.length; if (this.step !== "when" || any) this.told.push(text.trim().slice(0, 300)); else this.told[this.told.length - 1] += `, ${t}`;
    if (u.pain) { this.wait = null; this.step = "more"; return { say: `${CHECK} ${MORE}` }; }
    if (this.step === "when") {
      const w = whenIn(t, this.total) ?? (/\b(start|beginning|early|first|straight away)\b/.test(t) ? { when: "start" } : /\bmiddle|half\b/.test(t) ? { when: "mid" } : /\b(end|late|later|last|finish|tired)\b/.test(t) ? { when: "late" } : null), got = this.wait; this.wait = null; this.step = "more";
      if (w && !any) { for (const n of got) { n.when = w.when; delete n.from; if (w.from !== undefined) n.from = w.from; } return { say: `Okay. ${WHENS[w.when]}. ${MORE}` }; } if (!any) return { say: `Okay. ${MORE}` };
    }
    if (this.step === "feel" && this.old && !any && !END.test(t.replace(NO, "").trim())) {
      const about = () => { this.told[this.told.length - 1] = `${nameOf(this.old)}: ${t}`; }; if (YES.test(t) || u.fine) { about(); this.step = "more"; return { say: `${this.better(this.old.key) ?? "Good."} ${MORE}` }; } if (NO.test(t) || NOTGOOD.test(t)) { about(); this.step = "more"; this.add({ key: this.old.key, text: this.old.text }); return { say: `Okay. We'll stay on it. ${MORE}` }; }
    }
    const w = !any && this.recent?.length && whenIn(t, this.total); if (w && !w.rest.trim()) { for (const n of this.recent.filter(n => issue(n).when !== false)) { n.when = w.when; delete n.from; if (w.from !== undefined) n.from = w.from; } this.told.pop(); this.told[this.told.length - 1] += `, ${t}`; return { say: `Okay. ${WHENS[w.when]}. ${MORE}` }; }        // "later on", said after the fault
    if (!any && END.test(t)) { this.told.pop(); return this.close(this.added.length ? BYE : NONE); } this.step = "more";
    const bad = [...u.bad, ...(u.bad.length || u.good.length ? [] : u.vague)], good = u.good.map(k => this.better(k)).filter(Boolean);
    if (bad.length) {
      const now = bad.slice(0, 4).map(x => this.add(x)), ev = now.map(n => evidence(n.key, this.part)).filter(Boolean)[0]; this.recent = now; this.wait = now.filter(n => !n.when && issue(n).when !== false); if (!this.wait.length || !this.race) this.wait = null; else this.step = "when";
      return { say: ["Got it.", ...now.map((n, i) => now[i + 1] && whenOf(now[i + 1]) === whenOf(n) ? `${nameOf(n)}.` : said(n)), ev, this.wait ? WHENQ : MORE].filter(Boolean).join(" ") };
    }
    if (good.length || u.good.length || u.fine) return { say: `${good[0] ?? "Good."} ${MORE}` };
    const own = t.replace(/^(please |can you |just |and |so )*(remind me|remember|i want|i need|i should|i must|need|try|make sure i|make sure)( to| that i| that)? /, ""); if (free && own.split(" ").length >= 3 && own.length <= 90 && (HARD.test(t) || SOFT.test(t) || own !== t)) { const w = whenIn(own, this.total), x = own[0].toUpperCase() + own.slice(1); this.add({ key: "own", text: x, ...(w && { when: w.when, from: w.from }) }); return { say: `Got it. I'll keep that in your words. ${MORE}` }; }
    this.told.pop(); return { say: HELP };
  }
}
/** The size of the row or its main piece, for placing "after 1000 metres". */
export function sizeOf({ strokes = [], pieces = [], time = 0, dist = 0 }) { const p = [...pieces].filter(x => x.strokes >= 24).sort((a, b) => b.dist - a.dist)[0]; return p ? { m: p.kind === "distance" && !p.stopped ? p.amount : p.dist, s: p.time, st: p.strokes } : { m: dist, s: time, st: strokes.length }; }
/** Ready-made answers to tap at each step. */
export const choices = d => d.step === "when" ? Object.values(WHENS) : [...(d.step === "feel" && d.old ? ["Much better", "Not really"] : []), "Struggled to get the rate up", "Came off the legs later on", "Rushed the slide", "Got short at the catch", "Went out too hard", "Faded in the second half", "Felt good"].filter(x => !d.added.some(n => I[n.key]?.re.test(x.toLowerCase())));
/** A fault Hal saw himself, as a note the rower can agree to. */
export const seenAs = f => Object.keys(I).find(k => I[k].find === f && k !== "legs" && k !== "high") ?? null;

// ---------------------------------------------------------------- before and during the next one

export const recall = notes => notes.length ? `From your debriefs. ${notes.slice(0, 4).map(said).join(" ")}` : "Nothing to work on yet. Say debrief after a row.";
/** What he says as a row starts: in a race what he's watching for, in training a drill for it. */
export function brief(notes, race) {
  const a = [...notes].sort(order); if (!a.length) return []; if (race) return ["Remember what you told me.", ...a.filter(n => n.good < 1).slice(0, 2).map(said)].filter((x, i, l) => l.length > 1);
  const n = a.find(x => drillsOf(x).length && x.good < 1) ?? a.find(x => drillsOf(x).length); return n ? [`From your debrief. ${nameOf(n)}.`, drill(n), ...(n.when === "late" ? ["Do it again when you're tired. That's when it goes."] : [])] : [];
}
/** The next drill for something, a different one each time. */
export const drill = n => { const d = drillsOf(n); if (!d.length) return null; n.drilled = (n.drilled ?? -1) + 1; return d[n.drilled % d.length]; };

// Is it happening now? r: the last few strokes. b: strokes from earlier in this race, once settled. c: {rate, split, lift, done}. Returns null if Hal can't tell, else {on, why}.
const up = (r, c) => { const n = med(r.slice(-3), rateOf); return c.lift && c.lift.since >= 5 && c.lift.since <= 14 && n !== null ? { on: n < c.lift.rate + 1, why: "It hasn't lifted yet.", cue: "Rate up.", lift: c.lift } : null; };
const opened = (r, b) => { const v = med(r, tech("body")), v0 = med(b, tech("body")); return v === null ? null : { on: v < 0.25 || v0 !== null && v < v0 - 0.1, why: "You're opening early." }; };
const SENSE = {
  rate: (r, b, c) => { const l = up(r, c); if (l) return l; const v = med(r.slice(-4), rateOf), v0 = med(b, rateOf); return v === null || !c.rate && v0 === null ? null : { on: v < (c.rate ? c.rate - 1.5 : v0 - 1.5), why: v0 !== null && v < v0 - 1.5 ? "It's dropping." : "You're under your target." }; },
  high: (r, b, c) => { const v = med(r.slice(-4), rateOf), v0 = med(b, rateOf); return v === null || c.lift || !c.rate && v0 === null ? null : { on: v > (c.rate ? c.rate + 1.5 : v0 + 2), why: "It's climbing." }; },
  legs: (r, b, c) => opened(r, b) ?? (() => { const d = med(r, x => x.dps), d0 = med(b, x => x.dps), v = med(r, rateOf), v0 = med(b, rateOf); return d === null || d0 === null || c.lift ? null : { on: d < d0 * 0.94 && v <= v0 + 0.7, why: "Each stroke's moving her less.", weak: true }; })(),
  body: opened,
  arms: (r, b) => { const a = med(r, tech("arms")), l = med(r, tech("legs")), a0 = med(b, tech("arms")); return a === null || l === null ? null : { on: a < l - 0.2 || a0 !== null && a < a0 - 0.12, why: "They're bending early." }; },
  slide: (r, b, c) => { const q = med(r, x => x.ratio), q0 = med(b, x => x.ratio), v = med(r, rateOf), v0 = med(b, rateOf); if (q === null || v === null) return null; return { on: q < Math.max(1, 2.2 - 0.05 * Math.max(v - 18, 0)) - 0.35 || q0 !== null && q < q0 * 0.85 && v < v0 + 2, why: "You're rushing." }; },
  length: (r, b) => { const k = med(r, tech("knee")), k0 = med(b, tech("knee")); return k === null ? null : { on: k > 85 || k0 !== null && k > k0 + 12, why: "You're short at the catch." }; },
  catch: (r, b) => { const v = med(r, x => x.check), v0 = med(b, x => x.check); return v === null || v0 === null ? null : { on: v > v0 * 1.35 && v > v0 + 0.5, why: "The boat's checking.", weak: true }; },
  finish: r => { const v = med(r, tech("torso")); return v === null ? null : v < -30 ? { on: true, why: "You're laying back too far.", cue: "Less layback. Stop at eleven o'clock." } : { on: v > -8, why: "You're finishing upright." }; },
  balance: (r, b) => { const v = med(r, tech("lean")), v0 = med(b, tech("lean")); return v === null ? null : { on: v >= 5 || v0 !== null && v > v0 + 3, why: "You're leaning over." }; },
  rhythm: (r, b, c) => { const v = fin(r.map(rateOf)); if (v.length < 6 || c.lift) return v.length < 6 ? null : { on: false }; const m = v.reduce((x, y) => x + y) / v.length; return { on: Math.sqrt(v.reduce((x, y) => x + (y - m) ** 2, 0) / v.length) > 1.2, why: "It's wandering." }; },
  fade: (r, b, c) => { const v = med(r, x => x.split), v0 = med(b, x => x.split), t = c.split; return v === null || !t && v0 === null ? null : { on: v > (t ? t + 2 : v0 + 2.5), why: "It's slipping." }; },
  out: (r, b, c) => { const v = med(r, x => x.split); return v === null || !c.split || c.done === null ? null : { on: c.done > 0.04 && c.done < 0.3 && v < c.split - 3, why: "You're ahead of your target." }; },
  sprint: (r, b, c) => up(r, c),
};
/** How Hal will know, for the screen. */
export const watch = n => n.key === "own" || !SENSE[n.key] ? "Hal reminds you where it matters in a race" : LOOK[n.key] && n.key !== "legs" ? "Hal watches for it with the camera on" : n.key === "legs" ? "Hal watches with the camera, or by how far each stroke goes" : "Hal watches for it on every stroke";

/** Watches a row for the things the rower raised, and says so when one comes back. */
export class Reminders {
  constructor(notes = []) { this.notes = tidyNotes(notes).sort(order); this.reset(null); this.free = -1e9; }
  reset(key) { this.key = key; this.all = []; this.base = []; this.lift = null; this.st = new Map(); this.lastT = -1e9; this.timed = 0; }
  /** A planned call has changed what's normal: settling starts a new normal, winding should raise the rate. */
  called(item) { if (["settle", "rate", "relax"].includes(item.act)) this.base = []; if (["wind", "sprint"].includes(item.act)) { const v = med(this.all.slice(-4), rateOf, 2); this.lift = v === null ? null : { rate: v, since: 0 }; } }
  /** True if a reminder about this fault was given lately, so Hal's ordinary cue for it can wait. */
  covers(find, t) { return this.notes.some(n => issue(n).find === find && t - (this.st.get(n)?.spoke ?? -1e9) < 75); }
  /** After each stroke. c: {t, key, done, reps, rate, split, busy}. busy: he's talking, or something else comes first. Returns a line or null. */
  stroke(rec, c) {
    if (!this.notes.length) return null; if (c.key !== this.key) this.reset(c.key); const gapped = c.done === null && this.all.length && rec.t - this.all.at(-1).t > 10; if (gapped) { this.all = []; this.base = []; }
    this.all.push(rec); if (this.all.length > 60) this.all.shift(); if (this.lift && ++this.lift.since > 40) this.lift = null; this.n = gapped || this.all.length === 1 ? 1 : this.n + 1; if (this.n > 10 && this.base.length < 10) this.base.push(rec);
    const race = c.done !== null, r = this.all.slice(-5), b = race && this.base.length >= 8 && this.n > 22 ? this.base : [], ctx = { rate: c.rate, split: c.split, lift: this.lift, done: c.done }; let say = null, quiet = c.busy || c.t - this.lastT < 14;
    for (const n of this.notes) {
      const s = this.st.get(n) ?? { on: 0, off: 0, spoke: -1e9, times: 0, praised: true, timed: 0 }; this.st.set(n, s); if (this.n < 6) continue; const x = SENSE[n.key]?.(n.key === "rhythm" ? this.all.slice(-8) : r, b, ctx) ?? null;
      if (x?.on) { s.on++; s.off = 0; s.sees = true; } else { s.on = 0; s.off++; if (x) s.sees = true; } if (say) continue;
      const wait = (race ? 40 : 90) + 25 * Math.min(s.times, 4);
      if (x?.on && !x.lift?.told && s.on >= 3 && !quiet && c.t - s.spoke >= (x.lift ? 14 : wait)) { if (x.lift) x.lift.told = true; s.spoke = this.lastT = c.t; s.times++; s.praised = s.times > 2; say = { text: `${x.cue ?? issue(n).cue} ${x.why}`, kind: "cue" }; }
      else if (x && !x.on && !s.praised && s.off >= 5 && !c.busy && c.t - s.spoke < 60) { s.praised = true; this.lastT = c.t; say = { text: "That's it, hold that.", kind: "praise" }; }
    }
    if (say || quiet) return say;
    // Nothing to go on for some of them, so remind the rower where they said it goes. Only the first two, so it doesn't become noise.
    const blind = this.notes.filter(n => n.good < 1 && !this.st.get(n)?.sees && issue(n).from !== 0).slice(0, c.reps > 1 ? 1 : 2);
    for (const n of blind) {
      const s = this.st.get(n), at = Math.max(0.03, share(n) - 0.02), again = at + (1 - at) * 0.55; if (race ? !(s.timed === 0 && c.done >= at && c.done < 0.97 || s.timed === 1 && c.reps <= 1 && issue(n).when !== false && c.done >= again && c.done < 0.9 && c.t - s.spoke > 45) : !(this.n > 30 && c.t - this.free > 300)) continue;
      s.timed++; s.spoke = this.lastT = this.free = c.t; return { text: n.key === "own" ? `${OWN.cue} ${n.text}.` : race && s.timed > 1 ? issue(n).cue : `${issue(n).cue} ${race && (n.when && n.when !== "any" || n.from) ? "This is where it went last time." : "You asked me to remind you."}`, kind: "cue" };
    }
    return null;
  }
}

/** Every fixed line above, for the recordings. */
export const DEBRIEF_LINES = [
  FEEL, MORE, WHENQ, HELP, CHECK, BYE, NONE, "Last time we talked about this.", "Any better?", "Good.", "Got it.", "Okay.", "We'll stay on it.", "Good. That's moving the right way.", "Good. That's two in a row, so I'll stop reminding you.", "I'll keep that in your words.", "I saw it too.", "I can't see that without the camera.",
  "Okay. I'll stop reminding you.", "From your debriefs.", "From your debrief.", "Remember what you told me.", "Nothing to work on yet. Say debrief after a row.", "Do it again when you're tired. That's when it goes.", "When you've got your breath, say debrief.", "Let's do that after the race.",
  ...Object.values(I).flatMap(i => [`${i.name}.`, i.cue, ...i.drills]), ...Object.values(WHENS).map(w => `${w}.`), "Less layback. Stop at eleven o'clock.",
  "It hasn't lifted yet.", "It's dropping.", "You're under your target.", "It's climbing.", "You're opening early.", "Each stroke's moving her less.", "They're bending early.", "You're rushing.", "You're short at the catch.", "The boat's checking.", "You're laying back too far.", "You're finishing upright.", "You're leaning over.", "It's wandering.", "It's slipping.", "You're ahead of your target.", "This is where it went last time.", "You asked me to remind you.", "Remember this one.",
];
