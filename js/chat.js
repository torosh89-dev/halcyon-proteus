// Hal's side of a conversation: follow-up questions, memory of past rows, and more than one way to say things.
// Every line is built from recorded phrases (js/script.js). Numbers always come from the session, never from guesswork.
import * as H from "./hal.js";

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"], cap = s => s[0].toUpperCase() + s.slice(1), n0 = x => Math.round(x).toLocaleString("en-GB");
export const LINES = {
  thanks: ["Any time.", "My pleasure.", "That's what I'm here for."], hello: ["Hello. Ready when you are.", "Hi there. What do you need?"], wake: ["Yes?", "I'm listening.", "Go ahead."],
  no: ["No problem.", "Okay. I'm here if you need me."], who: ["I'm Hal, your coach in the boat."], help: ["Ask for your split, your rate, your last row, or what to work on."],
  missed: ["Sorry, I missed that. Say it again?", "I didn't catch that. One more time?"], unknown: ["I don't know that one yet. I've saved it to your session notes.", "That's a new one on me. I've saved it to your session notes."],
  drill: ["Want a drill for it?", "Shall I give you a drill for it?"], okay: ["Okay.", "Got it.", "Right."],
  noRows: ["I don't have an earlier row to look at yet."], noDay: ["I don't have a row from that day."], noMore: ["That's as far back as I can go."], noCompare: ["Row a little further and I'll compare them."], noBest: ["You need a full five hundred metres first."], noPieces: ["You've only done one piece so far."], noFault: ["Nothing stood out last time. Good row."], noRepeat: ["There's no piece to repeat yet."],
  back: ["Welcome back."], watch: ["Let's keep an eye on it."], seven: ["In the last seven days."], best: ["Your best five hundred."], before: ["The one before that."], lastTime: ["Last time out."], yesterday: ["Yesterday."],
  same: ["about the same split,"], lots: ["a lot quicker,", "a lot slower,"], bits: ["so far.", "on the clock."],
};
export const REFS = ["last time", "yesterday", "the one before", ...DAYS.map(cap)];
export const DAY_LINES = DAYS.map(d => `On ${cap(d)}.`);
export const mainThing = title => `Last time, the main thing was ${title}.`;

