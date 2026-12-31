// How Hal sounds in a race, from a flat read-out of the facts to a real cox. The same moments, said five ways. No DOM.
export const STYLES = ["Robotic", "Calm", "Normal", "Fired up", "Real cox"], ROBOT = 0, CALM = 1, NORMAL = 2, FIRED = 3, COX = 4;
export const styleOf = m => Number.isInteger(m) && m >= 0 && m <= 4 ? m : NORMAL;
// What he normally says: [robotic, calm, fired up, [cox, another way, ...]]. A line that isn't here is the same in every style.
const L = {
  "Go!": ["Go.", "And go.", "Go, go, go!", ["Go! Big legs!"]],
  "1500 to go.": [, , , ["1500 to go. Heads in the boat!"]], "1000 to go.": [, , "1000 to go. Stay on it!", ["1000 to go. Heads in the boat!", "1000 to go. Sit up! Big legs!"]],
  "500 to go.": [, , "500 to go. Come on!", ["500 to go. This is where we race!", "500 to go. Sit up! Big legs!"]], "250 to go.": [, , "250 to go. Don't let up!", ["250 to go. Take it home!", "250 to go. Empty the tank!"]],
  "Halfway. Hold it.": ["Halfway.", "Halfway. Nice and steady.", "Halfway. Now go and take it!", ["Halfway. Sit up! Big legs!", "Halfway. Don't give it away!"]],
  "Last hundred. Everything now!": ["100 to go.", "Last hundred. Finish it off well.", "Last hundred. Give me everything! Go, go, go!", ["Last hundred. Up, up, up! Everything you've got!", "Last hundred. Empty the tank! Take it home!"]],
  "One minute to go.": [, , "One minute to go. Come on!", ["One minute to go. This is where we race!"]], "Thirty seconds.": [, , "Thirty seconds. Don't let up!", ["Thirty seconds. Empty the tank!"]],
  "Ten seconds. Go!": ["10 seconds.", "Ten seconds. Finish it off well.", "Ten seconds. Give me everything! Go, go, go!", ["Ten seconds. Up, up, up! Everything you've got!"]], "Last ten.": [, , "Last ten. Give me everything!", ["Last ten. Everything you've got!"]],
  "Settle now. Onto race pace.": ["Settle now.", "Settle now. Onto race pace. Nice and steady.", "Settle now! Strong and long. This is your pace!", ["Settle! Length! Find the rhythm!", "Settle! Long and loose! Let it run!"]],
  "Wind it up. Pick up the pace to the finish.": ["Wind it up.", "Start the wind. Build the pace to the finish.", "Wind it up! Pick it up now! All the way to the finish!", ["Wind it up! Quick hands! Take it home!", "Wind it up! Bring it up together! Take it home!"]],
  "Sprint now. Everything now!": ["Sprint now.", "Sprint now. Quick and clean.", "Sprint! Sprint! Give me everything! Go, go, go!", ["Sprint! Up, up, up! Empty the tank!", "Sprint! Up, up, up! Everything you've got!"]],
  "Push now. Go!": ["Push now.", "Push now. Strong and smooth.", "Push now! Come on!", ["Big push! On the legs! Send it!"]], "Legs, legs, legs.": ["Legs.", "Press the legs.", "Legs! Legs! Legs!", ["Big legs! Squeeze it through!", "Legs! Legs! Legs!"]],
  "Hold it.": [, , "Hold it! Don't let up!", ["Hold that speed! Don't give it away!"]], "Length now. Long and strong.": ["Length.", "Length now. Long and smooth.", "Length now! Strong and long.", ["Length! Reach for it! And send!"]],
  "Relax. Loose shoulders.": ["Relax.", , , ["Long and loose! Quick hands, slow slide!"]], "Find the rhythm and hold it.": ["Rhythm.", , , ["Find the rhythm! Together! Catch! And send!"]], "Change of rate.": [, , , ["On this one, change!"]],
  // Technique cues, in the words a cox would use
  "Rate up.": [, , , ["Bring it up! Quick hands!"]], "Longer, slower slide.": [, , , ["Ratio! Quick hands, slow slide!"]], "Slow the slide. Let the boat run.": [, , , ["Ratio! Let it run!"]], "Patience on the recovery.": [, , , ["Ratio! Patience up the slide!"]],
  "Steady rhythm.": [, , , ["Find the rhythm! Together!"]], "Squeeze the legs.": [, , , ["Hang on it! Big legs!"]], "Split's drifting.": [, , , ["Don't give it away! On the legs!"]], "More power through the legs. Hold the rate.": [, , , ["On the legs! Squeeze it through!"]], "Don't let it fade. Hold the split.": [, , , ["Don't give it away! Big legs!"]],
};
const COLUMN = [0, 1, -1, 2, 3], PUSH = /^Push for (\d+)\. Go!$/, KEYS = Object.keys(L).sort((a, b) => b.length - a.length);
/** Said in the gaps. None of them claim the crew is winning, or quick, or tidy: Hal can't see that. */
const SHOUTS = ["Come on!", "Keep driving!", "Don't let up!", "Stay on it!", "This is your race!", "Dig in!"];
const CALLS = ["Catch! And send!", "Big legs!", "Sit up! Send it!", "Squeeze it through!", "Together!", "Quick hands, slow slide!", "Hang on it!", "Long and loose!", "On the legs!", "Let it run!"], HOME = ["Up, up, up!", "Take it home!", "Everything you've got!", "Big legs! Send it!", "Don't give it away!", "Empty the tank!"];
export const shout = (style, n, done) => style === FIRED ? SHOUTS[n % SHOUTS.length] : style === COX ? (done > 0.8 ? HOME : CALLS)[n % (done > 0.8 ? HOME : CALLS).length] : null;
/** Seconds between shouts: closer together towards the finish. */
export const gapFor = (style, done) => { const d = Math.min(Math.max(done, 0), 1); return style === FIRED ? 26 - 14 * d : style === COX ? 15 - 9 * d : Infinity; };
/** The line as he'd say it in this style. n picks between a cox's ways of saying it. Extra sentences after a known opening, such as "Rate 32.", are kept. */
export function inMood(text, style, n = 0) {
  const c = COLUMN[style]; if (c < 0) return text; const p = text.match(PUSH); if (p) return [`Push for ${p[1]}.`, `Push for ${p[1]}. Strong and smooth.`, `Push for ${p[1]}! Come on!`, `Power ${p[1]}! Go!`][c];
  const key = KEYS.find(k => text === k || text.startsWith(`${k} `)), to = key && L[key][c]; return to ? (Array.isArray(to) ? to[n % to.length] : to) + text.slice(key.length) : text;
}
/** A cox warns the crew two strokes before a big call, then counts a push out loud. */
const WARN = { settle: "In two, we settle!", wind: "In two, we wind!", sprint: "In two, we sprint!", push: "In two, big push!" };
export const warning = i => i.act === "push" && i.count === 10 ? "In two, power ten!" : WARN[i.act] ?? null;
export const START = ["Draw it!", "And build!", "Length!", "Full slide!"], AFTER = "Hold that speed!";      // not "hold it": to a crew that can mean stop the boat
/** What to call on stroke n of a push: every stroke up to twenty, only the last ten of a longer one. */
export const count = (n, of) => of <= 20 || n > of - 10 ? `${of <= 20 ? n : n - of + 10}!` : null;
const ROUSE = [["Keep going."], ["Breathe, and keep the stroke long.", "Stay with it. One stroke at a time.", "Strong and smooth."], null, ["Come on! Dig in! Give me everything!", "This is your race! Go and take it!", "Keep driving! Legs! Legs! Legs!"], ["Sit up! Big legs! Send it!", "Heads in the boat! Together! On the legs!", "Don't give it away! Squeeze it through! And send!"]];
/** Encouragement when the rower asks for it. */
export const rouse = (style, n) => ROUSE[style] ? ROUSE[style][n % ROUSE[style].length] : null;
/** -1 (calm) to 1 (flat out): how the recording is played. It grows through the race; done is 0 to 1. */
export const heat = (style, done = 0) => { const d = Math.min(Math.max(done, 0), 1); return style === CALM ? -1 : style === FIRED ? 0.4 + 0.45 * d : style === COX ? 0.6 + 0.4 * d : 0; };
/** What the rower can say to change it. */
export function moodFrom(text, now) {
  const t = text.toLowerCase().replace(/[’]/g, "'"); if (/^(are|is|do|does|what|what's|how|why|who|when)\b/.test(t) || /\d|\bhundred\b|\bhalf ?way\b/.test(t)) return null;
  if (/\b(be|sound|more|talk|act) .*\b(cox|coxswain)\b|\b(real|proper|race) cox\b/.test(t)) return COX; if (/\brobot(ic)?\b/.test(t)) return ROBOT;
  if (/\b(more|with) (emotion|energy|passion|excite(d|ment))\b|\b(more|be) (emotional|passionate|energetic)\b/.test(t)) return Math.min(now + 1, COX); if (/\b(less|no|without) (emotion|energy|passion|excitement|shouting)\b|\btone it down\b/.test(t)) return Math.max(now - 1, ROBOT);
  if (/\bfired? up\b|\bget (excited|hyped|loud)\b|\bhype me\b/.test(t)) return FIRED; if (/\b(be|stay|sound|more) calm(er)?\b|\bcalm down\b|^calm(er)?$/.test(t)) return CALM; if (/\bnormal (emotion|voice|energy|mood)\b|\bback to normal\b|\bbe normal\b/.test(t)) return NORMAL; return null;
}
export const MOOD_SAID = ["Okay. Facts only.", "Okay. I'll stay calm.", "Okay. Back to normal.", "Okay. I'm fired up!", "Okay. I'll cox this one. Heads in the boat!"];
const pushes = [5, 10, 15, 20, 25, 30, 40, 50], col = c => [...Object.values(L).flatMap(l => l[c] ?? []), ...pushes.map(n => inMood(`Push for ${n}. Go!`, COLUMN.indexOf(c)))];
/** Everything each style can add, for the recordings. */
export const MOOD_LINES = { plain: [...col(0), ...ROUSE[0], ...MOOD_SAID], calm: [...col(1), ...ROUSE[1]], fired: [...col(2), ...SHOUTS, ...ROUSE[3]], cox: [...col(3), ...CALLS, ...HOME, ...ROUSE[4], ...Object.values(WARN), "In two, power ten!", ...START, AFTER, ...Array.from({ length: 20 }, (_, i) => `${i + 1}!`)] };
