// "Hey Hal": decides from the recogniser's words when the rower is talking to Hal. No DOM or microphone, so tests can drive it.
// The recogniser is only allowed these words, which makes it far better at hearing them over wind and water than one that expects anything.
const TOGETHER = ["hey hal", "how far", "how am i", "how long", "how's my", "how was that", "how are you", "how do", "how is", "how are", "hey guys", "wind it up", "a wind", "wind into the finish", "remind me to", "remind me", "tell me to", "tell me", "race plan", "to go", "never mind", "wind up", "push for ten strokes", "back to normal", "like a cox", "real cox", "fired up", "calm down", "start the race", "two hundred", "two thousand", "two minutes", "i want", "at five hundred", "at two hundred"];
const WORDS = `hey i want to settle onto on pace at two one three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand oh flat and
 metres meters metre meter in into the a an wind finish with go what's what is my our split rate read race plan give push pushes for strokes stroke halfway half way mark after clear tell sprint last final remind stay long longer of when from start begin end distance time doing build lift drive legs power hard big easy breathe relax rhythm length up down
 are we stop no yes cancel technique pull quarter quarters through second seconds minute minutes turn buoy boy why explain more less talk drill motivate me tired again that repeat say pick it speed set out off first by then also target focus work catch slide rushing rush check boat posture balance mute unmute quiet piece review look feedback hold gone left remove take add need let's emotion energy normal calm calmer be louder sound where next course sprinting standing pushing cox robot voice`;
export const VOCAB = [...new Set([...TOGETHER, ...WORDS.split(/\s+/)]), "[unk]"];
/** Slips the recogniser makes often. */
export const clean = t => t.toLowerCase().replace(/\[unk\]/g, " ").replace(/\s+/g, " ").trim().replace(/\bremind meters?\b/g, "remind me to").replace(/\btell meters?\b/g, "tell me to").replace(/\b(a|the) when\b/g, "$1 wind").replace(/\b(hundred|thousand) am\b/g, "$1 and").replace(/\bboy\b/g, "buoy")
  .replace(/\binto (hundred|thousand|minutes)\b/g, "in two $1").replace(/\btoo? (hundred|thousand|minutes)\b/g, "two $1").replace(/\bfor (hundred|thousand)\b/g, "four $1").replace(/\b(?:it|add) ((?:one|two|three|four|five|six|seven|eight|nine|a) (?:hundred|thousand))\b/g, "at $1");
// It often hears "Hal" as "how", so "hey how" counts, but "hey, how are you" doesn't.
const WAKE = /\bhey (?:hal\b(?!')|(?:how's|how|hell|howl)\b(?!'| (?:are (?!want)|are$|is (?!me)|is$|do|far|long|that|you|am|was|many|much|about|we)\b| are [^w]| is [^m]))/;
/** What follows "hey Hal": "" if nothing yet, null if he wasn't called. */
export const called = t => { const m = t.match(WAKE); return m ? t.slice(m.index + m[0].length).trim() : null; };

const WAIT = 8;
export class Listener {
  /** on: {wake() as soon as he's called, ask() when called and nothing followed, words(text) while speaking, text(text) when done, sleep()} */
  constructor(on) { this.on = on; this.until = -1; this.from = null; this.seen = false; }
  awake(t) { return t < this.until; }
  /** Listen without needing "hey Hal", after a question or a tap. */
  open(t, secs = WAIT) { this.until = t + secs; this.from = null; }
  close() { this.until = -1; }
  tick(t) { if (this.until > 0 && t >= this.until && this.from === null) { this.until = -1; this.on.sleep?.(); } }
  partial(raw, t) {
    const c = clean(raw); if (!c) return; if (this.from === null) this.from = t; const w = called(c);
    if (w !== null && !this.seen) { this.seen = true; this.on.wake?.(); } if (w !== null || this.from < this.until) this.on.words?.(w ?? c);
  }
  result(raw, t) {
    const c = clean(raw), w = called(c), began = this.from ?? t, was = began < this.until; this.from = null; const seen = this.seen; this.seen = false;
    if (w === "") { this.open(t); if (!seen) this.on.wake?.(); return this.on.ask?.(); }
    const said = w ?? (was ? c : ""); if (!said) return; this.until = -1; if (w !== null && !seen) this.on.wake?.(); this.on.text(said);
  }
}