const DAY_RE = new RegExp(`\\b(${DAYS.join("|")})\\b`), ROW = "(?:row|outing|session|time)";
/** What a line means given what was just said, or null to leave it to the ordinary commands. */
export function follow(t, ctx) {
  if (!t) return { name: "wake" };
  if (/^(thanks|thank you|cheers|nice one|ta)\b/.test(t)) return { name: "thanks" };
  if (/^(hello|hi|hey|hiya|good (morning|afternoon|evening)|morning)( there| hal)?$/.test(t)) return { name: "hello" };
  if (/^(who|what) are you$|^what'?s your name$/.test(t)) return { name: "who" };
  if (/^(help|what can (you do|i (ask|say)))\b/.test(t)) return { name: "help" };
  if (/^(no|nope|nah|not now|no thanks|no thank you|i'?m (good|fine|okay))$/.test(t)) return { name: "no" };
  if (/^(yes|yeah|yep|yup|sure|please|go for it|go on|okay|ok|yes please|go on then)$/.test(t)) return ctx?.offer ? { name: ctx.offer } : /^go on/.test(t) ? null : { name: "no" };
  const day = t.match(DAY_RE)?.[1] ?? (/\byesterday\b/.test(t) ? "yesterday" : null);
  if (/\b(compare|compared|versus|better|worse|faster|quicker|slower)\b/.test(t) && (day || /\b(last|previous|before|that|it|this|usual)\b/.test(t))) {
    if (/\bhow (can|do) i\b|\bmake\b|\bget\b/.test(t)) return null;
    return { name: "compare", day, piece: /\bpiece\b/.test(t) || (!day && !new RegExp(`\\blast ${ROW}\\b`).test(t) && ctx?.kind === "piece"), before: /\b(one before|previous one)\b/.test(t) && ctx?.kind !== "row" };
  }
  if (/\b(best|fastest|quickest) (ever )?(split|time|piece|500|five hundred)\b|\bpersonal best\b|\bp ?b\b/.test(t)) return { name: "best" };
  if (/\bthis week\b|\b(last|past) (seven|7) days\b/.test(t)) return { name: "week" };
  if (/\blast (time|row|outing|session)\b/.test(t) && /\b(work(ing)? on|fix|focus|wrong|main thing)\b/.test(t)) return { name: "fault" };
  if (/^(and |what about |how about |what was |how was )?(the )?(one|row|piece|time)? ?before( that)?( one)?$|^(and )?(the )?previous( one)?$/.test(t) && ctx) return { name: "before" };
  if (new RegExp(`\\b(last|previous) ${ROW}\\b`).test(t) || (day && /\b(how|what|row|go|went|do|did|about)\b/.test(t))) return { name: "row", day, metric: metric(t) };
  const m = t.match(/^(?:and|what about|how about|and what about)(?: the| my)?(?: stroke| average)? (rate|split|distance|time)$/);
  if (m) return ctx?.kind === "row" ? { name: "metric", metric: m[1] } : { name: { rate: "q_rate", split: "q_split", distance: "q_dist", time: "q_time" }[m[1]] };
  if (/\b(same|do (it|that)|that) again\b|^(another one|one more|and again)$/.test(t)) return { name: "same" };
  if (/\bhow (do|can|should) i (fix|sort|improve|stop|change|do) (it|that|this)\b|^what'?s the fix$|^how$/.test(t)) return { name: "fix" };
  return null;
}
const metric = t => t.match(/\b(rate|split|distance|time)\b(?!.*\b(rate|split|distance)\b)/)?.[1]?.replace(/^time$/, "") || null;

/** history: earlier rows, newest first. rnd is only for choosing between wordings. */
export class Chat {
  constructor(session, history = [], rnd = Math.random) { this.s = session; this.rows = history.filter(r => r.source !== "sim" && r.dist > 200); this.rnd = rnd; this.used = {}; this.c = null; this.missed = false; }
  /** What we were just talking about. It fades after two minutes. */
  get ctx() { return this.c && this.s.now - this.c.at < 120 ? this.c : null; }
  about(c) { this.c = { ...c, at: this.s.now }; }
  /** A different wording each time. In a piece it's always the first and shortest. */
  pick(key, list = LINES[key]) {
    if (list.length < 2 || this.s.pieces.active) return list[0];
    let i = Math.floor(this.rnd() * list.length) % list.length; if (i === this.used[key]) i = (i + 1) % list.length; this.used[key] = i; return list[i];
  }
  split(v) { const s = H.saySplit(v); return this.pick("split", [`${cap(s)}.`, `You're on ${s}.`, `Holding ${s}.`]); }
  rate(n) { return this.pick("rate", [`Rate ${n}.`, `You're at rate ${n}.`, `${n} strokes a minute.`]); }
  dist(d) { return this.pick("dist", [`${n0(d)} metres.`, `${n0(d)} metres so far.`]); }
  time(t) { return this.pick("time", [`${H.sayTime(t)}.`, `${H.sayTime(t)} on the clock.`]); }
  target(kind, v) { const x = kind === "rate" ? `ate ${v}.` : H.saySplit(v), ok = this.pick("okay"); return kind === "rate" ? this.pick("tr", [`Target r${x}`, `${ok} R${x}`]) : this.pick("ts", [`Target split ${x}.`, `${ok} Target split ${x}.`]); }
  offer(lines, key, resting) { this.about({ kind: "topic", topic: key, offer: H.TOPICS[key]?.drill && !lines.includes(H.TOPICS[key].drill) ? "drill" : null }); return this.c.offer && !this.s.pieces.active ? [...lines, this.pick("drill")] : lines; }

  greet() { const w = this.rows[0]?.debrief?.work?.[0], key = w && keyOf(w.title); if (!this.rows.length) return null; if (key) this.about({ kind: "topic", topic: key, offer: null }); return key ? `${LINES.back[0]} ${mainThing(w.title.toLowerCase())} ${LINES.watch[0]}` : LINES.back[0]; }
  find(day) {
    if (!day) return 0; const d = new Date(), key = x => new Date(x).toDateString();
    if (day === "yesterday") { d.setDate(d.getDate() - 1); return this.rows.findIndex(r => key(r.date) === d.toDateString()); }
    return this.rows.findIndex(r => DAYS[new Date(r.date).getDay()] === day && Date.now() - r.date < 7.5 * 864e5);
  }
  tellRow(i, head, m) {
    const r = this.rows[i], av = Number.isFinite(r.avgSplit) && r.avgSplit; this.about({ kind: "row", back: i });
    if (m === "rate" && r.avgRate) return `${head} Rate ${Math.round(r.avgRate)}.`; if (m === "distance") return `${head} ${n0(r.dist)} metres.`; if (m === "time") return `${head} ${H.sayTime(r.time)}.`;
    const a = av ? ` Average ${H.saySplit(av)}${r.avgRate && m !== "split" ? `, rate ${Math.round(r.avgRate)}` : ""}.` : ""; return m === "split" && av ? `${head}${a}` : `${head} ${n0(r.dist)} metres.${a}`;
  }
  versus(a, b, ref) { const d = Math.round(Math.abs(a - b)), quick = a < b; return d < 1 ? `About the same split as ${ref}.` : d > 20 ? `That's a lot ${quick ? "quicker" : "slower"} than ${ref}.` : `That's ${d} second${d > 1 ? "s" : ""} a five hundred ${quick ? "quicker" : "slower"} than ${ref}.`; }

  /** Answers a follow-up. Returns {say} or {deep}, {again: command name} to use an ordinary command, or null. */
  reply(it) {
    const s = this.s, say = x => ({ say: x }), c = this.ctx, topic = c?.topic, done = s.pieces.results.filter(p => !p.stopped && Number.isFinite(p.split));
    switch (it.name) {
      case "wake": case "thanks": case "hello": case "who": case "help": case "no": if (this.c) this.c.offer = null; return say(this.pick(it.name));
      case "drill": return topic && H.TOPICS[topic]?.drill ? (this.c.offer = null, say(H.TOPICS[topic].drill)) : null;
      case "fix": { const k = topic ?? s.findings.find(f => H.TOPICS[f.key] && f.area !== "rate" && f.area !== "split")?.key; return k ? { deep: this.offer([`The fix: ${H.TOPICS[k].fix}`], k) } : { again: "technique" }; }
      case "explain": { if (!topic || s.findings.some(f => f.key === topic)) return null; return { deep: this.offer([...H.TOPICS[topic].why, `The fix: ${H.TOPICS[topic].fix}`], topic) }; }
      case "row": { if (!this.rows.length) return say(this.pick("noRows")); const i = this.find(it.day); return i < 0 ? say(this.pick("noDay")) : say(this.tellRow(i, !it.day ? LINES.lastTime[0] : it.day === "yesterday" ? LINES.yesterday[0] : `On ${cap(it.day)}.`, it.metric)); }
      case "metric": return say(this.tellRow(c.back, c.back ? LINES.before[0] : LINES.lastTime[0], it.metric).replace(/^.*?\. /, ""));
      case "before": {
        if (c.kind === "piece") { const i = c.back + 1, p = done.at(-1 - i); if (!p) return say(this.pick("noMore")); this.about({ kind: "piece", back: i }); return say(`${LINES.before[0]} Average ${H.saySplit(p.split)}${p.rate ? `, rate ${Math.round(p.rate)}` : ""}.`); }
        if (c.kind !== "row") return null; return this.rows[c.back + 1] ? say(this.tellRow(c.back + 1, LINES.before[0])) : say(this.pick("noMore"));
      }
      case "compare": {
        if (it.piece || (it.before && done.length > 1)) { if (done.length < 2) return say(this.pick("noPieces")); this.about({ kind: "piece", back: 0 }); return say(this.versus(done.at(-1).split, done.at(-2).split, "the one before")); }
        if (!this.rows.length) return say(this.pick("noRows")); const i = this.find(it.day); if (i < 0) return say(this.pick("noDay")); const then = this.rows[i].avgSplit;
        if (s.distance < 500 || !then) return say(this.pick("noCompare")); this.about({ kind: "row", back: i }); return say(this.versus(s.elapsed / s.distance * 500, then, !it.day ? "last time" : it.day === "yesterday" ? it.day : cap(it.day)));
      }
      case "best": { const b = Math.min(...this.rows.map(r => r.best).filter(Number.isFinite).filter(x => x > 60)); return say(Number.isFinite(b) ? `${LINES.best[0]} ${cap(H.saySplit(b))}.` : this.pick("noBest")); }
      case "week": { const d = this.rows.filter(r => Date.now() - r.date < 7 * 864e5).reduce((a, r) => a + r.dist, s.cfg.sim ? 0 : s.distance); return say(`${LINES.seven[0]} ${n0(d)} metres.`); }
      case "fault": { if (!this.rows.length) return say(this.pick("noRows")); const w = this.rows[0].debrief?.work?.[0], k = w && keyOf(w.title); return k ? { deep: this.offer([mainThing(w.title.toLowerCase())], k) } : say(this.pick("noFault")); }
      case "same": { const w = s.pieces.w; return w && !s.pieces.active ? { piece: { kind: w.kind, amount: w.amount, ...(w.standing && { standing: true }) } } : say(this.pick("noRepeat")); }
    }
    return null;
  }
}
const keyOf = title => Object.values(H.TOPICS).find(t => t.title === title.toLowerCase())?.key;
