// The microphone gate. While Hal is talking the microphone is off, so he can't hear himself or act on his own words.
// It opens again a moment after he stops, for a follow-up question, and closes by itself if nothing is said.
export class Ear {
  /** start(): turn the microphone on. stop(): turn it off, may return a promise. talking(): is any sound still playing? waiting(): is Hal about to say more? */
  constructor({ start, stop, talking, waiting = () => false, now = () => performance.now() / 1000, tail = () => 0.35, wait = 7, follow = () => true, onstate = () => {} }) {
    Object.assign(this, { start, stop, talking, waiting, now, tail, wait, follow, onstate }); this.want = this.on = false; this.quiet = -1e9; this.until = null; this.state = "off"; this.turns = 0;
  }
  set(state, text) { this.state = state; this.onstate(state, text); }
  /** Begin listening: the rower tapped Talk or said the wake word. */
  open() { this.want = true; this.until = null; this.turns = 0; this.tries = 0; this.set("waiting"); this.tick(); }
  /** Hal is about to speak: microphone off first. Resolves once it's really off. */
  shut() { this.quiet = this.now(); if (!this.on) return Promise.resolve(); this.on = false; this.until = null; if (this.want) this.set("held"); return Promise.resolve(this.stop()); }
  /** A finished sentence. Ignored unless the microphone was meant to be on. */
  heard(text) { if (!this.on || !text.trim()) return null; this.on = false; this.stop(); this.until = null; this.turns++; this.tries = 0; this.want = this.follow(); this.quiet = this.now(); this.set(this.want ? "held" : "off"); return text.trim(); }
  hearing(text) { if (!this.on) return; this.until = this.now() + 5; this.set("hearing", text); }
  /** The phone closed the microphone by itself. Reopen it if there's time left, but don't loop. */
  dropped(fatal) { if (!this.on) return; this.on = false; if (fatal || ++this.tries > 2) this.end(fatal ? "blocked" : "off"); }
  end(state = "off") { const was = this.on; this.want = this.on = false; this.until = null; if (was) this.stop(); this.set(state); }
  tick() {
    const t = this.now(); if (this.talking()) { this.shut(); return; }
    if (this.on) { if (t > this.until) this.end(); return; }
    if (!this.want || this.waiting() || t - this.quiet < this.tail()) return;
    if (this.until !== null && t > this.until) return this.end();
    this.on = true; this.until ??= t + this.wait; this.set("open"); if (this.start() === false) { this.on = false; this.end("blocked"); }
  }
}
